import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { AccountSlot } from "./account-slot";
import { Logo } from "./logo";

/**
 * En-tête collant sous 1024 px (DESIGN.md §5.2) : logotype à gauche, avatar à droite
 * (ouvre la feuille Réglages). Le lien retour des sous-pages est rendu par la page
 * elle-même en tête de son contenu (`<BackLink>`), le layout ne connaissant pas le parent.
 */
export function AppHeader() {
  return (
    <header className="sticky top-0 z-30 bg-bg/90 pt-[env(safe-area-inset-top)] backdrop-blur-md lg:hidden">
      <div className="mx-auto flex h-14 w-full items-center justify-between gap-3 px-5 md:max-w-[640px]">
        <Logo className="text-[1.375rem] leading-none" />
        <Suspense fallback={<Skeleton className="size-9 rounded-full!" />}>
          <AccountSlot placement="header" />
        </Suspense>
      </div>
    </header>
  );
}
