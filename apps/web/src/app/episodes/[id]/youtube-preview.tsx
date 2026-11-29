"use client";
import type { EpisodeForUser } from "@/lib/episodes/queries";
import { formatClock, youtubeWatchUrl } from "@/lib/player/youtube";
import { Quiz } from "./quiz-card";

interface CurationMetrics {
  channelTitle?: string | null;
  videoTitle?: string;
  language?: string;
  justification?: string;
  thinkingLevel?: string;
  cacheRefreshed?: boolean;
  terms?: { fr: string[]; en: string[]; searchQuery: string };
  candidates?: { videoId: string; score: number; title: string; source: string }[];
  picked?: string[];
  search?: { status: string; reason?: string; videos?: number } | null;
  analyses?: {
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
  }[];
}

/**
 * Aperçu de contrôle d'un extrait YouTube (moteur 1, phase 4) : segment dans
 * une iframe simple (start/end), quiz, et trace de la curation (candidats,
 * recherche, analyses agentiques, coût).
 */
export function YoutubeEpisodePreview({
  episode,
  onRegenerate,
  message,
}: {
  episode: EpisodeForUser;
  onRegenerate: () => void;
  message: string | null;
}) {
  const m = (episode.metrics ?? {}) as CurationMetrics;
  const videoId = episode.youtubeVideoId ?? "";
  const start = episode.ytStartSec ?? 0;
  const end = episode.ytEndSec ?? start;
  const src = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoId)}?start=${start}&end=${end}&playsinline=1&rel=0&hl=fr`;
  const searchLabel = !m.search
    ? "non utilisé (cache suffisant)"
    : m.search.status === "done"
      ? `1 appel (${m.search.videos ?? 0} vidéos ajoutées au cache)`
      : `non lancé (${m.search.reason})`;

  return (
    <>
      <div className="flex flex-col gap-1">
        <p className="text-xs font-semibold uppercase tracking-widest text-red-400">
          Extrait YouTube {episode.engineType === "youtube_short" ? "(Short)" : ""}
        </p>
        <h1 className="text-2xl font-bold">{episode.title}</h1>
        <p className="text-sm text-muted">
          {m.channelTitle ?? "?"} · « {m.videoTitle ?? videoId} » · {formatClock(start)} → {formatClock(end)} ({end - start} s)
        </p>
      </div>
      <div className={`overflow-hidden rounded-lg bg-black ${episode.engineType === "youtube_short" ? "mx-auto aspect-[9/16] w-64" : "aspect-video w-full"}`}>
        <iframe
          src={src}
          title={episode.title}
          className="size-full"
          allow="autoplay; encrypted-media; picture-in-picture"
          referrerPolicy="strict-origin-when-cross-origin"
        />
      </div>
      <a href={youtubeWatchUrl(videoId, start)} target="_blank" rel="noopener noreferrer" className="self-start text-sm text-accent underline underline-offset-4">
        Ouvrir sur YouTube à {formatClock(start)} ↗
      </a>
      {m.justification && <p className="text-sm text-muted">{m.justification}</p>}
      {episode.quiz && <Quiz quiz={episode.quiz} highlight={false} />}

      <section className="flex flex-col gap-1 rounded-lg border border-white/10 p-4 text-sm">
        <p className="font-semibold">Curation (critères de fin de la phase 4)</p>
        <p>
          Pertinence : {episode.relevanceScore?.toFixed(2) ?? "?"} · réflexion {m.thinkingLevel ?? "?"} · {episode.modelUsed} ·{" "}
          {episode.costUsd?.toFixed(4) ?? "?"} $
        </p>
        <p>
          {m.search ? (m.search.status === "done" ? "⚠️" : "—") : "✅"} search.list : {searchLabel}
          {m.cacheRefreshed === false ? " · rafraîchissement du cache en échec" : ""}
        </p>
        {m.terms && (
          <p className="text-muted">
            Termes : {m.terms.fr.join(", ")} / {m.terms.en.join(", ")}
          </p>
        )}
        {m.analyses?.map((a) => (
          <p key={a.videoId} className={a.accepted ? "" : "text-muted"}>
            {a.accepted ? "✅" : "✕"} {a.videoId} : {a.found ? `${a.startSec} → ${a.endSec} s, pertinence ${a.relevanceScore}` : "absent"}
            {a.reason ? ` — ${a.reason}` : ""} · {(a.latencyMs / 1000).toFixed(0)} s · {a.costUsd.toFixed(3)} $ ·{" "}
            {a.tokens.input} tokens en entrée, {a.tokens.thinking} de réflexion
          </p>
        ))}
        {m.candidates && m.candidates.length > 0 && (
          <details className="text-muted">
            <summary className="cursor-pointer">{m.candidates.length} candidats (tri lexical)</summary>
            <ul className="mt-1 flex flex-col gap-0.5">
              {m.candidates.map((c) => (
                <li key={c.videoId}>
                  {m.picked?.includes(c.videoId) ? "▸ " : ""}
                  {c.score} · {c.title} <span className="text-white/40">({c.source})</span>
                </li>
              ))}
            </ul>
          </details>
        )}
        <p className="text-muted">À vérifier à l&apos;œil : l&apos;extrait est autonome (ni début ni fin coupés en pleine phrase).</p>
      </section>
      <button type="button" onClick={onRegenerate} className="self-start rounded-lg border border-white/20 px-3 py-2 text-sm font-semibold">
        Relancer la curation
      </button>
      {message && <p className="text-sm text-muted">{message}</p>}
    </>
  );
}
