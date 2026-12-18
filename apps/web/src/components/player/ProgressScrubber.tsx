"use client";
import { type PointerEvent as ReactPointerEvent, type RefObject, useRef } from "react";
import { scrubTimeAt } from "@/lib/player/timeline";
import type { StoryboardScene } from "@/lib/storyboard/types";

/** Durée lisible « 0:23 ». */
export function clockLabel(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

/**
 * Barre de progression par scène, déplaçable comme sur TikTok / Reels : on pose
 * le doigt, on glisse, l'image suit en direct (le rendu est une fonction pure
 * du temps), on relâche, la lecture reprend à cet endroit.
 *
 * Le remplissage des segments est peint à chaque image par le lecteur
 * (`barRefs`), hors rendu React.
 */
export function ProgressScrubber({
  scenes,
  totalMs,
  sceneIndex,
  timeMs,
  scrubbing,
  expanded,
  barRefs,
  onScrubStart,
  onScrub,
  onScrubEnd,
}: {
  scenes: readonly StoryboardScene[];
  totalMs: number;
  sceneIndex: number;
  timeMs: number;
  scrubbing: boolean;
  /** Barre épaissie (pause ou glissement en cours). */
  expanded: boolean;
  barRefs: RefObject<(HTMLDivElement | null)[]>;
  onScrubStart: (t: number) => void;
  onScrub: (t: number) => void;
  onScrubEnd: (t: number) => void;
}) {
  const segRefs = useRef<(HTMLDivElement | null)[]>([]);
  const activePointer = useRef<number | null>(null);
  const lastT = useRef(0);

  function timeAt(clientX: number): number {
    const rects = segRefs.current.map((el) => (el ? el.getBoundingClientRect() : null));
    return scrubTimeAt(
      scenes,
      rects.map((r) => (r ? { left: r.left, right: r.right } : null)),
      clientX,
      totalMs,
    );
  }

  function down(e: ReactPointerEvent<HTMLDivElement>) {
    if (e.button !== 0 && e.pointerType === "mouse") return;
    e.stopPropagation();
    e.preventDefault();
    activePointer.current = e.pointerId;
    e.currentTarget.setPointerCapture(e.pointerId);
    lastT.current = timeAt(e.clientX);
    onScrubStart(lastT.current);
  }

  function move(e: ReactPointerEvent<HTMLDivElement>) {
    if (activePointer.current !== e.pointerId) return;
    e.stopPropagation();
    lastT.current = timeAt(e.clientX);
    onScrub(lastT.current);
  }

  function up(e: ReactPointerEvent<HTMLDivElement>) {
    if (activePointer.current !== e.pointerId) return;
    e.stopPropagation();
    activePointer.current = null;
    if (e.type !== "pointercancel") lastT.current = timeAt(e.clientX);
    onScrubEnd(lastT.current);
  }

  return (
    <div className="relative px-4">
      {/* Bulle de temps pendant le glissement */}
      <div
        aria-hidden
        className={`pointer-events-none absolute -top-9 left-1/2 -translate-x-1/2 rounded-full bg-black/70 px-3 py-1 font-mono text-sm font-bold tabular-nums text-player-text shadow-lg backdrop-blur transition-opacity duration-150 ${
          scrubbing ? "opacity-100" : "opacity-0"
        }`}
      >
        {clockLabel(timeMs)} <span className="text-player-text/60">/ {clockLabel(totalMs)}</span>
      </div>
      <div
        role="slider"
        tabIndex={0}
        aria-label="Position dans la capsule"
        aria-valuemin={0}
        aria-valuemax={Math.round(totalMs / 1000)}
        aria-valuenow={Math.round(timeMs / 1000)}
        aria-valuetext={`${clockLabel(timeMs)} sur ${clockLabel(totalMs)}`}
        // Zone tactile haute (≥ 28 px) ; `touch-action: none` : le glissement ne fait pas défiler le feed.
        className="-my-3 flex cursor-pointer touch-none items-center gap-1 py-3 outline-none"
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onClick={(e) => e.stopPropagation()}
      >
        {scenes.map((s, i) => (
          <div
            key={s.id}
            ref={(el) => {
              segRefs.current[i] = el;
            }}
            className={`overflow-hidden rounded-full bg-white/20 transition-[height] duration-150 ${expanded ? "h-1.5" : "h-1"}`}
            style={{ flexGrow: Math.max(1, s.endMs - s.startMs), flexBasis: 0 }}
          >
            {/* Remplissage peint à chaque image par le lecteur */}
            <div
              ref={(el) => {
                barRefs.current[i] = el;
              }}
              className={`h-full origin-left rounded-full will-change-transform ${i === sceneIndex ? "bg-player-highlight" : "bg-white"}`}
              style={{ transform: "scaleX(0)" }}
            />
          </div>
        ))}
      </div>
    </div>
  );
}
