/**
 * Contrat `storyboard_json` des capsules générées (moteur 2), consommé par le
 * lecteur Live Web Rendering (phase 3). Sans dépendance serveur : importable
 * par les composants client.
 *
 * Version 1.1 = contrat d'origine (`Architecture PWA Révision Vidéo IA.md`)
 * complété par `displaySegments`, `ssmlWithSub` et `quiz` (plan, phase 2).
 * Version 1.2 (phase 3.5) = 1.1 + schémas 2D générés (`generatedDiagrams`,
 * `generated_diagram`). Tous les champs ajoutés sont optionnels : une capsule
 * 1.1 reste lisible telle quelle.
 */

/** Un mot AFFICHÉ (écriture scientifique exacte : « ATP », « 37 °C »). */
export interface WordTimestamp {
  word: string;
  startMs: number;
  endMs: number;
}

/** Ligne de sous-titres : quelques mots, coupée en fin de phrase ou de proposition. */
export interface DisplaySegment {
  text: string;
  /** Index du premier mot dans `wordTimings` (inclus). */
  startWord: number;
  /** Index du dernier mot + 1 (exclu). */
  endWord: number;
  startMs: number;
  endMs: number;
  sceneIndex: number;
}

export type VisualType =
  | "diagram"
  | "generated_diagram"
  | "micro_scene"
  | "illustration"
  | "kinetic_text"
  | "comparison_card";

export type MicroScenePreset =
  | "atom_zoom"
  | "wave_transition"
  | "particle_emission"
  | "exponential_decay"
  | "flux_gradient";

export interface MicroSceneSpec {
  preset: MicroScenePreset;
  /** Palette thématique (résolue automatiquement selon le preset si absente). */
  theme?: DiagramTheme;
  /** Courte étiquette d'accent (ex. « Noyau atomique », « Demi-vie T »). */
  accentLabel?: string;
  /** Valeur clé ou formule principale (ex. « 99,9 % », « ΔE = hν »). */
  primaryValue?: string;
  /** Valeur secondaire ou échelle (ex. « 10⁻¹⁴ m », « λ = 656 nm »). */
  secondaryValue?: string;
  /** Nombre d'étapes / niveaux / demi-vies (2..6). */
  stepCount?: number;
}

// ---------------------------------------------------------------------------
// Schémas 2D générés (phase 3.5) : le LLM fournit la structure, le serveur la
// mise en page (elkjs) et les instants d'apparition, le lecteur un SVG pur.
// ---------------------------------------------------------------------------

export type DiagramTemplate =
  | "pathway"
  | "cycle"
  | "stages"
  | "compartments"
  | "hierarchy"
  | "equation"
  | "scale";

export type DiagramTheme = "emerald" | "ocean" | "violet" | "amber" | "rose" | "slate";

export type DiagramNodeRole = "start" | "end";

export type DiagramEdgeKind = "normal" | "inhibit" | "reversible" | "transport";

export type DiagramIcon =
  | "cell"
  | "dna"
  | "atp"
  | "membrane"
  | "enzyme"
  | "neuron"
  | "heart"
  | "molecule"
  | "prophase"
  | "metaphase"
  | "anaphase"
  | "telophase"
  | "cytokinesis"
  | "atom"
  | "wave"
  | "radiation"
  | "energy"
  | "shield"
  | "pill"
  | "flask"
  | "bell_curve"
  | "lung";

export interface DiagramCompartment {
  id: string;
  label: string;
  parentId?: string;
}

export interface DiagramNode {
  id: string;
  label: string;
  group?: string;
  /** Pastille courte sous le libellé (ex. « 6 C », « +2 ATP », « ~1 ms »). */
  badge?: string;
  /** Sous-libellé court (ex. « Plaque équatoriale » sur `stages`). */
  sublabel?: string;
  /** Rôle visuel : entrée ou sortie (forme pilule). */
  role?: DiagramNodeRole;
  /** Glyphe vectoriel issu d'une bibliothèque fermée (jamais dessiné par le LLM). */
  icon?: DiagramIcon;
  /** Compartiment parent (gabarit `compartments`). */
  compartmentId?: string;
  /** Position/amplitude normalisée 0..100 (gabarit `scale`). */
  scaleValue?: number;
}

export interface DiagramEdge {
  from: string;
  to: string;
  label?: string;
  /** Sémantique du lien : flèche normale, inhibition (⊣), réversible (⇄), transport. */
  kind?: DiagramEdgeKind;
}

export interface DiagramSpec {
  template: DiagramTemplate;
  /** Palette thématique adaptée à la discipline (résolue automatiquement si absente). */
  theme?: DiagramTheme;
  title?: string;
  /** Formule ou équation clé (gabarit `equation`, ex. « Ec = ΔE - El »). */
  formula?: string;
  /** Courts éléments de bilan (ex. médaillon central d'un `cycle` : « 2 CO₂ », « 3 NADH »). */
  summary?: string[];
  /** Conteneurs imbriqués pour le gabarit `compartments`. */
  compartments?: DiagramCompartment[];
  nodes: DiagramNode[];
  edges: DiagramEdge[];
}

export interface LayoutBox {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface EdgeArc {
  r: number;
  largeArc: 0 | 1;
  sweep: 0 | 1;
}

export interface EdgeLayout {
  points: [number, number][];
  label?: LayoutBox;
  /** Arc circulaire exact (gabarit `cycle`) entre `points[0]` et `points.at(-1)`. */
  arc?: EdgeArc;
  /** Courbe cubique douce (gabarit `hierarchy`). */
  curved?: boolean;
}

export interface CompartmentLayout extends LayoutBox {
  label: string;
  depth: number;
}

export interface ScaleTickLayout {
  nodeId: string;
  y: number;
  /** Ratio normalisé dans ]0, 1] pour la barre proportionnelle. */
  ratio: number;
}

export interface ScaleAxisLayout {
  x: number;
  y1: number;
  y2: number;
  ticks: ScaleTickLayout[];
}

/** Calculé côté serveur par elkjs, dans le repère du viewBox. */
export interface DiagramLayout {
  width: number;
  height: number;
  nodes: Record<string, LayoutBox>;
  /** Clé `edgeKey(from, to)` = "from->to". */
  edges: Record<string, EdgeLayout>;
  /** Boîtes des compartiments imbriqués (`compartments`). */
  compartments?: Record<string, CompartmentLayout>;
  /** Bandeau du titre éventuel (en haut du schéma). */
  title?: LayoutBox;
  /** Bandeau de formule clé (`equation`). */
  formula?: LayoutBox;
  /** Axe gradué et repères proportionnels (`scale`). */
  scaleAxis?: ScaleAxisLayout;
  /** Anneau de guidage et médaillon central éventuel (`cycle`). */
  center?: { cx: number; cy: number; r: number };
  /** Bandeau de légende réservé en bas quand ≥ 2 groupes existent. */
  legend?: LayoutBox;
}

export interface GeneratedDiagram {
  id: string;
  spec: DiagramSpec;
  layout: DiagramLayout;
  /** Instants d'apparition (ms), calculés côté serveur à partir de `wordTimings`. */
  reveal: { nodes: Record<string, number>; edges: Record<string, number> };
}

export interface CameraMotion {
  fromScale: number;
  toScale: number;
  /** Pourcentage 0..100 de la largeur du schéma. */
  focusX: number;
  /** Pourcentage 0..100 de la hauteur du schéma. */
  focusY: number;
}

export interface ComparisonCard {
  leftTitle: string;
  leftItems: string[];
  rightTitle: string;
  rightItems: string[];
}

export interface StoryboardScene {
  id: string;
  startMs: number;
  endMs: number;
  /** Mots de la scène dans `wordTimings` : [startWord, endWord[. */
  startWord: number;
  endWord: number;
  visualType: VisualType;
  diagramId?: string;
  diagramUrl?: string;
  /** Dimensions du WebP (cadrage de la caméra). */
  diagramWidth?: number;
  diagramHeight?: number;
  cameraMotion?: CameraMotion;
  /** 1.2 : schéma généré montré (référence `GeneratedStoryboard.generatedDiagrams`). */
  generatedDiagramId?: string;
  /** 1.2 : nœud du schéma généré cadré par la caméra. */
  focusNodeId?: string;
  calloutLabel?: string;
  highlightText?: string;
  comparison?: ComparisonCard;
  /** 1.3 (Piste 4) : micro-scène SVG paramétrique pilotée par `progress`. */
  microScene?: MicroSceneSpec;
}

export interface QuizQuestion {
  question: string;
  /** Exactement 4 choix, déjà mélangés. */
  choices: string[];
  correctIndex: number;
  explanation: string;
}

export interface GeneratedStoryboard {
  version: "1.1" | "1.2";
  totalDurationMs: number;
  hookTitle: string;
  /** Fin de la première phrase (accroche) : doit rester sous 5 s. */
  hookEndMs: number;
  audioUrl: string;
  audioMimeType: string;
  /** Script source annoté `[affiché|prononcé]` (source de vérité, régénération). */
  annotatedScript: string;
  /** SSML envoyé à la synthèse (`<sub alias>`, sans les marks). */
  ssmlWithSub: string;
  displaySegments: DisplaySegment[];
  scenes: StoryboardScene[];
  wordTimings: WordTimestamp[];
  quiz: QuizQuestion;
  /** 1.2 : schémas générés, déclarés une fois et référencés par les scènes. */
  generatedDiagrams?: GeneratedDiagram[];
}
