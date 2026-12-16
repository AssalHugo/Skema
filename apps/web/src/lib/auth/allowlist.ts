/**
 * Liste blanche d'e-mails autorisés à accéder à l'application (`ALLOWED_EMAILS`).
 * Comparaison insensible à la casse et aux espaces.
 */
export function parseAllowedEmails(raw: string): Set<string> {
  return new Set(
    raw
      .split(",")
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean),
  );
}

export function isEmailAllowed(email: string | null | undefined, allowedRaw: string): boolean {
  if (!email) return false;
  const normalized = email.trim().toLowerCase();
  if (!normalized) return false;
  return parseAllowedEmails(allowedRaw).has(normalized);
}
