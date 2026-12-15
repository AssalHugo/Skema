import type { ComponentPropsWithRef, ReactNode } from "react";
import { Spinner } from "./icons";

/**
 * Bouton (DESIGN.md §6.2).
 *
 * - `highlight` : le coup de Stabilo, **réservé à la révision** (liste fermée du §4.2).
 * - `primary` : agir sur l'outil (Importer, Générer, Se connecter, Réessayer).
 * - `secondary` : action d'appoint (Continuer avec Google, Annuler, Revoir).
 * - `ghost` : lien d'action (« Changer », « Tout voir »).
 * - `danger` : dialogues de confirmation uniquement.
 *
 * `tone="player"` adapte les variantes aux surfaces toujours sombres du lecteur.
 */
export type ButtonVariant = "highlight" | "primary" | "secondary" | "ghost" | "danger";
export type ButtonSize = "sm" | "md" | "lg" | "xl";
export type ButtonTone = "app" | "player";

export type ButtonClassOptions = {
  variant?: ButtonVariant;
  size?: ButtonSize;
  /** Pleine largeur. */
  full?: boolean;
  /** Surface d'accueil : thème de l'app (défaut) ou lecteur toujours sombre. */
  tone?: ButtonTone;
  /** Usage interne : un bouton en chargement garde son opacité pleine. */
  loading?: boolean;
  className?: string;
};

const BASE =
  "relative inline-flex items-center justify-center gap-2 text-center font-sans font-bold select-none " +
  "transition-[background-color,border-color,box-shadow,color,transform] duration-100 ease-out " +
  "[-webkit-tap-highlight-color:transparent]";

/** Radius irrégulier du bouton Stabilo (« irrégularité douce »). */
const HIGHLIGHT_RADIUS = "rounded-[0.6em_0.75em_0.6em_0.8em/0.7em_0.6em_0.75em_0.6em]";
const HIGHLIGHT_FOCUS_RADIUS = "focus-visible:rounded-[0.6em_0.75em_0.6em_0.8em/0.7em_0.6em_0.75em_0.6em]!";
/** Le `:focus-visible` global impose un radius de 4 px : on garde la forme du bouton. */
const BTN_RADIUS = "rounded-[var(--radius-btn)] focus-visible:rounded-[var(--radius-btn)]!";

const VARIANTS: Record<ButtonTone, Record<ButtonVariant, string>> = {
  app: {
    highlight: `bg-highlight text-highlight-contrast shadow-[var(--shadow-highlight)] ${HIGHLIGHT_RADIUS} ${HIGHLIGHT_FOCUS_RADIUS} not-disabled:active:translate-y-px not-disabled:active:shadow-none`,
    primary: `bg-primary text-primary-contrast not-disabled:hover:bg-primary-hover not-disabled:active:scale-[.98] ${BTN_RADIUS}`,
    secondary: `border-[1.5px] border-border-strong bg-transparent text-fg not-disabled:hover:bg-primary-soft not-disabled:active:scale-[.98] ${BTN_RADIUS}`,
    ghost: `bg-transparent text-primary underline-offset-4 not-disabled:hover:underline ${BTN_RADIUS}`,
    danger: `border-[1.5px] border-danger/40 bg-transparent text-danger not-disabled:hover:bg-danger-soft not-disabled:active:scale-[.98] ${BTN_RADIUS}`,
  },
  player: {
    highlight: `bg-player-highlight text-highlight-contrast shadow-[0_2px_0_#C9B400] ${HIGHLIGHT_RADIUS} ${HIGHLIGHT_FOCUS_RADIUS} not-disabled:active:translate-y-px not-disabled:active:shadow-none`,
    primary: `bg-player-text text-player-bg not-disabled:hover:bg-white not-disabled:active:scale-[.98] ${BTN_RADIUS}`,
    secondary: `border-[1.5px] border-player-faint bg-transparent text-player-text not-disabled:hover:bg-player-surface-2 not-disabled:active:scale-[.98] ${BTN_RADIUS}`,
    ghost: `bg-transparent text-player-text underline-offset-4 not-disabled:hover:underline ${BTN_RADIUS}`,
    danger: `border-[1.5px] border-player-danger/50 bg-transparent text-player-danger not-disabled:hover:bg-player-danger/10 not-disabled:active:scale-[.98] ${BTN_RADIUS}`,
  },
};

/** Hauteurs : `sm` 36 px (cible étendue à 44 px par `before:`), `md` 44, `lg` 52, `xl` 56. */
const SIZES: Record<ButtonSize, string> = {
  sm: "min-h-9 py-1.5 text-small before:absolute before:inset-x-0 before:-inset-y-1",
  md: "min-h-11 py-2 text-body",
  lg: "min-h-[52px] py-2.5 text-body",
  xl: "min-h-14 py-3 text-body",
};

const PADDING: Record<ButtonSize, string> = { sm: "px-3", md: "px-4", lg: "px-5", xl: "px-6" };

/**
 * Classes d'un bouton, utilisables aussi sur un `<Link>` ou un `<a>`.
 * Seul chemin autorisé (avec `<Highlight>`) pour poser `bg-highlight`.
 */
export function buttonClass({
  variant = "primary",
  size = "md",
  full = false,
  tone = "app",
  loading = false,
  className = "",
}: ButtonClassOptions = {}): string {
  return [
    BASE,
    VARIANTS[tone][variant],
    SIZES[size],
    // Un `px-*` passé dans `className` remplace le padding de la taille (sans tailwind-merge,
    // deux `px-*` se départageraient par l'ordre de la feuille de style, pas par l'ordre des classes).
    /(^|\s)px-/.test(className) ? "" : variant === "ghost" ? "px-2" : PADDING[size],
    full ? "w-full" : "",
    loading
      ? "cursor-progress"
      : "disabled:cursor-not-allowed disabled:opacity-45 aria-disabled:cursor-not-allowed aria-disabled:opacity-45",
    className,
  ]
    .filter(Boolean)
    .join(" ");
}

export type ButtonProps = ComponentPropsWithRef<"button"> & {
  variant?: ButtonVariant;
  size?: ButtonSize;
  full?: boolean;
  tone?: ButtonTone;
  /** Remplace l'icône par un Spinner, le libellé par `loadingLabel`, et désactive le bouton. */
  loading?: boolean;
  /** Libellé pendant le chargement (« Connexion… », « Lancement… »). */
  loadingLabel?: string;
  /** Icône à gauche (20 px), décorative. */
  icon?: ReactNode;
};

/**
 * Bouton natif stylé. Le `type` n'est pas forcé : comme un `<button>` natif,
 * il soumet le formulaire parent sauf `type="button"`.
 */
export function Button({
  variant,
  size,
  full,
  tone,
  loading = false,
  loadingLabel,
  icon,
  disabled,
  className,
  children,
  ...props
}: ButtonProps) {
  const leading = loading ? <Spinner size={16} /> : icon;
  return (
    <button
      {...props}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={buttonClass({ variant, size, full, tone, loading, className })}
    >
      {leading ? (
        <span aria-hidden className="inline-flex shrink-0">
          {leading}
        </span>
      ) : null}
      {loading && loadingLabel ? loadingLabel : children}
    </button>
  );
}
