/**
 * Vérification de fidélité des schémas générés (phase 3.5, modèle LITE) :
 * chaque nœud et chaque lien doit être attesté par le texte du cours. Un
 * schéma non conforme est abandonné : ses scènes reviennent à `kinetic_text`.
 */
import { z } from "zod";
import type { DiagramSpec } from "@/lib/storyboard/types";
import { edgeKey } from "./text";

export const FidelityReport = z.object({
  diagrams: z.array(
    z.object({
      ref: z.string(),
      nodes: z.array(
        z.object({
          id: z.string(),
          attested: z.boolean().describe("true si le cours mentionne explicitement cet élément"),
          evidence: z.string().nullable().describe("Courte citation du cours qui l'atteste, ou null"),
        }),
      ),
      edges: z.array(
        z.object({
          from: z.string(),
          to: z.string(),
          attested: z.boolean().describe("true si le cours atteste cette relation, dans ce sens"),
          evidence: z.string().nullable(),
        }),
      ),
      elements: z
        .array(
          z.object({
            key: z.string().describe("Clé de l'élément telle que listée (title, summary:0, compartment:<id>…)"),
            attested: z.boolean().describe("true si le cours atteste ce titre, ce bilan ou ce compartiment"),
            evidence: z.string().nullable(),
          }),
        )
        .describe("Titre, bilans et compartiments du schéma ; [] s'il n'y en a aucun"),
    }),
  ),
});
export type FidelityReport = z.infer<typeof FidelityReport>;

export interface FidelityVerdict {
  ok: boolean;
  unsupportedNodes: string[];
  unsupportedEdges: string[];
  /** Titre, bilans (`summary:i`) et compartiments (`compartment:<id>`) non attestés. */
  unsupportedElements: string[];
}

/** Éléments du schéma autres que nœuds et liens, vérifiés eux aussi : titre, bilans, compartiments. */
export function fidelityElements(spec: DiagramSpec): { key: string; text: string }[] {
  return [
    ...(spec.title ? [{ key: "title", text: `titre « ${spec.title} »` }] : []),
    ...(spec.formula ? [{ key: "formula", text: `formule « ${spec.formula} »` }] : []),
    ...(spec.summary ?? []).map((s, i) => ({ key: `summary:${i}`, text: `bilan « ${s} »` })),
    ...(spec.compartments ?? []).map((c) => ({ key: `compartment:${c.id}`, text: `compartiment « ${c.label} »` })),
  ];
}

export const FIDELITY_SYSTEM = `Tu es relecteur scientifique. Tu vérifies, élément par élément, qu'un schéma est fidèle à un extrait de cours universitaire. Tu es strict : un élément n'est attesté que si le texte fourni le mentionne (mot exact, synonyme ou forme abrégée évidente) ; une relation n'est attestée que si le texte la décrit, dans ce sens. Tes connaissances générales ne comptent pas.`;

export function fidelityPrompt(
  source: { page: number; text: string }[],
  fallbackSummary: string | null,
  diagrams: { ref: string; spec: DiagramSpec }[],
): string {
  const text = source.length
    ? source.map((s) => `[page ${s.page}]\n${s.text}`).join("\n\n")
    : `(texte des pages indisponible ; résumé du concept)\n${fallbackSummary ?? ""}`;
  const listing = diagrams
    .map(({ ref, spec }) => {
      const extras = fidelityElements(spec);
      const comps = extras.length ? extras.map((x) => `  - élément ${x.key} : ${x.text}`).join("\n") + "\n" : "";
      const nodes = spec.nodes
        .map((n) => `  - nœud ${n.id} : « ${n.label} »${n.badge ? ` [${n.badge}]` : ""}${n.sublabel ? ` (${n.sublabel})` : ""}`)
        .join("\n");
      const edges = spec.edges.length
        ? spec.edges
            .map((e) => `  - lien ${e.from} → ${e.to}${e.kind && e.kind !== "normal" ? ` [${e.kind}]` : ""}${e.label ? ` (« ${e.label} »)` : ""}`)
            .join("\n")
        : "  (aucun lien)";
      return `${ref} (${spec.template}${spec.title ? `, « ${spec.title} »` : ""})\n${comps}${nodes}\n${edges}`;
    })
    .join("\n\n");
  return `Texte du cours :
"""
${text}
"""

Schémas à vérifier :
${listing}

Pour CHAQUE schéma (même ref), renvoie TOUS ses nœuds (même id), TOUS ses liens (mêmes from/to) et TOUS ses éléments (même clé : titre, bilans chiffrés, compartiments), avec attested = true ou false et une courte citation du cours quand c'est attesté. Les badges, sous-libellés et étiquettes de liens font partie de l'élément qui les porte : un chiffre ou un terme non attesté rend l'élément non attesté.`;
}

/** Verdict d'un schéma : un élément absent du rapport compte comme non attesté. */
export function fidelityVerdict(
  spec: DiagramSpec,
  report: (Omit<FidelityReport["diagrams"][number], "elements"> & { elements?: FidelityReport["diagrams"][number]["elements"] }) | undefined,
): FidelityVerdict {
  const nodesOk = new Set((report?.nodes ?? []).filter((n) => n.attested).map((n) => n.id));
  const edgesOk = new Set((report?.edges ?? []).filter((e) => e.attested).map((e) => edgeKey(e.from, e.to)));
  const elementsOk = new Set((report?.elements ?? []).filter((x) => x.attested).map((x) => x.key.trim()));
  const unsupportedNodes = spec.nodes.filter((n) => !nodesOk.has(n.id)).map((n) => n.id);
  const unsupportedEdges = spec.edges.map((e) => edgeKey(e.from, e.to)).filter((k) => !edgesOk.has(k));
  const unsupportedElements = fidelityElements(spec)
    .map((x) => x.key)
    .filter((k) => !elementsOk.has(k));
  return {
    ok: !unsupportedNodes.length && !unsupportedEdges.length && !unsupportedElements.length,
    unsupportedNodes,
    unsupportedEdges,
    unsupportedElements,
  };
}
