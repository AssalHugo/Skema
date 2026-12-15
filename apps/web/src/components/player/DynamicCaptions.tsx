"use client";
import { AnimatePresence, motion } from "framer-motion";
import { Highlight } from "@/components/ui/highlight";
import { captionAt } from "@/lib/player/timeline";
import type { GeneratedStoryboard } from "@/lib/storyboard/types";

/**
 * Sous-titres karaoké : une ligne (`displaySegments`) à la fois, le mot en
 * cours surligné d'après `wordTimings` (une mark SSML par mot affiché, S.3).
 * DESIGN.md §8.8 : boîte de légende sombre, mot courant au Stabilo (tracé 90 ms,
 * sans `scale`), mots passés en `player-text`, mots à venir en `player-faint`.
 * Le bloc reste hors des 18 % du bas et des 12 % de droite par padding seulement.
 */
export function DynamicCaptions({ storyboard, timeMs }: { storyboard: GeneratedStoryboard; timeMs: number }) {
  const caption = captionAt(storyboard.displaySegments, storyboard.wordTimings, timeMs);
  return (
    <div
      className="pointer-events-none flex min-h-[5.5rem] items-end justify-center pb-[clamp(0px,calc(18dvh-2.75rem),6rem)] pl-5 pr-[max(1.25rem,12%)]"
      aria-live="off"
    >
      <AnimatePresence mode="wait" initial={false}>
        {caption && (
          <motion.p
            key={caption.segmentIndex}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -6 }}
            transition={{ duration: 0.14 }}
            className="text-center font-display text-caption [font-stretch:92%] lg:text-[1.625rem] lg:leading-8"
          >
            <span className="rounded-md bg-[var(--player-caption-box)] box-decoration-clone px-2 py-0.5">
              {caption.words.map((w, i) => (
                <span key={w.index}>
                  {i > 0 && " "}
                  {w.state === "current" ? (
                    <Highlight key={`now-${w.index}`}>{w.word}</Highlight>
                  ) : (
                    <span className={`transition-colors duration-100 ${w.state === "past" ? "text-player-text" : "text-player-faint"}`}>{w.word}</span>
                  )}
                </span>
              ))}
            </span>
          </motion.p>
        )}
      </AnimatePresence>
    </div>
  );
}
