/**
 * Client minimal de YouTube Data API v3 (clé API, lecture seule).
 * Compte les unités de quota consommées : 1 par appel `channels`, `playlistItems`
 * et `videos` (jusqu'à 50 identifiants), 100 par `search.list`.
 */
import "server-only";
import { youtubeEnv } from "@/lib/env";
import { chunk, type YoutubeVideoResource } from "./parse";

const BASE = "https://www.googleapis.com/youtube/v3";

export const QUOTA_COST = { channels: 1, playlistItems: 1, videos: 1, search: 100 } as const;
type Endpoint = keyof typeof QUOTA_COST;

export class YoutubeApiError extends Error {
  constructor(
    readonly status: number,
    readonly reason: string | undefined,
    message: string,
  ) {
    super(message);
    this.name = "YoutubeApiError";
  }
  /** Quota du jour épuisé : inutile de réessayer avant minuit (heure du Pacifique). */
  get isQuotaExceeded(): boolean {
    return this.status === 403 && (this.reason === "quotaExceeded" || this.reason === "dailyLimitExceeded");
  }
}

/** Compteur d'unités d'une opération (journalisé ensuite dans `ai_usage`). */
export class QuotaMeter {
  units = 0;
  calls: Partial<Record<Endpoint, number>> = {};
  add(endpoint: Endpoint) {
    this.units += QUOTA_COST[endpoint];
    this.calls[endpoint] = (this.calls[endpoint] ?? 0) + 1;
  }
}

async function get<T>(endpoint: Endpoint, params: Record<string, string | number | undefined>, meter: QuotaMeter): Promise<T> {
  const url = new URL(`${BASE}/${endpoint}`);
  for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== "") url.searchParams.set(k, String(v));
  url.searchParams.set("key", youtubeEnv().YOUTUBE_API_KEY);
  meter.add(endpoint);
  const res = await fetch(url, { headers: { accept: "application/json" }, signal: AbortSignal.timeout(20_000) });
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: { message?: string; errors?: { reason?: string }[] } } | null;
    const reason = body?.error?.errors?.[0]?.reason;
    throw new YoutubeApiError(res.status, reason, `YouTube ${endpoint} ${res.status}${reason ? ` (${reason})` : ""} : ${body?.error?.message ?? res.statusText}`);
  }
  return (await res.json()) as T;
}

export interface ChannelResource {
  id: string;
  snippet?: { title?: string; customUrl?: string; defaultLanguage?: string };
  contentDetails?: { relatedPlaylists?: { uploads?: string } };
}

export async function getChannel(
  by: { id: string } | { forHandle: string },
  meter: QuotaMeter,
): Promise<ChannelResource | null> {
  const res = await get<{ items?: ChannelResource[] }>(
    "channels",
    { part: "snippet,contentDetails", ...by, maxResults: 1 },
    meter,
  );
  return res.items?.[0] ?? null;
}

/** Identifiants des vidéos les plus récentes d'une playlist « uploads » (50 par page). */
export async function listPlaylistVideoIds(playlistId: string, maxPages: number, meter: QuotaMeter): Promise<string[]> {
  const ids: string[] = [];
  let pageToken: string | undefined;
  for (let page = 0; page < maxPages; page++) {
    const res = await get<{ items?: { contentDetails?: { videoId?: string } }[]; nextPageToken?: string }>(
      "playlistItems",
      { part: "contentDetails", playlistId, maxResults: 50, pageToken },
      meter,
    );
    for (const it of res.items ?? []) if (it.contentDetails?.videoId) ids.push(it.contentDetails.videoId);
    pageToken = res.nextPageToken;
    if (!pageToken) break;
  }
  return ids;
}

/** Détails des vidéos par lots de 50 (1 unité par lot). Les vidéos supprimées sont absentes. */
export async function getVideos(ids: string[], meter: QuotaMeter): Promise<YoutubeVideoResource[]> {
  const out: YoutubeVideoResource[] = [];
  for (const batch of chunk([...new Set(ids)], 50)) {
    const res = await get<{ items?: YoutubeVideoResource[] }>(
      "videos",
      { part: "snippet,contentDetails,status,statistics", id: batch.join(","), maxResults: 50 },
      meter,
    );
    out.push(...(res.items ?? []));
  }
  return out;
}

/** `search.list` (100 unités) : dernier recours, plafonné par `YOUTUBE_SEARCH_DAILY_MAX`. */
export async function searchVideoIds(
  q: string,
  opts: { language: string; region: string; maxResults?: number },
  meter: QuotaMeter,
): Promise<string[]> {
  const res = await get<{ items?: { id?: { videoId?: string } }[] }>(
    "search",
    {
      part: "id",
      type: "video",
      q,
      maxResults: opts.maxResults ?? 15,
      relevanceLanguage: opts.language,
      regionCode: opts.region,
      videoEmbeddable: "true",
      videoSyndicated: "true",
      safeSearch: "strict",
      // 4 à 20 min : assez long pour un extrait, borné pour le coût de l'analyse agentique.
      videoDuration: "medium",
    },
    meter,
  );
  return (res.items ?? []).flatMap((it) => (it.id?.videoId ? [it.id.videoId] : []));
}
