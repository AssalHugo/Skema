import "server-only";
import { layoutDiagram } from "@/lib/diagrams/layout";
import type { PreparedDiagram } from "@/lib/episodes/storyboard";
import { DEMO_GENERATED_SPECS } from "./demo-data";

async function cachedDemoDiagramEntries(): Promise<[string, PreparedDiagram][]> {
  "use cache";
  return Promise.all(
    DEMO_GENERATED_SPECS.map(async ({ ref, spec }) => [ref, { spec, layout: await layoutDiagram(spec) }] as [string, PreparedDiagram]),
  );
}

/** Mise en page (elkjs) des schémas générés de la démo, au rendu serveur (mise en cache au build). */
export async function demoGeneratedDiagrams(): Promise<Map<string, PreparedDiagram>> {
  return new Map(await cachedDemoDiagramEntries());
}
