import { IconAlert, IconCheck } from "./icons";
import { pct } from "@/lib/ui/fr";

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

type ProgressBarProps = {
  /** Pourcentage 0–100 ; `null` ou absent = barre indéterminée. */
  value?: number | null;
  /** Nom accessible de la barre (« Envoi du fichier »), non affiché. */
  label: string;
  /** Valeur annoncée (« 64 % envoyés ») ; par défaut le pourcentage. Affichée à droite si indéterminée. */
  valueText?: string;
  /** `primary` : envoi en cours ; `success` : capsules prêtes. */
  tone?: "primary" | "success";
  /** Épaisseur en px. */
  size?: 4 | 6;
  /** Affiche le pourcentage (ou `valueText` si indéterminée) à droite de la barre. */
  showValue?: boolean;
  className?: string;
};

/**
 * Barre de progression (DESIGN.md §6.8). Déterminée : largeur animée en 200 ms et
 * pourcentage en mono à droite. Indéterminée : bande de 30 % qui glisse en 1,2 s,
 * figée à 40 % en mouvement réduit (le texte reste affiché).
 */
export function ProgressBar({
  value = null,
  label,
  valueText,
  tone = "primary",
  size = 6,
  showValue = true,
  className,
}: ProgressBarProps) {
  const determinate = typeof value === "number" && Number.isFinite(value);
  const v = determinate ? Math.min(100, Math.max(0, value)) : 0;
  const fill = tone === "success" ? "bg-success" : "bg-primary";
  const shown = determinate ? pct(v) : valueText;

  return (
    <div className={cx("flex items-center gap-3", className)}>
      <div
        role="progressbar"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={determinate ? Math.round(v) : undefined}
        aria-valuetext={valueText ?? (determinate ? pct(v) : undefined)}
        aria-busy={!determinate || undefined}
        className={cx("relative flex-1 overflow-hidden rounded-full bg-surface-2", size === 4 ? "h-1" : "h-1.5")}
      >
        {determinate ? (
          <div
            className={cx("h-full rounded-full transition-[width] duration-200 ease-[cubic-bezier(.2,.8,.2,1)]", fill)}
            style={{ width: `${v}%` }}
          />
        ) : (
          <div className={cx("progress-indeterminate h-full w-[30%] rounded-full", fill)} />
        )}
      </div>
      {showValue && shown && (
        <span
          aria-hidden
          className={cx("shrink-0", determinate ? "font-mono text-mono tnum text-fg-muted" : "text-small text-fg-muted")}
        >
          {shown}
        </span>
      )}
    </div>
  );
}

type StepperProps = {
  /** Libellés des étapes, dans l'ordre (« Envoi », « Lecture », « Chapitres »). */
  steps: readonly string[];
  /**
   * Index **à partir de 0** de l'étape en cours. Les étapes avant sont faites, celles après
   * à venir. Une valeur ≥ `steps.length` marque tout comme fait.
   */
  current: number;
  /** L'étape en cours a échoué (pastille rouge avec IconAlert). */
  failed?: boolean;
  className?: string;
};

/**
 * Étapes horizontales (DESIGN.md §6.8) : cercles de 24 px numérotés en mono, reliés par
 * un filet. Fait = coche verte, en cours = Bic plein, échec = alerte rouge. `<ol>` avec
 * `aria-current="step"` ; l'état de chaque étape est aussi écrit pour les lecteurs d'écran.
 */
export function Stepper({ steps, current, failed = false, className }: StepperProps) {
  return (
    <ol className={cx("flex w-full items-start", className)}>
      {steps.map((step, i) => {
        const state = i < current ? "done" : i === current ? (failed ? "failed" : "active") : "todo";
        return (
          <li
            key={step}
            aria-current={i === current ? "step" : undefined}
            className="relative flex flex-1 flex-col items-center gap-1.5 text-center"
          >
            {i > 0 && (
              <span
                aria-hidden
                className={cx(
                  "absolute top-[11px] right-[calc(50%+18px)] left-[calc(-50%+18px)] h-0.5 rounded-full",
                  i <= current ? "bg-success" : "bg-border-strong",
                )}
              />
            )}
            <span
              aria-hidden
              className={cx(
                "grid size-6 place-items-center rounded-full font-mono text-mono font-medium",
                state === "done" && "bg-success-soft text-success",
                state === "active" && "bg-primary text-primary-contrast",
                state === "failed" && "bg-danger-soft text-danger",
                state === "todo" && "border-[1.5px] border-border-strong text-fg-muted",
              )}
            >
              {state === "done" ? (
                <IconCheck size={14} strokeWidth={2.25} />
              ) : state === "failed" ? (
                <IconAlert size={14} strokeWidth={2.25} />
              ) : (
                i + 1
              )}
            </span>
            <span
              className={cx(
                "text-small",
                state === "active" && "font-bold text-fg",
                state === "failed" && "font-bold text-danger",
                state === "done" && "text-fg",
                state === "todo" && "text-fg-muted",
              )}
            >
              {step}
              {state === "done" && <span className="sr-only"> (terminé)</span>}
              {state === "failed" && <span className="sr-only"> (échec)</span>}
            </span>
          </li>
        );
      })}
    </ol>
  );
}

/**
 * Point vert pulsant suivi d'un texte (« Mise à jour automatique ») : signale un écran
 * qui se rafraîchit tout seul. Le point est figé en mouvement réduit.
 */
export function LiveDot({ label, className }: { label: string; className?: string }) {
  return (
    <span className={cx("inline-flex items-center gap-2 text-small text-fg-muted", className)}>
      <span aria-hidden className="size-2 shrink-0 rounded-full bg-success animate-pulse-dot motion-reduce:animate-none" />
      {label}
    </span>
  );
}
