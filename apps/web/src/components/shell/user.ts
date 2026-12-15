/** Prénom affiché (« Salut Léa, … ») et initiale de l'avatar, sans jamais inventer de nom. */

/** Premier mot du nom, ou `null` si le nom est vide ou ressemble à un e-mail. */
export function firstName(name: string | null | undefined): string | null {
  const n = (name ?? "").trim();
  if (!n || n.includes("@")) return null;
  return n.split(/\s+/)[0] ?? null;
}

/** Initiale de l'avatar : celle du prénom, sinon celle de l'e-mail. */
export function initial(name: string | null | undefined, email: string): string {
  const source = firstName(name) ?? email.trim();
  return source.charAt(0).toLocaleUpperCase("fr-FR") || "?";
}
