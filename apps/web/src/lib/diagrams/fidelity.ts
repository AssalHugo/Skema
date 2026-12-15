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
            key: z.string().describe("Clé de l'élément telle que listée (summary:0, compartment:<id>…)"),
            attested: z.boolean().describe("true si le cours atteste ce bilan ou ce compartiment"),
            evidence: z.string().nullable(),
          }),
        )
        .describe("Bilans et compartiments du schéma ; [] s'il n'y en a aucun"),
    }),
  ),
});
export type FidelityReport = z.infer<typeof FidelityReport>;

export interface FidelityVerdict {
  ok: boolean;
  unsupportedNodes: string[];
  unsupportedEdges: string[];
  /** Bilans (`summary:i`) et compartiments (`compartment:<id>`) non attestés (le titre de synthèse n'est pas vérifié). */
  unsupportedElements: string[];
}

/** Éléments du schéma autres que nœuds et liens, vérifiés eux aussi : bilans et compartiments. */
export function fidelityElements(spec: DiagramSpec): { key: string; text: string }[] {
  return [
    ...(spec.formula ? [{ key: "formula", text: `formule « ${spec.formula} »` }] : []),
    ...(spec.summary ?? []).map((s, i) => ({ key: `summary:${i}`, text: `bilan « ${s} »` })),
    ...(spec.compartments ?? []).map((c) => ({ key: `compartment:${c.id}`, text: `compartiment « ${c.label} »` })),
  ];
}

export const FIDELITY_SYSTEM = `Tu es relecteur scientifique. Tu vérifies, élément par élément, qu'un schéma est fidèle à un extrait de cours universitaire. Tu es strict sur les faits, entités et valeurs : un élément n'est attesté que si le texte fourni le mentionne (mot exact, synonyme ou forme abrégée évidente). Une relation (A → B) est attestée si le texte décrit ce lien dans ce sens : pour un flux ou un cycle, A mène à, produit ou agit sur B ; pour une hiérarchie ou une composition (template hierarchy), le texte indique que A contient, regroupe, se compose de ou se décline en B (ex. « nucléons » composé de « protons », « nucléide » regroupant « isotopes »). Tes connaissances générales ne comptent pas.`;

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

Pour CHAQUE schéma (même ref), renvoie TOUS ses nœuds (même id), TOUS ses liens (mêmes from/to) et TOUS ses éléments (même clé : bilans chiffrés, compartiments), avec attested = true ou false et une courte citation du cours quand c'est attesté. Les badges, sous-libellés et étiquettes de liens font partie de l'élément qui les porte : un chiffre ou un terme non attesté rend l'élément non attesté.`;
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
