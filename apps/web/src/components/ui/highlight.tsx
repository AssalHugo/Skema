"use client";

import { useReducedMotion } from "framer-motion";
import { useEffect, useState, type ReactNode } from "react";

export type HighlightVariant = "default" | "low" | "ok";

const VARIANTS: Record<HighlightVariant, string> = {
  default: "stabilo",
  low: "stabilo stabilo-low",
  ok: "stabilo stabilo-ok",
};

export type HighlightProps = {
  /** Élément rendu (défaut `span`). `mark` est évité : son fond natif entrerait en conflit. */
  as?: "span" | "strong" | "em";
  /**
   * `default` : trait plein ; `low` : marque basse sous l'encre (grands titres sur fond clair) ;
   * `ok` : trait vert de la bonne réponse au quiz.
   */
  variant?: HighlightVariant;
  /** Trace le trait de gauche à droite au montage (défaut `true`). */
  draw?: boolean;
  className?: string;
  children: ReactNode;
};

/**
 * Le coup de Stabilo (DESIGN.md §4.1). Seul composant autorisé à poser `.stabilo` :
 * réservé à la liste fermée du §4.2.
 *
 * Avec `draw`, le rendu initial porte `data-drawing="true"` (trait masqué), puis l'attribut
 * est retiré à l'image suivante (`requestAnimationFrame`) pour lancer la transition `clip-path`.
 * En mouvement réduit, le trait s'affiche d'emblée.
 */
export function Highlight({ as: Tag = "span", variant = "default", draw = true, className = "", children }: HighlightProps) {
  const reduce = useReducedMotion();
  const [drawing, setDrawing] = useState(draw);

  useEffect(() => {
    if (!drawing) return;
    let second = 0;
    // Mouvement réduit : une seule image ; sinon deux, pour garantir que l'état masqué a été peint.
    const first = requestAnimationFrame(() => {
      if (reduce) setDrawing(false);
      else second = requestAnimationFrame(() => setDrawing(false));
    });
    return () => {
      cancelAnimationFrame(first);
      cancelAnimationFrame(second);
    };
  }, [drawing, reduce]);

  return (
    <Tag className={`${VARIANTS[variant]} ${className}`.trim()} data-drawing={drawing ? "true" : undefined}>
      {children}
    </Tag>
  );
}
