"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ComponentProps } from "react";

export type NavLinkProps = Omit<ComponentProps<typeof Link>, "href"> & { href: string };

/** Actif si le chemin vaut `href`, ou commence par `href + "/"` (sauf pour `/`). */
export function isActivePath(pathname: string, href: string): boolean {
  if (pathname === href) return true;
  return href !== "/" && pathname.startsWith(`${href}/`);
}

/**
 * Lien de navigation (DESIGN.md §6.16) : pose `aria-current="page"` sur l'entrée active.
 * Le style actif se décrit dans `className` avec les variantes `aria-[current=page]:`
 * et `group-aria-[current=page]:`.
 *
 * `usePathname()` rend le lien dynamique sur les routes à paramètres (cacheComponents) :
 * l'appelant l'enveloppe dans un `<Suspense>` dont le fallback est le même `<Link>` sans état actif.
 */
export function NavLink({ href, ...props }: NavLinkProps) {
  const pathname = usePathname();
  const active = isActivePath(pathname, href);
  return <Link href={href} aria-current={active ? "page" : undefined} {...props} />;
}
