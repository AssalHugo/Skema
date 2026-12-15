"use client";

import { motion, useReducedMotion } from "framer-motion";
import Link from "next/link";
import type { CSSProperties, ReactNode } from "react";
import { IconChevronRight } from "./icons";

export type CardVariant = "plain" | "lined" | "dashed";

export type CardProps = {
  /** Élément racine (défaut `div`). Avec `href` et `li`, le lien est placé dans le `<li>`. */
  as?: "div" | "section" | "article" | "li";
  /**
   * `plain` : fiche bristol ; `lined` : fiche lignée avec marge (login, états vides, lancement) ;
   * `dashed` : emplacement à remplir (« Importer un cours », chapitre à générer).
   */
  variant?: CardVariant;
  /** Couleur d'intercalaire du cours, issue de `courseTab(id)` (décorative). */
  tab?: string;
  /** `edge` : bord gauche de 6 px ; `top` : onglet trapézoïdal au-dessus de la carte. */
  tabStyle?: "edge" | "top";
  /** Texte de l'onglet `top` : `courseShortName(title)`. */
  tabLabel?: string;
  /** Carte entièrement cliquable : survol, pression et chevron à droite. */
  interactive?: boolean;
  /** Rend la carte en `<Link>` (avec `interactive`, c'est le cas attendu). */
  href?: string;
  /** Lien accessible si le contenu ne suffit pas. */
  "aria-label"?: string;
  /** Passe à `true` pour un fond success-soft de 600 ms (chapitre qui devient « Prêt »). */
  flash?: boolean;
  id?: string;
  className?: string;
  style?: CSSProperties;
  children?: ReactNode;
};

const FICHE = "rounded-[var(--radius-fiche)]";

const VARIANTS: Record<CardVariant, string> = {
  plain: `bg-surface ${FICHE} border border-border shadow-[var(--shadow-card)] p-4 lg:p-5`,
  lined: `bg-surface fiche-lined ${FICHE} border border-border shadow-[var(--shadow-card)] py-5 pr-5 pl-11 lg:py-6 lg:pr-6`,
  dashed: `bg-transparent ${FICHE} border-2 border-dashed border-border-strong shadow-none p-4 lg:p-5`,
};

const INTERACTIVE =
  "flex items-center gap-3 transition-[background-color,transform] duration-100 ease-out " +
  "hover:bg-surface-2 active:scale-[.995] focus-visible:rounded-[var(--radius-fiche)]!";

/**
 * Carte / fiche (DESIGN.md §6.3).
 *
 * La couleur d'intercalaire est purement décorative : elle ne porte jamais de texte
 * ni de statut. Le `flash` est coupé en mouvement réduit (§10).
 */
export function Card({
  as: Tag = "div",
  variant = "plain",
  tab,
  tabStyle = "edge",
  tabLabel,
  interactive = false,
  href,
  flash = false,
  id,
  className = "",
  style,
  children,
  "aria-label": ariaLabel,
}: CardProps) {
  const hasEdge = Boolean(tab) && tabStyle === "edge";
  const hasTop = Boolean(tab) && tabStyle === "top";

  const classes = [
    "relative isolate",
    VARIANTS[variant],
    hasEdge ? "border-l-[6px]" : "",
    hasTop ? "mt-6 rounded-tl-none" : "",
    interactive ? INTERACTIVE : "",
    className,
  ]
    .filter(Boolean)
    .join(" ");

  const mergedStyle: CSSProperties | undefined = hasEdge ? { ...style, borderLeftColor: tab } : style;

  const inner = (
    <>
      {hasTop ? (
        <span
          aria-hidden
          className="absolute -top-6 -left-px flex h-6 max-w-[60%] items-center px-4 text-[0.75rem] leading-none font-bold text-highlight-contrast"
          style={{ background: tab, clipPath: "polygon(8% 0, 92% 0, 100% 100%, 0 100%)" }}
        >
          <span className="truncate">{tabLabel}</span>
        </span>
      ) : null}
      <FlashLayer active={flash} />
      {interactive ? (
        <>
          <div className="min-w-0 flex-1">{children}</div>
          <IconChevronRight className="shrink-0 text-fg-muted" />
        </>
      ) : (
        children
      )}
    </>
  );

  if (href) {
    const link = (
      <Link href={href} id={Tag === "li" ? undefined : id} aria-label={ariaLabel} className={classes} style={mergedStyle}>
        {inner}
      </Link>
    );
    return Tag === "li" ? (
      <li id={id} className="list-none">
        {link}
      </li>
    ) : (
      link
    );
  }

  return (
    <Tag id={id} aria-label={ariaLabel} className={classes} style={mergedStyle}>
      {inner}
    </Tag>
  );
}

/**
 * Fond success-soft posé sous le contenu (`-z-10` dans la carte `isolate`) :
 * tenu puis estompé sur 600 ms. Rejoué à chaque passage de `active` à `true`.
 */
function FlashLayer({ active }: { active: boolean }) {
  const reduce = useReducedMotion();
  if (!active || reduce) return null;
  return (
    <motion.span
      aria-hidden
      className="pointer-events-none absolute inset-0 -z-10 rounded-[inherit] bg-success-soft"
      initial={{ opacity: 1 }}
      animate={{ opacity: 0 }}
      transition={{ duration: 0.6, ease: [0.6, 0, 0.8, 1] }}
    />
  );
}
