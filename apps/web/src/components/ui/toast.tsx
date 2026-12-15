"use client";
import { AnimatePresence, motion } from "framer-motion";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { IconAlert, IconCheck } from "./icons";

type ToastTone = "default" | "success" | "danger";
type Toast = { id: number; text: string; tone: ToastTone };
type ToastApi = { show: (t: { text: string; tone?: ToastTone }) => void };

const ToastContext = createContext<ToastApi | null>(null);
const DURATION_MS = 4000;

/**
 * Toasts (DESIGN.md §6.13) : un seul visible à la fois, le nouveau remplace l'ancien.
 * Annoncé poliment aux lecteurs d'écran ; au-dessus de la barre d'onglets sur mobile.
 */
export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toast, setToast] = useState<Toast | null>(null);
  const nextId = useRef(0);

  const show = useCallback<ToastApi["show"]>(({ text, tone = "default" }) => {
    nextId.current += 1;
    setToast({ id: nextId.current, text, tone });
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast((t) => (t?.id === toast.id ? null : t)), DURATION_MS);
    return () => clearTimeout(timer);
  }, [toast]);

  const api = useMemo(() => ({ show }), [show]);

  return (
    <ToastContext.Provider value={api}>
      {children}
      <div
        role="status"
        aria-live="polite"
        className="pointer-events-none fixed inset-x-0 z-80 flex justify-center px-5 bottom-[calc(64px+env(safe-area-inset-bottom)+12px)] lg:bottom-6"
      >
        <AnimatePresence mode="wait">
          {toast && (
            <motion.div
              key={toast.id}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 8 }}
              transition={{ duration: 0.2, ease: [0.2, 0.8, 0.2, 1] }}
              className={`pointer-events-auto flex max-w-md items-center gap-2.5 rounded-[12px] px-4 py-3 text-small font-medium shadow-[var(--shadow-pop)] ${
                toast.tone === "danger"
                  ? "bg-danger text-white dark:bg-danger-soft dark:text-danger"
                  : "bg-fg text-bg dark:bg-surface-raised dark:text-fg"
              }`}
            >
              {toast.tone === "danger" ? (
                <IconAlert size={18} className="shrink-0" />
              ) : toast.tone === "success" ? (
                <IconCheck size={18} className="shrink-0" />
              ) : null}
              <span>{toast.text}</span>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  );
}

export function useToast(): ToastApi {
  const ctx = useContext(ToastContext);
  if (!ctx) throw new Error("useToast() doit être utilisé sous <ToastProvider>");
  return ctx;
}
