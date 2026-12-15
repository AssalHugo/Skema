"use client";
import { AnimatePresence, motion } from "framer-motion";
import Link from "next/link";
import { type RefObject, useCallback, useEffect, useRef, useState } from "react";
import { buttonClass } from "@/components/ui/button";
import { IconArrowDown, IconExternal, IconPlay, IconReplay, IconYoutube } from "@/components/ui/icons";
import type { ProgressUpdate, YoutubeFeedItem } from "@/lib/feed/types";
import {
  formatClock,
  loadYouTubeApi,
  segmentFraction,
  segmentWatchedPct,
  YT_STATE,
  youtubeWatchUrl,
  type YTPlayer,
} from "@/lib/player/youtube";
import { PlayerHeader } from "./PlayerHeader";
import { QuizOverlay } from "./QuizOverlay";

/** Délai après lequel on vérifie que la vidéo joue vraiment, avec le son (stratégie S.4). */
const SOUND_CHECK_MS = 1500;
const POLL_MS = 200;

/**
 * Extrait YouTube du moteur 1 (phase 4), dans une carte du feed :
 * - iframe `youtube-nocookie`, `playsinline: 1` (jamais de plein écran forcé),
 *   `rel: 0`, `start` / `end` du segment, sans contrôles ni bouton plein écran ;
 * - lecture seulement si la carte est active ET visible à ≥ 75 %
 *   (IntersectionObserver), pause dès qu'elle ne l'est plus : jamais deux sons
 *   en même temps (l'`<audio>` partagé est mis en pause à l'activation) ;
 * - stratégie de son de S.4 : `unMute()` + `playVideo()` après le swipe ; si la
 *   vidéo ne joue pas ou reste muette après 1,5 s, bouton « Activer le son » ;
 * - `onError` → carte retirée du feed (et extrait désactivé si l'erreur est définitive).
 */
export function YouTubeSegmentPlayer({
  item,
  index,
  count,
  active,
  started,
  audioRef,
  rate,
  onRateClick,
  onNext,
  reportProgress,
  exitHref,
  onUnavailable,
  registerGestureStart,
}: {
  item: YoutubeFeedItem;
  index: number;
  count: number;
  active: boolean;
  started: boolean;
  /** `<audio>` partagé des capsules générées : mis en pause quand l'extrait joue. */
  audioRef: RefObject<HTMLAudioElement | null>;
  rate: number;
  onRateClick: () => void;
  onNext: () => void;
  reportProgress: (update: ProgressUpdate) => void;
  exitHref: string;
  onUnavailable: (episodeId: string, code: number) => void;
  /** Lancement dans le geste « Lancer la session » quand cette carte est la première. */
  registerGestureStart: (episodeId: string, start: (() => void) | null) => void;
}) {
  const { clip } = item;
  const rootRef = useRef<HTMLDivElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const playerRef = useRef<YTPlayer | null>(null);
  const barRef = useRef<HTMLDivElement>(null);
  const [ready, setReady] = useState(false);
  const [state, setState] = useState<number>(YT_STATE.UNSTARTED);
  const [visible, setVisible] = useState(false);
  const [ended, setEnded] = useState(false);
  const [needsTap, setNeedsTap] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const endedRef = useRef(false);
  const maxSecRef = useRef(clip.startSec);
  const lastReportedPctRef = useRef(item.progress?.watchedPct ?? 0);
  const onUnavailableRef = useRef(onUnavailable);
  useEffect(() => {
    onUnavailableRef.current = onUnavailable;
  }, [onUnavailable]);

  const flushProgress = useCallback(() => {
    const pct = segmentWatchedPct(maxSecRef.current, clip.startSec, clip.endSec);
    if (pct > lastReportedPctRef.current && pct < 100) {
      lastReportedPctRef.current = pct;
      reportProgress({ episodeId: item.episodeId, watchedPct: pct });
    }
  }, [clip.endSec, clip.startSec, item.episodeId, reportProgress]);

  const finish = useCallback(() => {
    if (endedRef.current) return;
    endedRef.current = true;
    maxSecRef.current = clip.endSec;
    setEnded(true);
    if (barRef.current) barRef.current.style.transform = "scaleX(1)";
    if (lastReportedPctRef.current < 100) {
      lastReportedPctRef.current = 100;
      reportProgress({ episodeId: item.episodeId, watchedPct: 100 });
    }
  }, [clip.endSec, item.episodeId, reportProgress]);

  const finishRef = useRef(finish);
  useEffect(() => {
    finishRef.current = finish;
  }, [finish]);

  // Création du lecteur (carte montée = active ± 1 : préchargement de la suivante).
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let cancelled = false;
    let player: YTPlayer | null = null;
    const mount = document.createElement("div");
    host.appendChild(mount);
    loadYouTubeApi()
      .then((YT) => {
        if (cancelled) return;
        player = new YT.Player(mount, {
          host: "https://www.youtube-nocookie.com",
          videoId: clip.videoId,
          width: "100%",
          height: "100%",
          playerVars: {
            playsinline: 1,
            rel: 0,
            controls: 0,
            fs: 0,
            disablekb: 1,
            iv_load_policy: 3,
            start: clip.startSec,
            end: clip.endSec,
            hl: "fr",
            // Vidéos en anglais : sous-titres affichés, en français si disponibles.
            ...(clip.language === "fr" ? {} : { cc_load_policy: 1, cc_lang_pref: "fr" }),
            origin: window.location.origin,
          },
          events: {
            onReady: () => {
              if (cancelled) return;
              playerRef.current = player;
              setReady(true);
            },
            onStateChange: (e) => {
              if (cancelled) return;
              setState(e.data);
              if (e.data === YT_STATE.PLAYING) setNeedsTap(false);
              if (e.data === YT_STATE.ENDED) finishRef.current();
            },
            onError: (e) => {
              if (!cancelled) onUnavailableRef.current(item.episodeId, e.data);
            },
          },
        });
      })
      .catch(() => {
        if (!cancelled) onUnavailableRef.current(item.episodeId, -1);
      });
    return () => {
      cancelled = true;
      playerRef.current = null;
      setReady(false);
      try {
        player?.destroy();
      } catch {
        /* iframe déjà retirée */
      }
      mount.remove();
    };
  }, [clip.videoId, clip.startSec, clip.endSec, clip.language, item.episodeId]);

  // Visible à ≥ 75 % : seule condition (avec `active`) pour lancer la lecture.
  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const io = new IntersectionObserver(([entry]) => setVisible(entry.intersectionRatio >= 0.75), { threshold: [0, 0.75, 1] });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const startPlayback = useCallback(
    (fromStart: boolean) => {
      const p = playerRef.current;
      if (!p) return;
      audioRef.current?.pause();
      if (fromStart) {
        endedRef.current = false;
        setEnded(false);
        p.seekTo(clip.startSec, true);
      }
      p.unMute();
      p.setPlaybackRate(rate);
      p.playVideo();
    },
    [audioRef, clip.startSec, rate],
  );

  // Lancement dans le geste utilisateur (1re carte de la session).
  useEffect(() => {
    registerGestureStart(item.episodeId, () => startPlayback(true));
    return () => registerGestureStart(item.episodeId, null);
  }, [item.episodeId, registerGestureStart, startPlayback]);

  const shouldPlay = active && started && ready && visible;
  // `rate` est appliqué par l'effet suivant : il ne doit pas relancer l'extrait.
  const startRef = useRef(startPlayback);
  useEffect(() => {
    startRef.current = startPlayback;
  }, [startPlayback]);

  useEffect(() => {
    const p = playerRef.current;
    if (!shouldPlay || !p) return;
    startRef.current(endedRef.current || p.getCurrentTime() < clip.startSec || p.getCurrentTime() >= clip.endSec);
    const check = setTimeout(() => {
      const player = playerRef.current;
      if (!player) return;
      if (player.getPlayerState() !== YT_STATE.PLAYING || player.isMuted()) setNeedsTap(true);
    }, SOUND_CHECK_MS);
    return () => {
      clearTimeout(check);
      playerRef.current?.pauseVideo();
      setNeedsTap(false);
    };
  }, [shouldPlay, clip.startSec, clip.endSec]);

  // Carte quittée : progression envoyée, prochain passage depuis le début du segment.
  const flushRef = useRef(flushProgress);
  useEffect(() => {
    flushRef.current = flushProgress;
  }, [flushProgress]);
  useEffect(() => {
    if (!active) return;
    const bar = barRef.current;
    return () => {
      flushRef.current();
      endedRef.current = false;
      setEnded(false);
      setElapsed(0);
      if (bar) bar.style.transform = "scaleX(0)";
      playerRef.current?.seekTo(clip.startSec, true);
    };
  }, [active, clip.startSec]);

  useEffect(() => {
    if (ready) playerRef.current?.setPlaybackRate(rate);
  }, [ready, rate]);

  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === "hidden") flushProgress();
    };
    window.addEventListener("pagehide", flushProgress);
    document.addEventListener("visibilitychange", onHide);
    return () => {
      window.removeEventListener("pagehide", flushProgress);
      document.removeEventListener("visibilitychange", onHide);
    };
  }, [flushProgress]);

  // Suivi du segment pendant la lecture : barre, temps, arrêt strict à `endSec`.
  useEffect(() => {
    if (!active || state !== YT_STATE.PLAYING) return;
    const timer = setInterval(() => {
      const p = playerRef.current;
      if (!p) return;
      const t = p.getCurrentTime();
      maxSecRef.current = Math.max(maxSecRef.current, t);
      if (barRef.current) barRef.current.style.transform = `scaleX(${segmentFraction(t, clip.startSec, clip.endSec)})`;
      setElapsed(Math.max(0, Math.min(clip.endSec, t) - clip.startSec));
      if (t >= clip.endSec - 0.15) {
        p.pauseVideo();
        finish();
      }
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [active, state, clip.startSec, clip.endSec, finish]);

  function togglePlay() {
    const p = playerRef.current;
    if (!p || !active || ended) return;
    if (needsTap) {
      startPlayback(false);
      return;
    }
    if (state === YT_STATE.PLAYING) p.pauseVideo();
    else startPlayback(false);
  }

  const duration = clip.endSec - clip.startSec;
  const paused = started && active && ready && !ended && !needsTap && state === YT_STATE.PAUSED;

  return (
    <div
      ref={rootRef}
      className="player relative flex h-full w-full select-none flex-col overflow-hidden bg-[radial-gradient(120%_80%_at_50%_0%,#1A1D26_0%,#0D0F15_60%)] text-player-text"
      onClick={togglePlay}
    >
      <PlayerHeader
        courseTitle={item.courseTitle}
        chapterTitle={item.chapterTitle}
        index={index}
        count={count}
        rate={rate}
        onRateClick={onRateClick}
        exitHref={exitHref}
      />

      <div className="relative z-10 px-6 pt-4">
        <h2 className="text-balance font-display text-title">{item.title}</h2>
      </div>

      <div className="relative flex min-h-0 flex-1 items-center justify-center px-4 py-4">
        <div
          className={`relative overflow-hidden rounded-[var(--radius-fiche)] bg-black shadow-[0_24px_48px_-16px_rgb(0_0_0/0.6)] ring-1 ring-player-line ${
            clip.isShort ? "aspect-[9/16] h-full max-w-full" : "aspect-video w-full"
          }`}
        >
          <div ref={hostRef} className="absolute inset-0 [&_iframe]:absolute [&_iframe]:inset-0 [&_iframe]:size-full" />
          {!ready && (
            <div className="absolute inset-0 animate-pulse bg-white/5">
              <span className="sr-only">Chargement de la vidéo</span>
            </div>
          )}
        </div>
        <AnimatePresence>
          {paused && (
            <motion.div
              initial={{ opacity: 0, scale: 0.8 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 1.2 }}
              className="pointer-events-none absolute inset-0 grid place-items-center"
            >
              <span className="grid size-[72px] place-items-center rounded-full bg-black/55 text-player-text backdrop-blur">
                <IconPlay size={28} />
              </span>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <div className="relative z-10 flex flex-col gap-3 px-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
        <div className="flex items-center justify-between gap-3 px-2">
          <div className="flex min-w-0 items-center gap-2">
            <IconYoutube size={16} className="shrink-0 text-player-muted" />
            <p className="flex min-w-0 flex-col">
              <span className="text-eyebrow uppercase text-player-muted">Extrait vidéo</span>
              <span className="truncate text-small text-player-muted">{clip.channelTitle ?? "YouTube"}</span>
            </p>
          </div>
          <a
            href={youtubeWatchUrl(clip.videoId, clip.startSec)}
            target="_blank"
            rel="noopener noreferrer"
            onClick={(e) => e.stopPropagation()}
            className="inline-flex min-h-11 shrink-0 items-center gap-1.5 px-1 text-small text-player-muted underline underline-offset-4"
          >
            Voir sur YouTube
            <IconExternal size={16} />
            <span className="sr-only"> (nouvel onglet)</span>
          </a>
        </div>
        <div className="flex items-center gap-3 px-2">
          <div className="h-1 flex-1 overflow-hidden rounded-full bg-white/15" aria-hidden>
            <div ref={barRef} className="h-full origin-left rounded-full bg-player-highlight will-change-transform" style={{ transform: "scaleX(0)" }} />
          </div>
          <span className="shrink-0 font-mono text-mono tnum text-player-muted">
            {formatClock(elapsed)} / {formatClock(duration)}
          </span>
        </div>
      </div>

      {needsTap && active && !ended && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            startPlayback(false);
          }}
          className={buttonClass({
            variant: "highlight",
            size: "lg",
            tone: "player",
            className: "absolute! inset-x-8 bottom-1/4 z-20 mx-auto max-w-[320px]",
          })}
        >
          <IconPlay size={20} />
          Touche pour lancer la vidéo
        </button>
      )}

      {ended && active && clip.quiz && (
        <QuizOverlay
          quiz={clip.quiz}
          hasNext={index + 1 < count}
          onAnswer={(correct) => reportProgress({ episodeId: item.episodeId, quizCorrect: correct })}
          onReplay={() => startPlayback(true)}
          onNext={onNext}
          exitHref={exitHref}
          count={count}
        />
      )}
      {ended && active && !clip.quiz && (
        <div
          className="absolute inset-x-0 bottom-0 z-20 flex gap-2 rounded-t-[20px] border-t border-player-line bg-player-surface px-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] pt-5"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            onClick={() => startPlayback(true)}
            className={buttonClass({ variant: "secondary", size: "xl", tone: "player", className: "flex-1 px-3" })}
          >
            <IconReplay size={20} />
            Revoir
          </button>
          {index + 1 < count ? (
            <button type="button" onClick={onNext} className={buttonClass({ variant: "highlight", size: "xl", tone: "player", className: "flex-[2] px-3" })}>
              Capsule suivante
              <IconArrowDown size={20} />
            </button>
          ) : (
            <Link href={exitHref} className={buttonClass({ variant: "highlight", size: "xl", tone: "player", className: "flex-[2] px-3" })}>
              Terminer la session
            </Link>
          )}
        </div>
      )}
    </div>
  );
}
