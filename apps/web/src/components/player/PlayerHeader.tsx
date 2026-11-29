"use client";
import Link from "next/link";

/** En-tête commun aux cartes du feed : quitter, cours, chapitre, position, vitesse. */
export function PlayerHeader({
  courseTitle,
  chapterTitle,
  index,
  count,
  rate,
  onRateClick,
  exitHref,
}: {
  courseTitle: string;
  chapterTitle: string;
  index: number;
  count: number;
  rate: number;
  onRateClick: () => void;
  exitHref: string;
}) {
  return (
    <header className="relative z-10 flex items-start gap-3 px-4 pt-[calc(0.75rem+env(safe-area-inset-top))]">
      <Link
        href={exitHref}
        onClick={(e) => e.stopPropagation()}
        aria-label="Quitter la session"
        className="-ml-1 grid size-8 shrink-0 place-items-center rounded-full text-lg text-white/70"
      >
        ✕
      </Link>
      <div className="min-w-0 flex-1">
        <p className="truncate text-[0.7rem] font-semibold uppercase tracking-widest text-accent">{courseTitle}</p>
        <p className="truncate text-sm text-white/70">{chapterTitle}</p>
      </div>
      <span className="shrink-0 pt-0.5 text-xs tabular-nums text-white/50">
        {index + 1}/{count}
      </span>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onRateClick();
        }}
        className="shrink-0 rounded-full border border-white/20 bg-black/30 px-2.5 py-1 text-xs font-bold tabular-nums backdrop-blur"
        aria-label="Vitesse de lecture"
      >
        {String(rate).replace(".", ",")}x
      </button>
    </header>
  );
}
