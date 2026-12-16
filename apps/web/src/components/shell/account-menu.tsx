"use client";

import Link from "next/link";
import { useId, useRef, useState, type ReactNode } from "react";
import { useSignOut } from "@/app/(app)/sign-out-button";
import { IconBook, IconChevronRight, IconLogout, IconMore, IconPlay, IconWrench, Spinner } from "@/components/ui/icons";
import { Sheet } from "@/components/ui/sheet";
import { ThemeControl } from "@/components/ui/theme-control";

export type AccountMenuProps = {
  /** Prénom (jamais inventé) : `null` si le nom est vide ou ressemble à un e-mail. */
  firstName: string | null;
  /** Initiale de l'avatar. */
  initial: string;
  email: string;
  /** Décidé côté serveur (`isDeveloper`) : affiche l'entrée « Détails techniques ». */
  isDev: boolean;
  /** `header` : avatar 36 px de l'en-tête mobile ; `sidebar` : ligne en bas de la barre latérale. */
  placement: "header" | "sidebar";
};

function Avatar({ initial, size }: { initial: string; size: 36 | 40 }) {
  return (
    <span
      aria-hidden
      className={`flex shrink-0 items-center justify-center rounded-full bg-primary-soft font-display font-bold text-primary ${
        size === 36 ? "size-9 text-[1rem]" : "size-10 text-[1.125rem]"
      }`}
    >
      {initial}
    </span>
  );
}

const ROW =
  "flex min-h-12 w-full items-center gap-3 rounded-[10px] px-3 text-left text-body font-semibold " +
  "transition-colors duration-100 hover:bg-surface-2 focus-visible:rounded-[10px]! disabled:opacity-60";

function RowLink({ href, icon, onNavigate, children }: { href: string; icon: ReactNode; onNavigate: () => void; children: ReactNode }) {
  return (
    <Link href={href} onClick={onNavigate} className={`${ROW} text-fg`}>
      <span aria-hidden className="inline-flex shrink-0 text-fg-muted">
        {icon}
      </span>
      <span className="min-w-0 flex-1">{children}</span>
      <IconChevronRight aria-hidden className="shrink-0 text-fg-muted" />
    </Link>
  );
}

/**
 * Feuille Réglages (bottom sheet sous 1024 px) et popover de 280 px sur desktop
 * (DESIGN.md §6.15) : identité, apparence, démo, détails techniques (dev) et déconnexion.
 */
export function AccountMenu({ firstName, initial, email, isDev, placement }: AccountMenuProps) {
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const titleId = useId();
  const { signOut, pending } = useSignOut();
  const close = () => setOpen(false);

  return (
    <>
      {placement === "header" ? (
        <button
          ref={triggerRef}
          type="button"
          aria-label="Ouvrir les réglages"
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={() => setOpen(true)}
          className="-mr-1 flex size-11 items-center justify-center rounded-full focus-visible:rounded-full! [-webkit-tap-highlight-color:transparent]"
        >
          <Avatar initial={initial} size={36} />
        </button>
      ) : (
        <button
          ref={triggerRef}
          type="button"
          // Le nom accessible commence par le texte visible (WCAG 2.5.3).
          aria-label={`${firstName ?? email}, ouvrir les réglages`}
          aria-haspopup="dialog"
          aria-expanded={open}
          onClick={() => setOpen(true)}
          className="flex min-h-12 w-full items-center gap-3 rounded-[10px] px-2 text-left transition-colors duration-100 hover:bg-surface-2 focus-visible:rounded-[10px]!"
        >
          <Avatar initial={initial} size={36} />
          <span className="min-w-0 flex-1 truncate text-body font-semibold text-fg">{firstName ?? email}</span>
          <IconMore aria-hidden className="shrink-0 text-fg-muted" />
        </button>
      )}

      <Sheet open={open} onClose={close} labelledBy={titleId} desktop="anchor" anchorRef={triggerRef}>
        <div className="flex flex-col px-4 pb-2 lg:p-2">
          <div className="flex items-center gap-3 px-1 pb-4 lg:px-2 lg:pt-2 lg:pb-3">
            <Avatar initial={initial} size={40} />
            <div className="flex min-w-0 flex-col">
              <h2 id={titleId} className="truncate text-heading text-fg">
                {firstName ?? "Mon compte"}
              </h2>
              <p className="truncate text-small text-fg-muted">{email}</p>
            </div>
          </div>

          <hr className="border-border" />

          <ThemeControl className="px-1 py-4 lg:px-2 lg:py-3" />

          <hr className="border-border" />

          <div className="flex flex-col gap-1 pt-2">
            <RowLink href="/demo" icon={<IconPlay size={20} />} onNavigate={close}>
              Voir une capsule de démo
            </RowLink>
            {isDev && (
              <>
                <RowLink href="/admin" icon={<IconBook size={20} />} onNavigate={close}>
                  Vue admin
                </RowLink>
                <RowLink href="/dev" icon={<IconWrench size={20} />} onNavigate={close}>
                  Détails techniques
                </RowLink>
              </>
            )}
            <button
              type="button"
              onClick={signOut}
              disabled={pending}
              aria-busy={pending || undefined}
              className={`${ROW} text-danger`}
            >
              <span aria-hidden className="inline-flex shrink-0">
                {pending ? <Spinner size={20} /> : <IconLogout size={20} />}
              </span>
              Se déconnecter
            </button>
          </div>
        </div>
      </Sheet>
    </>
  );
}
