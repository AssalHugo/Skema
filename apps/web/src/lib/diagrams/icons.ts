/**
 * Bibliothèque fermée de mini-glyphes vectoriels (28×28) pour les nœuds
 * scientifiques (ex. étapes de mitose, organites, biomolécules). Le LLM ne
 * choisit qu'un identifiant de token ; il ne dessine jamais de SVG libre.
 */
import type { DiagramIcon } from "@/lib/storyboard/types";

export const DIAGRAM_ICONS = [
  "cell",
  "dna",
  "atp",
  "membrane",
  "enzyme",
  "neuron",
  "heart",
  "molecule",
  "prophase",
  "metaphase",
  "anaphase",
  "telophase",
  "cytokinesis",
  "atom",
  "wave",
  "radiation",
  "energy",
  "shield",
  "pill",
  "flask",
  "bell_curve",
  "lung",
] as const satisfies readonly DiagramIcon[];

export type IconPrimitive =
  | { kind: "circle"; cx: number; cy: number; r: number; fill?: boolean; dash?: string; opacity?: number; sw?: number }
  | { kind: "ellipse"; cx: number; cy: number; rx: number; ry: number; dash?: string; opacity?: number; sw?: number }
  | { kind: "line"; x1: number; y1: number; x2: number; y2: number; dash?: string; opacity?: number; sw?: number }
  | { kind: "path"; d: string; fill?: boolean; dash?: string; opacity?: number; sw?: number };

export const ICON_GLYPHS: Record<DiagramIcon, readonly IconPrimitive[]> = {
  prophase: [
    { kind: "circle", cx: 14, cy: 14, r: 11.5, dash: "3 2", sw: 1.3 },
    { kind: "path", d: "M9 10 L13 18 M13 10 L9 18 M16 11 L20 17 M20 11 L16 17", sw: 1.6 },
  ],
  metaphase: [
    { kind: "circle", cx: 14, cy: 14, r: 11.5, opacity: 0.55, sw: 1.2 },
    { kind: "line", x1: 14, y1: 3, x2: 14, y2: 25, dash: "2 2", opacity: 0.55, sw: 1 },
    { kind: "path", d: "M11 8 L17 11 M17 8 L11 11 M11 13 L17 16 M17 13 L11 16 M11 18 L17 21 M17 18 L11 21", sw: 1.5 },
  ],
  anaphase: [
    { kind: "ellipse", cx: 14, cy: 14, rx: 12.5, ry: 10, opacity: 0.55, sw: 1.2 },
    { kind: "path", d: "M10 9 L6 14 L10 19 M18 9 L22 14 L18 19", sw: 1.7 },
  ],
  telophase: [
    {
      kind: "path",
      d: "M8 6 C3 6 2 11 2 14 C2 17 3 22 8 22 C11 22 12.5 18 14 18 C15.5 18 17 22 20 22 C25 22 26 17 26 14 C26 11 25 6 20 6 C17 6 15.5 10 14 10 C12.5 10 11 6 8 6 Z",
      sw: 1.3,
    },
    { kind: "circle", cx: 8, cy: 14, r: 2.8, fill: true, opacity: 0.6 },
    { kind: "circle", cx: 20, cy: 14, r: 2.8, fill: true, opacity: 0.6 },
  ],
  cytokinesis: [
    { kind: "circle", cx: 8, cy: 14, r: 6.2, sw: 1.4 },
    { kind: "circle", cx: 20.5, cy: 14, r: 6.2, sw: 1.4 },
    { kind: "circle", cx: 8, cy: 14, r: 2.1, fill: true },
    { kind: "circle", cx: 20.5, cy: 14, r: 2.1, fill: true },
  ],
  cell: [
    { kind: "circle", cx: 14, cy: 14, r: 11.5, sw: 1.4 },
    { kind: "circle", cx: 13, cy: 14, r: 4.5, fill: true, opacity: 0.35 },
    { kind: "circle", cx: 13, cy: 14, r: 4.5, sw: 1.3 },
    { kind: "circle", cx: 20, cy: 10, r: 1.4, fill: true, opacity: 0.8 },
  ],
  dna: [
    { kind: "path", d: "M8 4 C8 10 20 10 20 14 C20 18 8 18 8 24", sw: 1.6 },
    { kind: "path", d: "M20 4 C20 10 8 10 8 14 C8 18 20 18 20 24", sw: 1.6, opacity: 0.7 },
    { kind: "line", x1: 10, y1: 7, x2: 18, y2: 7, sw: 1.1, opacity: 0.6 },
    { kind: "line", x1: 10, y1: 21, x2: 18, y2: 21, sw: 1.1, opacity: 0.6 },
  ],
  atp: [
    { kind: "path", d: "M16 3 L7 15 H14 L12 25 L21 13 H14 Z", fill: true, opacity: 0.3 },
    { kind: "path", d: "M16 3 L7 15 H14 L12 25 L21 13 H14 Z", sw: 1.5 },
  ],
  membrane: [
    { kind: "path", d: "M3 10 Q14 6 25 10 M3 18 Q14 14 25 18", sw: 1.5 },
    { kind: "line", x1: 8, y1: 10, x2: 8, y2: 17, sw: 1.1, opacity: 0.6 },
    { kind: "line", x1: 14, y1: 8.5, x2: 14, y2: 15.5, sw: 1.1, opacity: 0.6 },
    { kind: "line", x1: 20, y1: 10, x2: 20, y2: 17, sw: 1.1, opacity: 0.6 },
  ],
  enzyme: [
    { kind: "path", d: "M14 4 A10 10 0 1 0 23.5 17 L15 14 L23.5 11 A10 10 0 0 0 14 4 Z", fill: true, opacity: 0.25 },
    { kind: "path", d: "M14 4 A10 10 0 1 0 23.5 17 L15 14 L23.5 11 A10 10 0 0 0 14 4 Z", sw: 1.4 },
  ],
  neuron: [
    { kind: "circle", cx: 9, cy: 14, r: 4, sw: 1.4 },
    { kind: "path", d: "M13 14 H22 M22 14 L25 11 M22 14 L25 17 M6 11 L3 8 M6 17 L3 20", sw: 1.5 },
  ],
  heart: [
    { kind: "path", d: "M14 23 C7 18 4 14 4 9.8 A4.8 4.8 0 0 1 14 8 A4.8 4.8 0 0 1 24 9.8 C24 14 21 18 14 23 Z", fill: true, opacity: 0.28 },
    { kind: "path", d: "M14 23 C7 18 4 14 4 9.8 A4.8 4.8 0 0 1 14 8 A4.8 4.8 0 0 1 24 9.8 C24 14 21 18 14 23 Z", sw: 1.4 },
  ],
  molecule: [
    { kind: "circle", cx: 14, cy: 14, r: 3.2, fill: true, opacity: 0.4 },
    { kind: "circle", cx: 14, cy: 14, r: 3.2, sw: 1.4 },
    { kind: "circle", cx: 6, cy: 8, r: 2.2, sw: 1.3 },
    { kind: "circle", cx: 22, cy: 8, r: 2.2, sw: 1.3 },
    { kind: "circle", cx: 14, cy: 23, r: 2.2, sw: 1.3 },
    { kind: "path", d: "M8 9.5 L11.5 12 M20 9.5 L16.5 12 M14 17.2 L14 20.8", sw: 1.2 },
  ],
  atom: [
    { kind: "circle", cx: 14, cy: 14, r: 2.3, fill: true },
    { kind: "ellipse", cx: 14, cy: 14, rx: 11, ry: 4.5, sw: 1.3 },
    { kind: "path", d: "M6 6 C10 10 18 18 22 22", sw: 1.2, opacity: 0.7 },
    { kind: "path", d: "M22 6 C18 10 10 18 6 22", sw: 1.2, opacity: 0.7 },
  ],
  wave: [
    { kind: "path", d: "M2 14 Q6 5 10 14 T18 14 T26 14", sw: 1.7 },
    { kind: "line", x1: 2, y1: 14, x2: 26, y2: 14, dash: "2 2", sw: 1, opacity: 0.45 },
  ],
  radiation: [
    { kind: "circle", cx: 14, cy: 14, r: 2.2, fill: true },
    { kind: "path", d: "M14 14 L9 5.5 A10 10 0 0 1 19 5.5 Z", fill: true, opacity: 0.75 },
    { kind: "path", d: "M14 14 L23.5 14 A10 10 0 0 1 19 22.5 Z", fill: true, opacity: 0.75 },
    { kind: "path", d: "M14 14 L9 22.5 A10 10 0 0 1 4.5 14 Z", fill: true, opacity: 0.75 },
  ],
  energy: [
    { kind: "circle", cx: 14, cy: 14, r: 10.5, sw: 1.3, opacity: 0.5 },
    { kind: "path", d: "M15.5 6 L9.5 15 H14 L12.5 22 L18.5 13 H14 Z", fill: true, opacity: 0.35 },
    { kind: "path", d: "M15.5 6 L9.5 15 H14 L12.5 22 L18.5 13 H14 Z", sw: 1.4 },
  ],
  shield: [
    { kind: "path", d: "M14 3.5 L23 7 V13.5 C23 19 19 22.8 14 24.5 C9 22.8 5 19 5 13.5 V7 Z", fill: true, opacity: 0.22 },
    { kind: "path", d: "M14 3.5 L23 7 V13.5 C23 19 19 22.8 14 24.5 C9 22.8 5 19 5 13.5 V7 Z", sw: 1.5 },
  ],
  pill: [
    { kind: "path", d: "M8 20 C6 18 6 15 8 13 L11.5 9.5 L18.5 16.5 L15 20 C13 22 10 22 8 20 Z", fill: true, opacity: 0.3 },
    { kind: "path", d: "M8 20 C6 18 6 15 8 13 L13 8 C15 6 18 6 20 8 C22 10 22 13 20 15 L15 20 C13 22 10 22 8 20 Z", sw: 1.4 },
    { kind: "line", x1: 11.5, y1: 9.5, x2: 18.5, y2: 16.5, sw: 1.3 },
  ],
  flask: [
    { kind: "path", d: "M7.5 18 L5.5 22 C4.9 23.2 5.7 24.5 7 24.5 H21 C22.3 24.5 23.1 23.2 22.5 22 L20.5 18 Z", fill: true, opacity: 0.28 },
    { kind: "path", d: "M11 4 H17 M12 4 V10 L5.5 22 C4.9 23.2 5.7 24.5 7 24.5 H21 C22.3 24.5 23.1 23.2 22.5 22 L16 10 V4", sw: 1.4 },
    { kind: "line", x1: 7.5, y1: 18, x2: 20.5, y2: 18, sw: 1.2, opacity: 0.7 },
  ],
  bell_curve: [
    { kind: "path", d: "M3 22 C7 22 9 7 14 7 C19 7 21 22 25 22 Z", fill: true, opacity: 0.22 },
    { kind: "path", d: "M3 22 C7 22 9 7 14 7 C19 7 21 22 25 22", sw: 1.6 },
    { kind: "line", x1: 3, y1: 22, x2: 25, y2: 22, sw: 1.2, opacity: 0.55 },
    { kind: "line", x1: 14, y1: 6, x2: 14, y2: 22, dash: "2 2", sw: 1.1, opacity: 0.6 },
  ],
  lung: [
    { kind: "path", d: "M14 4 V11 M14 11 L10 14 M14 11 L18 14", sw: 1.5 },
    { kind: "path", d: "M11.5 10 C8 10 5 13 5 18 C5 21.5 7 23.5 9.5 23.5 C11 23.5 12 22 12 20 V11.5 C12 10.5 11.8 10 11.5 10 Z", fill: true, opacity: 0.25 },
    { kind: "path", d: "M11.5 10 C8 10 5 13 5 18 C5 21.5 7 23.5 9.5 23.5 C11 23.5 12 22 12 20 V11.5 C12 10.5 11.8 10 11.5 10 Z", sw: 1.4 },
    { kind: "path", d: "M16.5 10 C20 10 23 13 23 18 C23 21.5 21 23.5 18.5 23.5 C17 23.5 16 22 16 20 V11.5 C16 10.5 16.2 10 16.5 10 Z", fill: true, opacity: 0.25 },
    { kind: "path", d: "M16.5 10 C20 10 23 13 23 18 C23 21.5 21 23.5 18.5 23.5 C17 23.5 16 22 16 20 V11.5 C16 10.5 16.2 10 16.5 10 Z", sw: 1.4 },
  ],
};
