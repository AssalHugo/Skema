"use client";
import { useState } from "react";
import type { QuizQuestion } from "@/lib/storyboard/types";

/** Quiz de contrôle (aperçu d'une capsule ou d'un extrait). */
export function Quiz({ quiz: q, highlight }: { quiz: QuizQuestion; highlight: boolean }) {
  const [picked, setPicked] = useState<number | null>(null);
  return (
    <section className={`flex flex-col gap-2 rounded-lg border p-4 ${highlight ? "border-accent" : "border-white/10"}`}>
      <p className="font-semibold">{q.question}</p>
      {q.choices.map((c, i) => (
        <button
          key={i}
          type="button"
          onClick={() => setPicked(i)}
          className={`rounded border px-3 py-2 text-left text-sm ${
            picked === null
              ? "border-white/20"
              : i === q.correctIndex
                ? "border-accent text-accent"
                : i === picked
                  ? "border-red-400 text-red-400"
                  : "border-white/10 text-muted"
          }`}
        >
          {c}
        </button>
      ))}
      {picked !== null && <p className="text-sm text-muted">{q.explanation}</p>}
    </section>
  );
}
