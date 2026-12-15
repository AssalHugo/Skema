"use client";
import { motion } from "framer-motion";
import Link from "next/link";
import { type KeyboardEvent, useEffect, useId, useRef, useState } from "react";
import { buttonClass } from "@/components/ui/button";
import { Highlight } from "@/components/ui/highlight";
import { IconArrowDown, IconCheck, IconClose, IconReplay } from "@/components/ui/icons";
import type { QuizQuestion } from "@/lib/storyboard/types";
import { fr, NBSP, plural } from "@/lib/ui/fr";

const LETTERS = ["A", "B", "C", "D"];

/**
 * Quiz à 4 choix affiché en fin de capsule ; la réponse part dans `/api/progress`.
 * DESIGN.md §8.9 : sur la dernière capsule (`hasNext === false`), « Terminer la session »
 * remplace le contenu de la même feuille par le panneau de fin (pas de nouvelle section snap).
 */
export function QuizOverlay({
  quiz,
  onAnswer,
  onReplay,
  onNext,
  hasNext,
  exitHref = "/",
  courseTab,
  count,
}: {
  quiz: QuizQuestion;
  onAnswer: (correct: boolean) => void;
  onReplay: () => void;
  onNext: () => void;
  hasNext: boolean;
  /** Destination de « Retour à l'accueil » sur le panneau de fin de session. */
  exitHref?: string;
  /** Couleur d'intercalaire du cours (liseré du haut de la feuille), si connue. */
  courseTab?: string;
  /** Nombre de capsules de la session (« 12 capsules révisées. »). */
  count?: number;
}) {
  const [picked, setPicked] = useState<number | null>(null);
  const [finished, setFinished] = useState(false);
  const answered = picked !== null;
  const correct = picked === quiz.correctIndex;
  const questionId = useId();
  const questionRef = useRef<HTMLHeadingElement>(null);
  const endTitleRef = useRef<HTMLHeadingElement>(null);
  const rightChoice = fr(quiz.choices[quiz.correctIndex] ?? "");

  // Focus sur la question à l'ouverture, puis sur le titre du panneau de fin (§11).
  useEffect(() => {
    (finished ? endTitleRef : questionRef).current?.focus({ preventScroll: true });
  }, [finished]);

  function pick(i: number) {
    if (answered) return;
    setPicked(i);
    onAnswer(i === quiz.correctIndex);
  }

  /**
   * Flèches dans le radiogroup : passent d'un choix à l'autre (motif ARIA) sans remonter
   * jusqu'au raccourci clavier du feed (↑/↓ = capsule précédente / suivante).
   */
  function moveFocus(e: KeyboardEvent<HTMLDivElement>) {
    const step = e.key === "ArrowDown" || e.key === "ArrowRight" ? 1 : e.key === "ArrowUp" || e.key === "ArrowLeft" ? -1 : 0;
    if (step === 0) return;
    e.preventDefault();
    e.stopPropagation();
    const radios = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]'));
    const at = radios.indexOf(document.activeElement as HTMLElement);
    radios[(at + step + radios.length) % radios.length]?.focus();
  }

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      className="player absolute inset-0 z-20 flex flex-col justify-end bg-black/70 backdrop-blur-sm"
      onClick={(e) => e.stopPropagation()}
    >
      <motion.section
        initial={{ y: 60 }}
        animate={{ y: 0 }}
        transition={{ type: "spring", stiffness: 380, damping: 32 }}
        aria-labelledby={finished ? `${questionId}-end` : questionId}
        className={`flex flex-col gap-3 rounded-t-[20px] border-t-4 bg-player-surface px-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] pt-5 text-player-text ${
          courseTab ? "" : "border-player-line"
        }`}
        style={courseTab ? { borderTopColor: courseTab } : undefined}
      >
        {finished ? (
          <>
            <p className="text-eyebrow uppercase text-player-muted">Session terminée</p>
            <h2 ref={endTitleRef} id={`${questionId}-end`} tabIndex={-1} className="font-display text-title focus-visible:rounded-sm!">
              Bravo, c&apos;est fait pour aujourd&apos;hui.
            </h2>
            {count !== undefined && count > 0 && (
              <p className="text-body text-player-muted">{plural(count, "capsule révisée", "capsules révisées")}.</p>
            )}
            <Link href={exitHref} className={buttonClass({ variant: "primary", size: "xl", tone: "player", full: true, className: "mt-2" })}>
              Retour à l&apos;accueil
            </Link>
          </>
        ) : (
          <>
            <p className="text-eyebrow uppercase text-player-muted">Quiz éclair</p>
            <h2
              ref={questionRef}
              id={questionId}
              tabIndex={-1}
              className="font-display text-[1.1875rem] font-bold leading-[1.625rem] focus-visible:rounded-sm!"
            >
              {fr(quiz.question)}
            </h2>
            <div role="radiogroup" aria-labelledby={questionId} onKeyDown={moveFocus} className="flex flex-col gap-2">
              {quiz.choices.map((choice, i) => {
                const state = !answered
                  ? "idle"
                  : i === quiz.correctIndex
                    ? "right"
                    : i === picked
                      ? "wrong"
                      : "dim";
                return (
                  <motion.button
                    key={i}
                    type="button"
                    role="radio"
                    aria-checked={picked === i}
                    aria-disabled={answered || undefined}
                    whileTap={answered ? undefined : { scale: 0.97 }}
                    animate={state === "wrong" ? { x: [0, -6, 6, -4, 4, 0] } : undefined}
                    transition={{ duration: 0.35 }}
                    onClick={() => pick(i)}
                    className={`flex min-h-14 items-center gap-3 rounded-[10px] border px-3 py-2.5 text-left text-body transition-[opacity,border-color,background-color] duration-200 focus-visible:rounded-[10px]! ${
                      state === "idle"
                        ? "border-player-line bg-white/4 active:bg-white/8"
                        : state === "right"
                          ? "border-player-ok bg-white/4"
                          : state === "wrong"
                            ? "border-player-danger bg-white/4"
                            : "border-player-line bg-white/4 opacity-40"
                    }`}
                  >
                    <span
                      aria-hidden
                      className={`grid size-7 shrink-0 place-items-center rounded-full font-mono text-mono ${
                        state === "right"
                          ? "bg-player-ok text-highlight-contrast"
                          : state === "wrong"
                            ? "bg-player-danger text-highlight-contrast"
                            : "border border-player-line bg-white/8 text-player-muted"
                      }`}
                    >
                      {state === "right" ? <IconCheck size={16} strokeWidth={2.5} /> : state === "wrong" ? <IconClose size={16} strokeWidth={2.5} /> : LETTERS[i]}
                    </span>
                    {state === "right" ? (
                      <span className="min-w-0">
                        <Highlight variant="ok">{fr(choice)}</Highlight>
                      </span>
                    ) : (
                      <span
                        className={`min-w-0 ${state === "wrong" ? "line-through decoration-player-danger decoration-2" : ""}`}
                      >
                        {fr(choice)}
                      </span>
                    )}
                  </motion.button>
                );
              })}
            </div>
            <p role="status" className="sr-only">
              {answered
                ? correct
                  ? `Bonne réponse${NBSP}: ${rightChoice}`
                  : `Mauvaise réponse. La bonne réponse était${NBSP}: ${rightChoice}`
                : ""}
            </p>
            {answered && (
              <motion.div initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} className="flex flex-col gap-3">
                <div className="flex flex-col gap-1">
                  <p className={`font-display text-heading ${correct ? "text-player-ok-text" : "text-player-text"}`}>
                    {correct ? "Bien vu !" : "Presque !"}
                  </p>
                  <p className="text-small text-player-text/80">{fr(quiz.explanation)}</p>
                  {!correct && <p className="text-small text-player-muted">Elle reviendra plus tôt dans tes révisions.</p>}
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={onReplay}
                    className={buttonClass({ variant: "secondary", size: "xl", tone: "player", className: "flex-1 px-3" })}
                  >
                    <IconReplay size={20} />
                    Revoir
                  </button>
                  {hasNext ? (
                    <button
                      type="button"
                      onClick={onNext}
                      className={buttonClass({ variant: "highlight", size: "xl", tone: "player", className: "flex-[2] px-3" })}
                    >
                      Capsule suivante
                      <IconArrowDown size={20} />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setFinished(true)}
                      className={buttonClass({ variant: "highlight", size: "xl", tone: "player", className: "flex-[2] px-3" })}
                    >
                      Terminer la session
                    </button>
                  )}
                </div>
              </motion.div>
            )}
            {!answered && (
              <button
                type="button"
                onClick={onReplay}
                className="inline-flex min-h-11 items-center self-center px-2 text-small text-player-muted underline-offset-4 hover:underline"
              >
                Revoir la capsule avant de répondre
              </button>
            )}
          </>
        )}
      </motion.section>
    </motion.div>
  );
}
