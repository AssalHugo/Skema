/**
 * Moteur 1 (phase 4) — calculs purs, sans réseau ni base : durées ISO 8601,
 * détection des Shorts, conversion des ressources `videos.list` en lignes de
 * cache, tri lexical des candidats et validation des segments renvoyés par
 * Gemini. Testés dans `youtube.test.ts`.
 */
import { z } from "zod";
import channelsFile from "./channels.json";

/** Durée de vie du cache imposée par les conditions de l'API YouTube (30 jours). */
export const CACHE_TTL_MS = 30 * 24 * 3600 * 1000;

/** Bornes des vidéos analysées : assez longues pour un extrait, assez courtes pour le coût agentique (S.1). */
export const VIDEO_DURATION = { minSec: 45, maxSec: 30 * 60 } as const;

/** Bornes d'un extrait (clip) : autonome mais court. */
export const SEGMENT = { minSec: 25, maxSec: 180, targetMinSec: 45, targetMaxSec: 120 } as const;

/** Score de pertinence Gemini en dessous duquel l'extrait est refusé. */
export const MIN_RELEVANCE = 0.6;

// ---------------------------------------------------------------------------
// Chaînes suivies (`channels.json`)
// ---------------------------------------------------------------------------

export const ChannelEntry = z
  .object({
    handle: z.string().regex(/^@[\w.-]{3,30}$/).optional(),
    channelId: z.string().regex(/^UC[\w-]{22}$/).optional(),
    seedVideoId: z.string().regex(/^[\w-]{11}$/).optional(),
    language: z.enum(["fr", "en"]),
    disciplines: z.array(z.string().min(1)).min(1),
    note: z.string().optional(),
  })
  .refine((c) => c.handle || c.channelId || c.seedVideoId, "handle, channelId ou seedVideoId requis");
export type ChannelEntry = z.infer<typeof ChannelEntry>;

export function channelEntries(): ChannelEntry[] {
  return z.object({ channels: z.array(ChannelEntry) }).parse(channelsFile).channels;
}

/** Clé lisible d'une entrée (journaux, correspondance avec la table). */
export function entryKey(c: ChannelEntry): string {
  return c.channelId ?? c.handle ?? `video:${c.seedVideoId}`;
}

/** Playlist « uploads » d'une chaîne : UC… → UU… (convention stable de l'API). */
export function uploadsPlaylistFor(channelId: string): string {
  return channelId.startsWith("UC") ? `UU${channelId.slice(2)}` : channelId;
}

// ---------------------------------------------------------------------------
// Ressources de l'API
// ---------------------------------------------------------------------------

/** ISO 8601 (`PT1H2M3S`, `P1DT2H`) → secondes ; 0 si illisible (direct, premières). */
export function parseIsoDuration(iso: string | undefined | null): number {
  const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+(?:\.\d+)?)S)?)?$/.exec(iso ?? "");
  if (!m) return 0;
  const [, d, h, min, s] = m;
  return Math.round(Number(d ?? 0) * 86400 + Number(h ?? 0) * 3600 + Number(min ?? 0) * 60 + Number(s ?? 0));
}

/**
 * Short probable : ≤ 60 s, ou ≤ 180 s (limite des Shorts depuis 2024) avec
 * « #shorts » dans le titre, la description ou les tags. L'API ne l'expose pas.
 */
export function isLikelyShort(durationSec: number, text: { title?: string; description?: string; tags?: string[] }): boolean {
  if (durationSec <= 0) return false;
  if (durationSec <= 60) return true;
  if (durationSec > 180) return false;
  const hay = [text.title, text.description, ...(text.tags ?? [])].join(" ");
  return /#shorts?\b/i.test(hay);
}

/** Sous-ensemble de `videos.list` (part=snippet,contentDetails,status,statistics). */
export interface YoutubeVideoResource {
  id: string;
  snippet?: {
    channelId?: string;
    channelTitle?: string;
    title?: string;
    description?: string;
    tags?: string[];
    publishedAt?: string;
    defaultAudioLanguage?: string;
    defaultLanguage?: string;
    liveBroadcastContent?: string;
  };
  contentDetails?: {
    duration?: string;
    regionRestriction?: { allowed?: string[]; blocked?: string[] };
  };
  status?: { embeddable?: boolean; privacyStatus?: string; uploadStatus?: string; madeForKids?: boolean };
  statistics?: { viewCount?: string };
}

/** Lecture intégrée possible dans la région : publique, intégrable, terminée, non bloquée. */
export function isPlayableEmbed(v: YoutubeVideoResource, region: string): boolean {
  if (v.status?.embeddable !== true) return false;
  if (v.status.privacyStatus !== "public") return false;
  if (v.status.uploadStatus && v.status.uploadStatus !== "processed") return false;
  if (v.snippet?.liveBroadcastContent && v.snippet.liveBroadcastContent !== "none") return false;
  const r = v.contentDetails?.regionRestriction;
  if (r?.blocked?.includes(region)) return false;
  if (r?.allowed && !r.allowed.includes(region)) return false;
  return true;
}

/** Langue de la vidéo : audio déclaré, sinon langue de la chaîne. */
export function videoLanguage(v: YoutubeVideoResource, fallback: string): string {
  const lang = (v.snippet?.defaultAudioLanguage ?? v.snippet?.defaultLanguage ?? "").slice(0, 2).toLowerCase();
  return lang === "fr" || lang === "en" ? lang : fallback;
}

export interface CacheRow {
  videoId: string;
  channelId: string;
  channelTitle: string | null;
  title: string;
  description: string | null;
  tags: string[];
  publishedAt: Date | null;
  language: string;
  durationSec: number;
  isShort: boolean;
  isEmbeddable: boolean;
  viewCount: number;
  source: "channel" | "search";
  fetchedAt: Date;
  expiresAt: Date;
}

export function toCacheRow(
  v: YoutubeVideoResource,
  opts: { region: string; fallbackLanguage: string; source: "channel" | "search"; now?: Date },
): CacheRow {
  const now = opts.now ?? new Date();
  const durationSec = parseIsoDuration(v.contentDetails?.duration);
  const title = v.snippet?.title ?? "";
  const description = v.snippet?.description ?? "";
  const tags = (v.snippet?.tags ?? []).slice(0, 30).map((t) => t.slice(0, 60));
  const published = v.snippet?.publishedAt ? new Date(v.snippet.publishedAt) : null;
  return {
    videoId: v.id,
    channelId: v.snippet?.channelId ?? "",
    channelTitle: v.snippet?.channelTitle ?? null,
    title: title.slice(0, 300),
    description: description ? description.slice(0, 1000) : null,
    tags,
    publishedAt: published && !Number.isNaN(published.getTime()) ? published : null,
    language: videoLanguage(v, opts.fallbackLanguage),
    durationSec,
    isShort: isLikelyShort(durationSec, { title, description, tags }),
    isEmbeddable: isPlayableEmbed(v, opts.region),
    viewCount: Number(v.statistics?.viewCount ?? 0) || 0,
    source: opts.source,
    fetchedAt: now,
    expiresAt: new Date(now.getTime() + CACHE_TTL_MS),
  };
}

export function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

// ---------------------------------------------------------------------------
// Tri lexical des candidats (avant le tri LITE puis l'analyse agentique)
// ---------------------------------------------------------------------------

const STOPWORDS = new Set(
  (
    "le la les un une des du de d l et ou en au aux a à dans par pour sur avec sans ce ces cette son sa ses leur leurs " +
    "est sont qui que quoi dont il elle on se ne pas plus comment pourquoi quel quelle " +
    "the a an of and or in on at to for with by from is are what how why into its"
  ).split(" "),
);

/** Minuscules, sans accents ni ponctuation. */
export function normalizeText(s: string): string {
  return s
    .normalize("NFD")
    .replace(/\p{M}+/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

export function contentTokens(s: string): string[] {
  return normalizeText(s)
    .split(" ")
    .filter((t) => t.length > 1 && !STOPWORDS.has(t));
}

export interface CandidateText {
  title: string;
  description: string | null;
  tags: string[];
  language: string;
}

/**
 * Score lexical d'une vidéo pour un ensemble de termes (FR et EN) :
 * expression entière dans le titre ×3, les tags ×2, la description ×1, plus la
 * part des mots du titre du concept retrouvés dans le titre de la vidéo.
 */
export function lexicalScore(video: CandidateText, terms: string[], conceptTitle: string, preferredLanguage = "fr"): number {
  const title = ` ${normalizeText(video.title)} `;
  const tags = ` ${normalizeText(video.tags.join(" | "))} `;
  const desc = ` ${normalizeText(video.description ?? "")} `;
  let score = 0;
  const seen = new Set<string>();
  for (const raw of terms) {
    const term = normalizeText(raw);
    if (!term || seen.has(term) || STOPWORDS.has(term)) continue;
    seen.add(term);
    const needle = ` ${term} `;
    if (title.includes(needle)) score += 3;
    else if (tags.includes(needle)) score += 2;
    else if (desc.includes(needle)) score += 1;
  }
  const words = [...new Set(contentTokens(conceptTitle))];
  if (words.length) score += (2 * words.filter((w) => title.includes(` ${w} `)).length) / words.length;
  if (score > 0 && video.language === preferredLanguage) score += 0.5;
  return Math.round(score * 100) / 100;
}

/** Au moins une expression trouvée dans le titre ou les tags : candidat sérieux. */
export const STRONG_MATCH = 3;

export function rankCandidates<T extends CandidateText & { videoId: string }>(
  videos: T[],
  terms: string[],
  conceptTitle: string,
  limit: number,
): (T & { score: number })[] {
  return videos
    .map((v) => ({ ...v, score: lexicalScore(v, terms, conceptTitle) }))
    .filter((v) => v.score > 0)
    .sort((a, b) => b.score - a.score || a.videoId.localeCompare(b.videoId))
    .slice(0, limit);
}

/** Motifs ILIKE pour le préfiltre SQL (mots de 4 lettres et plus, expressions entières). */
export function ilikePatterns(terms: string[]): string[] {
  const out = new Set<string>();
  for (const t of terms) {
    const clean = t.trim().replace(/[%_\\]/g, "");
    if (clean.length >= 3) out.add(`%${clean}%`);
  }
  return [...out].slice(0, 40);
}

// ---------------------------------------------------------------------------
// Segments renvoyés par l'analyse vidéo agentique
// ---------------------------------------------------------------------------

export type SegmentCheck =
  | { ok: true; startSec: number; endSec: number }
  | { ok: false; reason: string };

/**
 * Contrôle (et resserre) le segment : dans la vidéo, 25 à 180 s. Un Short est
 * lu en entier. On ne fait pas confiance aux bornes du modèle.
 */
export function checkSegment(seg: { startSec: number; endSec: number }, video: { durationSec: number; isShort: boolean }): SegmentCheck {
  if (video.isShort) return { ok: true, startSec: 0, endSec: video.durationSec };
  const start = Math.max(0, Math.floor(seg.startSec));
  const end = Math.min(video.durationSec || Infinity, Math.ceil(seg.endSec));
  if (!Number.isFinite(start) || !Number.isFinite(end)) return { ok: false, reason: "bornes invalides" };
  if (end <= start) return { ok: false, reason: `fin (${seg.endSec}) avant le début (${seg.startSec})` };
  if (video.durationSec && start >= video.durationSec) return { ok: false, reason: "début après la fin de la vidéo" };
  const len = end - start;
  if (len < SEGMENT.minSec) return { ok: false, reason: `extrait trop court (${len} s)` };
  if (len > SEGMENT.maxSec) return { ok: true, startSec: start, endSec: start + SEGMENT.maxSec };
  return { ok: true, startSec: start, endSec: end };
}

/** Clé d'idempotence quotidienne du rafraîchissement des chaînes (UTC). */
export function dailyRefreshKey(now = new Date()): string {
  return `youtube-refresh-${now.toISOString().slice(0, 10)}`;
}
