import type { ReactNode } from "react";
import { IconAlert, IconCheck, IconClock, IconInfo } from "./icons";

export type AlertTone = "info" | "warning" | "danger" | "success";

const TONES: Record<AlertTone, { box: string; icon: string }> = {
  info: { box: "bg-primary-soft border-primary", icon: "text-primary" },
  warning: { box: "bg-warning-soft border-warning", icon: "text-warning" },
  danger: { box: "bg-danger-soft border-danger", icon: "text-danger" },
  success: { box: "bg-success-soft border-success", icon: "text-success" },
};

/** Icône par ton : Info, Clock (pause budget), Alert, Check. */
const ICONS: Record<AlertTone, typeof IconInfo> = {
  info: IconInfo,
  warning: IconClock,
  danger: IconAlert,
  success: IconCheck,
};

export type AlertProps = {
  tone: AlertTone;
  title?: string;
  children: ReactNode;
  /** Une action unique (bouton `ghost` ou `secondary` en `sm`). */
  action?: ReactNode;
  /** Région annoncée : `role="alert"` pour `danger`, `role="status"` sinon. */
  live?: boolean;
  /** Icône personnalisée (20 px), sinon celle du ton. */
  icon?: ReactNode;
  className?: string;
};

/**
 * Bannière (DESIGN.md §6.9). Une erreur dit toujours quoi faire : le texte ou l'action
 * proposent la suite.
 */
export function Alert({ tone, title, children, action, live = false, icon, className = "" }: AlertProps) {
  const Icon = ICONS[tone];
  const role = live ? (tone === "danger" ? "alert" : "status") : undefined;
  return (
    <div
      role={role}
      className={`flex items-start gap-3 rounded-[var(--radius-zone)] border-l-4 p-3.5 text-small text-fg ${TONES[tone].box} ${className}`.trim()}
    >
      <span aria-hidden className={`mt-0.5 inline-flex shrink-0 ${TONES[tone].icon}`}>
        {icon ?? <Icon size={20} />}
      </span>
      <div className="flex min-w-0 flex-1 flex-col gap-1">
        {title ? <p className="font-bold">{title}</p> : null}
        <div>{children}</div>
        {action ? <div className="mt-1.5 flex flex-wrap gap-2">{action}</div> : null}
      </div>
    </div>
  );
}
