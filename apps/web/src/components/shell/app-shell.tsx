import type { ReactNode } from "react";
import { AppHeader } from "./app-header";
import { Sidebar } from "./sidebar";
import { TabBar } from "./tab-bar";

/**
 * Coquille des pages de l'app (DESIGN.md §5) : bande de barre d'état iOS, lien d'évitement,
 * en-tête collant + barre d'onglets sous 1024 px, barre latérale au-delà.
 *
 * Statique : seules les parties qui lisent la session (avatar, « Mes classeurs ») sont
 * dans un `<Suspense>`. Les pages fixent leur largeur de lecture (720 ou 1040 px) et
 * ne rendent pas de `<main>` : c'est celui du shell (`#contenu`).
 */
export function AppShell({ children }: { children: ReactNode }) {
  return (
    <>
      <a
        href="#contenu"
        className="sr-only z-[90] rounded-[var(--radius-btn)] bg-primary px-4 py-3 font-bold text-primary-contrast focus:not-sr-only focus:fixed focus:top-[calc(env(safe-area-inset-top)+8px)] focus:left-3 focus-visible:rounded-[var(--radius-btn)]!"
      >
        Aller au contenu
      </a>
      {/* Bande sous la barre d'état iOS (`black-translucent`), au-dessus de l'en-tête et de la barre latérale. */}
      <div aria-hidden className="statusbar-band pointer-events-none fixed inset-x-0 top-0 z-50" />
      <Sidebar />
      <div className="flex min-h-dvh flex-1 flex-col lg:pl-[264px]">
        <AppHeader />
        <main
          id="contenu"
          tabIndex={-1}
          className="mx-auto flex w-full flex-1 flex-col px-5 pt-4 pb-[calc(64px+max(env(safe-area-inset-bottom),12px)+24px)] focus-visible:outline-hidden! md:max-w-[640px] lg:max-w-none lg:px-8 lg:pt-[calc(env(safe-area-inset-top)+40px)] lg:pb-12"
        >
          {children}
        </main>
      </div>
      <TabBar />
    </>
  );
}
