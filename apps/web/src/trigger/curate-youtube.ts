/**
 * Moteur 1 — curation YouTube (phase 4), pour un concept :
 *   1. cache à jour : `refresh-youtube-channels`, une fois par jour pour toutes
 *      les tâches (clé d'idempotence quotidienne : les runs concurrents attendent
 *      le même rafraîchissement au lieu de le refaire) ;
 *   2. termes FR + EN du concept (LITE), préfiltre SQL du cache puis tri lexical ;
 *      `search.list` seulement si aucun candidat sérieux (plafond quotidien) ;
 *   3. tri des candidats (LITE), puis analyse vidéo agentique (QUALITY) des
 *      `YOUTUBE_MAX_ANALYSES` meilleurs jusqu'à un segment valide :
 *      `{ found, startSec, endSec, summaryTitle, relevanceScore, quiz }` ;
 *   4. épisode `youtube_clip` (ou `youtube_short`) prêt, un seul par concept.
 * Sans `YOUTUBE_API_KEY`, la tâche s'arrête sans erreur (moteur 1 désactivé).
 */
import { idempotencyKeys, logger, schedules, schemaTask } from "@trigger.dev/sdk";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { assertWithinBudget } from "@/lib/ai/budget";
import { getDb, schema } from "@/lib/db";
import { youtubeEnv } from "@/lib/env";
import { shuffleQuiz } from "@/lib/episodes/storyboard";
import {
  findCachedVideos,
  purgeExpiredCache,
  recheckEpisodeVideos,
  refreshChannels,
  searchAndCache,
  type CachedVideo,
  type SearchOutcome,
} from "@/lib/youtube/curator";
import { checkSegment, dailyRefreshKey, MIN_RELEVANCE, rankCandidates, STRONG_MATCH } from "@/lib/youtube/parse";
import { analyzeVideoSegment, conceptSearchTerms, pickCandidates, type ConceptForCuration } from "@/lib/youtube/segment";
import { abortIfPermanent, errorMessage } from "./errors";

const { episodes, concepts, chapters, courses } = schema;

const youtubeEpisode = sql`engine_type in ('youtube_short', 'youtube_clip')`;

/** Candidats montrés au tri LITE. */
const PICK_POOL = 12;

/** Rafraîchit les chaînes suivies (≤ 1 fois par 20 h, cf. `refreshChannels`). */
export const refreshYoutubeChannels = schemaTask({
  id: "refresh-youtube-channels",
  schema: z.object({ force: z.boolean().optional() }),
  queue: { name: "youtube-refresh", concurrencyLimit: 1 },
  maxDuration: 600,
  retry: { maxAttempts: 2 },
  run: async ({ force }) => {
    const report = await refreshChannels({ force });
    if (report.unresolved.length) logger.warn("Chaînes introuvables dans channels.json", { unresolved: report.unresolved });
    if (report.errors.length) logger.warn("Chaînes non rafraîchies", { errors: report.errors });
    logger.info("Cache YouTube rafraîchi", { ...report });
    return report;
  },
});

/** Déclenche (ou rejoint) le rafraîchissement du jour et l'attend. */
async function ensureFreshCache(): Promise<boolean> {
  const result = await refreshYoutubeChannels.triggerAndWait(
    {},
    { idempotencyKey: await idempotencyKeys.create(dailyRefreshKey(), { scope: "global" }), idempotencyKeyTTL: "24h" },
  );
  if (!result.ok) logger.warn("Rafraîchissement des chaînes en échec : cache existant utilisé", { error: errorMessage(result.error) });
  return result.ok;
}

interface Analysis {
  videoId: string;
  found: boolean;
  relevanceScore: number;
  startSec: number;
  endSec: number;
  accepted: boolean;
  reason?: string;
  latencyMs: number;
  costUsd: number;
  tokens: { input: number; output: number; thinking: number };
}

/**
 * Fin d'une curation sans nouvel extrait (aucun résultat, tâche désactivée ou en
 * échec). Un extrait passé en « pending » par `/regenerate` ne redevient prêt
 * que s'il l'était avant la relance : un extrait désactivé (vidéo supprimée ou
 * non intégrable) reste en échec au lieu de revenir dans le feed.
 */
async function releaseYoutubeEpisode(conceptId: string, previousStatus: "ready" | "failed" | undefined, error: string) {
  const becomesReady =
    previousStatus === "ready"
      ? sql`(${episodes.status} = 'ready' or (${episodes.status} = 'pending' and ${episodes.youtubeVideoId} is not null))`
      : sql`${episodes.status} = 'ready'`;
  await getDb()
    .update(episodes)
    .set({
      status: sql`case when ${becomesReady} then 'ready'::episode_status else 'failed'::episode_status end`,
      error: sql`case when ${becomesReady} then null else ${error} end`,
    })
    .where(and(eq(episodes.conceptId, conceptId), youtubeEpisode));
}

export const curateYoutube = schemaTask({
  id: "curate-youtube",
  schema: z.object({
    conceptId: z.uuid(),
    /** Relance la curation d'un concept qui a déjà un extrait. */
    force: z.boolean().optional(),
    /** Statut de l'extrait avant son passage en « pending » par `/regenerate`. */
    previousStatus: z.enum(["ready", "failed"]).optional(),
  }),
  queue: { name: "curate-youtube", concurrencyLimit: 3 },
  maxDuration: 600,
  // Chaque essai refait les analyses agentiques (0,04 à 0,07 $ chacune) : un seul nouvel essai.
  retry: { maxAttempts: 2 },
  run: async ({ conceptId, force, previousStatus }) => {
    if (!process.env.YOUTUBE_API_KEY) {
      logger.info("YOUTUBE_API_KEY absente : moteur 1 désactivé", { conceptId });
      if (force) await releaseYoutubeEpisode(conceptId, previousStatus, "Moteur YouTube désactivé (YOUTUBE_API_KEY absente)");
      return { conceptId, skipped: true as const, reason: "no-api-key" };
    }
    await abortIfPermanent(() => assertWithinBudget());
    const env = youtubeEnv();
    const db = getDb();
    const [row] = await db
      .select({ concept: concepts, chapter: chapters, course: courses })
      .from(concepts)
      .innerJoin(courses, eq(concepts.courseId, courses.id))
      .leftJoin(chapters, eq(concepts.chapterId, chapters.id))
      .where(eq(concepts.id, conceptId));
    if (!row) {
      logger.warn("Concept introuvable (supprimé ?)", { conceptId });
      if (force) await releaseYoutubeEpisode(conceptId, previousStatus, "Concept introuvable");
      return { conceptId, skipped: true as const, reason: "no-concept" };
    }
    const { concept, chapter, course } = row;

    const [existing] = await db
      .select({ id: episodes.id, status: episodes.status, youtubeVideoId: episodes.youtubeVideoId })
      .from(episodes)
      .where(and(eq(episodes.conceptId, conceptId), youtubeEpisode));
    if (existing?.status === "ready" && !force) {
      logger.info("Extrait YouTube déjà prêt", { episodeId: existing.id });
      return { conceptId, episodeId: existing.id, skipped: true as const, reason: "exists" };
    }

    const ctx = { courseId: course.id, chapterId: concept.chapterId ?? undefined, metadata: { conceptId } };
    const info: ConceptForCuration = {
      title: concept.title,
      summary: concept.summary,
      keywords: concept.keywords,
      chapterTitle: chapter?.title ?? concept.chapterTitle,
      discipline: course.discipline ?? "biologie",
    };

    // 1. Cache du jour.
    const cacheRefreshed = await ensureFreshCache();

    // 2. Candidats : cache d'abord, search.list en dernier recours.
    const terms = await conceptSearchTerms(info, ctx);
    const allTerms = [...terms.data.fr, ...terms.data.en, ...concept.keywords, concept.title];
    const rank = (pool: CachedVideo[]) => rankCandidates(pool, allTerms, concept.title, PICK_POOL);
    let ranked = rank(await findCachedVideos(allTerms));
    let search: SearchOutcome | null = null;
    const runSearch = async () => {
      search = await searchAndCache(terms.data.searchQuery, "fr", ctx);
      if (search.status === "done") ranked = rank(await findCachedVideos(allTerms));
      else logger.info("search.list non lancé", { reason: search.reason });
    };
    if (!ranked.some((r) => r.score >= STRONG_MATCH)) await runSearch();

    // 3. Tri LITE puis analyse agentique.
    let costUsd = terms.costUsd;
    let picked: string[] = [];
    if (ranked.length) {
      const pick = await pickCandidates(info, ranked, env.YOUTUBE_MAX_ANALYSES, ctx);
      costUsd += pick.costUsd;
      picked = pick.data.videoIds;
      if (!picked.length && !search) {
        // Le cache ne contenait que des candidats faibles : une recherche, puis un second tri.
        await runSearch();
        if ((search as SearchOutcome | null)?.status === "done" && ranked.length) {
          const again = await pickCandidates(info, ranked, env.YOUTUBE_MAX_ANALYSES, ctx);
          costUsd += again.costUsd;
          picked = again.data.videoIds;
        }
      }
    }

    const analyses: Analysis[] = [];
    let accepted: { video: CachedVideo; segment: Awaited<ReturnType<typeof analyzeVideoSegment>>["data"]; startSec: number; endSec: number; model: string } | null = null;
    for (const videoId of picked) {
      const video = ranked.find((r) => r.videoId === videoId);
      if (!video) continue;
      try {
        const res = await analyzeVideoSegment(videoId, info, { isShort: video.isShort }, ctx);
        costUsd += res.costUsd;
        const seg = res.data;
        const check = checkSegment(seg, video);
        const reason = !seg.found
          ? "concept absent (found=false)"
          : seg.relevanceScore < MIN_RELEVANCE
            ? `pertinence ${seg.relevanceScore} < ${MIN_RELEVANCE}`
            : !seg.quiz
              ? "quiz manquant"
              : !check.ok
                ? check.reason
                : undefined;
        analyses.push({
          videoId,
          found: seg.found,
          relevanceScore: seg.relevanceScore,
          startSec: seg.startSec,
          endSec: seg.endSec,
          accepted: !reason,
          reason,
          latencyMs: res.latencyMs,
          costUsd: res.costUsd,
          tokens: { input: res.tokens.inputTokens, output: res.tokens.outputTokens, thinking: res.tokens.thinkingTokens },
        });
        if (!reason && check.ok) {
          accepted = { video, segment: seg, startSec: check.startSec, endSec: check.endSec, model: res.model };
          break;
        }
      } catch (err) {
        // Vidéo refusée par Gemini (privée, trop longue…) : on passe à la suivante.
        logger.warn("Analyse vidéo impossible", { videoId, err: errorMessage(err) });
        analyses.push({
          videoId, found: false, relevanceScore: 0, startSec: 0, endSec: 0, accepted: false,
          reason: errorMessage(err).slice(0, 200), latencyMs: 0, costUsd: 0, tokens: { input: 0, output: 0, thinking: 0 },
        });
      }
    }

    const metrics = {
      terms: terms.data,
      cacheRefreshed,
      candidates: ranked.map((r) => ({ videoId: r.videoId, score: r.score, title: r.title, source: r.source })),
      picked,
      search: search as SearchOutcome | null,
      analyses,
      thinkingLevel: env.YOUTUBE_THINKING_LEVEL,
      costUsd,
    };

    if (!accepted) {
      logger.info("Aucun extrait YouTube retenu", { conceptId, candidates: ranked.length, picked: picked.length, search });
      // Relance sans meilleur résultat : l'ancien extrait reste en place s'il était prêt.
      if (existing) await releaseYoutubeEpisode(conceptId, previousStatus, "Aucun extrait YouTube pertinent");
      return { conceptId, found: false as const, costUsd, metrics };
    }

    const { video, segment } = accepted;
    const episodeValues = {
      engineType: video.isShort ? ("youtube_short" as const) : ("youtube_clip" as const),
      status: "ready" as const,
      error: null,
      title: (segment.summaryTitle || video.title).slice(0, 160),
      durationSec: accepted.endSec - accepted.startSec,
      youtubeVideoId: video.videoId,
      ytStartSec: accepted.startSec,
      ytEndSec: accepted.endSec,
      relevanceScore: segment.relevanceScore,
      quizJson: shuffleQuiz(segment.quiz!, `${conceptId}:${video.videoId}`),
      modelUsed: accepted.model,
      costUsd,
      metrics: {
        ...metrics,
        channelId: video.channelId,
        channelTitle: video.channelTitle,
        videoTitle: video.title,
        language: video.language,
        justification: segment.justification,
      },
    };
    const [episode] = await db
      .insert(episodes)
      .values({ conceptId, courseId: course.id, ...episodeValues })
      .onConflictDoUpdate({ target: episodes.conceptId, targetWhere: youtubeEpisode, set: episodeValues })
      .returning({ id: episodes.id });

    logger.info("Extrait YouTube retenu", {
      episodeId: episode.id,
      videoId: video.videoId,
      startSec: accepted.startSec,
      endSec: accepted.endSec,
      relevance: segment.relevanceScore,
      costUsd,
    });
    return { conceptId, found: true as const, episodeId: episode.id, videoId: video.videoId, costUsd, metrics };
  },
  onFailure: async ({ payload, error }) => {
    // Un extrait déjà prêt n'est pas perdu parce que sa relance a échoué.
    await releaseYoutubeEpisode(payload.conceptId, payload.previousStatus, errorMessage(error));
  },
});

/**
 * Entretien quotidien (04:00 UTC) : purge des métadonnées de plus de 30 jours,
 * rafraîchissement des chaînes, revérification des vidéos des extraits prêts.
 */
export const youtubeMaintenance = schedules.task({
  id: "youtube-maintenance",
  cron: "0 4 * * *",
  maxDuration: 900,
  run: async () => {
    if (!process.env.YOUTUBE_API_KEY) return { skipped: true as const, reason: "no-api-key" };
    const purged = await purgeExpiredCache();
    const refreshed = await ensureFreshCache();
    const recheck = await recheckEpisodeVideos();
    logger.info("Entretien YouTube", { purged, refreshed, ...recheck });
    return { purged, refreshed, ...recheck };
  },
});
