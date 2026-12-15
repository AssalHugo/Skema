import type { ReactNode } from "react";
import { Card } from "./card";

export type EmptyIllustration = "binder" | "cards" | "done";

export type EmptyStateProps = {
  /** `binder` : classeur vide ; `cards` : rien à réviser ; `done` : tout est à jour. */
  illustration?: EmptyIllustration;
  title: string;
  text: string;
  /** **Une seule** action (§1.4). */
  action: ReactNode;
  /** Niveau du titre (défaut `h2` : un seul `h1` par écran). */
  titleAs?: "h1" | "h2" | "h3";
  className?: string;
};

/**
 * État vide (DESIGN.md §6.10) : fiche lignée, contenu centré, illustration au trait
 * `--primary` de 96 px, titre, phrase d'explication et une seule action.
 */
export function EmptyState({ illustration = "binder", title, text, action, titleAs: Title = "h2", className = "" }: EmptyStateProps) {
  return (
    <Card variant="lined" className={`flex flex-col items-center gap-3 text-center ${className}`.trim()}>
      <EmptyArt name={illustration} />
      <Title className="font-display text-heading text-fg">{title}</Title>
      <p className="max-w-[36ch] text-body text-fg-muted">{text}</p>
      <div className="mt-2 flex justify-center">{action}</div>
    </Card>
  );
}

/** Surligneur posé (corps, capuchon, pointe biseautée), dessiné autour de l'origine. */
function Highlighter({ x, y, angle }: { x: number; y: number; angle: number }) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${angle})`}>
      <rect x="0" y="-5.5" width="26" height="11" rx="3" fill="var(--surface)" />
      <path d="M19 -5.5v11" />
      <path d="M0 -3 -6 -1.5v3L0 3" />
    </g>
  );
}

/** Illustrations de 96 px au trait (stroke `currentColor` = `--primary`), décoratives. */
function EmptyArt({ name }: { name: EmptyIllustration }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width="96"
      height="96"
      viewBox="0 0 96 96"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      focusable={false}
      className="shrink-0 text-primary"
    >
      {name === "binder" ? (
        <>
          {/* Classeur vide : dos, anneaux, étiquette, et un surligneur posé devant */}
          <rect x="22" y="12" width="46" height="70" rx="4" />
          <path d="M32 12v70" />
          <circle cx="27" cy="28" r="2.5" />
          <circle cx="27" cy="47" r="2.5" />
          <circle cx="27" cy="66" r="2.5" />
          <rect x="41" y="24" width="19" height="11" rx="1.5" />
          <path d="M45 29.5h11" />
          <Highlighter x={56} y={78} angle={-35} />
        </>
      ) : name === "cards" ? (
        <>
          {/* Deux fiches empilées et un surligneur */}
          <rect x="16" y="20" width="56" height="38" rx="3" transform="rotate(-8 44 39)" />
          <rect x="24" y="32" width="56" height="40" rx="3" fill="var(--surface)" />
          <path d="M32 44h32M32 52h40M32 60h22" />
          <Highlighter x={58} y={84} angle={-30} />
        </>
      ) : (
        <>
          {/* Fiche cochée : tout est fait */}
          <rect x="20" y="12" width="56" height="70" rx="4" />
          <path d="M30 26h36M30 34h26" />
          <path d="m35 55 9 9 18-20" strokeWidth="3" />
        </>
      )}
    </svg>
  );
}
