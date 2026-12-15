"use client";
import { motion } from "framer-motion";
import { useId, useRef, useState, type KeyboardEvent } from "react";
import { Highlight } from "@/components/ui/highlight";
import { IconCheck, IconClose } from "@/components/ui/icons";
import type { QuizQuestion } from "@/lib/storyboard/types";
import { fr, NBSP } from "@/lib/ui/fr";

const LETTERS = ["A", "B", "C", "D", "E", "F"];
const STEP: Record<string, number> = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 };

/**
 * Quiz de la fiche capsule (aperçu d'une capsule ou d'un extrait) : version claire du
 * QuizOverlay du lecteur (DESIGN.md §8.6 / §8.9). Rien n'est enregistré ici : c'est un
 * entraînement libre, on peut changer de réponse.
 *
 * `highlight` : la capsule vient d'être écoutée jusqu'au bout, la carte attire l'œil.
 */
export function Quiz({ quiz: q, highlight }: { quiz: QuizQuestion; highlight: boolean }) {
  const [picked, setPicked] = useState<number | null>(null);
  const questionId = useId();
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const answered = picked !== null;
  const correct = picked === q.correctIndex;
  const rightAnswer = fr(q.choices[q.correctIndex] ?? "");
  const focusable = picked ?? 0;

  // Flèches : déplacent le focus sans répondre (Entrée / Espace pour choisir).
  function onKeyDown(e: KeyboardEvent<HTMLButtonElement>, index: number) {
    const n = q.choices.length;
    let next: number | null = null;
    if (e.key in STEP) next = (index + STEP[e.key] + n) % n;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = n - 1;
    if (next === null) return;
    e.preventDefault();
    refs.current[next]?.focus();
  }

  return (
    <div
      className={`flex flex-col gap-4 rounded-[var(--radius-fiche)] border bg-surface p-4 shadow-[var(--shadow-card)] transition-[border-color,box-shadow] duration-200 lg:p-5 ${
        highlight && !answered ? "border-primary ring-2 ring-primary-soft" : "border-border"
      }`}
    >
      <p id={questionId} className="font-display text-heading text-fg">
        {fr(q.question)}
      </p>

      <div role="radiogroup" aria-labelledby={questionId} className="flex flex-col gap-2">
        {q.choices.map((choice, i) => {
          const isRight = i === q.correctIndex;
          const isPicked = i === picked;
          const wrongPick = answered && isPicked && !isRight;
          const state = !answered ? "idle" : isRight ? "right" : wrongPick ? "wrong" : "other";
          return (
            <motion.button
              key={i}
              ref={(el) => {
                refs.current[i] = el;
              }}
              type="button"
              role="radio"
              aria-checked={isPicked}
              tabIndex={i === focusable ? 0 : -1}
              onClick={() => setPicked(i)}
              onKeyDown={(e) => onKeyDown(e, i)}
              animate={wrongPick ? { x: [0, -6, 6, -6, 6, 0] } : { x: 0 }}
              transition={{ duration: 0.36 }}
              className={`flex min-h-14 w-full items-center gap-3 rounded-[var(--radius-btn)] border px-3 py-2.5 text-left text-body transition-[border-color,background-color,opacity] duration-200 focus-visible:rounded-[var(--radius-btn)]! ${
                state === "idle"
                  ? "border-border-strong bg-surface hover:bg-primary-soft"
                  : state === "right"
                    ? "border-success bg-surface"
                    : state === "wrong"
                      ? "border-danger"
                      : "border-border opacity-40"
              }`}
            >
              <span
                aria-hidden
                className={`grid size-7 shrink-0 place-items-center rounded-full font-mono text-mono font-medium ${
                  state === "right"
                    ? "bg-success text-surface"
                    : state === "wrong"
                      ? "bg-danger text-surface"
                      : "border-[1.5px] border-border-strong text-fg-muted"
                }`}
              >
                {state === "right" ? (
                  <IconCheck size={16} strokeWidth={2.5} />
                ) : state === "wrong" ? (
                  <IconClose size={16} strokeWidth={2.5} />
                ) : (
                  LETTERS[i]
                )}
              </span>
              <span
                className={`min-w-0 flex-1 text-fg ${
                  state === "wrong" ? "line-through decoration-danger decoration-2" : ""
                }`}
              >
                {state === "right" ? (
                  <Highlight key={picked} variant="ok">
                    {fr(choice)}
                  </Highlight>
                ) : (
                  fr(choice)
                )}
              </span>
            </motion.button>
          );
        })}
      </div>

      <p role="status" className="sr-only">
        {answered
          ? correct
            ? `Bonne réponse${NBSP}: ${rightAnswer}`
            : `Mauvaise réponse. La bonne réponse était${NBSP}: ${rightAnswer}`
          : ""}
      </p>

      {answered && (
        <div className="flex flex-col gap-1">
          <p className={`font-display text-heading ${correct ? "text-success" : "text-fg"}`}>
            {correct ? "Bien vu !" : "Presque !"}
          </p>
          <p className="text-small text-fg-muted">{fr(q.explanation)}</p>
        </div>
      )}
    </div>
  );
}
