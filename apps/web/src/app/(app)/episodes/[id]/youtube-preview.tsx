"use client";
import { buttonClass, Button } from "@/components/ui/button";
import { DevDetails, DevRow } from "@/components/ui/dev-details";
import { IconCheck, IconExternal, IconRefresh, IconYoutube } from "@/components/ui/icons";
import type { EpisodeForUser } from "@/lib/episodes/queries";
import { formatClock, youtubeWatchUrl } from "@/lib/player/youtube";
import { fr, NBSP } from "@/lib/ui/fr";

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

const metricsOf = (episode: EpisodeForUser) => (episode.metrics ?? {}) as CurationMetrics;

/** Plage de l'extrait en secondes (`end` retombe sur `start` si absent). */
export function youtubeRange(episode: EpisodeForUser) {
  const start = episode.ytStartSec ?? 0;
  const end = episode.ytEndSec ?? start;
  return { start, end };
}

const usd = (n: number | null | undefined, digits = 4) =>
  n == null
    ? "?"
    : `${new Intl.NumberFormat("fr-FR", { minimumFractionDigits: digits, maximumFractionDigits: digits }).format(n)}${NBSP}$`;

/**
 * Extrait YouTube (moteur 1, DESIGN.md §8.6), vue utilisatrice : segment dans une iframe
 * simple (start/end), cadre 9:16 pour un Short et 16:9 sinon, puis la vidéo d'origine.
 */
export function YoutubeFrame({ episode }: { episode: EpisodeForUser }) {
  const m = metricsOf(episode);
  const videoId = episode.youtubeVideoId ?? "";
  const { start, end } = youtubeRange(episode);
  const isShort = episode.engineType === "youtube_short";
  const src = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(videoId)}?start=${start}&end=${end}&playsinline=1&rel=0&hl=fr`;

  return (
    <div className="flex flex-col gap-3">
      <div
        className={`player overflow-hidden rounded-[var(--radius-frame)] bg-player-bg ${
          isShort ? "mx-auto aspect-[9/16] w-full max-w-[280px]" : "aspect-video w-full"
        }`}
      >
        <iframe
          src={src}
          title={episode.title}
          className="size-full"
          allow="autoplay; encrypted-media; picture-in-picture"
          referrerPolicy="strict-origin-when-cross-origin"
        />
      </div>

      <div className="flex flex-col gap-1">
        <p className="font-bold text-fg">{fr(m.videoTitle ?? episode.title)}</p>
        {m.channelTitle && (
          <p className="flex items-center gap-1.5 text-small text-fg-muted">
            <IconYoutube size={16} className="shrink-0" />
            <span className="min-w-0">
              {m.channelTitle} · YouTube
            </span>
          </p>
        )}
        <p className="font-mono text-mono text-fg-muted tnum">
          de {formatClock(start)} à {formatClock(end)}
        </p>
      </div>

      <a
        href={youtubeWatchUrl(videoId, start)}
        target="_blank"
        rel="noopener noreferrer"
        className={buttonClass({ variant: "ghost", size: "md", className: "-ml-2 self-start" })}
      >
        <IconExternal size={20} className="shrink-0" />
        Ouvrir sur YouTube à {formatClock(start)}
        <span className="sr-only"> (nouvel onglet)</span>
      </a>
    </div>
  );
}

/**
 * Trace de la curation (candidats, recherche, analyses agentiques, coût) et relance :
 * monté uniquement si le serveur a déterminé `isDev`.
 */
export function YoutubeDevDetails({
  episode,
  onRegenerate,
  busy,
}: {
  episode: EpisodeForUser;
  onRegenerate: () => void;
  busy: boolean;
}) {
  const m = metricsOf(episode);
  const { start, end } = youtubeRange(episode);
  const searchLabel = !m.search
    ? "non utilisé (cache suffisant)"
    : m.search.status === "done"
      ? `1 appel (${m.search.videos ?? 0} vidéos ajoutées au cache)`
      : `non lancé (${m.search.reason})`;

  return (
    <DevDetails>
      <p className="font-semibold text-fg">Curation (phase 4)</p>
      <DevRow label="Vidéo">{episode.youtubeVideoId ?? "?"}</DevRow>
      <DevRow label="Moteur">{episode.engineType}</DevRow>
      <DevRow label="Segment">
        {start} → {end}
        {NBSP}s ({end - start}
        {NBSP}s)
      </DevRow>
      <DevRow label="Pertinence">{episode.relevanceScore?.toFixed(2) ?? "?"}</DevRow>
      <DevRow label="Réflexion">{m.thinkingLevel ?? "?"}</DevRow>
      <DevRow label="Modèle">{episode.modelUsed ?? "?"}</DevRow>
      <DevRow label="Coût">{usd(episode.costUsd)}</DevRow>
      {m.language && <DevRow label="Langue">{m.language}</DevRow>}
      <DevRow label="search.list" status={m.search ? (m.search.status === "done" ? "warn" : undefined) : "ok"}>
        {searchLabel}
      </DevRow>
      {m.cacheRefreshed === false && (
        <DevRow label="Cache" status="danger">
          rafraîchissement en échec
        </DevRow>
      )}
      {m.terms && (
        <DevRow label="Termes">
          {m.terms.fr.join(", ")} / {m.terms.en.join(", ")}
        </DevRow>
      )}
      {m.justification && <p className="whitespace-pre-wrap text-fg-muted">{m.justification}</p>}

      {m.analyses && m.analyses.length > 0 && (
        <>
          <p className="mt-2 font-semibold text-fg">Analyses</p>
          {m.analyses.map((a) => (
            <DevRow key={a.videoId} label={a.videoId} status={a.accepted ? "ok" : "danger"}>
              {a.found ? `${a.startSec} → ${a.endSec}${NBSP}s, pertinence ${a.relevanceScore}` : "absent"}
              {a.reason ? ` · ${a.reason}` : ""} · {(a.latencyMs / 1000).toFixed(0)}
              {NBSP}s · {usd(a.costUsd, 3)} · {a.tokens.input} tokens en entrée, {a.tokens.thinking} de réflexion
            </DevRow>
          ))}
        </>
      )}

      {m.candidates && m.candidates.length > 0 && (
        <details className="mt-2">
          <summary className="flex min-h-11 cursor-pointer items-center font-semibold text-fg">
            {m.candidates.length} candidats (tri lexical)
          </summary>
          <ul className="flex flex-col gap-1">
            {m.candidates.map((c) => {
              const picked = m.picked?.includes(c.videoId);
              return (
                <li key={c.videoId} className="flex items-baseline gap-1.5">
                  {picked ? (
                    <>
                      <IconCheck size={14} className="shrink-0 self-center text-success" />
                      <span className="sr-only">Retenu{NBSP}: </span>
                    </>
                  ) : (
                    <span aria-hidden className="w-3.5 shrink-0" />
                  )}
                  <span className="min-w-0">
                    <span className="tnum">{c.score}</span> · {c.title} <span className="text-fg-muted">({c.source})</span>
                  </span>
                </li>
              );
            })}
          </ul>
        </details>
      )}

      <p className="mt-2 text-fg-muted">
        À vérifier à l&apos;œil{NBSP}: l&apos;extrait est autonome (ni début ni fin coupés en pleine phrase).
      </p>
      <Button
        type="button"
        variant="secondary"
        size="sm"
        onClick={onRegenerate}
        loading={busy}
        loadingLabel="Relance…"
        icon={<IconRefresh size={16} />}
        className="mt-2 self-start font-sans"
      >
        Relancer la curation
      </Button>
    </DevDetails>
  );
}
