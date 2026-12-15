import type { ReactNode } from "react";
import { IconAlert, IconCheck, IconChevronDown, IconWrench } from "./icons";

export type DevDetailsProps = {
  /** Titre du bloc (défaut : « Détails techniques »). */
  title?: string;
  /** Variante sur une ligne, à poser en bas d'une fiche (chapitre, capsule). */
  inline?: boolean;
  /** Déplié au premier rendu. */
  defaultOpen?: boolean;
  className?: string;
  children: ReactNode;
};

/**
 * « Détails techniques » (DESIGN.md §6.14) : panneau dépliable `<details>` réservé aux
 * développeurs, style « post-it » en pointillés et police mono.
 *
 * Le parent ne le monte **que si le serveur a déterminé `isDev`** : on ne masque jamais en CSS.
 * Le contenu est typiquement une suite de `<DevRow>` (grille clé / valeur) et d'actions de dev.
 */
export function DevDetails({
  title = "Détails techniques",
  inline = false,
  defaultOpen = false,
  className = "",
  children,
}: DevDetailsProps) {
  if (inline) {
    return (
      <details
        open={defaultOpen}
        className={`group/dev mt-3 border-t border-dashed border-dev-border pt-2 font-mono text-mono text-fg ${className}`}
      >
        <DevSummary title={title} />
        <div className="mt-1 flex flex-col gap-1.5 rounded-[var(--radius-field)] border border-dashed border-dev-border bg-dev-bg p-3">
          {children}
        </div>
      </details>
    );
  }
  return (
    <details
      open={defaultOpen}
      className={`group/dev rounded-[var(--radius-zone)] border-[1.5px] border-dashed border-dev-border bg-dev-bg font-mono text-mono text-fg ${className}`}
    >
      <DevSummary title={title} className="px-4" />
      <div className="flex flex-col gap-1.5 border-t border-dashed border-dev-border px-4 pb-4 pt-3">{children}</div>
    </details>
  );
}

function DevSummary({ title, className = "" }: { title: string; className?: string }) {
  return (
    <summary
      className={`flex min-h-11 cursor-pointer list-none items-center gap-2 font-semibold select-none [&::-webkit-details-marker]:hidden ${className}`}
    >
      <IconWrench size={16} className="shrink-0 text-fg-muted" />
      <span className="min-w-0 flex-1">{title}</span>
      <IconChevronDown
        size={16}
        className="shrink-0 text-fg-muted transition-transform duration-200 ease-[cubic-bezier(.2,.8,.2,1)] group-open/dev:rotate-180"
      />
    </summary>
  );
}

export type DevRowProps = {
  /** Clé, ex. « Découpage ». */
  label: string;
  /** Valeur, ex. « signets du PDF ». */
  children: ReactNode;
  /** Remplace les anciens emoji de statut : coche verte, alerte orange ou rouge. */
  status?: "ok" | "warn" | "danger";
};

const STATUS = {
  ok: { icon: <IconCheck size={14} className="shrink-0 text-success" />, sr: "OK\u00a0: " },
  warn: { icon: <IconAlert size={14} className="shrink-0 text-warning" />, sr: "Attention\u00a0: " },
  danger: { icon: <IconAlert size={14} className="shrink-0 text-danger" />, sr: "Erreur\u00a0: " },
} as const;

/** Ligne clé / valeur d'un panneau `DevDetails`. Les valeurs longues (ids, URL) passent à la ligne. */
export function DevRow({ label, children, status }: DevRowProps) {
  const s = status ? STATUS[status] : null;
  return (
    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-0.5">
      <span className="text-fg-muted">{label}</span>
      <span className="inline-flex min-w-0 items-center gap-1.5 text-right break-all tnum">
        {s && (
          <>
            {s.icon}
            <span className="sr-only">{s.sr}</span>
          </>
        )}
        <span className="min-w-0">{children}</span>
      </span>
    </div>
  );
}
