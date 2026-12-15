/** Couleur d'intercalaire d'un cours (décorative, DESIGN.md §4.3), stable pour un même id. */
export const TAB_VARS = ["--tab-1", "--tab-2", "--tab-3", "--tab-4", "--tab-5"] as const;

export function courseTab(id: string): string {
  let h = 0;
  for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return `var(${TAB_VARS[h % TAB_VARS.length]})`;
}

/** Nom court d'intercalaire : premier segment avant « · », 12 caractères max. */
export function courseShortName(title: string): string {
  const first = title.split("·")[0]?.trim() || title.trim();
  return first.length > 12 ? `${first.slice(0, 11)}…` : first;
}
