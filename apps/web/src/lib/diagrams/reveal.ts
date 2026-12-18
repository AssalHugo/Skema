/**
 * Instants d'apparition des éléments d'un schéma généré, calculés côté serveur
 * à partir de l'horodatage de la voix-off (jamais laissés au LLM) :
 * - un nœud apparaît quand son libellé est prononcé dans l'une des scènes qui
 *   montrent le schéma (première occurrence ; repli sans parenthèses ou par mot
 *   distinctif dans la scène qui le cadre) ;
 * - repli déterministe sinon : ancrage sur la scène `focusNodeId` éventuelle,
 *   puis interpolation uniforme entre les voisins déjà placés (monotone, sans
 *   empilement sur un même instant) ;
 * - un lien apparaît avec le dernier de ses deux nœuds.
 * Module pur.
 */
import type { DiagramSpec, GeneratedDiagram, WordTimestamp } from "@/lib/storyboard/types";
import { displayText } from "@/lib/tts/ssml";
import { edgeKey } from "./text";

/** L'élément apparaît un peu avant le mot (le temps que l'œil le trouve). */
export const REVEAL_LEAD_MS = 150;

const STOPWORDS = new Set([
  "phase",
  "etape",
  "cycle",
  "voie",
  "cellule",
  "cellules",
  "proteine",
  "proteines",
  "recepteur",
  "recepteurs",
  "facteur",
  "systeme",
  "niveau",
  "entre",
  "vers",
  "dans",
  "pour",
  "avec",
  "sans",
]);

export interface RevealScene {
  startMs: number;
  endMs: number;
  /** Mots de la scène dans `wordTimings` : [startWord, endWord[. */
  startWord: number;
  endWord: number;
  /** Nœud éventuellement cadré par cette scène (sert d'ancre de secours). */
  focusNodeId?: string;
}

/** Forme comparable d'un mot : minuscules, sans accents, élision ni ponctuation. */
export function normalizeToken(word: string): string {
  return displayText(word)
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[’`´]/g, "'")
    .replace(/^(?:[ldjmnst]|qu|jusqu|lorsqu|puisqu)'/u, "")
    .replace(/[^\p{L}\p{N}]/gu, "");
}

export function labelTokens(label: string): string[] {
  return displayText(label)
    .split(/[\s\-–—/]+/u)
    .map(normalizeToken)
    .filter(Boolean);
}

/** Égalité tolérante au pluriel (-s, -x). */
function sameToken(a: string, b: string): boolean {
  if (a === b) return true;
  const [s, l] = a.length < b.length ? [a, b] : [b, a];
  return s.length >= 3 && l.length === s.length + 1 && l.startsWith(s) && /[sx]$/.test(l);
}

/** Index du premier mot où la suite `tokens` commence, dans [from, to[, ou -1. */
export function findTokens(words: readonly string[], tokens: readonly string[], from: number, to: number): number {
  if (!tokens.length) return -1;
  for (let i = from; i + tokens.length <= to; i++) {
    let k = 0;
    while (k < tokens.length && sameToken(words[i + k], tokens[k])) k++;
    if (k === tokens.length) return i;
  }
  return -1;
}

function searchInScenes(
  scenes: readonly RevealScene[],
  flat: readonly { token: string; word: number }[],
  tokens: readonly string[],
  wordTimings: readonly WordTimestamp[],
  want: readonly string[],
): number | null {
  if (!want.length) return null;
  for (const s of scenes) {
    const from = flat.findIndex((f) => f.word >= s.startWord);
    if (from < 0) continue;
    let to = flat.findIndex((f) => f.word >= s.endWord);
    if (to < 0) to = flat.length;
    const at = findTokens(tokens, want, from, to);
    if (at >= 0) return Math.max(s.startMs, wordTimings[flat[at].word].startMs - REVEAL_LEAD_MS);
  }
  return null;
}

/**
 * `scenes` : les scènes qui montrent ce schéma, dans l'ordre de la capsule
 * (au moins une). Renvoie les instants (ms) de chaque nœud et de chaque lien.
 */
export function computeReveal(
  spec: DiagramSpec,
  scenes: readonly RevealScene[],
  wordTimings: readonly WordTimestamp[],
): GeneratedDiagram["reveal"] {
  const first = scenes[0];
  if (!first) throw new Error("computeReveal : aucune scène ne montre ce schéma");
  const last = scenes.at(-1)!;
  const flat: { token: string; word: number }[] = [];
  wordTimings.forEach((w, i) => {
    for (const t of labelTokens(w.word)) flat.push({ token: t, word: i });
  });
  const tokens = flat.map((f) => f.token);

  // 1. Recherche dans la voix-off : libellé complet, puis sans parenthèses, puis mot distinctif.
  const found: (number | null)[] = spec.nodes.map((n) => {
    const exact = searchInScenes(scenes, flat, tokens, wordTimings, labelTokens(n.label));
    if (exact !== null) return exact;

    const stripped = n.label.replace(/\([^)]*\)/g, " ").trim();
    if (stripped && stripped !== n.label) {
      const noParen = searchInScenes(scenes, flat, tokens, wordTimings, labelTokens(stripped));
      if (noParen !== null) return noParen;
    }

    const distinctive = labelTokens(stripped || n.label)
      .filter((t) => t.length >= 5 && !STOPWORDS.has(t))
      .sort((a, b) => b.length - a.length);
    for (const kw of distinctive) {
      const focusScenes = scenes.filter((s) => s.focusNodeId === n.id);
      const hit = searchInScenes(focusScenes.length ? focusScenes : scenes, flat, tokens, wordTimings, [kw]);
      if (hit !== null) return hit;
    }

    if (n.sublabel) {
      const subHit = searchInScenes(scenes, flat, tokens, wordTimings, labelTokens(n.sublabel));
      if (subHit !== null) return subHit;
      const subDistinctive = labelTokens(n.sublabel)
        .filter((t) => t.length >= 5 && !STOPWORDS.has(t))
        .sort((a, b) => b.length - a.length);
      for (const kw of subDistinctive) {
        const focusScenes = scenes.filter((s) => s.focusNodeId === n.id);
        const hit = searchInScenes(focusScenes.length ? focusScenes : scenes, flat, tokens, wordTimings, [kw]);
        if (hit !== null) return hit;
      }
    }
    return null;
  });

  // 2. Ancre de secours : si un nœud manquant est le `focusNodeId` d'une scène, on le cale au début de cette scène
  //    à condition que cela préserve la monotonie vis-à-vis des nœuds déjà trouvés.
  const times = [...found];
  spec.nodes.forEach((n, i) => {
    if (times[i] !== null) return;
    const focusScene = scenes.find((s) => s.focusNodeId === n.id);
    if (!focusScene) return;
    const prevMax = Math.max(first.startMs, ...times.slice(0, i).filter((x): x is number => x !== null));
    const nextMin = times.slice(i + 1).find((x): x is number => x !== null);
    if (focusScene.startMs >= prevMax && (nextMin === undefined || focusScene.startMs <= nextMin)) {
      times[i] = Math.round(focusScene.startMs);
    }
  });

  // 3. Repli par plages contiguës de nœuds non placés : interpolation uniforme entre
  //    l'ancre précédente et l'ancre suivante (évite tout écrasement sur un même instant).
  const totalEnd = last.endMs;
  let idx = 0;
  while (idx < times.length) {
    if (times[idx] !== null) {
      idx++;
      continue;
    }
    const runStart = idx;
    while (idx < times.length && times[idx] === null) idx++;
    const runEnd = idx - 1;
    const count = runEnd - runStart + 1;

    const prevTime = runStart > 0 ? times[runStart - 1] : null;
    const nextTime = idx < times.length ? times[idx] : null;
    const lo = prevTime ?? first.startMs;
    const hi = nextTime !== null ? Math.max(lo, nextTime) : Math.max(lo, totalEnd);

    for (let k = 0; k < count; k++) {
      // Après une ancre : répartition stricte dans ]lo, hi[ (jamais sur l'instant de l'ancre).
      // Début de liste non ancré : premier élément dès `first.startMs`, puis pas de (hi - lo) / count.
      const t = prevTime !== null ? lo + ((hi - lo) * (k + 1)) / (count + 1) : lo + ((hi - lo) * k) / count;
      times[runStart + k] = Math.round(t);
    }
  }

  const nodes: Record<string, number> = {};
  spec.nodes.forEach((n, i) => (nodes[n.id] = Math.round(times[i]!)));
  const edges: Record<string, number> = {};
  for (const e of spec.edges) edges[edgeKey(e.from, e.to)] = Math.max(nodes[e.from] ?? 0, nodes[e.to] ?? 0);
  return { nodes, edges };
}

export interface NodeMention {
  nodeId: string;
  /** Index du premier mot de la mention dans `wordTimings`. */
  word: number;
  startMs: number;
}

/**
 * Toutes les mentions des nœuds dans la plage de mots [startWord, endWord[ :
 * libellé complet, sinon sans parenthèses, sinon mot distinctif (≥ 5 lettres).
 * Sert à la caméra et au spotlight, qui suivent ce qui est dit (pas seulement
 * la première apparition). Triées par instant.
 */
export function nodeMentions(
  spec: Pick<DiagramSpec, "nodes">,
  wordTimings: readonly WordTimestamp[],
  startWord: number,
  endWord: number,
): NodeMention[] {
  const flat: { token: string; word: number }[] = [];
  for (let i = Math.max(0, startWord); i < Math.min(endWord, wordTimings.length); i++) {
    for (const t of labelTokens(wordTimings[i].word)) flat.push({ token: t, word: i });
  }
  const tokens = flat.map((f) => f.token);
  const taken = new Set<number>();
  const out: NodeMention[] = [];
  const collect = (nodeId: string, want: string[]): boolean => {
    let hit = false;
    let from = 0;
    while (want.length) {
      const at = findTokens(tokens, want, from, tokens.length);
      if (at < 0) break;
      const range = Array.from({ length: want.length }, (_, k) => at + k);
      if (!range.some((k) => taken.has(k))) {
        range.forEach((k) => taken.add(k));
        const word = flat[at].word;
        out.push({ nodeId, word, startMs: wordTimings[word].startMs });
        hit = true;
      }
      from = at + 1;
    }
    return hit;
  };
  // Libellés les plus longs d'abord : « ADN polymérase » avant « ADN ».
  const nodes = [...spec.nodes].sort((a, b) => labelTokens(b.label).length - labelTokens(a.label).length);
  for (const n of nodes) {
    if (collect(n.id, labelTokens(n.label))) continue;
    const stripped = n.label.replace(/\([^)]*\)/g, " ").trim();
    if (stripped && stripped !== n.label && collect(n.id, labelTokens(stripped))) continue;
    const distinctive = labelTokens(stripped || n.label)
      .filter((t) => t.length >= 5 && !STOPWORDS.has(t))
      .sort((a, b) => b.length - a.length);
    for (const kw of distinctive) if (collect(n.id, [kw])) break;
  }
  return out.sort((a, b) => a.word - b.word);
}
