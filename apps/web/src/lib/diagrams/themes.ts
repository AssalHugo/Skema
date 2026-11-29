/**
 * Palettes thématiques des schémas 2D générés (client & serveur, pur).
 *
 * Chaque discipline / sujet adopte une ambiance cohérente (fond radial, grille
 * discrète, accent de focus, 5 couleurs de groupes harmonieuses) au lieu d'un
 * vert uniforme partout. Si le LLM ne précise pas `spec.theme` (ou pour une
 * capsule 1.2 déjà en base), le thème est déduit de façon déterministe du titre
 * et du vocabulaire du schéma.
 */
import type { DiagramSpec, DiagramTheme } from "@/lib/storyboard/types";
import { groupKey } from "./text";

export const DIAGRAM_THEMES = ["emerald", "ocean", "violet", "amber", "rose", "slate"] as const satisfies readonly DiagramTheme[];

export interface DiagramPalette {
  id: DiagramTheme;
  /** Fond uni de secours (et conteneur HTML). */
  background: string;
  /** Dégradé radial du canevas SVG (centre → milieu → bord). */
  bgCenter: string;
  bgMid: string;
  bgEdge: string;
  /** Base opaque sombre sous le dégradé des cartes de nœuds. */
  cardBase: string;
  /** Couleur de la trame de points (faible opacité). */
  dotColor: string;
  /** Couleur du titre et de la barre d'accent. */
  titleColor: string;
  /** Accent principal (focus, lien actif, ombre du panneau). */
  accent: string;
  /** Halo CSS du panneau dans le lecteur (`rgba(...)`). */
  panelShadow: string;
  /** Fond d'ambiance de la carte dans le lecteur quand ce schéma est affiché. */
  ambientRadial: string;
  /** Couleur des liens standards / actifs / spéciaux. */
  edgeStroke: string;
  activeEdgeStroke: string;
  inhibitColor: string;
  transportColor: string;
  /** 5 couleurs de groupes (dans l'ordre de première apparition). */
  groups: readonly [string, string, string, string, string];
}

export const THEME_PALETTES: Record<DiagramTheme, DiagramPalette> = {
  emerald: {
    id: "emerald",
    background: "#0b1713",
    bgCenter: "#14352b",
    bgMid: "#0d1c17",
    bgEdge: "#07100d",
    cardBase: "#0c1b16",
    dotColor: "rgba(167,243,208,0.11)",
    titleColor: "#ecfdf5",
    accent: "#34d399",
    panelShadow: "rgba(52,211,153,0.32)",
    ambientRadial: "radial-gradient(120% 80% at 50% 0%, #14332a 0%, #0a0a0a 62%)",
    edgeStroke: "rgba(226,232,240,0.68)",
    activeEdgeStroke: "#34d399",
    inhibitColor: "#fb7185",
    transportColor: "#38bdf8",
    groups: ["#34d399", "#38bdf8", "#fbbf24", "#f472b6", "#a78bfa"],
  },
  ocean: {
    id: "ocean",
    background: "#08121f",
    bgCenter: "#112a46",
    bgMid: "#0a1728",
    bgEdge: "#060d18",
    cardBase: "#0a1727",
    dotColor: "rgba(186,230,253,0.11)",
    titleColor: "#f0f9ff",
    accent: "#38bdf8",
    panelShadow: "rgba(56,189,248,0.32)",
    ambientRadial: "radial-gradient(120% 80% at 50% 0%, #102a45 0%, #090b10 62%)",
    edgeStroke: "rgba(226,232,240,0.68)",
    activeEdgeStroke: "#38bdf8",
    inhibitColor: "#fb7185",
    transportColor: "#2dd4bf",
    groups: ["#38bdf8", "#2dd4bf", "#818cf8", "#fbbf24", "#f472b6"],
  },
  violet: {
    id: "violet",
    background: "#100c1f",
    bgCenter: "#231942",
    bgMid: "#130f25",
    bgEdge: "#090713",
    cardBase: "#141026",
    dotColor: "rgba(221,214,254,0.11)",
    titleColor: "#f5f3ff",
    accent: "#a78bfa",
    panelShadow: "rgba(167,139,250,0.34)",
    ambientRadial: "radial-gradient(120% 80% at 50% 0%, #241944 0%, #0a090e 62%)",
    edgeStroke: "rgba(226,232,240,0.68)",
    activeEdgeStroke: "#a78bfa",
    inhibitColor: "#fb7185",
    transportColor: "#38bdf8",
    groups: ["#a78bfa", "#38bdf8", "#f472b6", "#34d399", "#fbbf24"],
  },
  amber: {
    id: "amber",
    background: "#16110a",
    bgCenter: "#302312",
    bgMid: "#1a140c",
    bgEdge: "#0e0b07",
    cardBase: "#1a140c",
    dotColor: "rgba(253,230,138,0.11)",
    titleColor: "#fffbeb",
    accent: "#fbbf24",
    panelShadow: "rgba(251,191,36,0.3)",
    ambientRadial: "radial-gradient(120% 80% at 50% 0%, #302210 0%, #0c0a08 62%)",
    edgeStroke: "rgba(241,236,226,0.68)",
    activeEdgeStroke: "#fbbf24",
    inhibitColor: "#fb7185",
    transportColor: "#38bdf8",
    groups: ["#fbbf24", "#fb923c", "#38bdf8", "#34d399", "#c084fc"],
  },
  rose: {
    id: "rose",
    background: "#170c12",
    bgCenter: "#341625",
    bgMid: "#1b0f16",
    bgEdge: "#0f080c",
    cardBase: "#1c1017",
    dotColor: "rgba(254,205,211,0.11)",
    titleColor: "#fff1f2",
    accent: "#fb7185",
    panelShadow: "rgba(251,113,133,0.32)",
    ambientRadial: "radial-gradient(120% 80% at 50% 0%, #351624 0%, #0d090b 62%)",
    edgeStroke: "rgba(241,229,233,0.68)",
    activeEdgeStroke: "#fb7185",
    inhibitColor: "#fda4af",
    transportColor: "#38bdf8",
    groups: ["#fb7185", "#f59e0b", "#38bdf8", "#c084fc", "#34d399"],
  },
  slate: {
    id: "slate",
    background: "#0c111b",
    bgCenter: "#1a2438",
    bgMid: "#101724",
    bgEdge: "#080c14",
    cardBase: "#111827",
    dotColor: "rgba(203,213,225,0.11)",
    titleColor: "#f8fafc",
    accent: "#60a5fa",
    panelShadow: "rgba(96,165,250,0.3)",
    ambientRadial: "radial-gradient(120% 80% at 50% 0%, #192438 0%, #090b10 62%)",
    edgeStroke: "rgba(226,232,240,0.68)",
    activeEdgeStroke: "#60a5fa",
    inhibitColor: "#fb7185",
    transportColor: "#38bdf8",
    groups: ["#60a5fa", "#34d399", "#fbbf24", "#c084fc", "#fb7185"],
  },
};

/**
 * Motif de mots-clés : chaque terme doit commencer un mot (frontière Unicode,
 * `\b` de JS ignorant les lettres accentuées) ; c'est un préfixe (`cellul` →
 * « cellule », « cellulaire ») sauf s'il finit par `$`, auquel cas il doit
 * être un mot entier (sigles et mots courts : `os`, `ph`, `adn`).
 */
function keywords(...terms: string[]): RegExp {
  const parts = terms.map((t) => (t.endsWith("$") ? `${t.slice(0, -1)}(?![\\p{L}\\p{N}])` : t));
  return new RegExp(`(?<![\\p{L}\\p{N}])(?:${parts.join("|")})`, "iu");
}

const THEME_KEYWORDS: [DiagramTheme, RegExp][] = [
  [
    "rose",
    keywords(
      "cardi", "c(?:oe|œ)ur", "sang", "art[eè]re", "veine", "immun", "anticorps", "lymphocyt", "cytokine",
      "inflammat", "cancer", "tumeur", "mapk$", "erk$", "kinase", "signalisation", "hormon", "insulin",
      "adr[eé]nal", "patholog", "infect", "virus", "viral",
    ),
  ],
  [
    "violet",
    keywords(
      "adn$", "arn$", "g[eé]n[eé]ti", "g[eè]nes?$", "g[eé]nom","mitose", "m[eé]iose", "chromosom", "prophase", "m[eé]taphase", "anaphase",
      "t[eé]lophase", "transcription", "traduction", "ribosom", "neuron", "synap", "cerveau", "cortex",
      "potentiel", "pharmac", "r[eé]cepteur", "rcpg$", "gaba$", "dopamin", "s[eé]rotonin",
    ),
  ],
  [
    "ocean",
    keywords(
      "cellul", "membran", "cytosol", "mitochondr", "noyau", "organite", "osmo", "diffusion", "respiration",
      "cha[iî]ne respiratoire", "gradient", "proton", "chimi", "mol[eé]cul", "atom", "acide", "base$", "ph$",
      "physique", "ondes?$", "optique", "fluide", "pression", "reins?$", "n[eé]phron", "poumon", "pulmonaire",
    ),
  ],
  [
    "amber",
    keywords(
      "anatom", "muscl", "os$", "squelett", "articulation", "[eé]nerg", "thermodynam", "chaleur", "g[eé]olog",
      "tectonique", "volcan", "histoire", "historique", "guerre", "si[eè]cle", "[eé]conom", "march[eé]",
      "monnaie", "pib$", "inflation", "fiscal",
    ),
  ],
  [
    "emerald",
    keywords(
      "krebs$", "glycolys", "m[eé]tabol", "photosynth", "calvin$", "chloroplast", "plante", "v[eé]g[eé]tal",
      "botani", "[eé]colog", "[eé]cosyst[eè]m", "enzym", "substrat", "pyruvate", "citrate", "oxaloac[eé]tate",
      "fermentation",
    ),
  ],
  [
    "slate",
    keywords(
      "droit", "lois?$", "contrat", "constitution", "jurid", "tribunal", "math", "th[eé]or[eè]me", "matrice",
      "fonction", "algorithm", "complexit[eé]", "r[eé]seau", "protocole", "logique", "philosoph",
    ),
  ],
];

function hashString(text: string): number {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619) >>> 0;
  return h;
}

/**
 * Résout la palette d'un schéma : priorité à `spec.theme`, puis détection par
 * mots-clés (titre, compartiments, groupes, libellés, contexte), puis hachage
 * déterministe afin d'éviter un rendu uniformément vert.
 */
export function resolveDiagramPalette(
  spec: Pick<DiagramSpec, "theme" | "title" | "nodes" | "compartments" | "template">,
  contextText?: string,
): DiagramPalette {
  if (spec.theme && spec.theme in THEME_PALETTES) return THEME_PALETTES[spec.theme];
  const corpus = [
    spec.title ?? "",
    contextText ?? "",
    ...(spec.compartments ?? []).map((c) => c.label),
    ...spec.nodes.flatMap((n) => [n.label, n.group ?? "", n.sublabel ?? ""]),
  ].join(" ");
  for (const [theme, pattern] of THEME_KEYWORDS) {
    if (pattern.test(corpus)) return THEME_PALETTES[theme];
  }
  const fallbackOrder: DiagramTheme[] = ["ocean", "violet", "amber", "rose", "emerald", "slate"];
  const key = `${spec.template}:${spec.title ?? spec.nodes[0]?.label ?? ""}`;
  return THEME_PALETTES[fallbackOrder[hashString(key) % fallbackOrder.length]];
}

/**
 * Couleur de chaque nœud selon son groupe, dans la palette du schéma.
 * `legend` donne, pour chaque groupe nommé, la couleur réellement utilisée par
 * ses nœuds (les nœuds sans groupe occupent aussi un index de palette).
 */
export function resolveNodeColors(
  spec: Pick<DiagramSpec, "theme" | "title" | "nodes" | "compartments" | "template">,
  contextText?: string,
): {
  palette: DiagramPalette;
  groups: string[];
  legend: { name: string; color: string }[];
  byNode: Record<string, { color: string; groupIndex: number; group?: string }>;
} {
  const palette = resolveDiagramPalette(spec, contextText);
  const keys: string[] = [];
  const displayNames: string[] = [];
  const byNode: Record<string, { color: string; groupIndex: number; group?: string }> = {};
  for (const n of spec.nodes) {
    const k = groupKey(n.group);
    let idx = keys.indexOf(k);
    if (idx < 0) {
      idx = keys.push(k) - 1;
      displayNames.push(n.group?.trim() ?? "");
    }
    const gi = idx % palette.groups.length;
    byNode[n.id] = { color: palette.groups[gi], groupIndex: gi, ...(displayNames[idx] ? { group: displayNames[idx] } : {}) };
  }
  const legend = displayNames.flatMap((name, idx) => (name ? [{ name, color: palette.groups[idx % palette.groups.length] }] : []));
  return { palette, groups: legend.map((l) => l.name), legend, byNode };
}
