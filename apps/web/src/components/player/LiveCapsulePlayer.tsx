"use client";
import { AnimatePresence, motion } from "framer-motion";
import { type RefObject, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { buttonClass } from "@/components/ui/button";
import { IconPlay, IconRefresh, IconVolume } from "@/components/ui/icons";
import { resolveDiagramPalette } from "@/lib/diagrams/themes";
import type { GeneratedFeedItem, ProgressUpdate } from "@/lib/feed/types";
import {
  cameraFocusAt,
  cameraFrameAt,
  cameraPlans,
  cameraTransform,
  cameraViewBox,
  diagramKey,
  findGeneratedDiagram,
  hookVisible,
  indexAt,
  renderKey,
  sceneProgress,
  SEEK_STEP_MS,
  SmoothClock,
  watchedPct,
} from "@/lib/player/timeline";
import { DynamicCaptions } from "./DynamicCaptions";
import { PlayerHeader } from "./PlayerHeader";
import { ProgressScrubber } from "./ProgressScrubber";
import { QuizOverlay } from "./QuizOverlay";
import { SceneVisual } from "./SceneVisual";

/**
 * Lecteur Live Web Rendering d'une capsule générée : le `<audio>` partagé du
 * feed est l'horloge (boucle rAF sur `currentTime`), le storyboard est rendu
 * en DOM (schéma + caméra, sous-titres karaoké, quiz final). La barre de
 * progression se déplace au doigt (avancer / reculer, aperçu en direct) ; les
 * flèches gauche / droite sautent de 5 s sur ordinateur.
 */
export function LiveCapsulePlayer({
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
}: {
  item: GeneratedFeedItem;
  index: number;
  count: number;
  /** Carte visible : elle seule pilote l'audio partagé. */
  active: boolean;
  /** Session lancée (geste utilisateur reçu, audio déverrouillé sur iOS). */
  started: boolean;
  /** `<audio>` unique du feed (déverrouillé une fois sur iOS). */
  audioRef: RefObject<HTMLAudioElement | null>;
  rate: number;
  onRateClick: () => void;
  onNext: () => void;
  reportProgress: (update: ProgressUpdate) => void;
  exitHref: string;
}) {
  const sb = item.storyboard;
  const [timeMs, setTimeMs] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [ended, setEnded] = useState(false);
  const [audioError, setAudioError] = useState<"blocked" | "failed" | null>(null);
  const [scrubbing, setScrubbing] = useState(false);
  /** Lecture en cours au moment où le doigt s'est posé sur la barre (reprise au relâcher). */
  const resumeAfterScrubRef = useRef(false);
  const scrubbingRef = useRef(false);
  const maxTimeRef = useRef(0);
  const lastReportedPctRef = useRef(item.progress?.watchedPct ?? 0);
  /** Temps lissé de l'image courante (peinture directe, sans re-rendu). */
  const timeRef = useRef(0);
  const renderKeyRef = useRef("");
  const [clock] = useState(() => new SmoothClock());
  const cameraElRef = useRef<HTMLImageElement | SVGSVGElement | null>(null);
  const barRefs = useRef<(HTMLDivElement | null)[]>([]);

  const plans = useMemo(
    () => cameraPlans(sb.scenes, { generatedDiagrams: sb.generatedDiagrams, wordTimings: sb.wordTimings }),
    [sb.scenes, sb.generatedDiagrams, sb.wordTimings],
  );

  /** Peint la caméra du schéma et la barre de progression pour l'instant t. */
  const paint = useCallback(
    (t: number) => {
      const si = Math.max(0, indexAt(sb.scenes, t));
      const scene = sb.scenes[si];
      const plan = plans[si];
      const el = cameraElRef.current;
      if (el && plan && scene) {
        const frame = cameraFrameAt(scene, plan, t);
        const generated = findGeneratedDiagram(sb.generatedDiagrams, scene.generatedDiagramId);
        if (scene.visualType === "generated_diagram" && generated && el instanceof SVGSVGElement) {
          el.setAttribute("viewBox", cameraViewBox(frame, generated.layout));
        } else if (
          (scene.visualType === "diagram" || scene.visualType === "illustration") &&
          scene.diagramUrl &&
          el instanceof HTMLImageElement
        ) {
          el.style.transform = cameraTransform(frame, plan.oversample);
        }
      }
      barRefs.current.forEach((bar, i) => {
        if (!bar) return;
        const fill = i < si ? 1 : i > si ? 0 : sceneProgress(sb.scenes[i], t);
        bar.style.transform = `scaleX(${fill})`;
      });
    },
    [plans, sb.scenes, sb.generatedDiagrams],
  );

  /** Fixe le temps affiché hors lecture (pause, fin, relance). */
  const showTime = useCallback(
    (t: number) => {
      timeRef.current = t;
      renderKeyRef.current = renderKey(sb, t);
      setTimeMs(t);
    },
    [sb],
  );

  const cameraRef = useCallback(
    (el: HTMLImageElement | SVGSVGElement | null) => {
      if (!el) return;
      cameraElRef.current = el;
      paint(timeRef.current);
      return () => {
        if (cameraElRef.current === el) cameraElRef.current = null;
      };
    },
    [paint],
  );

  // Après chaque rendu (changement de scène, pause, carte inactive) : repeindre l'instant courant.
  useLayoutEffect(() => {
    paint(timeRef.current);
  });

  // Activation : la carte prend l'audio partagé, le quitte en partant.
  useEffect(() => {
    const audio = audioRef.current;
    if (!active || !started || !audio) return;
    let cancelled = false;
    const url = new URL(sb.audioUrl, window.location.href).href;
    if (audio.src !== url) {
      audio.src = url;
      audio.currentTime = 0;
      clock.reset(0);
    }
    audio.defaultPlaybackRate = rate;
    audio.playbackRate = rate;
    const flushProgress = () => {
      const pct = watchedPct(maxTimeRef.current, sb.totalDurationMs);
      if (pct > lastReportedPctRef.current && pct < 100) {
        lastReportedPctRef.current = pct;
        reportProgress({ episodeId: item.episodeId, watchedPct: pct });
      }
    };
    const onPlay = () => {
      if (cancelled) return;
      setPlaying(true);
      setEnded(false);
      setAudioError(null);
    };
    const onPause = () => {
      if (cancelled) return;
      setPlaying(false);
      // Pendant un glissement, l'image suit le doigt, pas l'audio.
      if (scrubbingRef.current) return;
      clock.reset(audio.currentTime * 1000);
      showTime(audio.currentTime * 1000);
    };
    const onEnded = () => {
      if (cancelled) return;
      setPlaying(false);
      setEnded(true);
      showTime(sb.totalDurationMs);
      maxTimeRef.current = sb.totalDurationMs;
      if (lastReportedPctRef.current < 100) {
        lastReportedPctRef.current = 100;
        reportProgress({ episodeId: item.episodeId, watchedPct: 100 });
      }
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") flushProgress();
    };
    audio.addEventListener("play", onPlay);
    audio.addEventListener("pause", onPause);
    audio.addEventListener("ended", onEnded);
    window.addEventListener("pagehide", flushProgress);
    document.addEventListener("visibilitychange", onVisibilityChange);
    // La 1re capsule a déjà démarré dans le geste « Lancer la session » : l'événement
    // `play` est passé avant l'abonnement, d'où la synchronisation à la résolution.
    audio.play().then(onPlay, (err: unknown) => {
      if (cancelled) return;
      if (err instanceof DOMException && err.name === "AbortError") return;
      setAudioError(err instanceof DOMException && err.name === "NotAllowedError" ? "blocked" : "failed");
    });
    if ("mediaSession" in navigator) {
      navigator.mediaSession.metadata = new MediaMetadata({ title: item.title, artist: item.courseTitle, album: "Skema" });
    }
    return () => {
      cancelled = true;
      audio.removeEventListener("play", onPlay);
      audio.removeEventListener("pause", onPause);
      audio.removeEventListener("ended", onEnded);
      window.removeEventListener("pagehide", flushProgress);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      scrubbingRef.current = false;
      audio.pause();
      setPlaying(false);
      setScrubbing(false);
      setAudioError(null);
      setEnded(false);
      clock.reset(0);
      showTime(0);
      flushProgress();
    };
    // `rate` est appliqué par l'effet suivant : il ne doit pas relancer la capsule.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, started, audioRef, sb, item.episodeId, item.title, item.courseTitle, reportProgress, clock, showTime]);

  useEffect(() => {
    const audio = audioRef.current;
    if (active && audio) {
      audio.defaultPlaybackRate = rate;
      audio.playbackRate = rate;
    }
  }, [active, audioRef, rate]);

  // Horloge : rAF sur currentTime lissé. Caméra et progression sont peintes à
  // chaque image ; React ne re-rend que quand le texte affiché change.
  useEffect(() => {
    const audio = audioRef.current;
    if (!active || !playing || !audio) return;
    clock.reset(audio.currentTime * 1000);
    let frame = 0;
    let prevT = audio.currentTime * 1000;
    const loop = (now: number) => {
      const t = Math.min(sb.totalDurationMs, clock.sample(audio.currentTime * 1000, now, audio.playbackRate));
      timeRef.current = t;
      // Seul le temps réellement écouté compte : un saut en avant ne vaut pas visionnage.
      if (t - prevT >= 0 && t - prevT < 1000) maxTimeRef.current = Math.max(maxTimeRef.current, t);
      prevT = t;
      paint(t);
      const key = renderKey(sb, t);
      if (key !== renderKeyRef.current) {
        renderKeyRef.current = key;
        setTimeMs(t);
      }
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [active, playing, audioRef, clock, paint, sb]);

  function handlePlayError(err: unknown) {
    if (err instanceof DOMException && err.name === "AbortError") return;
    setAudioError(err instanceof DOMException && err.name === "NotAllowedError" ? "blocked" : "failed");
  }

  function togglePlay() {
    const audio = audioRef.current;
    if (!audio || !active || ended) return;
    if (audio.paused) audio.play().catch(handlePlayError);
    else audio.pause();
  }

  /** Place la lecture à t (ms) : audio, horloge, image et sous-titres. */
  const seekTo = useCallback(
    (t: number) => {
      const audio = audioRef.current;
      if (!audio) return;
      const target = Math.min(Math.max(0, t), Math.max(0, sb.totalDurationMs - 50));
      audio.currentTime = target / 1000;
      clock.reset(target);
      showTime(target);
      paint(target);
    },
    [audioRef, clock, paint, sb.totalDurationMs, showTime],
  );

  function scrubStart(t: number) {
    const audio = audioRef.current;
    if (!audio || !active || ended) return;
    scrubbingRef.current = true;
    setScrubbing(true);
    resumeAfterScrubRef.current = !audio.paused;
    if (!audio.paused) audio.pause();
    showTime(t);
    paint(t);
  }

  function scrubMove(t: number) {
    if (!scrubbingRef.current) return;
    // Aperçu instantané : le rendu (schéma, caméra, sous-titres) est une fonction pure de t.
    timeRef.current = t;
    paint(t);
    const key = renderKey(sb, t);
    if (key !== renderKeyRef.current) {
      renderKeyRef.current = key;
      setTimeMs(t);
    }
  }

  function scrubEnd(t: number) {
    if (!scrubbingRef.current) return;
    scrubbingRef.current = false;
    setScrubbing(false);
    seekTo(t);
    const audio = audioRef.current;
    if (audio && resumeAfterScrubRef.current) audio.play().catch(handlePlayError);
  }

  // Flèches gauche / droite : ±5 s (la carte active seulement).
  useEffect(() => {
    if (!active || !started) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
      const target = e.target as HTMLElement | null;
      if (target?.closest("input, textarea, select")) return;
      const audio = audioRef.current;
      if (!audio || audio.ended) return;
      e.preventDefault();
      seekTo(audio.currentTime * 1000 + (e.key === "ArrowLeft" ? -SEEK_STEP_MS : SEEK_STEP_MS));
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active, started, audioRef, seekTo]);

  function replay() {
    const audio = audioRef.current;
    if (!audio) return;
    const shouldReload = audioError === "failed";
    setEnded(false);
    setAudioError(null);
    if (shouldReload) audio.load();
    audio.currentTime = 0;
    audio.defaultPlaybackRate = rate;
    audio.playbackRate = rate;
    clock.reset(0);
    showTime(0);
    audio.play().catch(handlePlayError);
  }

  const sceneIndex = Math.max(0, indexAt(sb.scenes, timeMs));
  const scene = sb.scenes[sceneIndex];
  const plan = plans[sceneIndex];
  const generatedDiagram = findGeneratedDiagram(sb.generatedDiagrams, scene.generatedDiagramId);
  const ambientBackground = generatedDiagram
    ? resolveDiagramPalette(generatedDiagram.spec).ambientRadial
    : "radial-gradient(120% 80% at 50% 0%, #1A1D26 0%, #0D0F15 60%)";
  const showHook = hookVisible(sb.hookEndMs, timeMs);
  const paused = started && active && !playing && !ended && !audioError && !scrubbing;

  return (
    <div
      className="player relative flex h-full w-full select-none flex-col overflow-hidden text-player-text transition-[background] duration-500"
      style={{ background: ambientBackground }}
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

      {/* Accroche (< 5 s) */}
      <div className="relative z-10 flex min-h-[4.5rem] items-center justify-center px-6 pt-3">
        <AnimatePresence>
          {showHook && (
            <motion.h2
              initial={{ opacity: 0, scale: 0.92 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ type: "spring", stiffness: 260, damping: 22 }}
              className="text-balance text-center font-display text-hook"
            >
              {sb.hookTitle}
            </motion.h2>
          )}
        </AnimatePresence>
      </div>

      {/* Visuel de la scène */}
      <div className="relative min-h-0 flex-1 px-4 py-3">
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.div
            // Scènes consécutives sur le même schéma : même élément, la caméra glisse sans fondu.
            key={diagramKey(scene) ? `diagram:${diagramKey(scene)}` : scene.id}
            initial={{ opacity: 0, scale: 0.96 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 1.03 }}
            transition={{ duration: 0.35, ease: "easeOut" }}
            className="absolute inset-x-4 inset-y-3"
          >
            <SceneVisual
              scene={scene}
              timeMs={timeMs}
              cameraRef={cameraRef}
              oversample={plan?.oversample ?? 1}
              generatedDiagram={generatedDiagram}
              frame={plan ? cameraFrameAt(scene, plan, timeMs) : undefined}
              focusNodeIds={cameraFocusAt(plan, timeMs)}
              instanceId={item.episodeId}
              hookTitle={showHook ? sb.hookTitle : undefined}
            />
          </motion.div>
        </AnimatePresence>
      </div>

      {/* Sous-titres et progression par scène */}
      <div className="relative z-10 flex flex-col gap-4 pb-[calc(1rem+env(safe-area-inset-bottom))]">
        <DynamicCaptions storyboard={sb} timeMs={timeMs} />
        <ProgressScrubber
          scenes={sb.scenes}
          totalMs={sb.totalDurationMs}
          sceneIndex={sceneIndex}
          timeMs={timeMs}
          scrubbing={scrubbing}
          expanded={scrubbing || paused}
          barRefs={barRefs}
          onScrubStart={scrubStart}
          onScrub={scrubMove}
          onScrubEnd={scrubEnd}
        />
      </div>

      <AnimatePresence>
        {paused && (
          <motion.div
            initial={{ opacity: 0, scale: 0.8 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 1.2 }}
            className="pointer-events-none absolute inset-0 z-10 grid place-items-center"
          >
            <span className="grid size-[72px] place-items-center rounded-full bg-black/55 text-player-text backdrop-blur">
              <IconPlay size={28} />
            </span>
          </motion.div>
        )}
      </AnimatePresence>

      {audioError && active && (
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            replay();
          }}
          className={buttonClass({
            variant: audioError === "blocked" ? "highlight" : "primary",
            size: "lg",
            tone: "player",
            className: "absolute! inset-x-8 bottom-1/3 z-20 mx-auto max-w-[320px]",
          })}
        >
          {audioError === "blocked" ? <IconVolume size={20} /> : <IconRefresh size={20} />}
          {audioError === "blocked" ? "Touche pour activer le son" : "Recharger le son"}
        </button>
      )}

      {ended && active && (
        <QuizOverlay
          quiz={sb.quiz}
          hasNext={index + 1 < count}
          onAnswer={(correct) => reportProgress({ episodeId: item.episodeId, quizCorrect: correct })}
          onReplay={replay}
          onNext={onNext}
          exitHref={exitHref}
          count={count}
        />
      )}
    </div>
  );
}
