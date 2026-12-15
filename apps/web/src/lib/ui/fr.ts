/** Typographie et formats français de l'interface (DESIGN.md §3.3). */

/** Espace fine insécable (U+202F) : avant ; ! ? % et dans les nombres. */
export const NNBSP = " ";
/** Espace insécable (U+00A0) : avant : et à l'intérieur des guillemets « ». */
export const NBSP = " ";

/**
 * Pose les espaces insécables françaises dans une chaîne dynamique (titre de quiz,
 * message d'API) : fine avant ; ! ? %, insécable avant : (sauf heure « 1:12 ») et dans « ».
 * Idempotente ; laisse intactes les URL et les heures.
 */
export function fr(s: string): string {
  const SP = "[ \\u00a0\\u202f]*";
  return s
    .replace(new RegExp(`(\\S)${SP}([;!?%]+)(?![\\w/=&])`, "g"), (_m, before: string, p: string) => `${before}${NNBSP}${p}`)
    .replace(new RegExp(`(\\S)${SP}:(?![\\d/])`, "g"), (m, before: string) => (/\d/.test(before) ? m : `${before}${NBSP}:`))
    .replace(new RegExp(`«${SP}`, "g"), `«${NBSP}`)
    .replace(new RegExp(`${SP}»`, "g"), `${NBSP}»`);
}

export const nf = new Intl.NumberFormat("fr-FR");

export const pct = (n: number) => `${Math.round(n)}${NNBSP}%`;

export const eur = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" });

/** Taille de fichier en mégaoctets : « 42,8 Mo ». */
export const mo = (bytes: number) =>
  `${new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 }).format(bytes / 1_000_000)}${NBSP}Mo`;

/** Durée courte : « 58 s », « 1 min 05 ». Vide si inconnue. */
export function duration(sec: number | null | undefined): string {
  if (!sec || sec <= 0) return "";
  const s = Math.round(sec);
  return s < 60 ? `${s}${NBSP}s` : `${Math.floor(s / 60)}${NBSP}min${NBSP}${String(s % 60).padStart(2, "0")}`;
}

/** Durée estimée arrondie à la minute supérieure : « ≈ 12 min ». */
export const minutes = (sec: number) => `≈${NBSP}${Math.max(1, Math.ceil(sec / 60))}${NBSP}min`;

/** Eyebrow de date : « mardi 15 décembre » (à passer en majuscules par CSS). */
export const dayEyebrow = (d = new Date()) =>
  new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: "Europe/Paris" }).format(d);

export const shortDate = (d: Date) =>
  new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", timeZone: "Europe/Paris" }).format(d);

/** « 1 capsule », « 12 capsules ». */
export const plural = (n: number, one: string, many: string) => `${nf.format(n)}${NBSP}${n > 1 ? many : one}`;

/** Vitesse de lecture : « 1,25× ». */
export const rateLabel = (r: number) => `${String(r).replace(".", ",")}×`;
