/**
 * Métriques de texte des schémas générés, partagées par la mise en page
 * (serveur, elkjs) et le rendu SVG (client) : le découpage en lignes et les
 * dimensions sont recalculés à l'identique des deux côtés, sans mesure DOM.
 */
import type { DiagramNode } from "@/lib/storyboard/types";

/** Taille de police des libellés de nœuds, en unités du viewBox. */
export const NODE_FONT = 14.5;
export const NODE_LINE_HEIGHT = 18.5;
export const NODE_SUB_FONT = 11.2;
export const NODE_SUB_HEIGHT = 15;
export const NODE_BADGE_FONT = 11;
export const NODE_BADGE_HEIGHT = 16;
export const NODE_ICON_SLOT = 34;

/** Largeur moyenne de référence (compatibilité tests / estimations simples). */
export const CHAR_WIDTH = 8.6;
export const NODE_PAD_X = 16;
export const NODE_PAD_Y = 10;
export const NODE_MIN_WIDTH = 92;
/** Caractères par ligne au plus dans un nœud (40 caractères = 3 lignes). */
export const NODE_MAX_CHARS = 18;

export const EDGE_FONT = 12.2;
export const EDGE_CHAR_WIDTH = 7.2;
export const EDGE_LABEL_HEIGHT = 21;
export const EDGE_LABEL_PAD_X = 8;

export const TITLE_FONT = 16.5;
export const TITLE_HEIGHT = 34;
export const FORMULA_FONT = 20;
export const FORMULA_HEIGHT = 56;
export const SCALE_BAR_HEIGHT = 12;
export const LEGEND_HEIGHT = 28;

/**
 * Estime la largeur visuelle d'une chaîne en unités SVG (sans mesure DOM), en
 * distinguant les glyphes étroits, larges et les majuscules chassées.
 */
export function estimateTextWidth(
  text: string,
  fontSize: number,
  opts?: { bold?: boolean; uppercase?: boolean; letterSpacingEm?: number },
): number {
  const s = opts?.uppercase ? text.toUpperCase() : text;
  const boldFactor = opts?.bold ? 1.07 : 1;
  const track = (opts?.letterSpacingEm ?? 0) * fontSize;
  let total = 0;
  for (const ch of s) {
    let em = 0.56;
    if ("iIl1.,':;!|()[]· ".includes(ch)) em = 0.34;
    else if ("fjr t-/".includes(ch)) em = 0.42;
    else if ("WM@%ΩŒÆ".includes(ch)) em = 0.88;
    else if (/[A-ZÀ-Ý]/.test(ch)) em = 0.68;
    else if ("mwαβγδ→⇄⊣".includes(ch)) em = 0.74;
    total += fontSize * em * boldFactor + track;
  }
  return Math.ceil(total);
}

/**
 * Découpe un libellé en lignes d'au plus `maxChars` caractères : coupe en
 * priorité aux espaces puis après un tiret existant (`α-cétoglutarate`,
 * `acétyl-CoA`), et insère un trait d'union si un mot unique dépasse `maxChars`.
 */
export function wrapLabel(label: string, maxChars = NODE_MAX_CHARS): string[] {
  const lines: string[] = [];
  let line = "";
  const tokens: string[] = [];
  for (const raw of label.trim().split(/\s+/).filter(Boolean)) {
    if (raw.length > maxChars && raw.includes("-")) {
      const parts = raw.split(/(?<=-)/);
      tokens.push(...parts.filter(Boolean));
    } else {
      tokens.push(raw);
    }
  }
  for (let word of tokens) {
    while (word.length > maxChars) {
      if (line) {
        lines.push(line);
        line = "";
      }
      const cut = Math.max(1, maxChars - 1);
      lines.push(`${word.slice(0, cut)}-`);
      word = word.slice(cut);
    }
    if (!word) continue;
    const sep = !line ? "" : line.endsWith("-") ? "" : " ";
    if (!line) line = word;
    else if (line.length + sep.length + word.length <= maxChars) line += `${sep}${word}`;
    else {
      lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  return lines.length ? lines : [""];
}

/** Dimensions de la boîte d'un nœud (unités du viewBox). Accepte un libellé ou un `DiagramNode`. */
export function nodeSize(input: string | Pick<DiagramNode, "label" | "badge" | "sublabel" | "icon" | "role">): { w: number; h: number } {
  const node = typeof input === "string" ? { label: input } : input;
  const lines = wrapLabel(node.label);
  const labelW = Math.max(...lines.map((l) => estimateTextWidth(l, NODE_FONT, { bold: true })));
  const badgeW = node.badge ? estimateTextWidth(node.badge, NODE_BADGE_FONT, { bold: true }) : 0;
  const subW = node.sublabel ? estimateTextWidth(node.sublabel, NODE_SUB_FONT) : 0;
  const textW = Math.max(labelW, badgeW, subW);
  const iconExtra = node.icon ? NODE_ICON_SLOT : 0;
  const pillExtra = node.role === "start" || node.role === "end" ? 10 : 0;
  const textH =
    lines.length * NODE_LINE_HEIGHT +
    (node.sublabel ? NODE_SUB_HEIGHT + 2 : 0) +
    (node.badge ? NODE_BADGE_HEIGHT + 2 : 0);
  return {
    w: Math.max(NODE_MIN_WIDTH, Math.ceil(textW + iconExtra + pillExtra + 2 * NODE_PAD_X)),
    h: Math.max(node.icon ? 56 : 40, Math.ceil(textH + 2 * NODE_PAD_Y)),
  };
}

/** Dimensions de l'étiquette d'un lien (pastille pilule, une ligne). */
export function edgeLabelSize(label: string): { w: number; h: number } {
  const w = estimateTextWidth(label, EDGE_FONT, { bold: true });
  return { w: Math.max(36, Math.ceil(w + 2 * EDGE_LABEL_PAD_X)), h: EDGE_LABEL_HEIGHT };
}

export const edgeKey = (from: string, to: string) => `${from}->${to}`;

/** Clé de regroupement d'un nœud (insensible à la casse ; "" = sans groupe), partagée mise en page / rendu. */
export const groupKey = (group: string | null | undefined) => group?.trim().toLowerCase() ?? "";

/** Nombre de groupes nommés distincts (au sens de `groupKey`) : une légende est réservée à partir de 2. */
export function namedGroupCount(nodes: readonly Pick<DiagramNode, "group">[]): number {
  return new Set(nodes.map((n) => groupKey(n.group)).filter(Boolean)).size;
}

/** Rayon du médaillon bilan central d'un `cycle` (rendu) : la mise en page lui réserve au moins cette place. */
export const CYCLE_MEDALLION_R = 58;
