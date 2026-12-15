import type { ReactNode } from "react";
import { duration, NBSP, nf } from "@/lib/ui/fr";
import { IconAlert, IconCheck, IconCircleDashed, IconClock, Spinner } from "./icons";

export type StatusKind = "course" | "chapter" | "episode";
export type PillTone = "neutral" | "warning" | "success" | "danger" | "primary";
type PillIcon = "spinner" | "alert" | "check" | "dashed" | "clock";

export type StatusProgress = { ready: number; total: number };

type PillSpec = { tone: PillTone; icon: PillIcon; label: string };

/**
 * Table de correspondance du §6.4. `null` : pas de pastille (cours prêt : la carte montre
 * la progression ; capsule prête : on affiche sa durée).
 */
function pillSpec(kind: StatusKind, status: string, progress?: StatusProgress): PillSpec | null {
  switch (kind) {
    case "course":
      if (status === "processing") return { tone: "warning", icon: "spinner", label: "Lecture du cours…" };
      if (status === "failed") return { tone: "danger", icon: "alert", label: "Lecture impossible" };
      return null;
    case "chapter":
      if (status === "pending") return { tone: "neutral", icon: "dashed", label: "À générer" };
      if (status === "processing") {
        const suffix = progress && progress.total > 0 ? `${NBSP}${progress.ready}/${progress.total}` : "";
        return { tone: "warning", icon: "spinner", label: `Préparation…${suffix}` };
      }
      if (status === "ready") return { tone: "success", icon: "check", label: "Prêt" };
      if (status === "failed") return { tone: "danger", icon: "alert", label: "Échec" };
      return null;
    case "episode":
      if (status === "pending") return { tone: "neutral", icon: "clock", label: "En attente" };
      if (status === "scripting") return { tone: "warning", icon: "spinner", label: "Écriture…" };
      if (status === "tts") return { tone: "warning", icon: "spinner", label: "Mise en voix…" };
      if (status === "failed") return { tone: "danger", icon: "alert", label: "Échec" };
      return null;
  }
}

/**
 * Libellé en langage courant d'un statut (« Préparation… 3/8 », « Mise en voix… »),
 * ou `null` quand le statut n'a pas de pastille. Utile pour les annonces `aria-live`.
 */
export function statusLabel(kind: StatusKind, status: string, progress?: StatusProgress): string | null {
  return pillSpec(kind, status, progress)?.label ?? null;
}

/** Libellé de la pastille « à revoir » : « 2 à revoir ». */
export function dueLabel(count: number): string {
  return `${nf.format(count)}${NBSP}à revoir`;
}

const TONES: Record<PillTone, string> = {
  neutral: "bg-surface-2 text-fg-muted",
  warning: "bg-warning-soft text-warning",
  success: "bg-success-soft text-success",
  danger: "bg-danger-soft text-danger",
  primary: "bg-primary-soft text-primary",
};

const SIZES = {
  sm: { box: "min-h-5 gap-1 px-2 text-[0.6875rem]", icon: 12 },
  md: { box: "min-h-6 gap-1.5 px-2.5 text-[0.75rem]", icon: 14 },
} as const;

function renderIcon(icon: PillIcon, size: number): ReactNode {
  switch (icon) {
    case "spinner":
      return <Spinner size={size} />;
    case "alert":
      return <IconAlert size={size} strokeWidth={2} />;
    case "check":
      return <IconCheck size={size} strokeWidth={2.25} />;
    case "dashed":
      return <IconCircleDashed size={size} strokeWidth={2} />;
    case "clock":
      return <IconClock size={size} strokeWidth={2} />;
  }
}

/** Pastille générique : icône + texte (la couleur ne porte jamais seule l'information). */
export function Pill({
  tone,
  icon,
  size = "md",
  className = "",
  children,
}: {
  tone: PillTone;
  icon: ReactNode;
  size?: "sm" | "md";
  className?: string;
  children: ReactNode;
}) {
  return (
    <span
      className={`inline-flex shrink-0 items-center rounded-full py-0.5 font-sans leading-none font-bold whitespace-nowrap ${SIZES[size].box} ${TONES[tone]} ${className}`.trim()}
    >
      <span aria-hidden className="inline-flex shrink-0">
        {icon}
      </span>
      {children}
    </span>
  );
}

export type StatusPillProps = {
  kind: StatusKind;
  status: string;
  /** Avancement d'un chapitre en préparation : « Préparation… 3/8 » si `total > 0`. */
  progress?: StatusProgress;
  /** Capsule prête : durée affichée en mono à la place de la pastille (« 58 s »). */
  durationSec?: number | null;
  size?: "sm" | "md";
  className?: string;
};

/**
 * Pastille de statut d'un cours, d'un chapitre ou d'une capsule (DESIGN.md §6.4).
 * Ne rend rien pour un cours prêt, ni pour une capsule prête sans durée connue.
 */
export function StatusPill({ kind, status, progress, durationSec, size = "md", className = "" }: StatusPillProps) {
  if (kind === "episode" && status === "ready") {
    const d = duration(durationSec);
    return d ? <span className={`font-mono text-mono text-fg-muted tnum ${className}`.trim()}>{d}</span> : null;
  }
  const spec = pillSpec(kind, status, progress);
  if (!spec) return null;
  return (
    <Pill tone={spec.tone} icon={renderIcon(spec.icon, SIZES[size].icon)} size={size} className={className}>
      {spec.label}
    </Pill>
  );
}

/** Pastille « 2 à revoir » d'un cours (primary-soft / primary, IconClock). Rien si `count <= 0`. */
export function DuePill({ count, size = "md", className = "" }: { count: number; size?: "sm" | "md"; className?: string }) {
  if (count <= 0) return null;
  return (
    <Pill tone="primary" icon={renderIcon("clock", SIZES[size].icon)} size={size} className={className}>
      {dueLabel(count)}
    </Pill>
  );
}
