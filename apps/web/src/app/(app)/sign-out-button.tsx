"use client";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { IconLogout } from "@/components/ui/icons";
import { signOut } from "@/lib/auth/client";

/**
 * Déconnexion : `signOut()` puis rafraîchissement de la route (les pages protégées
 * renvoient alors vers `/login`). Partagée par le bouton et la feuille Réglages.
 */
export function useSignOut() {
  const router = useRouter();
  const [pending, setPending] = useState(false);
  async function run() {
    setPending(true);
    try {
      await signOut();
      router.refresh();
    } finally {
      setPending(false);
    }
  }
  return { signOut: run, pending };
}

export function SignOutButton({ className }: { className?: string }) {
  const { signOut: run, pending } = useSignOut();
  return (
    <Button
      type="button"
      variant="danger"
      icon={<IconLogout />}
      loading={pending}
      onClick={run}
      className={className}
    >
      Se déconnecter
    </Button>
  );
}
