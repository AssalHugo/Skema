"use client";
import { useEffect, useId, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { IconMore } from "./icons";
import { Sheet } from "./sheet";

export type MenuItem = {
  /** Libellé de l'action, ex. « Régénérer les capsules… ». */
  label: string;
  /** Exécutée une fois le menu refermé (le focus est déjà revenu au bouton `⋯`). */
  onSelect: () => void;
  /** Icône 20 px facultative, à gauche du libellé. */
  icon?: ReactNode;
  tone?: "default" | "danger";
  disabled?: boolean;
};

export type MenuProps = {
  /** Nom accessible du bouton, ex. « Plus d'actions pour Métabolisme énergétique ». */
  label: string;
  items: MenuItem[];
  /** Titre affiché en tête de la feuille mobile (ex. le titre du chapitre). */
  title?: string;
  /** Classes ajoutées au bouton `⋯`. */
  className?: string;
  disabled?: boolean;
};

/**
 * Menu `⋯` (DESIGN.md §6.12) : bouton icône 44 × 44 qui ouvre une liste d'actions secondaires,
 * en bottom sheet sous 1024 px et en popover ancré au bouton au-delà.
 *
 * Clavier : flèches haut / bas, Début / Fin pour se déplacer, Entrée ou Espace pour choisir,
 * Échap ou Tab pour refermer. L'action choisie s'exécute après la fermeture, ce qui permet
 * d'enchaîner sur un `ConfirmDialog` sans perdre le focus.
 */
export function Menu({ label, items, title, className = "", disabled }: MenuProps) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const pendingAction = useRef<(() => void) | null>(null);
  const menuId = useId();
  const titleId = useId();

  // À l'ouverture, le focus va sur la première action disponible.
  useEffect(() => {
    if (!open) return;
    const first = items.findIndex((item) => !item.disabled);
    itemRefs.current[first === -1 ? 0 : first]?.focus();
    // On ne refocalise pas si la liste change pendant que le menu est ouvert.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  function focusAt(index: number) {
    const count = items.length;
    if (count === 0) return;
    itemRefs.current[(index + count) % count]?.focus();
  }

  function handleKeyDown(e: KeyboardEvent<HTMLDivElement>) {
    const current = itemRefs.current.findIndex((el) => el === document.activeElement);
    switch (e.key) {
      case "ArrowDown":
        e.preventDefault();
        focusAt(current + 1);
        break;
      case "ArrowUp":
        e.preventDefault();
        focusAt(current === -1 ? -1 : current - 1);
        break;
      case "Home":
        e.preventDefault();
        focusAt(0);
        break;
      case "End":
        e.preventDefault();
        focusAt(items.length - 1);
        break;
      case "Tab":
        e.preventDefault();
        setOpen(false);
        break;
    }
  }

  function select(item: MenuItem) {
    if (item.disabled) return;
    pendingAction.current = item.onSelect;
    setOpen(false);
  }

  function runPendingAction() {
    const action = pendingAction.current;
    pendingAction.current = null;
    action?.();
  }

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        disabled={disabled}
        onClick={() => setOpen(true)}
        className={`inline-flex size-11 shrink-0 items-center justify-center rounded-[var(--radius-btn)] text-fg-muted transition-colors duration-100 hover:bg-surface-2 hover:text-fg disabled:cursor-not-allowed disabled:opacity-45 ${className}`}
      >
        <IconMore size={20} />
      </button>
      <Sheet
        open={open}
        onClose={() => setOpen(false)}
        onClosed={runPendingAction}
        desktop="anchor"
        anchorRef={triggerRef}
        label={title ? undefined : label}
        labelledBy={title ? titleId : undefined}
      >
        {title && (
          <p id={titleId} className="truncate px-5 pb-2 text-small font-semibold text-fg-muted lg:sr-only">
            {title}
          </p>
        )}
        <div
          id={menuId}
          role="menu"
          aria-label={label}
          onKeyDown={handleKeyDown}
          className="flex flex-col gap-1 px-3 lg:p-1.5"
        >
          {items.map((item, i) => (
            <button
              key={item.label}
              ref={(el) => {
                itemRefs.current[i] = el;
              }}
              type="button"
              role="menuitem"
              tabIndex={-1}
              aria-disabled={item.disabled || undefined}
              onClick={() => select(item)}
              className={`flex min-h-11 w-full items-center gap-3 rounded-[var(--radius-btn)] px-3 text-left text-body font-medium transition-colors duration-100 hover:bg-surface-2 focus-visible:bg-surface-2 aria-disabled:cursor-not-allowed aria-disabled:opacity-45 ${
                item.tone === "danger" ? "text-danger" : "text-fg"
              }`}
            >
              {item.icon && (
                <span aria-hidden className="inline-flex shrink-0">
                  {item.icon}
                </span>
              )}
              <span className="min-w-0 flex-1">{item.label}</span>
            </button>
          ))}
        </div>
      </Sheet>
    </>
  );
}
