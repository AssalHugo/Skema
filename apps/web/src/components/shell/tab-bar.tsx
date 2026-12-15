import Link from "next/link";
import { Suspense } from "react";
import { NAV_ITEMS } from "./nav-items";
import { NavLink } from "./nav-link";

const TAB =
  "group flex min-h-16 min-w-[72px] max-w-[128px] flex-1 flex-col items-center justify-center gap-1 " +
  "text-fg-muted transition-colors duration-100 [-webkit-tap-highlight-color:transparent] " +
  "hover:text-fg aria-[current=page]:text-primary focus-visible:rounded-[12px]!";

const PILL =
  "flex h-8 w-14 items-center justify-center rounded-full transition-colors duration-200 " +
  "group-aria-[current=page]:bg-primary-soft";

function Tabs({ live }: { live: boolean }) {
  const L = live ? NavLink : Link;
  return NAV_ITEMS.map(({ href, label, Icon }) => (
    <L key={href} href={href} className={TAB}>
      <span aria-hidden className={PILL}>
        <Icon size={24} />
      </span>
      <span className="text-[0.75rem] leading-4 font-bold">{label}</span>
    </L>
  ));
}

/**
 * Barre d'onglets du bas, sous 1024 px (DESIGN.md §5.2) : 64 px plus la zone sûre,
 * libellés toujours visibles. L'onglet actif dépend du chemin : rendu dans un
 * `<Suspense>` dont le fallback est la même barre sans état actif.
 */
export function TabBar() {
  return (
    <nav
      aria-label="Navigation principale"
      className="fixed inset-x-0 bottom-0 z-40 border-t border-border bg-surface/90 pb-[max(env(safe-area-inset-bottom),12px)] backdrop-blur-md lg:hidden"
    >
      <div className="mx-auto flex h-16 max-w-[640px] items-stretch justify-around px-2">
        <Suspense fallback={<Tabs live={false} />}>
          <Tabs live />
        </Suspense>
      </div>
    </nav>
  );
}
