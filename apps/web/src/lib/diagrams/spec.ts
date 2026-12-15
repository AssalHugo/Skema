/**
 * Schéma Zod des schémas 2D proposés par le LLM (phase 3.5) : une STRUCTURE
 * (nœuds, liens, compartiments éventuels, thème), jamais un dessin.
 * Bornes : 2 à 12 nœuds, libellés de 40 caractères au plus, références vérifiées.
 */
import { z } from "zod";
import type { DiagramEdgeKind, DiagramNodeRole, DiagramSpec, DiagramTemplate } from "@/lib/storyboard/types";
import { displayText } from "@/lib/tts/ssml";
import { DIAGRAM_ICONS } from "./icons";
import { DIAGRAM_THEMES } from "./themes";

export const DIAGRAM_TEMPLATES = [
  "pathway",
  "cycle",
  "stages",
  "compartments",
  "hierarchy",
  "equation",
  "scale",
] as const satisfies readonly DiagramTemplate[];
export const DIAGRAM_NODE_ROLES = ["start", "end"] as const satisfies readonly DiagramNodeRole[];
export const DIAGRAM_EDGE_KINDS = ["normal", "inhibit", "reversible", "transport"] as const satisfies readonly DiagramEdgeKind[];
export const DIAGRAM_NODES = { min: 2, max: 12 } as const;
export const DIAGRAM_LABEL_MAX = 40;
export const DIAGRAM_FORMULA_MAX = 60;
export const DIAGRAM_EDGE_LABEL_MAX = 24;
export const DIAGRAM_BADGE_MAX = 16;
export const DIAGRAM_SUBLABEL_MAX = 32;
export const DIAGRAM_SUMMARY_MAX = 4;
export const DIAGRAM_COMPARTMENTS_MAX = 6;
/** Schémas générés par capsule au plus. */
export const MAX_GENERATED_DIAGRAMS = 2;

export const DiagramSpecInput = z.object({
  ref: z.string().describe("Référence G1, G2…, utilisée par les scènes (generatedDiagramRef)"),
  template: z
    .enum(DIAGRAM_TEMPLATES)
    .describe(
      "pathway = flux/cascade ; cycle = boucle fermée ; stages = étapes numérotées ; compartments = boîtes imbriquées ; hierarchy = arbre ; equation = formule clé + termes annotés ; scale = échelle graduée / ordres de grandeur / pénétration",
    ),
  theme: z
    .enum(DIAGRAM_THEMES)
    .nullish()
    .describe(
      "Palette adaptée au thème du cours (varier ! ne pas mettre emerald partout) : emerald (métabolisme/écologie), ocean (cellule/chimie/physique), violet (génétique/neuro/pharma), amber (énergie/anatomie/éco/histoire), rose (cardio/immuno/signalisation), slate (maths/droit/général)",
    ),
  title: z.string().nullable().describe("Titre court du schéma (40 caractères max), ou null"),
  formula: z
    .string()
    .nullish()
    .describe(
      `Uniquement pour template = equation : la formule ou équation clé exacte (${DIAGRAM_FORMULA_MAX} caractères max, ex. 'Ec = ΔE - El' ou 'T = ln(2) / λ'), sinon null`,
    ),
  summary: z
    .array(z.string())
    .max(DIAGRAM_SUMMARY_MAX)
    .nullish()
    .describe("Pour cycle surtout : 2 à 4 bilans très courts affichés au centre (ex. ['2 CO₂', '3 NADH', '1 GTP']), ou null"),
  compartments: z
    .array(
      z.object({
        id: z.string().describe("Identifiant court sans espace (ex. cytosol, mito, matrice)"),
        label: z.string().describe("Nom court du compartiment (ex. Cytosol, Mitochondrie)"),
        parentId: z.string().nullish().describe("id du compartiment parent si imbriqué, sinon null"),
      }),
    )
    .max(DIAGRAM_COMPARTMENTS_MAX)
    .nullish()
    .describe("Uniquement pour template = compartments : zones imbriquées contenant les nœuds, sinon null"),
  nodes: z
    .array(
      z.object({
        id: z.string().describe("Identifiant court sans espace (ex. glucose, g6p, phase1)"),
        label: z.string().describe(`Libellé affiché, ${DIAGRAM_LABEL_MAX} caractères max, terme exact du cours`),
        group: z.string().nullable().describe("Catégorie sémantique (couleur + légende), ex. Entrée, Kinase, Ionotrope ; ou null"),
        badge: z.string().nullish().describe(`Mini-repère court sous le libellé (${DIAGRAM_BADGE_MAX} car. max, ex. '6 C', '+2 ATP', '~1 ms'), ou null`),
        sublabel: z.string().nullish().describe(`Court sous-libellé (${DIAGRAM_SUBLABEL_MAX} car. max, utile sur stages), ou null`),
        role: z.enum(DIAGRAM_NODE_ROLES).nullish().describe("start ou end pour mettre en forme pilule l'entrée/sortie, sinon null"),
        icon: z.enum(DIAGRAM_ICONS).nullish().describe("Icône optionnelle parmi la liste fermée (utile sur stages/scale/equation), sinon null"),
        compartmentId: z.string().nullish().describe("Pour template = compartments : id du compartiment contenant ce nœud, sinon null"),
        scaleValue: z
          .number()
          .min(0)
          .max(100)
          .nullish()
          .describe("Uniquement pour template = scale : position/amplitude relative de 0 à 100 pour la barre proportionnelle, sinon null"),
      }),
    )
    .min(DIAGRAM_NODES.min)
    .max(DIAGRAM_NODES.max),
  edges: z.array(
    z.object({
      from: z.string(),
      to: z.string(),
      label: z.string().nullable().describe(`Étiquette du lien (${DIAGRAM_EDGE_LABEL_MAX} caractères max : enzyme, réactif, bilan…), ou null`),
      kind: z
        .enum(DIAGRAM_EDGE_KINDS)
        .nullish()
        .describe("normal (défaut), inhibit (rétrocontrôle négatif ⊣), reversible (réaction réversible ⇄), transport (passage transmembranaire)"),
    }),
  ),
});
export type DiagramSpecInput = z.infer<typeof DiagramSpecInput>;

export const normalizeRef = (ref: string) => ref.trim().toUpperCase();

/**
 * Erreurs de cohérence d'un schéma (vide si valide) : identifiants uniques,
 * liens et compartiments vers des ids existants, pas de boucle ni de doublon.
 */
export function diagramSpecIssues(d: DiagramSpecInput): string[] {
  const issues: string[] = [];
  if (d.template === "equation") {
    const formula = d.formula ? displayText(d.formula).trim() : "";
    if (!formula) issues.push("gabarit equation sans formule");
    else if (formula.length > DIAGRAM_FORMULA_MAX) {
      issues.push(`formule trop longue (${formula.length} > ${DIAGRAM_FORMULA_MAX})`);
    }
  }
  const compIds = new Set<string>();
  const compParent = new Map<string, string | null | undefined>();
  for (const c of d.compartments ?? []) {
    if (!c.id.trim()) issues.push("compartiment sans id");
    if (compIds.has(c.id)) issues.push(`id de compartiment en double : ${c.id}`);
    compIds.add(c.id);
    compParent.set(c.id, c.parentId);
    if (!displayText(c.label).trim()) issues.push(`compartiment ${c.id} sans libellé`);
  }
  for (const [id, parent] of compParent) {
    if (parent && !compIds.has(parent)) issues.push(`compartiment ${id} référence un parent inconnu : ${parent}`);
    if (parent === id) issues.push(`compartiment ${id} est son propre parent`);
    // Détection de cycle dans la hiérarchie des compartiments.
    const seen = new Set<string>([id]);
    let cur = parent;
    while (cur) {
      if (seen.has(cur)) {
        issues.push(`cycle de compartiments autour de ${id}`);
        break;
      }
      seen.add(cur);
      cur = compParent.get(cur);
    }
  }

  const ids = new Set<string>();
  for (const n of d.nodes) {
    if (!n.id.trim()) issues.push("nœud sans id");
    if (ids.has(n.id)) issues.push(`id de nœud en double : ${n.id}`);
    ids.add(n.id);
    const label = displayText(n.label).trim();
    if (!label) issues.push(`nœud ${n.id} sans libellé`);
    if (label.length > DIAGRAM_LABEL_MAX) issues.push(`libellé de ${n.id} trop long (${label.length} > ${DIAGRAM_LABEL_MAX})`);
    if (n.compartmentId && !compIds.has(n.compartmentId)) {
      issues.push(`nœud ${n.id} référence un compartiment inconnu : ${n.compartmentId}`);
    }
  }
  const keys = new Set<string>();
  for (const e of d.edges) {
    if (!ids.has(e.from) || !ids.has(e.to)) issues.push(`lien ${e.from} → ${e.to} vers un nœud inconnu`);
    if (e.from === e.to) issues.push(`lien en boucle sur ${e.from}`);
    const key = `${e.from}->${e.to}`;
    if (keys.has(key)) issues.push(`lien en double : ${e.from} → ${e.to}`);
    keys.add(key);
  }
  return issues;
}

const clip = (text: string | null | undefined, max: number): string | undefined => {
  if (!text) return undefined;
  const clean = displayText(text).trim().replace(/\s+/g, " ");
  if (!clean) return undefined;
  return clean.length > max ? `${clean.slice(0, max - 1).trimEnd()}…` : clean;
};

/** Sortie du LLM → `DiagramSpec` du contrat (libellés en version affichée, bornés). */
export function toDiagramSpec(d: DiagramSpecInput): DiagramSpec {
  const summary = (d.summary ?? []).map((s) => clip(s, 18)).filter((s): s is string => Boolean(s));
  const compartments = (d.compartments ?? []).map((c) => ({
    id: c.id,
    label: clip(c.label, 32) ?? c.id,
    ...(c.parentId ? { parentId: c.parentId } : {}),
  }));
  return {
    template: d.template,
    ...(d.theme ? { theme: d.theme } : {}),
    ...(clip(d.title, DIAGRAM_LABEL_MAX) ? { title: clip(d.title, DIAGRAM_LABEL_MAX) } : {}),
    ...(clip(d.formula, DIAGRAM_FORMULA_MAX) ? { formula: clip(d.formula, DIAGRAM_FORMULA_MAX) } : {}),
    ...(summary.length ? { summary } : {}),
    ...(compartments.length ? { compartments } : {}),
    nodes: d.nodes.map((n) => ({
      id: n.id,
      label: clip(n.label, DIAGRAM_LABEL_MAX) ?? n.id,
      ...(clip(n.group, 24) ? { group: clip(n.group, 24) } : {}),
      ...(clip(n.badge, DIAGRAM_BADGE_MAX) ? { badge: clip(n.badge, DIAGRAM_BADGE_MAX) } : {}),
      ...(clip(n.sublabel, DIAGRAM_SUBLABEL_MAX) ? { sublabel: clip(n.sublabel, DIAGRAM_SUBLABEL_MAX) } : {}),
      ...(n.role ? { role: n.role } : {}),
      ...(n.icon ? { icon: n.icon } : {}),
      ...(n.compartmentId ? { compartmentId: n.compartmentId } : {}),
      ...(typeof n.scaleValue === "number" && Number.isFinite(n.scaleValue)
        ? { scaleValue: Math.min(100, Math.max(0, Math.round(n.scaleValue))) }
        : {}),
    })),
    edges: d.edges.map((e) => ({
      from: e.from,
      to: e.to,
      ...(clip(e.label, DIAGRAM_EDGE_LABEL_MAX) ? { label: clip(e.label, DIAGRAM_EDGE_LABEL_MAX) } : {}),
      ...(e.kind && e.kind !== "normal" ? { kind: e.kind } : {}),
    })),
  };
}
