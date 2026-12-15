"use client";
import { motion, useReducedMotion } from "framer-motion";
import { useId, useRef, type KeyboardEvent, type ReactNode } from "react";

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

export type SegmentedOption<T extends string> = { value: T; label: string; icon?: ReactNode };

type SegmentedProps<T extends string> = {
  /** Nom accessible du groupe (« Apparence », « Vitesse »…), non affiché. */
  label: string;
  value: T;
  options: readonly SegmentedOption<T>[];
  onChange(value: T): void;
  /** `md` : segments de 44 px ; `sm` : 36 px avec cible étendue à 44 px. */
  size?: "md" | "sm";
  /** `app` : couleurs du thème ; `player` : toujours sombre, pour le lecteur. */
  tone?: "app" | "player";
  /** Étire la piste sur toute la largeur (segments de largeur égale). */
  full?: boolean;
  disabled?: boolean;
  className?: string;
};

const TONES = {
  app: {
    track: "bg-surface-2",
    indicator: "bg-surface shadow-[var(--shadow-card)]",
    on: "text-fg font-bold",
    off: "text-fg-muted font-medium hover:text-fg",
  },
  player: {
    track: "bg-player-surface-2",
    indicator: "bg-player-text",
    on: "text-player-bg font-bold",
    off: "text-player-muted font-medium hover:text-player-text",
  },
} as const;

const STEP: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 };

/**
 * Contrôle segmenté (DESIGN.md §6.6) : sémantique `radiogroup`, un seul segment dans
 * l'ordre de tabulation, flèches / Début / Fin pour changer de choix. L'indicateur
 * glisse d'un segment à l'autre (`layoutId`), sans animation en mouvement réduit.
 */
export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
  size = "md",
  tone = "app",
  full = false,
  disabled = false,
  className,
}: SegmentedProps<T>) {
  const layoutId = `segmented-${useId()}`;
  const reduce = useReducedMotion();
  const refs = useRef<(HTMLButtonElement | null)[]>([]);
  const t = TONES[tone];
  const selected = options.findIndex((o) => o.value === value);
  const focusable = selected >= 0 ? selected : 0;

  function onKeyDown(e: KeyboardEvent<HTMLButtonElement>, index: number) {
    const n = options.length;
    let next: number | null = null;
    if (e.key in STEP) next = (index + STEP[e.key] + n) % n;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = n - 1;
    if (next === null) return;
    e.preventDefault();
    refs.current[next]?.focus();
    if (options[next].value !== value) onChange(options[next].value);
  }

  return (
    <div
      role="radiogroup"
      aria-label={label}
      aria-disabled={disabled || undefined}
      className={cx(
        "rounded-[10px] p-1",
        full ? "flex w-full" : "inline-flex",
        t.track,
        disabled && "opacity-50",
        className,
      )}
    >
      {options.map((o, i) => {
        const checked = i === selected;
        return (
          <button
            key={o.value}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="radio"
            aria-checked={checked}
            tabIndex={i === focusable ? 0 : -1}
            disabled={disabled}
            onClick={() => !checked && onChange(o.value)}
            onKeyDown={(e) => onKeyDown(e, i)}
            className={cx(
              // `!` sur le rayon : la règle globale `:focus-visible` imposerait sinon 4 px.
              "relative isolate flex flex-1 items-center justify-center gap-2 rounded-[6px]! px-3 whitespace-nowrap",
              "transition-colors duration-100 disabled:cursor-not-allowed",
              size === "md" ? "h-11 text-body" : "h-9 text-small before:absolute before:inset-x-0 before:-inset-y-1 before:content-['']",
              checked ? t.on : t.off,
            )}
          >
            {checked && (
              <motion.span
                layoutId={layoutId}
                aria-hidden
                className={cx("absolute inset-0 -z-10 rounded-[6px]", t.indicator)}
                transition={reduce ? { duration: 0 } : { duration: 0.2, ease: [0.2, 0.8, 0.2, 1] }}
              />
            )}
            {o.icon && (
              <span aria-hidden className="shrink-0">
                {o.icon}
              </span>
            )}
            <span>{o.label}</span>
          </button>
        );
      })}
    </div>
  );
}
