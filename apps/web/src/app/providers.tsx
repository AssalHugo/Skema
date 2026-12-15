"use client";
import { MotionConfig } from "framer-motion";
import { ToastProvider } from "@/components/ui/toast";
import { PwaProvider } from "./pwa-provider";

/** Fournisseurs globaux : service worker, préférence de mouvement réduit, toasts. */
export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <PwaProvider>
      <MotionConfig reducedMotion="user">
        <ToastProvider>{children}</ToastProvider>
      </MotionConfig>
    </PwaProvider>
  );
}
