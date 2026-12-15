"use client";
import Link from "next/link";
import { IconClose } from "@/components/ui/icons";
import { rateLabel } from "@/lib/ui/fr";

/** Verre sombre des contrôles du lecteur (quitter, vitesse). */
const GLASS = "border border-player-line bg-white/8 text-player-text backdrop-blur";

/** En-tête commun aux cartes du feed : quitter, cours, chapitre, position, vitesse (DESIGN.md §8.8). */
export function PlayerHeader({
  courseTitle,
  chapterTitle,
  index,
  count,
  rate,
  onRateClick,
  exitHref,
  courseTab,
}: {
  courseTitle: string;
  chapterTitle: string;
  index: number;
  count: number;
  rate: number;
  onRateClick: () => void;
  exitHref: string;
  /** Couleur d'intercalaire du cours (`courseTab(courseId)`), si l'item la connaît. */
  courseTab?: string;
}) {
  const label = rateLabel(rate);
  return (
    <header className="player relative z-10 flex items-start gap-3 px-3 pt-[calc(0.5rem+env(safe-area-inset-top))]">
      <Link
        href={exitHref}
        onClick={(e) => e.stopPropagation()}
        aria-label="Quitter la session"
        className={`grid size-11 shrink-0 place-items-center rounded-full focus-visible:rounded-full! ${GLASS}`}
      >
        <IconClose size={22} />
      </Link>
      <div className="min-w-0 flex-1 pt-1">
        <p className="flex min-w-0 items-center gap-1.5 text-eyebrow uppercase text-player-muted">
          {courseTab && <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ background: courseTab }} />}
          <span className="truncate">{courseTitle}</span>
        </p>
        <p className="truncate text-small text-player-muted">{chapterTitle}</p>
      </div>
      {/* `aria-label` n'est pas lu sur un <span> générique : texte sr-only équivalent. */}
      <span className="shrink-0 pt-3 font-mono text-mono tnum text-player-muted">
        <span aria-hidden>
          {index + 1}/{count}
        </span>
        <span className="sr-only">{`Capsule ${index + 1} sur ${count}`}</span>
      </span>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onRateClick();
        }}
        className={`inline-flex min-h-11 min-w-11 shrink-0 items-center justify-center rounded-full px-3 font-mono text-mono tnum focus-visible:rounded-full! ${GLASS}`}
        aria-label={`Vitesse de lecture : ${label.replace("×", "")} fois`}
      >
        {label}
      </button>
    </header>
  );
}
