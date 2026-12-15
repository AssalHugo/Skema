"use client";
import { useId, type ReactNode } from "react";
import { Button } from "./button";
import { Sheet } from "./sheet";

export type ConfirmDialogProps = {
  /** Ouverture contrôlée par le parent. */
  open: boolean;
  /** Annuler, Échap ou clic sur le fond. Ignoré pendant `loading`. */
  onClose: () => void;
  /** Action confirmée. Le parent ferme le dialogue (immédiatement ou après la requête). */
  onConfirm: () => void;
  /** Appelé quand le dialogue a fini de se fermer. */
  onClosed?: () => void;
  /** Question posée, ex. « Régénérer ce chapitre ? ». */
  title: string;
  /** Conséquence de l'action, ex. « Les capsules actuelles seront remplacées… ». */
  text: ReactNode;
  /** Libellé de l'action, ex. « Régénérer ». */
  confirmLabel: string;
  cancelLabel?: string;
  /** `danger` pour une action destructive (défaut), `primary` sinon. */
  tone?: "danger" | "primary";
  /** Action en cours : bouton de confirmation en Spinner, Annuler désactivé, fermeture bloquée. */
  loading?: boolean;
  /** Libellé pendant le chargement, ex. « Relance… ». */
  loadingLabel?: string;
};

/**
 * Dialogue de confirmation (DESIGN.md §6.12) : `<dialog>` natif, en bottom sheet sous 1024 px,
 * centré (400 px max) au-delà. Titre, texte, puis [Annuler] [Action].
 * Le focus initial va sur « Annuler », le choix sans risque.
 */
export function ConfirmDialog({
  open,
  onClose,
  onConfirm,
  onClosed,
  title,
  text,
  confirmLabel,
  cancelLabel = "Annuler",
  tone = "danger",
  loading = false,
  loadingLabel,
}: ConfirmDialogProps) {
  const titleId = useId();
  const textId = useId();
  const requestClose = () => {
    if (!loading) onClose();
  };

  return (
    <Sheet
      open={open}
      onClose={requestClose}
      onClosed={onClosed}
      desktop="center"
      labelledBy={titleId}
      describedBy={textId}
    >
      <div className="flex flex-col gap-2 px-5 lg:p-6">
        <h2 id={titleId} className="font-display text-heading text-fg">
          {title}
        </h2>
        <p id={textId} className="text-body text-fg-muted">
          {text}
        </p>
        <div className="mt-4 flex gap-3 lg:justify-end">
          <Button type="button" variant="secondary" onClick={requestClose} disabled={loading} className="flex-1 lg:flex-none">
            {cancelLabel}
          </Button>
          <Button
            type="button"
            variant={tone}
            onClick={onConfirm}
            loading={loading}
            loadingLabel={loadingLabel}
            className="flex-1 lg:flex-none"
          >
            {confirmLabel}
          </Button>
        </div>
      </div>
    </Sheet>
  );
}
