/**
 * Moteur 1 (phase 4) — cache des vidéos YouTube et recherche de candidats.
 *
 * Ordre de recherche, du moins au plus coûteux en quota :
 *   1. cache `youtube_videos_cache` (0 unité), alimenté chaque jour par les
 *      playlists « uploads » des chaînes suivies (`playlistItems.list` +
 *      `videos.list` par lots de 50 : 1 unité par appel) ;
 *   2. `search.list` (100 unités) en dernier recours, plafonné par
 *      `YOUTUBE_SEARCH_DAILY_MAX` sur 24 h glissantes et jamais répété pour une
 *      même requête dans les 30 jours (ses résultats sont alors dans le cache).
 * Le cache expire à 30 jours (conditions de l'API) : purge et rafraîchissement
 * par la tâche planifiée `youtube-maintenance`.
 */
import "server-only";
import { and, asc, eq, gt, gte, inArray, isNotNull, lt, or, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { youtubeEnv } from "@/lib/env";
import { getChannel, getVideos, listPlaylistVideoIds, QuotaMeter, searchVideoIds, YoutubeApiError } from "./api";
import {
  CACHE_TTL_MS,
  channelEntries,
  entryKey,
  ilikePatterns,
  toCacheRow,
  uploadsPlaylistFor,
  VIDEO_DURATION,
  type CacheRow,
  type ChannelEntry,
} from "./parse";

const { youtubeChannels, youtubeVideosCache, aiUsage, episodes } = schema;

/** Un rafraîchissement de chaîne de moins de 20 h est considéré comme à jour. */
const CHANNEL_FRESH_MS = 20 * 3600 * 1000;

export interface UsageCtx {
  courseId?: string;
  chapterId?: string;
  episodeId?: string;
  metadata?: Record<string, unknown>;
}

/** Une ligne `ai_usage` par opération YouTube (coût 0 $, unités de quota en métadonnées). */
export async function logYoutubeUsage(task: string, meter: QuotaMeter, ctx: UsageCtx = {}): Promise<void> {
  if (meter.units === 0) return;
  try {
    await getDb().insert(aiUsage).values({
      task,
      provider: "youtube",
      model: "data-api-v3",
      costUsd: 0,
      courseId: ctx.courseId,
      chapterId: ctx.chapterId,
      episodeId: ctx.episodeId,
      metadata: { ...ctx.metadata, quotaUnits: meter.units, calls: meter.calls },
    });
  } catch (err) {
    console.error("[ai_usage] échec de journalisation YouTube", err);
  }
}

// ---------------------------------------------------------------------------
// Cache
// ---------------------------------------------------------------------------

export async function upsertCacheRows(rows: CacheRow[]): Promise<void> {
  const valid = rows.filter((r) => r.channelId && r.title);
  for (let i = 0; i < valid.length; i += 200) {
    await getDb()
      .insert(youtubeVideosCache)
      .values(valid.slice(i, i + 200))
      .onConflictDoUpdate({
        target: youtubeVideosCache.videoId,
        set: {
          channelId: sql`excluded.channel_id`,
          channelTitle: sql`excluded.channel_title`,
          title: sql`excluded.title`,
          description: sql`excluded.description`,
          tags: sql`excluded.tags`,
          publishedAt: sql`excluded.published_at`,
          language: sql`excluded.language`,
          durationSec: sql`excluded.duration_sec`,
          isShort: sql`excluded.is_short`,
          // Une vidéo refusée par le lecteur (`markVideoUnplayable`) le reste jusqu'à la purge à 30 jours.
          isEmbeddable: sql`excluded.is_embeddable and ${youtubeVideosCache.playerBlockedAt} is null`,
          viewCount: sql`excluded.view_count`,
          // Une vidéo d'une chaîne suivie reste « channel » même si une recherche la retrouve.
          source: sql`case when ${youtubeVideosCache.source} = 'channel' then 'channel' else excluded.source end`,
          fetchedAt: sql`excluded.fetched_at`,
          expiresAt: sql`excluded.expires_at`,
        },
      });
  }
}

/** Récupère les détails de vidéos et les met en cache. Renvoie les lignes et les identifiants disparus. */
export async function cacheVideos(
  ids: string[],
  opts: { source: "channel" | "search"; fallbackLanguage: string },
  meter: QuotaMeter,
): Promise<{ rows: CacheRow[]; missing: string[] }> {
  if (!ids.length) return { rows: [], missing: [] };
  const region = youtubeEnv().YOUTUBE_REGION;
  const resources = await getVideos(ids, meter);
  const rows = resources.map((v) => toCacheRow(v, { region, fallbackLanguage: opts.fallbackLanguage, source: opts.source }));
  await upsertCacheRows(rows);
  const found = new Set(resources.map((v) => v.id));
  return { rows, missing: ids.filter((id) => !found.has(id)) };
}

/** Purge des métadonnées de plus de 30 jours (conditions de l'API YouTube). */
export async function purgeExpiredCache(now = new Date()): Promise<number> {
  const deleted = await getDb()
    .delete(youtubeVideosCache)
    .where(lt(youtubeVideosCache.expiresAt, now))
    .returning({ id: youtubeVideosCache.videoId });
  return deleted.length;
}

// ---------------------------------------------------------------------------
// Chaînes suivies
// ---------------------------------------------------------------------------

export interface ResolvedChannel {
  entry: string;
  channelId: string;
  title: string;
  handle: string | null;
  uploadsPlaylistId: string;
}

/** Résout une entrée de `channels.json` (handle, identifiant ou vidéo connue). */
export async function resolveChannelEntry(entry: ChannelEntry, meter: QuotaMeter): Promise<ResolvedChannel | null> {
  let channelId = entry.channelId;
  if (!channelId && entry.seedVideoId) {
    const [video] = await getVideos([entry.seedVideoId], meter);
    channelId = video?.snippet?.channelId;
    if (!channelId) return null;
  }
  const channel = await getChannel(channelId ? { id: channelId } : { forHandle: entry.handle! }, meter);
  if (!channel?.id) return null;
  return {
    entry: entryKey(entry),
    channelId: channel.id,
    title: channel.snippet?.title ?? entry.handle ?? channel.id,
    handle: entry.handle ?? channel.snippet?.customUrl ?? null,
    uploadsPlaylistId: channel.contentDetails?.relatedPlaylists?.uploads ?? uploadsPlaylistFor(channel.id),
  };
}

/** Recopie `channels.json` dans `youtube_channels` (seules les entrées nouvelles coûtent 1 à 2 unités). */
export async function syncChannels(meter: QuotaMeter): Promise<{ added: number; unresolved: string[] }> {
  const db = getDb();
  const known = await db.select({ channelId: youtubeChannels.channelId, entryKey: youtubeChannels.entryKey }).from(youtubeChannels);
  const knownKeys = new Set(known.flatMap((k) => [k.entryKey.toLowerCase(), k.channelId.toLowerCase()]));
  const unresolved: string[] = [];
  let added = 0;
  for (const entry of channelEntries()) {
    const key = entryKey(entry);
    if (knownKeys.has(key.toLowerCase())) continue;
    try {
      const ch = await resolveChannelEntry(entry, meter);
      if (!ch) {
        unresolved.push(key);
        continue;
      }
      const values = {
        entryKey: key,
        handle: ch.handle,
        title: ch.title,
        language: entry.language,
        uploadsPlaylistId: ch.uploadsPlaylistId,
        disciplines: entry.disciplines,
      };
      await db
        .insert(youtubeChannels)
        .values({ channelId: ch.channelId, ...values })
        .onConflictDoUpdate({ target: youtubeChannels.channelId, set: values });
      knownKeys.add(key.toLowerCase());
      added++;
    } catch (err) {
      if (err instanceof YoutubeApiError && err.isQuotaExceeded) throw err;
      unresolved.push(`${key} (${err instanceof Error ? err.message : String(err)})`);
    }
  }
  return { added, unresolved };
}

export interface RefreshReport {
  channels: number;
  refreshed: number;
  videos: number;
  unresolved: string[];
  errors: string[];
  quotaUnits: number;
}

/**
 * Rafraîchit les vidéos récentes de chaque chaîne suivie (au plus une fois par
 * 20 h, sauf `force`) : ~2 × `YOUTUBE_CHANNEL_PAGES` unités par chaîne.
 */
export async function refreshChannels(opts: { force?: boolean } = {}): Promise<RefreshReport> {
  const db = getDb();
  const meter = new QuotaMeter();
  const errors: string[] = [];
  let unresolved: string[] = [];
  try {
    unresolved = (await syncChannels(meter)).unresolved;
    const staleBefore = new Date(Date.now() - CHANNEL_FRESH_MS);
    const channels = await db
      .select()
      .from(youtubeChannels)
      .where(eq(youtubeChannels.enabled, true))
      .orderBy(asc(youtubeChannels.refreshedAt));
    let refreshed = 0;
    let videos = 0;
    for (const ch of channels) {
      if (!opts.force && ch.refreshedAt && ch.refreshedAt > staleBefore) continue;
      try {
        const ids = await listPlaylistVideoIds(ch.uploadsPlaylistId, youtubeEnv().YOUTUBE_CHANNEL_PAGES, meter);
        const { rows } = await cacheVideos(ids, { source: "channel", fallbackLanguage: ch.language }, meter);
        videos += rows.length;
        refreshed++;
        await db
          .update(youtubeChannels)
          .set({ refreshedAt: new Date(), videoCount: rows.length, error: null })
          .where(eq(youtubeChannels.channelId, ch.channelId));
      } catch (err) {
        if (err instanceof YoutubeApiError && err.isQuotaExceeded) throw err;
        const msg = err instanceof Error ? err.message : String(err);
        errors.push(`${ch.title} : ${msg}`);
        await db.update(youtubeChannels).set({ error: msg.slice(0, 500) }).where(eq(youtubeChannels.channelId, ch.channelId));
      }
    }
    return { channels: channels.length, refreshed, videos, unresolved, errors, quotaUnits: meter.units };
  } finally {
    await logYoutubeUsage("youtube.refresh", meter, { metadata: { unresolved, errors: errors.length } });
  }
}

// ---------------------------------------------------------------------------
// Candidats
// ---------------------------------------------------------------------------

export type CachedVideo = typeof youtubeVideosCache.$inferSelect;

/** Préfiltre SQL du cache : vidéos valides, intégrables, de durée exploitable, qui citent un des termes. */
export async function findCachedVideos(terms: string[], limit = 300): Promise<CachedVideo[]> {
  const patterns = ilikePatterns(terms);
  if (!patterns.length) return [];
  const arr = sql`array[${sql.join(
    patterns.map((p) => sql`${p}`),
    sql`, `,
  )}]::text[]`;
  return getDb()
    .select()
    .from(youtubeVideosCache)
    .where(
      and(
        gt(youtubeVideosCache.expiresAt, new Date()),
        eq(youtubeVideosCache.isEmbeddable, true),
        or(
          // Les Shorts sont lus en entier ; les autres vidéos doivent permettre un extrait.
          eq(youtubeVideosCache.isShort, true),
          and(gte(youtubeVideosCache.durationSec, VIDEO_DURATION.minSec), lt(youtubeVideosCache.durationSec, VIDEO_DURATION.maxSec + 1)),
        ),
        or(
          sql`${youtubeVideosCache.title} ilike any(${arr})`,
          sql`${youtubeVideosCache.description} ilike any(${arr})`,
          sql`array_to_string(${youtubeVideosCache.tags}, ' ') ilike any(${arr})`,
        ),
      ),
    )
    .orderBy(sql`${youtubeVideosCache.viewCount} desc nulls last`)
    .limit(limit);
}

export async function getCachedVideo(videoId: string): Promise<CachedVideo | undefined> {
  const [row] = await getDb().select().from(youtubeVideosCache).where(eq(youtubeVideosCache.videoId, videoId));
  return row;
}

/** Recherches déjà faites sur 24 h glissantes (garde-fou maison sous le quota du projet). */
export async function searchesLast24h(): Promise<number> {
  const [row] = await getDb()
    .select({ n: sql<number>`count(*)::int` })
    .from(aiUsage)
    .where(and(eq(aiUsage.task, "youtube.search"), gt(aiUsage.createdAt, new Date(Date.now() - 24 * 3600 * 1000))));
  return row?.n ?? 0;
}

async function searchedRecently(q: string): Promise<boolean> {
  const [row] = await getDb()
    .select({ id: aiUsage.id })
    .from(aiUsage)
    .where(
      and(
        eq(aiUsage.task, "youtube.search"),
        gt(aiUsage.createdAt, new Date(Date.now() - CACHE_TTL_MS)),
        sql`lower(${aiUsage.metadata}->>'q') = lower(${q})`,
      ),
    )
    .limit(1);
  return Boolean(row);
}

export type SearchOutcome =
  | { status: "done"; videos: number }
  | { status: "skipped"; reason: "daily-limit" | "already-searched" | "quota-exceeded" };

/** `search.list` en dernier recours ; les résultats rejoignent le cache (source « search »). */
export async function searchAndCache(q: string, language: string, ctx: UsageCtx): Promise<SearchOutcome> {
  const env = youtubeEnv();
  if (await searchedRecently(q)) return { status: "skipped", reason: "already-searched" };
  if ((await searchesLast24h()) >= env.YOUTUBE_SEARCH_DAILY_MAX) return { status: "skipped", reason: "daily-limit" };
  const meter = new QuotaMeter();
  try {
    const ids = await searchVideoIds(q, { language, region: env.YOUTUBE_REGION }, meter);
    const { rows } = await cacheVideos(ids, { source: "search", fallbackLanguage: language }, meter);
    return { status: "done", videos: rows.length };
  } catch (err) {
    if (err instanceof YoutubeApiError && err.isQuotaExceeded) return { status: "skipped", reason: "quota-exceeded" };
    throw err;
  } finally {
    // Journalisée même en cas d'échec : la recherche compte dans le plafond quotidien.
    if (meter.calls.search) await logYoutubeUsage("youtube.search", meter, { ...ctx, metadata: { ...ctx.metadata, q } });
  }
}

// ---------------------------------------------------------------------------
// Épisodes existants (vidéos supprimées, devenues privées ou non intégrables)
// ---------------------------------------------------------------------------

const youtubeEngine = inArray(episodes.engineType, ["youtube_short", "youtube_clip"]);

/**
 * Revérifie les vidéos des extraits prêts (1 unité par lot de 50) : rafraîchit
 * leur cache et retire du feed celles qui ne sont plus lisibles en intégration.
 */
export async function recheckEpisodeVideos(): Promise<{ checked: number; disabled: number; quotaUnits: number }> {
  const db = getDb();
  const rows = await db
    .selectDistinct({ videoId: episodes.youtubeVideoId })
    .from(episodes)
    .where(and(youtubeEngine, eq(episodes.status, "ready"), isNotNull(episodes.youtubeVideoId)));
  const ids = rows.flatMap((r) => (r.videoId ? [r.videoId] : []));
  const meter = new QuotaMeter();
  try {
    const { rows: fresh, missing } = await cacheVideos(ids, { source: "channel", fallbackLanguage: "fr" }, meter);
    const unplayable = [...missing, ...fresh.filter((r) => !r.isEmbeddable).map((r) => r.videoId)];
    // Métadonnées recopiées dans l'épisode (attribution) : rafraîchies avec le cache (≤ 30 jours).
    for (const r of fresh.filter((v) => v.isEmbeddable)) {
      await db
        .update(episodes)
        .set({
          metrics: sql`coalesce(${episodes.metrics}, '{}'::jsonb) || ${JSON.stringify({ channelTitle: r.channelTitle, videoTitle: r.title })}::jsonb`,
        })
        .where(and(youtubeEngine, eq(episodes.youtubeVideoId, r.videoId)));
    }
    if (unplayable.length) {
      await db
        .update(episodes)
        .set({ status: "failed", error: "Vidéo YouTube supprimée, privée ou non intégrable" })
        .where(and(youtubeEngine, inArray(episodes.youtubeVideoId, unplayable)));
    }
    return { checked: ids.length, disabled: unplayable.length, quotaUnits: meter.units };
  } finally {
    await logYoutubeUsage("youtube.recheck", meter);
  }
}

/** Marque une vidéo non intégrable après une erreur du lecteur (codes 100, 101, 150). */
export async function markVideoUnplayable(videoId: string): Promise<void> {
  await getDb().update(youtubeVideosCache).set({ isEmbeddable: false, playerBlockedAt: new Date() }).where(eq(youtubeVideosCache.videoId, videoId));
}
