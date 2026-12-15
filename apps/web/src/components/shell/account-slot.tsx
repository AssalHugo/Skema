import Link from "next/link";
import { buttonClass } from "@/components/ui/button";
import { isDeveloper } from "@/lib/auth/dev";
import { AccountMenu } from "./account-menu";
import { getShellSession } from "./data";
import { firstName, initial } from "./user";

/**
 * Avatar et feuille Réglages, lus depuis la session (à rendre dans un `<Suspense>`).
 * Sans session : simple lien « Se connecter » (les pages se chargent de rediriger).
 */
export async function AccountSlot({ placement }: { placement: "header" | "sidebar" }) {
  const session = await getShellSession();
  if (!session) {
    return (
      <Link href="/login" className={buttonClass({ variant: "ghost", size: "sm" })}>
        Se connecter
      </Link>
    );
  }
  const { name, email } = session.user;
  return (
    <AccountMenu
      placement={placement}
      firstName={firstName(name)}
      initial={initial(name, email)}
      email={email}
      isDev={isDeveloper(session)}
    />
  );
}
