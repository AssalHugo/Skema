"use client";
import { useId, useRef, useState, type ChangeEvent, type DragEvent, type ReactNode, type Ref } from "react";
import { IconAlert, IconFile } from "./icons";
import { ProgressBar } from "./progress";
import { mo, NBSP, pct } from "@/lib/ui/fr";

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

/** Premier fichier sélectionné, puis remise à zéro de l'input pour pouvoir rechoisir le même. */
function takeFile(e: ChangeEvent<HTMLInputElement>): File | null {
  const file = e.target.files?.[0] ?? null;
  e.target.value = "";
  return file;
}

const hasFiles = (e: DragEvent) => Array.from(e.dataTransfer.types).includes("Files");

type DropzoneProps = {
  /** Valeur de l'attribut `accept` (`ACCEPT_ATTRIBUTE`). */
  accept: string;
  disabled?: boolean;
  /** Erreur de fichier affichée sous la zone (`role="alert"`). */
  error?: string | null;
  /** Appelé avec le fichier choisi, au sélecteur comme au glisser-déposer. La validation reste chez l'appelant. */
  onFile(file: File | null): void;
  /** Ref de l'input fichier, pour rouvrir le sélecteur depuis ailleurs (`ref.current?.click()`). */
  inputRef?: Ref<HTMLInputElement>;
  /** Ligne d'aide sous le titre. */
  hint?: ReactNode;
  id?: string;
  className?: string;
};

/**
 * Zone d'import (DESIGN.md §6.7) : un `<label>` enveloppe un input fichier `sr-only`,
 * donc la zone s'ouvre au clic, au toucher et au clavier (anneau de focus sur la zone).
 * Le glisser-déposer appelle le même `onFile` que le sélecteur.
 */
export function Dropzone({
  accept,
  disabled = false,
  error,
  onFile,
  inputRef,
  hint = `PDF, PowerPoint ou ODP · 300${NBSP}Mo max`,
  id,
  className,
}: DropzoneProps) {
  const autoId = useId();
  const inputId = id ?? `dropzone-${autoId}`;
  const titleId = `${inputId}-title`;
  const hintId = `${inputId}-hint`;
  const errorId = `${inputId}-error`;
  const [dragging, setDragging] = useState(false);
  // dragenter/dragleave se déclenchent aussi sur les enfants : on compte la profondeur.
  const depth = useRef(0);

  function onDragEnter(e: DragEvent<HTMLLabelElement>) {
    if (!hasFiles(e)) return;
    e.preventDefault();
    depth.current += 1;
    if (!disabled) setDragging(true);
  }

  function onDragOver(e: DragEvent<HTMLLabelElement>) {
    if (!hasFiles(e)) return;
    // Sans preventDefault, le navigateur ouvrirait le fichier au lieu de le déposer ici.
    e.preventDefault();
    e.dataTransfer.dropEffect = disabled ? "none" : "copy";
  }

  function onDragLeave(e: DragEvent<HTMLLabelElement>) {
    if (!hasFiles(e)) return;
    depth.current = Math.max(0, depth.current - 1);
    if (depth.current === 0) setDragging(false);
  }

  function onDrop(e: DragEvent<HTMLLabelElement>) {
    if (!hasFiles(e)) return;
    e.preventDefault();
    depth.current = 0;
    setDragging(false);
    if (disabled) return;
    onFile(e.dataTransfer.files[0] ?? null);
  }

  return (
    <div className={className}>
      <label
        htmlFor={inputId}
        data-dragging={dragging || undefined}
        onDragEnter={onDragEnter}
        onDragOver={onDragOver}
        onDragLeave={onDragLeave}
        onDrop={onDrop}
        className={cx(
          "group flex min-h-[200px] w-full flex-col items-center justify-center gap-2 px-5 py-6 text-center",
          "rounded-[var(--radius-zone)] border-2 border-dashed transition-colors duration-100",
          "has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-focus",
          disabled
            ? "cursor-not-allowed border-border-strong opacity-50"
            : cx(
                "cursor-pointer hover:border-primary hover:bg-primary-soft",
                "data-dragging:border-primary data-dragging:bg-primary-soft",
                error ? "border-danger" : "border-border-strong",
              ),
        )}
      >
        <input
          id={inputId}
          ref={inputRef}
          type="file"
          accept={accept}
          disabled={disabled}
          className="sr-only"
          aria-labelledby={titleId}
          aria-describedby={error ? `${hintId} ${errorId}` : hintId}
          aria-invalid={error ? true : undefined}
          onChange={(e) => onFile(takeFile(e))}
        />
        <IconFile
          size={32}
          className={cx(
            "text-fg-muted transition-transform duration-100",
            !disabled && "group-hover:-translate-y-0.5 group-hover:text-primary group-data-dragging:-translate-y-0.5 group-data-dragging:text-primary",
          )}
        />
        <span id={titleId} className="text-heading text-fg">
          {dragging ? (
            "Lâche ton fichier ici"
          ) : (
            <>
              <span className="lg:hidden">Choisis ton support de cours</span>
              <span className="hidden lg:inline">Dépose ton fichier ici ou parcours tes dossiers</span>
            </>
          )}
        </span>
        <span id={hintId} className="text-small text-fg-muted">
          {hint}
        </span>
      </label>
      {error && (
        <p id={errorId} role="alert" className="mt-2 flex items-start gap-1.5 text-small text-danger">
          <IconAlert size={16} className="mt-0.5 shrink-0" />
          <span>{error}</span>
        </p>
      )}
    </div>
  );
}

/** Extension en majuscules pour le badge (« PDF », « PPTX »), ou `null` si absente ou trop longue. */
function extensionBadge(name: string): string | null {
  const dot = name.lastIndexOf(".");
  if (dot <= 0 || dot === name.length - 1) return null;
  const ext = name.slice(dot + 1);
  return ext.length <= 4 ? ext.toUpperCase() : null;
}

/** Coupe le nom en deux : le début peut s'ellipser, la fin (≈ 8 car. + extension) reste visible. */
function splitName(name: string): [string, string] {
  const dot = name.lastIndexOf(".");
  const ext = dot > 0 ? name.slice(dot) : "";
  const tailLen = Math.min(name.length - ext.length, 8) + ext.length;
  const cut = name.length - tailLen;
  return cut > 4 ? [name.slice(0, cut), name.slice(cut)] : [name, ""];
}

type FileCardProps = {
  file: File;
  /**
   * Avec `onFile` (et `accept`), « Changer » rouvre un sélecteur propre à la carte et transmet
   * le nouveau fichier. Sinon, « Changer » appelle seulement `onChange` (par exemple pour
   * cliquer l'input de la `Dropzone` via son `inputRef`).
   */
  onFile?(file: File | null): void;
  accept?: string;
  onChange?(): void;
  /** Progression de l'envoi (0–100) ; `null` ou absent = pas de barre. */
  progress?: number | null;
  /** Erreur liée au fichier, affichée sous la carte. */
  error?: string | null;
  disabled?: boolean;
  className?: string;
};

/**
 * Fichier choisi (DESIGN.md §6.7) : badge de type, nom tronqué au milieu, taille en Mo et
 * bouton ghost « Changer ». Le nom complet reste lisible au survol et par les lecteurs d'écran.
 */
export function FileCard({ file, onFile, accept, onChange, progress = null, error, disabled = false, className }: FileCardProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const errorId = `${useId()}-error`;
  const badge = extensionBadge(file.name);
  const [head, tail] = splitName(file.name);
  const canChange = Boolean(onFile || onChange);

  function change() {
    if (onFile) inputRef.current?.click();
    onChange?.();
  }

  return (
    <div className={className}>
      <div
        className={cx(
          "flex flex-col gap-3 rounded-[var(--radius-fiche)] border bg-surface p-3 shadow-[var(--shadow-card)]",
          error ? "border-danger" : "border-border",
        )}
      >
        <div className="flex items-center gap-3">
          <span
            aria-hidden
            className="grid size-10 shrink-0 place-items-center rounded-[var(--radius-field)] bg-primary-soft font-mono text-[0.75rem] font-medium text-primary"
          >
            {badge ?? <IconFile size={20} />}
          </span>
          <div className="flex min-w-0 flex-1 flex-col">
            <span title={file.name} className="flex min-w-0 text-body font-medium text-fg">
              <span className="truncate">{head}</span>
              {tail && <span className="shrink-0 whitespace-pre">{tail}</span>}
            </span>
            <span className="text-small tnum text-fg-muted">{mo(file.size)}</span>
          </div>
          {canChange && (
            <button
              type="button"
              onClick={change}
              disabled={disabled}
              aria-label="Changer de fichier"
              aria-describedby={error ? errorId : undefined}
              className="min-h-11 shrink-0 rounded-[6px]! px-2 font-bold text-primary underline-offset-4 hover:underline disabled:cursor-not-allowed disabled:opacity-45 disabled:no-underline"
            >
              Changer
            </button>
          )}
        </div>
        {typeof progress === "number" && (
          <ProgressBar value={progress} size={4} label="Envoi du fichier" valueText={`${pct(progress)} envoyés`} />
        )}
      </div>
      {onFile && (
        <input
          ref={inputRef}
          type="file"
          accept={accept}
          tabIndex={-1}
          aria-hidden
          className="sr-only"
          onChange={(e) => onFile(takeFile(e))}
        />
      )}
      {error && (
        <p id={errorId} role="alert" className="mt-2 flex items-start gap-1.5 text-small text-danger">
          <IconAlert size={16} className="mt-0.5 shrink-0" />
          <span>{error}</span>
        </p>
      )}
    </div>
  );
}
