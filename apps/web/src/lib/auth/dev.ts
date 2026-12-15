import "server-only";
import { devEnv } from "@/lib/env";

/**
 * Accès aux « Détails techniques » (métriques, coûts, SSML, budget) : décidé
 * côté serveur uniquement. Toujours vrai en développement local ; en production,
 * réservé aux e-mails listés dans `SKEMA_DEV_EMAILS` (séparés par des virgules).
 */
export function isDeveloper(session: { user: { email: string } } | null): boolean {
  if (!session) return false;
  if (process.env.NODE_ENV === "development") return true;
  const list = devEnv()
    .SKEMA_DEV_EMAILS.split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  return list.includes(session.user.email.toLowerCase());
}
