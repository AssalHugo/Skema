"use client";
import { motion } from "framer-motion";
import Link from "next/link";
import { type ReactNode, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { buttonClass } from "@/components/ui/button";
import { Highlight } from "@/components/ui/highlight";
import { IconClose, IconPlay, IconSwipeUp, IconTap, IconVolume, Spinner } from "@/components/ui/icons";
import { feedItemDurationMs, type FeedItem, type ProgressUpdate } from "@/lib/feed/types";
import { mountedWindow, nextRate } from "@/lib/player/timeline";
import { silentWavDataUri } from "@/lib/player/youtube";
import { minutes as approxMinutes, NBSP, nf, plural } from "@/lib/ui/fr";
import { LiveCapsulePlayer } from "./LiveCapsulePlayer";
import { YouTubeSegmentPlayer } from "./YouTubeSegmentPlayer";

const RATE_KEY = "skema.playbackRate";

function readRate(): number {
  try {
    const r = Number(window.localStorage.getItem(RATE_KEY));
    return r === 1.25 || r === 1.5 ? r : 1;
  } catch {
    return 1;
  }
}

/** Envoi de la progression, robuste à la fermeture de l'onglet (`keepalive`). */
export function postProgress(update: ProgressUpdate) {
  fetch("/api/progress", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(update),
    keepalive: true,
  }).catch(() => {
    /* hors ligne : la progression de cette capsule est perdue, sans gêner la lecture */
  });
}

/** Extrait YouTube illisible (supprimé, intégration refusée…) : désactivé côté serveur. */
export function postUnavailable(episodeId: string, code: number) {
  fetch(`/api/episodes/${episodeId}/unavailable`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ code }),
    keepalive: true,
  }).catch(() => {});
}

/**
 * Feed vertical plein écran (`100dvh`, scroll-snap), virtualisé sur 3 cartes.
 * Un seul `<audio>` pour toute la session : déverrouillé par le tap sur
 * « Lancer la session », il est ensuite réutilisé à chaque swipe (iOS).
 * Les extraits YouTube (phase 4) ont leur propre iframe ; une carte dont la
 * vidéo ne se lit pas est retirée du feed.
 */
export function VerticalFeed({
  items: allItems,
  title,
  exitHref = "/",
  reportProgress = postProgress,
  reportUnavailable = postUnavailable,
}: {
  items: FeedItem[];
  title: string;
  exitHref?: string;
  reportProgress?: (update: ProgressUpdate) => void;
  reportUnavailable?: (episodeId: string, code: number) => void;
}) {
  const [hidden, setHidden] = useState<ReadonlySet<string>>(() => new Set());
  const items = useMemo(() => allItems.filter((it) => !hidden.has(it.episodeId)), [allItems, hidden]);
  const gestureStarts = useRef(new Map<string, () => void>());
  /** Cartes retirées au-dessus de la carte active : décalage du scroll à compenser. */
  const pendingShiftRef = useRef(0);
  const scrollerRef = useRef<HTMLDivElement>(null);
  const audioRef = useRef<HTMLAudioElement>(null);
  const [active, setActive] = useState(0);
  const [started, setStarted] = useState(false);
  const [starting, setStarting] = useState(false);
  const [rate, setRate] = useState(1);

  useEffect(() => {
    // Préférence locale lue après l'hydratation (localStorage indisponible au rendu serveur).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setRate(readRate());
  }, []);

  const cycleRate = useCallback(() => {
    setRate((r) => {
      const n = nextRate(r);
      try {
        window.localStorage.setItem(RATE_KEY, String(n));
      } catch {
        /* navigation privée : préférence non mémorisée */
      }
      return n;
    });
  }, []);

  const scrollToIndex = useCallback((i: number) => {
    const el = scrollerRef.current;
    if (!el) return;
    el.scrollTo({ top: i * el.clientHeight, behavior: "smooth" });
  }, []);

  const registerGestureStart = useCallback((episodeId: string, start: (() => void) | null) => {
    if (start) gestureStarts.current.set(episodeId, start);
    else gestureStarts.current.delete(episodeId);
  }, []);

  const hideItem = useCallback(
    (episodeId: string, code: number) => {
      const i = items.findIndex((it) => it.episodeId === episodeId);
      if (i < 0) return;
      reportUnavailable(episodeId, code);
      if (i < active) {
        pendingShiftRef.current += 1;
        setActive((a) => Math.max(0, a - 1));
      } else if (i === active && i === items.length - 1) {
        setActive((a) => Math.max(0, a - 1));
      }
      setHidden((h) => new Set(h).add(episodeId));
    },
    [active, items, reportUnavailable],
  );

  // Une carte retirée au-dessus de l'écran ne doit pas faire sauter la carte affichée.
  useLayoutEffect(() => {
    const el = scrollerRef.current;
    if (!el || pendingShiftRef.current === 0) return;
    el.scrollTop -= pendingShiftRef.current * el.clientHeight;
    pendingShiftRef.current = 0;
  }, [items.length]);

  // Carte active = carte la plus proche du haut du conteneur après le snap.
  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return;
    let frame = 0;
    const onScroll = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const pos = el.scrollTop / Math.max(1, el.clientHeight);
        const nearest = Math.round(pos);
        // La carte ne devient active qu'à ≥ 75 % visible : évite de relancer la capsule sur un swipe avorté.
        if (Math.abs(pos - nearest) <= 0.25) {
          setActive(Math.min(items.length - 1, Math.max(0, nearest)));
        }
      });
    };
    el.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      el.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(frame);
    };
  }, [items.length]);

  // Clavier (ordinateur) : flèches pour naviguer, espace pour pause.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!started) return;
      if (e.key === "ArrowDown" || e.key === "PageDown") scrollToIndex(Math.min(items.length - 1, active + 1));
      else if (e.key === "ArrowUp" || e.key === "PageUp") scrollToIndex(Math.max(0, active - 1));
      else if (e.key === " " && audioRef.current && items[active]?.kind === "generated") {
        const target = e.target as HTMLElement | null;
        if (target?.closest("button, a, input, textarea, select")) return;
        const audio = audioRef.current;
        if (audio.ended) return;
        if (audio.paused) void audio.play().catch(() => {});
        else audio.pause();
      } else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [active, items, scrollToIndex, started]);

  async function start() {
    const audio = audioRef.current;
    if (!audio || items.length === 0 || starting) return;
    setStarting(true);
    const first = items[active];
    // Extrait YouTube en premier : lancé dans le geste (avant tout `await`), l'`<audio>`
    // partagé est quand même déverrouillé avec un son muet pour les capsules suivantes.
    if (first.kind === "youtube") gestureStarts.current.get(first.episodeId)?.();
    // Déverrouillage iOS : la première lecture doit partir du geste utilisateur.
    audio.src = first.kind === "generated" ? new URL(first.storyboard.audioUrl, window.location.href).href : silentWavDataUri();
    audio.currentTime = 0;
    audio.defaultPlaybackRate = rate;
    audio.playbackRate = rate;
    try {
      await audio.play();
    } catch {
      /* refus : le lecteur affichera « Activer le son » */
    }
    setStarted(true);
    setStarting(false);
  }

  if (items.length === 0) {
    return (
      <main className="player flex min-h-[100dvh] flex-col items-center justify-center-safe bg-player-bg bg-[radial-gradient(90%_60%_at_50%_30%,#1A1D26_0%,#0D0F15_70%)] px-6 py-10 text-center text-player-text">
        <LaunchFiche>
          <h1 className="font-display text-title">Rien à réviser pour l&apos;instant</h1>
          <p className="mt-2 text-body text-[#5A6377]">Génère les capsules d&apos;un chapitre depuis Mes cours, puis reviens ici.</p>
        </LaunchFiche>
        <Link href={exitHref} className={buttonClass({ variant: "primary", size: "lg", tone: "player", full: true, className: "mt-10 max-w-[320px]" })}>
          Voir mes cours
        </Link>
      </main>
    );
  }

  const { from, to } = mountedWindow(active, items.length);
  const totalSec = items.reduce((s, it) => s + feedItemDurationMs(it), 0) / 1000;
  const clips = items.filter((it) => it.kind === "youtube").length;
  // Chiffres honnêtes : une capsule déjà vue (ligne `user_progress`) revient en révision, les autres sont nouvelles.
  const toReview = items.filter((it) => it.progress !== null).length;
  const fresh = items.length - toReview;
  const titleWords = title.trim().split(/\s+/);
  const titleLast = titleWords.pop() ?? "";
  const titleHead = titleWords.join(" ");

  return (
    <div className="player fixed inset-0 bg-player-bg text-player-text">
      <div
        ref={scrollerRef}
        className="h-[100dvh] w-full snap-y snap-mandatory overflow-y-scroll overscroll-y-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {items.map((item, i) => (
          <section key={item.episodeId} className="relative mx-auto h-[100dvh] w-full max-w-[min(100vw,calc(100dvh*9/16))] snap-start snap-always">
            {i >= from && i <= to && item.kind === "youtube" && (
              <YouTubeSegmentPlayer
                item={item}
                index={i}
                count={items.length}
                active={i === active}
                started={started}
                audioRef={audioRef}
                rate={rate}
                onRateClick={cycleRate}
                onNext={() => scrollToIndex(i + 1)}
                reportProgress={reportProgress}
                exitHref={exitHref}
                onUnavailable={hideItem}
                registerGestureStart={registerGestureStart}
              />
            )}
            {i >= from && i <= to && item.kind === "generated" && (
              <LiveCapsulePlayer
                item={item}
                index={i}
                count={items.length}
                active={i === active}
                started={started}
                audioRef={audioRef}
                rate={rate}
                onRateClick={cycleRate}
                onNext={() => scrollToIndex(i + 1)}
                reportProgress={reportProgress}
                exitHref={exitHref}
              />
            )}
          </section>
        ))}
      </div>

      <audio ref={audioRef} playsInline preload="auto" className="hidden" />

      {!started && (
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          className="fixed inset-0 z-40 flex flex-col items-center justify-center-safe overflow-y-auto bg-player-bg bg-[radial-gradient(90%_60%_at_50%_30%,#1A1D26_0%,#0D0F15_70%)] px-6 pb-[calc(1.5rem+env(safe-area-inset-bottom))] pt-[calc(4.5rem+env(safe-area-inset-top))] text-center"
        >
          <Link
            href={exitHref}
            aria-label="Quitter"
            className="absolute left-4 top-[calc(0.75rem+env(safe-area-inset-top))] grid size-11 place-items-center rounded-full border border-player-line bg-white/8 text-player-text backdrop-blur focus-visible:rounded-full!"
          >
            <IconClose size={22} />
          </Link>
          <LaunchFiche lifted={starting}>
            <p className="text-eyebrow uppercase text-[#5A6377]">Session de révision</p>
            <h1 className="mt-2 font-display text-display [overflow-wrap:anywhere]">
              {titleHead && `${titleHead} `}
              {titleLast && <Highlight>{titleLast}</Highlight>}
            </h1>
            <p className="mt-3 font-mono text-mono text-[#5A6377]">
              {plural(items.length, "capsule", "capsules")} · {approxMinutes(totalSec)}
            </p>
            <ul className="mt-3 flex flex-wrap gap-2">
              {toReview > 0 && (
                <li className="inline-flex h-6 items-center rounded-full bg-[#E7ECFB] px-2.5 text-[0.75rem] font-bold text-[#1F3FB8]">
                  {nf.format(toReview)}
                  {NBSP}à revoir
                </li>
              )}
              {fresh > 0 && (
                <li className="inline-flex h-6 items-center rounded-full bg-[#EBEEF5] px-2.5 text-[0.75rem] font-bold text-[#171A23]">
                  {plural(fresh, "nouvelle", "nouvelles")}
                </li>
              )}
            </ul>
            {clips > 0 && <p className="mt-2 text-small text-[#5A6377]">dont {plural(clips, "extrait vidéo", "extraits vidéo")}</p>}
          </LaunchFiche>
          <motion.button
            type="button"
            disabled={starting}
            aria-busy={starting || undefined}
            whileTap={{ scale: 0.96 }}
            onClick={start}
            className={buttonClass({ variant: "highlight", size: "xl", tone: "player", full: true, loading: starting, className: "mt-10 max-w-[320px]" })}
          >
            <span aria-hidden className="inline-flex shrink-0">
              {starting ? <Spinner size={16} /> : <IconPlay size={20} />}
            </span>
            {starting ? "Démarrage…" : "Lancer la session"}
          </motion.button>
          <ul className="mt-6 flex flex-col gap-2 text-left text-small text-player-muted">
            <li className="flex items-center gap-2.5">
              <IconVolume size={18} className="shrink-0" />
              Monte le son
            </li>
            <li className="flex items-center gap-2.5">
              <IconSwipeUp size={18} className="shrink-0" />
              <span className="pointer-fine:hidden">Glisse vers le haut pour passer</span>
              <span className="hidden pointer-fine:inline">Molette ou flèches pour passer</span>
            </li>
            <li className="flex items-center gap-2.5">
              <IconTap size={18} className="shrink-0" />
              <span className="pointer-fine:hidden">Touche l&apos;écran pour mettre en pause</span>
              <span className="hidden pointer-fine:inline">Clic pour mettre en pause</span>
            </li>
          </ul>
          <Link href={exitHref} className="mt-4 inline-flex min-h-11 items-center px-2 text-small text-player-muted underline underline-offset-4">
            Retour aux cours
          </Link>
        </motion.div>
      )}
    </div>
  );
}

/**
 * Fiche blanche lignée de l'écran de lancement (DESIGN.md §8.7), posée de biais sur deux
 * fiches sombres. Entre en ressort (rotation −6 → −1,5°, y 20 → 0) ; en mouvement réduit,
 * `MotionConfig` ne garde que le fondu. `lifted` la fait glisser vers le haut pendant `start()`.
 */
function LaunchFiche({ lifted = false, children }: { lifted?: boolean; children: ReactNode }) {
  return (
    <div className="relative w-full max-w-[340px]">
      <div aria-hidden className="absolute inset-0 rotate-3 rounded-[var(--radius-fiche)] bg-player-surface-2" />
      <div aria-hidden className="absolute inset-0 -rotate-4 rounded-[var(--radius-fiche)] bg-player-surface-2" />
      <motion.div
        initial={{ opacity: 0, rotate: -6, y: 20 }}
        animate={{ opacity: 1, rotate: -1.5, y: lifted ? -24 : 0 }}
        transition={{ type: "spring", stiffness: 380, damping: 32 }}
        className="fiche-lined relative rounded-[var(--radius-fiche)] bg-white py-7 pl-11 pr-6 text-left text-[#171A23] shadow-[0_24px_48px_-16px_rgb(0_0_0/0.6)]"
      >
        {children}
      </motion.div>
    </div>
  );
}
