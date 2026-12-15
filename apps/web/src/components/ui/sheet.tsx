"use client";
import { AnimatePresence, motion, useDragControls, useReducedMotion, type PanInfo } from "framer-motion";
import { useEffect, useLayoutEffect, useRef, useSyncExternalStore, type ReactNode, type RefObject } from "react";

const DESKTOP_QUERY = "(min-width: 1024px)";
/** Distance (px) au-delà de laquelle un glissé vers le bas ferme la feuille. */
const DRAG_CLOSE_OFFSET = 80;
/** Vitesse (px/s) au-delà de laquelle un lancer vers le bas ferme la feuille, même court. */
const DRAG_CLOSE_VELOCITY = 600;
const GAP = 8;
const EASE_STANDARD = [0.2, 0.8, 0.2, 1] as const;
const EASE_IN = [0.4, 0, 1, 1] as const;

function subscribeDesktop(onChange: () => void) {
  const mq = window.matchMedia(DESKTOP_QUERY);
  mq.addEventListener("change", onChange);
  return () => mq.removeEventListener("change", onChange);
}

/** Vrai à partir de 1024 px (breakpoint `lg`). Toujours faux côté serveur. */
export function useIsDesktop(): boolean {
  return useSyncExternalStore(
    subscribeDesktop,
    () => window.matchMedia(DESKTOP_QUERY).matches,
    () => false,
  );
}

export type SheetProps = {
  /** Ouverture contrôlée par le parent. */
  open: boolean;
  /** Demande de fermeture : Échap, clic sur le fond, glissé vers le bas. Le parent repasse `open` à `false`. */
  onClose: () => void;
  /** Appelé quand la feuille a fini de se fermer (animation de sortie terminée, focus rendu au déclencheur). */
  onClosed?: () => void;
  /** Nom accessible du dialogue, si aucun titre visible n'est référencé par `labelledBy`. */
  label?: string;
  /** Id du titre visible qui nomme le dialogue. */
  labelledBy?: string;
  /** Id du texte qui décrit le dialogue. */
  describedBy?: string;
  /**
   * Présentation à partir de 1024 px : `center` (dialogue centré, 400 px max)
   * ou `anchor` (popover de 280 px ancré à `anchorRef`). Sous 1024 px, c'est toujours une bottom sheet.
   */
  desktop?: "center" | "anchor";
  /** Élément auquel le popover s'ancre sur desktop (avatar, bouton `⋯`). */
  anchorRef?: RefObject<HTMLElement | null>;
  /** Classes ajoutées au panneau. */
  className?: string;
  children: ReactNode;
};

/**
 * Feuille modale (DESIGN.md §6.12) bâtie sur `<dialog>` natif ouvert avec `showModal()` :
 * le navigateur piège le focus, rend le reste de la page inerte et gère Échap.
 *
 * - Sous 1024 px : bottom sheet `rounded-t-[20px]` avec poignée, fermable en glissant vers le bas
 *   (seuil 80 px) et marge basse `max(env(safe-area-inset-bottom), 16px)`.
 * - À partir de 1024 px : dialogue centré ou popover ancré (fond transparent).
 *
 * Le défilement de la page est bloqué tant que la feuille est ouverte et le focus revient
 * à l'élément qui l'a ouverte. En mouvement réduit, l'entrée et la sortie sont un simple fondu.
 */
export function Sheet({
  open,
  onClose,
  onClosed,
  label,
  labelledBy,
  describedBy,
  desktop = "center",
  anchorRef,
  className = "",
  children,
}: SheetProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const restoreFocusRef = useRef<HTMLElement | null>(null);
  const pointerDownOnBackdrop = useRef(false);
  const dragControls = useDragControls();
  const isDesktop = useIsDesktop();
  const reduceMotion = useReducedMotion();
  const anchored = isDesktop && desktop === "anchor";

  // Ouverture : showModal() + blocage du défilement de la page.
  useEffect(() => {
    if (!open) return;
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (!dialog.open) {
      restoreFocusRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
      dialog.showModal();
    }
    const root = document.documentElement;
    const previous = { overflow: root.style.overflow, paddingRight: root.style.paddingRight };
    // Compense la disparition de la barre de défilement pour éviter un saut de mise en page.
    const scrollbar = window.innerWidth - root.clientWidth;
    root.style.overflow = "hidden";
    if (scrollbar > 0) root.style.paddingRight = `${scrollbar}px`;
    return () => {
      root.style.overflow = previous.overflow;
      root.style.paddingRight = previous.paddingRight;
    };
  }, [open]);

  // Popover desktop : position calculée à partir du rectangle de l'ancre.
  useLayoutEffect(() => {
    const panel = panelRef.current;
    if (!open || !panel) return;
    if (!anchored || !anchorRef?.current) {
      panel.style.top = panel.style.bottom = panel.style.left = "";
      return;
    }
    const place = () => {
      const anchor = anchorRef.current;
      if (!anchor) return;
      const r = anchor.getBoundingClientRect();
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      const width = panel.offsetWidth;
      // Ancre dans la moitié droite : on aligne les bords droits, sinon les bords gauches.
      const preferred = r.left + r.width / 2 > vw / 2 ? r.right - width : r.left;
      panel.style.left = `${Math.max(GAP, Math.min(preferred, vw - width - GAP))}px`;
      // Ancre dans la moitié basse (avatar de la barre latérale) : le popover s'ouvre au-dessus.
      if (r.top + r.height / 2 > vh / 2) {
        panel.style.top = "";
        panel.style.bottom = `${vh - r.top + GAP}px`;
      } else {
        panel.style.bottom = "";
        panel.style.top = `${r.bottom + GAP}px`;
      }
    };
    place();
    window.addEventListener("resize", place);
    return () => window.removeEventListener("resize", place);
  }, [open, anchored, anchorRef]);

  function handleExitComplete() {
    const dialog = dialogRef.current;
    if (dialog?.open) dialog.close();
    const target = restoreFocusRef.current;
    restoreFocusRef.current = null;
    if (target?.isConnected) target.focus({ preventScroll: true });
    onClosed?.();
  }

  function handleDragEnd(_: unknown, info: PanInfo) {
    if (info.offset.y > DRAG_CLOSE_OFFSET || info.velocity.y > DRAG_CLOSE_VELOCITY) onClose();
  }

  const motionProps = reduceMotion
    ? {
        initial: { opacity: 0 },
        animate: { opacity: 1, transition: { duration: 0.12 } },
        exit: { opacity: 0, transition: { duration: 0.12 } },
      }
    : isDesktop
      ? {
          initial: { opacity: 0, scale: 0.98, y: anchored ? 4 : 8 },
          animate: { opacity: 1, scale: 1, y: 0, transition: { duration: 0.16, ease: EASE_STANDARD } },
          exit: { opacity: 0, scale: 0.98, transition: { duration: 0.12, ease: EASE_IN } },
        }
      : {
          initial: { y: "100%" },
          animate: { y: 0, transition: { type: "spring" as const, stiffness: 380, damping: 32 } },
          exit: { y: "100%", transition: { duration: 0.2, ease: EASE_IN } },
        };

  const desktopPanel = anchored
    ? "lg:fixed lg:w-[280px] lg:max-h-[calc(100dvh-32px)] lg:rounded-[var(--radius-btn)] lg:border lg:border-border"
    : "lg:w-full lg:max-w-[400px] lg:max-h-[calc(100dvh-48px)] lg:rounded-[var(--radius-sheet)]";

  return (
    <dialog
      ref={dialogRef}
      aria-label={labelledBy ? undefined : label}
      aria-labelledby={labelledBy}
      aria-describedby={describedBy}
      onCancel={(e) => {
        // Échap : on laisse le parent fermer pour jouer l'animation de sortie.
        e.preventDefault();
        onClose();
      }}
      onClose={() => {
        // Fermeture imposée par le navigateur alors que le parent la croit ouverte.
        if (open) onClose();
      }}
      onPointerDown={(e) => {
        pointerDownOnBackdrop.current = e.target === e.currentTarget;
      }}
      onClick={(e) => {
        if (pointerDownOnBackdrop.current && e.target === e.currentTarget) onClose();
        pointerDownOnBackdrop.current = false;
      }}
      className={`fixed inset-0 m-0 h-dvh max-h-none w-full max-w-none flex-col justify-end overflow-hidden bg-transparent p-0 text-fg open:flex lg:items-center lg:justify-center ${
        anchored ? "lg:backdrop:bg-transparent!" : ""
      }`}
    >
      <AnimatePresence onExitComplete={handleExitComplete}>
        {open && (
          <motion.div
            key="sheet-panel"
            ref={panelRef}
            {...motionProps}
            drag={isDesktop ? false : "y"}
            dragControls={dragControls}
            dragListener={false}
            dragConstraints={{ top: 0, bottom: 0 }}
            dragElastic={{ top: 0, bottom: 1 }}
            onDragEnd={handleDragEnd}
            className={`relative flex max-h-[85dvh] w-full flex-col rounded-t-[var(--radius-sheet)] bg-surface-raised pb-[max(env(safe-area-inset-bottom),16px)] shadow-[var(--shadow-pop)] lg:pb-0 ${desktopPanel} ${className}`}
          >
            {/* Poignée : seule zone de glissé, pour ne pas gêner le défilement du contenu. */}
            <div
              aria-hidden
              onPointerDown={(e) => dragControls.start(e)}
              className="flex shrink-0 cursor-grab touch-none justify-center pb-3 pt-3 active:cursor-grabbing lg:hidden"
            >
              <span className="h-1 w-9 rounded-full bg-border-strong" />
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">{children}</div>
          </motion.div>
        )}
      </AnimatePresence>
    </dialog>
  );
}
