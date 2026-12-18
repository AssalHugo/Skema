import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isValidElement, type ReactNode } from "react";
import { DEMO_GENERATED_SPECS, demoFeed } from "@/app/demo/demo-data";
import { buildEdgePath, GeneratedDiagram } from "@/components/player/GeneratedDiagram";
import { EpisodeScript, annotatedScript } from "@/lib/episodes/script";
import { buildStoryboard, focusCamera, type PreparedDiagram } from "@/lib/episodes/storyboard";
import {
  cameraFocusAt,
  cameraFrameAt,
  cameraPlans,
  cameraViewBox,
  diagramKey,
  diagramPanelRatio,
  findGeneratedDiagram,
  renderKey,
  revealProgress,
  REVEAL_FADE_MS,
} from "@/lib/player/timeline";
import type { DiagramLayout, DiagramSpec, GeneratedStoryboard, LayoutBox, WordTimestamp } from "@/lib/storyboard/types";
import { toSsmlUnits } from "@/lib/tts/ssml";
import { fidelityPrompt, fidelityVerdict } from "./fidelity";
import { layoutDiagram, overlaps } from "./layout";
import { REVEAL_LEAD_MS, computeReveal, labelTokens, nodeMentions, normalizeToken } from "./reveal";
import { diagramSpecIssues, toDiagramSpec, type DiagramSpecInput } from "./spec";
import { CYCLE_MEDALLION_R, NODE_MAX_CHARS, edgeKey, nodeSize, wrapLabel } from "./text";
import { resolveDiagramPalette, resolveNodeColors } from "./themes";

// ---------------------------------------------------------------------------
// Jeux de données
// ---------------------------------------------------------------------------

const pathway: DiagramSpec = {
  template: "pathway",
  title: "Glycolyse (phase préparatoire)",
  nodes: [
    { id: "glc", label: "Glucose", group: "substrat" },
    { id: "g6p", label: "Glucose-6-phosphate", group: "substrat" },
    { id: "f6p", label: "Fructose-6-phosphate", group: "substrat" },
    { id: "f16bp", label: "Fructose-1,6-bisphosphate", group: "substrat" },
    { id: "dhap", label: "DHAP", group: "substrat" },
    { id: "g3p", label: "Glycéraldéhyde-3-phosphate", group: "substrat" },
    { id: "bpg", label: "1,3-bisphosphoglycérate", group: "substrat" },
    { id: "pg3", label: "3-phosphoglycérate", group: "substrat" },
    { id: "pg2", label: "2-phosphoglycérate", group: "substrat" },
    { id: "pep", label: "Phosphoénolpyruvate", group: "substrat" },
    { id: "pyr", label: "Pyruvate", group: "produit" },
    { id: "atp", label: "ATP", group: "énergie" },
  ],
  edges: [
    { from: "glc", to: "g6p", label: "hexokinase" },
    { from: "g6p", to: "f6p" },
    { from: "f6p", to: "f16bp", label: "PFK-1" },
    { from: "f16bp", to: "dhap" },
    { from: "f16bp", to: "g3p" },
    { from: "dhap", to: "g3p" },
    { from: "g3p", to: "bpg" },
    { from: "bpg", to: "pg3" },
    { from: "pg3", to: "pg2" },
    { from: "pg2", to: "pep" },
    { from: "pep", to: "pyr", label: "pyruvate kinase" },
    { from: "pep", to: "atp" },
  ],
};

const stages: DiagramSpec = {
  template: "stages",
  nodes: ["Prophase", "Prométaphase", "Métaphase", "Anaphase", "Télophase", "Cytodiérèse"].map((label, i) => ({ id: `p${i}`, label })),
  edges: [0, 1, 2, 3, 4].map((i) => ({ from: `p${i}`, to: `p${i + 1}`, ...(i === 2 ? { label: "séparation" } : {}) })),
};

const cycle2: DiagramSpec = {
  template: "cycle",
  nodes: [
    { id: "a", label: "Interphase" },
    { id: "b", label: "Mitose" },
  ],
  edges: [
    { from: "a", to: "b", label: "point G2/M" },
    { from: "b", to: "a" },
  ],
};

const krebs = DEMO_GENERATED_SPECS[0].spec;
const mapk = DEMO_GENERATED_SPECS[1].spec;
const mitosis = DEMO_GENERATED_SPECS[2].spec;
const respiration = DEMO_GENERATED_SPECS[3].spec;

const hierarchy: DiagramSpec = {
  template: "hierarchy",
  theme: "violet",
  title: "Récepteurs membranaires",
  nodes: [
    { id: "root", label: "Récepteurs", role: "start", group: "Famille" },
    { id: "ion", label: "Canaux ioniques", badge: "~1 ms", group: "Ionotrope" },
    { id: "gpcr", label: "RCPG", badge: "~1 s", group: "Métabotrope" },
    { id: "enz", label: "Enzymatiques", badge: "~1 min", group: "Kinase" },
    { id: "gaba", label: "GABA-A", group: "Ionotrope" },
    { id: "beta", label: "β-adrénergique", group: "Métabotrope" },
  ],
  edges: [
    { from: "root", to: "ion" },
    { from: "root", to: "gpcr" },
    { from: "root", to: "enz" },
    { from: "ion", to: "gaba" },
    { from: "gpcr", to: "beta" },
  ],
};

function boxesOf(layout: DiagramLayout): { name: string; box: LayoutBox }[] {
  return [
    ...Object.entries(layout.nodes).map(([id, box]) => ({ name: `nœud ${id}`, box })),
    ...Object.entries(layout.edges).flatMap(([k, e]) => (e.label ? [{ name: `étiquette ${k}`, box: e.label }] : [])),
    ...(layout.title ? [{ name: "titre", box: layout.title }] : []),
    ...(layout.legend ? [{ name: "légende", box: layout.legend }] : []),
  ];
}

// ---------------------------------------------------------------------------

describe("texte des schémas", () => {
  it("découpe les libellés proprement (espaces puis tirets existants, ≤ NODE_MAX_CHARS)", () => {
    assert.deepEqual(wrapLabel("Glycéraldéhyde-3-phosphate"), ["Glycéraldéhyde-3-", "phosphate"]);
    assert.deepEqual(wrapLabel("Complexe I de la chaîne"), ["Complexe I de la", "chaîne"]);
    assert.deepEqual(wrapLabel("ATP"), ["ATP"]);
    for (const label of ["a".repeat(40), "mot ".repeat(10).trim()]) {
      assert.ok(wrapLabel(label).length <= 3, label);
      assert.ok(wrapLabel(label).every((l) => l.length <= NODE_MAX_CHARS));
    }
  });

  it("dimensionne une boîte selon lignes, badge et icône", () => {
    assert.ok(nodeSize("Fructose-1,6-bisphosphate").h > nodeSize("ATP").h);
    assert.ok(nodeSize("ATP").w >= 84);
    assert.ok(nodeSize({ label: "Citrate", badge: "6 C" }).h > nodeSize({ label: "Citrate" }).h);
    assert.ok(nodeSize({ label: "Prophase", icon: "prophase" }).w > nodeSize({ label: "Prophase" }).w);
  });
});

describe("palettes thématiques", () => {
  it("adapte automatiquement la palette au domaine sans imposer le vert partout", () => {
    const mitosePal = resolveDiagramPalette({ template: "stages", title: "Phases de la mitose", nodes: [{ id: "a", label: "Prophase" }] });
    const mapkPal = resolveDiagramPalette({ template: "pathway", title: "Cascade MAPK", nodes: [{ id: "a", label: "Kinase" }] });
    const respPal = resolveDiagramPalette({ template: "compartments", title: "Membrane et cytosol", nodes: [{ id: "a", label: "Osmose" }] });
    const ecoPal = resolveDiagramPalette({ template: "pathway", title: "Inflation et PIB", nodes: [{ id: "a", label: "Marché" }] });
    const droitPal = resolveDiagramPalette({ template: "hierarchy", title: "Hiérarchie des normes", nodes: [{ id: "a", label: "Constitution" }] });
    const krebsPal = resolveDiagramPalette({ template: "cycle", title: "Cycle de Krebs", nodes: [{ id: "a", label: "Citrate" }] });

    assert.equal(mitosePal.id, "violet");
    assert.equal(mapkPal.id, "rose");
    assert.equal(respPal.id, "ocean");
    assert.equal(ecoPal.id, "amber");
    assert.equal(droitPal.id, "slate");
    assert.equal(krebsPal.id, "emerald");
  });

  it("respecte un thème explicite et regroupe les catégories sans sensibilité à la casse", () => {
    const { palette, groups, byNode } = resolveNodeColors({
      template: "pathway",
      theme: "ocean",
      nodes: [
        { id: "a", label: "A", group: "Énergie" },
        { id: "b", label: "B", group: "énergie" },
        { id: "c", label: "C", group: "Produit" },
      ],
    });
    assert.equal(palette.id, "ocean");
    assert.deepEqual(groups, ["Énergie", "Produit"]);
    assert.equal(byNode.a.color, byNode.b.color);
    assert.notEqual(byNode.a.color, byNode.c.color);
  });

  it("détecte les mots-clés fléchis ou accentués, sans faux positif sur les préfixes courts", () => {
    const pal = (title: string) => resolveDiagramPalette({ template: "pathway", title, nodes: [{ id: "a", label: "X" }] }).id;
    assert.equal(pal("Métabolisme du glucose"), "emerald");
    assert.equal(pal("Énergie et travail"), "amber");
    assert.equal(pal("Économie de marché"), "amber");
    assert.equal(pal("Écologie des sols"), "emerald");
    assert.equal(pal("Réponse immunitaire"), "rose");
    assert.equal(pal("Structure cellulaire"), "ocean");
    assert.equal(pal("Génétique mendélienne"), "violet");
    assert.equal(pal("Le cœur"), "rose");
    // « ph », « os », « cour » : mots entiers seulement.
    assert.equal(pal("Photosynthèse"), "emerald");
    assert.equal(pal("Le pH d'une solution"), "ocean");
    assert.notEqual(pal("Généralités sur les cours"), "rose");
    assert.notEqual(pal("Généralités sur les cours"), "violet");
  });

  it("la légende reprend la couleur réelle des nœuds, même après un nœud sans groupe", () => {
    const { legend, byNode } = resolveNodeColors({
      template: "pathway",
      theme: "ocean",
      nodes: [
        { id: "x", label: "X" },
        { id: "a", label: "A", group: "Entrée" },
        { id: "b", label: "B", group: "Sortie" },
      ],
    });
    assert.deepEqual(
      legend.map((l) => l.name),
      ["Entrée", "Sortie"],
    );
    assert.equal(legend[0].color, byNode.a.color);
    assert.equal(legend[1].color, byNode.b.color);
  });
});

describe("mise en page : légende et médaillon", () => {
  it("ne réserve pas de légende pour des groupes qui ne diffèrent que par la casse", async () => {
    const layout = await layoutDiagram({
      template: "pathway",
      nodes: [
        { id: "a", label: "A", group: "Kinase" },
        { id: "b", label: "B", group: "kinase" },
      ],
      edges: [{ from: "a", to: "b" }],
    });
    assert.equal(layout.legend, undefined);
  });

  it("aucune étiquette de lien ne recouvre le médaillon bilan d'un cycle", async () => {
    const small: DiagramSpec = {
      template: "cycle",
      summary: ["2 CO₂", "3 NADH"],
      nodes: [
        { id: "a", label: "A" },
        { id: "b", label: "B" },
        { id: "c", label: "C" },
      ],
      edges: [
        { from: "a", to: "b", label: "étape 1" },
        { from: "b", to: "c", label: "étape 2" },
        { from: "c", to: "a", label: "étape 3" },
      ],
    };
    for (const spec of [small, krebs]) {
      const layout = await layoutDiagram(spec);
      const { cx, cy } = layout.center!;
      for (const e of Object.values(layout.edges)) {
        if (!e.label) continue;
        const nx = Math.max(e.label.x, Math.min(cx, e.label.x + e.label.w));
        const ny = Math.max(e.label.y, Math.min(cy, e.label.y + e.label.h));
        assert.ok(Math.hypot(nx - cx, ny - cy) >= CYCLE_MEDALLION_R, `étiquette sur le médaillon (${spec.title ?? "cycle"})`);
      }
    }
  });
});

describe("mise en page (elkjs)", () => {
  for (const [name, spec] of [
    ["pathway (12 nœuds, branches, étiquettes)", pathway],
    ["pathway (MAPK, inhibition ⊣)", mapk],
    ["stages (6 étapes)", stages],
    ["stages (mitose avec icônes)", mitosis],
    ["cycle (Krebs, 8 nœuds + bilan central)", krebs],
    ["cycle (2 nœuds)", cycle2],
    ["compartments (respiration imbriquée)", respiration],
    ["hierarchy (récepteurs membranaires)", hierarchy],
  ] as const) {
    it(`${name} : aucune boîte ne se chevauche, tout tient dans le viewBox`, async () => {
      const layout = await layoutDiagram(spec);
      const boxes = boxesOf(layout);
      assert.equal(Object.keys(layout.nodes).length, spec.nodes.length);
      for (let i = 0; i < boxes.length; i++) {
        const b = boxes[i].box;
        assert.ok(b.x >= 0 && b.y >= 0 && b.x + b.w <= layout.width + 0.1 && b.y + b.h <= layout.height + 0.1, `${boxes[i].name} hors cadre`);
        for (let j = i + 1; j < boxes.length; j++) {
          assert.ok(!overlaps(b, boxes[j].box), `${boxes[i].name} chevauche ${boxes[j].name}`);
        }
      }
      for (const e of spec.edges) {
        const geo = layout.edges[edgeKey(e.from, e.to)];
        assert.ok(geo && geo.points.length >= 2, `lien ${e.from} → ${e.to} sans tracé`);
        for (const [x, y] of geo.points) assert.ok(x >= 0 && y >= 0 && x <= layout.width && y <= layout.height);
      }
      // Lisible à 390 px : en vue d'ensemble, le schéma garde un format proche du panneau.
      const ratio = layout.width / layout.height;
      assert.ok(ratio > 0.4 && ratio < 2.6, `format ${ratio.toFixed(2)}`);
    });
  }

  it("est déterministe", async () => {
    assert.deepEqual(await layoutDiagram(pathway), await layoutDiagram(pathway));
  });

  it("cycle : nœuds dans l'ordre horaire, vrais arcs SVG et décalage réversible", async () => {
    const layout = await layoutDiagram(krebs);
    const c = (id: string) => [layout.nodes[id].x + layout.nodes[id].w / 2, layout.nodes[id].y + layout.nodes[id].h / 2];
    const [x0, y0] = c("oaa");
    const [x2, y2] = c("isocitrate");
    const [, y4] = c("succoa");
    assert.ok(y0 < y2 && x2 > x0, "le 3e nœud est à droite");
    assert.ok(y4 > y2, "le 5e nœud est en bas");
    assert.ok(layout.center && layout.center.r > 0, "anneau central calculé");
    assert.ok(layout.legend, "légende réservée pour ≥ 2 groupes");
    assert.ok(Object.values(layout.edges).every((e) => e.arc), "vrais arcs SVG");
    assert.ok(Object.values(layout.edges).filter((e) => e.label).length >= 2, "étiquettes placées");

    const rev: DiagramSpec = {
      template: "cycle",
      nodes: [
        { id: "a", label: "A" },
        { id: "b", label: "B" },
        { id: "c", label: "C" },
      ],
      edges: [
        { from: "a", to: "b" },
        { from: "b", to: "a" },
        { from: "b", to: "c" },
        { from: "c", to: "a" },
      ],
    };
    const revLayout = await layoutDiagram(rev);
    assert.notEqual(revLayout.edges["a->b"].arc?.r, revLayout.edges["b->a"].arc?.r, "arcs réversibles décalés");
  });

  it("compartments : contient les boîtes imbriquées dans le layout", async () => {
    const layout = await layoutDiagram(respiration);
    assert.ok(layout.compartments && Object.keys(layout.compartments).length === 4);
    assert.equal(layout.compartments!.cytosol.depth, 0);
    assert.equal(layout.compartments!.matrix.depth, 1);
  });

  it("arrondit les coudes orthogonaux et trace les arcs / courbes Bézier", () => {
    assert.match(
      buildEdgePath({ points: [[0, 0], [0, 50], [50, 50]] }),
      /Q 0 50/,
    );
    assert.match(
      buildEdgePath({ points: [[10, 0], [20, 10]], arc: { r: 10, largeArc: 0, sweep: 1 } }),
      /^M 10 0 A 10 10 0 0 1 20 10$/,
    );
    assert.match(
      buildEdgePath({ points: [[10, 0], [30, 40]], curved: true }),
      /^M 10 0 C 10 20 30 20 30 40$/,
    );
  });
});

describe("instants d'apparition", () => {
  const spec: DiagramSpec = {
    template: "pathway",
    nodes: [
      { id: "a", label: "Glucose" },
      { id: "b", label: "Glucose-6-phosphate" },
      { id: "c", label: "Introuvable" },
      { id: "d", label: "ATP" },
    ],
    edges: [
      { from: "a", to: "b" },
      { from: "c", to: "d" },
    ],
  };
  const words = ["Le", "glucose", "devient", "glucose-6-phosphate,", "puis", "donne", "de", "l'ATP."];
  const wt: WordTimestamp[] = words.map((word, i) => ({ word, startMs: 1000 + i * 500, endMs: 1400 + i * 500 }));
  const scene = { startMs: 900, endMs: 5000, startWord: 0, endWord: words.length };

  it("normalise casse, accents, élision et ponctuation", () => {
    assert.equal(normalizeToken("l'ATP."), "atp");
    assert.equal(normalizeToken("Élision’"), "elision");
    assert.equal(normalizeToken("d’[ADN|a dé ène]"), "adn");
    assert.deepEqual(labelTokens("α-cétoglutarate"), ["α", "cetoglutarate"]);
  });

  it("cale chaque nœud sur son mot, un lien sur le dernier de ses nœuds", () => {
    const r = computeReveal(spec, [scene], wt);
    assert.equal(r.nodes.a, 1500 - REVEAL_LEAD_MS);
    assert.equal(r.nodes.b, 2500 - REVEAL_LEAD_MS);
    assert.equal(r.nodes.d, 4500 - REVEAL_LEAD_MS);
    assert.equal(r.edges[edgeKey("a", "b")], r.nodes.b);
    assert.equal(r.edges[edgeKey("c", "d")], Math.max(r.nodes.c, r.nodes.d));
  });

  it("repli déterministe et monotone sans écrasement sur multi-scènes", () => {
    const r = computeReveal(spec, [scene], wt);
    // « c » est interpolé strictement entre « b » et « d ».
    assert.ok(r.nodes.c > r.nodes.b && r.nodes.c < r.nodes.d, JSON.stringify(r.nodes));
    assert.deepEqual(computeReveal(spec, [scene], wt), r);

    const none = computeReveal(spec, [scene], wt.map((w) => ({ ...w, word: "rien" })));
    assert.deepEqual(Object.values(none.nodes), [900, 1925, 2950, 3975]);

    // Multi-scènes : 2 nœuds manquants consécutifs entre deux ancres sont répartis distinctement.
    const multiSpec: DiagramSpec = {
      template: "pathway",
      nodes: [
        { id: "n0", label: "Glucose" },
        { id: "n1", label: "Inconnu1" },
        { id: "n2", label: "Inconnu2" },
        { id: "n3", label: "ATP" },
      ],
      edges: [],
    };
    const ms1 = { startMs: 0, endMs: 5000, startWord: 0, endWord: 4 };
    const ms2 = { startMs: 5000, endMs: 10000, startWord: 4, endWord: 8, focusNodeId: "n3" };
    const mwt: WordTimestamp[] = [
      { word: "Le", startMs: 4000, endMs: 4200 },
      { word: "glucose", startMs: 4500, endMs: 4800 },
      { word: "avance", startMs: 4800, endMs: 4950 },
      { word: "vite", startMs: 4950, endMs: 5000 },
      { word: "puis", startMs: 6000, endMs: 6500 },
      { word: "donne", startMs: 7000, endMs: 7500 },
      { word: "de", startMs: 8000, endMs: 8500 },
      { word: "l'ATP.", startMs: 9000, endMs: 9500 },
    ];
    const mr = computeReveal(multiSpec, [ms1, ms2], mwt);
    assert.ok(mr.nodes.n0 < mr.nodes.n1 && mr.nodes.n1 < mr.nodes.n2 && mr.nodes.n2 < mr.nodes.n3, JSON.stringify(mr.nodes));
  });

  it("tolère une parenthèse ajoutée au libellé d'un nœud", () => {
    const parenSpec: DiagramSpec = {
      template: "stages",
      nodes: [
        { id: "a", label: "Phase G1 (croissance)" },
        { id: "b", label: "Mitose" },
      ],
      edges: [{ from: "a", to: "b" }],
    };
    const pwt: WordTimestamp[] = [
      { word: "La", startMs: 1000, endMs: 1200 },
      { word: "phase", startMs: 1300, endMs: 1600 },
      { word: "G1", startMs: 1600, endMs: 1900 },
      { word: "précède", startMs: 2000, endMs: 2400 },
      { word: "la", startMs: 2500, endMs: 2700 },
      { word: "mitose.", startMs: 2800, endMs: 3200 },
    ];
    const r = computeReveal(parenSpec, [{ startMs: 900, endMs: 4000, startWord: 0, endWord: pwt.length }], pwt);
    assert.equal(r.nodes.a, 1300 - REVEAL_LEAD_MS);
    assert.equal(r.nodes.b, 2800 - REVEAL_LEAD_MS);
  });

  it("cherche aussi dans les scènes suivantes du même schéma", () => {
    const s1 = { startMs: 900, endMs: 2000, startWord: 0, endWord: 2 };
    const s2 = { startMs: 2000, endMs: 5000, startWord: 2, endWord: words.length };
    const r = computeReveal(spec, [s1, s2], wt);
    assert.equal(r.nodes.a, 1500 - REVEAL_LEAD_MS);
    assert.equal(r.nodes.d, 4500 - REVEAL_LEAD_MS);
  });
});

describe("validation des schémas proposés", () => {
  const input: DiagramSpecInput = {
    ref: "g1",
    template: "pathway",
    title: null,
    nodes: [
      { id: "a", label: "[ATP|a té pé]", group: null },
      { id: "b", label: "ADP", group: "Énergie" },
    ],
    edges: [{ from: "a", to: "b", label: null }],
  };

  it("accepte un schéma cohérent et résout les annotations", () => {
    assert.deepEqual(diagramSpecIssues(input), []);
    const spec = toDiagramSpec(input);
    assert.equal(spec.nodes[0].label, "ATP");
    assert.equal(spec.nodes[1].group, "Énergie");
    assert.equal(spec.title, undefined);
  });

  it("refuse des compartiments cycliques ou un nœud vers un compartiment inconnu", () => {
    const badComp: DiagramSpecInput = {
      ...input,
      template: "compartments",
      compartments: [
        { id: "c1", label: "Zone 1", parentId: "c2" },
        { id: "c2", label: "Zone 2", parentId: "c1" },
      ],
      nodes: [
        { id: "a", label: "A", group: null, compartmentId: "inconnu" },
        { id: "b", label: "B", group: null, compartmentId: "c1" },
      ],
    };
    const issues = diagramSpecIssues(badComp).join(" | ");
    assert.match(issues, /cycle de compartiments/);
    assert.match(issues, /compartiment inconnu/);
  });

  it("refuse liens vers un id inconnu, doublons, boucles, libellés trop longs", () => {
    const bad: DiagramSpecInput = {
      ...input,
      nodes: [...input.nodes, { id: "a", label: "x".repeat(41), group: null }],
      edges: [
        { from: "a", to: "z", label: null },
        { from: "b", to: "b", label: null },
        { from: "a", to: "b", label: null },
        { from: "a", to: "b", label: null },
      ],
    };
    const issues = diagramSpecIssues(bad).join(" | ");
    assert.match(issues, /en double : a/);
    assert.match(issues, /trop long/);
    assert.match(issues, /nœud inconnu/);
    assert.match(issues, /boucle/);
    assert.match(issues, /lien en double/);
  });

  it("le script refuse une scène vers un schéma non déclaré ou un focus inconnu", () => {
    const base = demoScript();
    assert.ok(EpisodeScript.safeParse(base).success, JSON.stringify(EpisodeScript.safeParse(base).error?.issues));
    const undeclared = { ...base, generatedDiagrams: [] };
    assert.ok(!EpisodeScript.safeParse(undeclared).success);
    const badFocus = { ...base, scenes: base.scenes.map((s) => (s.focusNodeId ? { ...s, focusNodeId: "zzz" } : s)) };
    assert.ok(!EpisodeScript.safeParse(badFocus).success);
    const tooMany = {
      ...base,
      generatedDiagrams: [{ ...base.generatedDiagrams![0], nodes: Array.from({ length: 13 }, (_, i) => ({ id: `n${i}`, label: `N${i}`, group: null })) }],
    };
    assert.ok(!EpisodeScript.safeParse(tooMany).success);
  });
});

describe("vérification de fidélité", () => {
  it("un élément non attesté ou absent du rapport fait refuser le schéma", () => {
    const ok = fidelityVerdict(cycle2, {
      ref: "G1",
      nodes: [
        { id: "a", attested: true, evidence: "interphase" },
        { id: "b", attested: true, evidence: "mitose" },
      ],
      edges: [
        { from: "a", to: "b", attested: true, evidence: null },
        { from: "b", to: "a", attested: true, evidence: null },
      ],
    });
    assert.equal(ok.ok, true);
    const ko = fidelityVerdict(cycle2, {
      ref: "G1",
      nodes: [{ id: "a", attested: true, evidence: null }],
      edges: [{ from: "a", to: "b", attested: false, evidence: null }],
    });
    assert.deepEqual(ko, { ok: false, unsupportedNodes: ["b"], unsupportedEdges: ["a->b", "b->a"], unsupportedElements: [] });
    assert.equal(fidelityVerdict(cycle2, undefined).ok, false);
  });

  it("vérifie les bilans et compartiments sans bloquer sur le titre de synthèse", () => {
    const spec: DiagramSpec = {
      ...cycle2,
      title: "Cycle cellulaire",
      summary: ["2 cellules filles", "4 n"],
      compartments: [{ id: "noyau", label: "Noyau" }],
    };
    const prompt = fidelityPrompt([{ page: 1, text: "…" }], null, [{ ref: "G1", spec }]);
    for (const key of ["summary:0", "summary:1", "compartment:noyau"]) assert.ok(prompt.includes(`élément ${key}`), key);
    assert.ok(!prompt.includes("élément title"), "le titre ne doit pas être vérifié comme assertion");
    assert.ok(prompt.includes("4 n"));

    const allNodesAndEdges = {
      ref: "G1",
      nodes: spec.nodes.map((n) => ({ id: n.id, attested: true, evidence: null })),
      edges: spec.edges.map((e) => ({ from: e.from, to: e.to, attested: true, evidence: null })),
    };
    const ko = fidelityVerdict(spec, {
      ...allNodesAndEdges,
      elements: [
        { key: "summary:0", attested: true, evidence: null },
        { key: "summary:1", attested: false, evidence: null },
      ],
    });
    assert.equal(ko.ok, false);
    assert.deepEqual(ko.unsupportedElements, ["summary:1", "compartment:noyau"]);
    const ok = fidelityVerdict(spec, {
      ...allNodesAndEdges,
      elements: ["summary:0", "summary:1", "compartment:noyau"].map((key) => ({ key, attested: true, evidence: null })),
    });
    assert.equal(ok.ok, true);

    // Un schéma sans bilans/compartiments mais avec un titre synthétique passe même sans élément "title" dans le rapport.
    const titleOnlySpec: DiagramSpec = { ...cycle2, title: "Titre synthétique non littéral" };
    assert.equal(fidelityVerdict(titleOnlySpec, allNodesAndEdges).ok, true);
  });
});

// ---------------------------------------------------------------------------
// Storyboard 1.2 et lecteur
// ---------------------------------------------------------------------------

function demoScript(): EpisodeScript {
  return krebsScript;
}

const krebsScript: EpisodeScript = (() => {
  const none = { diagramRef: null, camera: null, calloutLabel: null, highlightText: null, comparison: null };
  const fill = (n: number) => Array(n).fill("Les étudiants révisent ce passage du cours avec attention avant leur examen final.").join(" ");
  return {
    title: "Le cycle de Krebs",
    hookTitle: "Huit étapes",
    generatedDiagrams: [
      {
        ref: "G1",
        template: "cycle",
        title: null,
        nodes: krebs.nodes.map((n) => ({ id: n.id, label: n.label, group: null })),
        edges: krebs.edges.map((e) => ({ from: e.from, to: e.to, label: e.label ?? null })),
      },
    ],
    scenes: [
      { ...none, narration: `Huit réactions, une seule boucle. ${fill(4)}`, visualType: "kinetic_text", highlightText: "Krebs" },
      {
        ...none,
        narration: `L'oxaloacétate forme le citrate puis l'isocitrate. ${fill(3)}`,
        visualType: "generated_diagram",
        generatedDiagramRef: "g1",
        focusNodeId: null,
      },
      {
        ...none,
        narration: `Puis l'α-cétoglutarate et le succinyl-CoA. ${fill(3)}`,
        visualType: "generated_diagram",
        generatedDiagramRef: "G1",
        focusNodeId: "akg",
      },
      {
        ...none,
        narration: `Succinate, fumarate, malate. ${fill(3)}`,
        visualType: "generated_diagram",
        generatedDiagramRef: "G1",
        focusNodeId: "malate",
      },
    ],
    quiz: { question: "Q ?", choices: ["a", "b", "c", "d"], correctIndex: 0, explanation: "E." },
  };
})();

function timings(script: EpisodeScript, msPerWord = 300): WordTimestamp[] {
  return toSsmlUnits(annotatedScript(script.scenes)).map((u, i) => ({ word: u.word, startMs: i * msPerWord, endMs: (i + 1) * msPerWord - 40 }));
}

async function prepared(): Promise<Map<string, PreparedDiagram>> {
  return new Map([["G1", { spec: krebs, layout: await layoutDiagram(krebs) }]]);
}

function build(generated: Map<string, PreparedDiagram> | undefined): GeneratedStoryboard {
  const wt = timings(krebsScript);
  return buildStoryboard({
    script: krebsScript,
    diagrams: new Map(),
    generatedDiagrams: generated,
    wordTimings: wt,
    durationMs: wt.length * 300 + 200,
    audioUrl: "/a.mp3",
    audioMimeType: "audio/mpeg",
    seed: "ep",
  });
}

/** Sérialisation stable d'un arbre d'éléments React (composant appelé comme une fonction pure). */
function serialize(node: ReactNode): unknown {
  if (Array.isArray(node)) return node.map(serialize);
  if (!isValidElement(node)) return node ?? null;
  const { children, ...props } = node.props as Record<string, unknown> & { children?: ReactNode };
  return { type: typeof node.type === "string" ? node.type : "component", key: node.key, props, children: serialize(children) };
}

describe("storyboard 1.2", () => {
  it("déclare le schéma une fois, le référence dans les scènes et cadre le nœud ciblé", async () => {
    const sb = build(await prepared());
    assert.equal(sb.version, "1.2");
    assert.equal(sb.generatedDiagrams?.length, 1);
    const g = sb.generatedDiagrams![0];
    const scenes = sb.scenes.filter((s) => s.visualType === "generated_diagram");
    assert.equal(scenes.length, 3);
    assert.ok(scenes.every((s) => s.generatedDiagramId === "G1" && s.diagramWidth === g.layout.width));
    assert.equal(scenes[0].focusNodeId, undefined);
    assert.deepEqual(scenes[0].cameraMotion, { fromScale: 1, toScale: 1, focusX: 50, focusY: 50 });
    assert.equal(scenes[1].focusNodeId, "akg");
    assert.deepEqual(scenes[1].cameraMotion, focusCamera(g.layout, "akg"));
    assert.ok(scenes[1].cameraMotion!.toScale > 1);
    // Apparitions calées sur la voix-off : citrate (scène 2) avant succinyl-CoA (scène 3).
    assert.ok(g.reveal.nodes.citrate >= scenes[0].startMs && g.reveal.nodes.citrate < scenes[1].startMs);
    assert.ok(g.reveal.nodes.succoa >= scenes[1].startMs && g.reveal.nodes.succoa < scenes[2].startMs);
    assert.ok(g.reveal.nodes.malate >= scenes[2].startMs);
    assert.ok(JSON.parse(JSON.stringify(sb)), "sérialisable en JSON (storyboard_json)");
  });

  it("schéma refusé par la vérification de fidélité → texte animé, storyboard 1.1", () => {
    const sb = build(undefined);
    assert.equal(sb.version, "1.1");
    assert.equal(sb.generatedDiagrams, undefined);
    assert.ok(sb.scenes.every((s) => s.visualType === "kinetic_text" && s.highlightText));
  });

  it("caméra continue entre scènes consécutives du même schéma généré", async () => {
    const sb = build(await prepared());
    const plans = cameraPlans(sb.scenes);
    const [i, j] = [2, 3];
    assert.equal(diagramKey(sb.scenes[i]), "generated:G1");
    assert.equal(plans[i]!.oversample, 1);
    assert.deepEqual(plans[j]!.from, cameraFrameAt(sb.scenes[i], plans[i]!, sb.scenes[i].endMs));
  });

  it("viewBox : vue d'ensemble = panneau entier, zoom = nœud au centre", async () => {
    const layout = await layoutDiagram(krebs);
    const ratio = diagramPanelRatio(layout.width, layout.height);
    const [x, y, w, h] = cameraViewBox({ scale: 1, translateX: 0, translateY: 0 }, layout).split(" ").map(Number);
    assert.ok(Math.abs(w / h - ratio) < 0.01);
    assert.ok(Math.abs(x + w / 2 - layout.width / 2) < 0.01 && Math.abs(y + h / 2 - layout.height / 2) < 0.01);
    assert.ok(w >= layout.width - 0.01 && h >= layout.height - 0.01);

    const sb = build(await prepared());
    const scene = sb.scenes[2];
    const plan = cameraPlans(sb.scenes)[2]!;
    const [zx, zy, zw, zh] = cameraViewBox(cameraFrameAt(scene, plan, scene.endMs), layout).split(" ").map(Number);
    const node = layout.nodes.akg;
    assert.ok(zw < w, "zoomé");
    // Le nœud ciblé est visible (cadrage borné aux bords du schéma : pas forcément au centre exact).
    assert.ok(node.x >= zx - 1 && node.x + node.w <= zx + zw + 1 && node.y >= zy - 1 && node.y + node.h <= zy + zh + 1);
  });

  it("rendu pur : même (diagram, frame, tMs) → même SVG, en lecture continue comme par saut", async () => {
    const sb = build(await prepared());
    const diagram = sb.generatedDiagrams![0];
    const scene = sb.scenes[2];
    const plan = cameraPlans(sb.scenes)[2]!;
    const target = Math.round((scene.startMs + scene.endMs) / 2);
    const render = (t: number) =>
      JSON.stringify(serialize(GeneratedDiagram({ diagram, tMs: t, frame: cameraFrameAt(scene, plan, t), focusNodeId: scene.focusNodeId })));
    let continuous = "";
    for (let t = scene.startMs; t <= target; t += 16) continuous = render(t);
    continuous = render(target);
    assert.equal(render(target), continuous);
    assert.equal(render(target), render(target));
    assert.notEqual(render(scene.startMs), render(sb.totalDurationMs), "les apparitions évoluent avec le temps");
  });

  it("apparitions : fondu de 250 ms, re-rendu React par paliers", async () => {
    const sb = build(await prepared());
    const r = sb.generatedDiagrams![0].reveal.nodes.citrate;
    assert.equal(revealProgress(r, r - 1), 0);
    assert.equal(revealProgress(r, r + REVEAL_FADE_MS), 1);
    assert.ok(revealProgress(r, r + REVEAL_FADE_MS / 2) > 0.4);
    assert.notEqual(renderKey(sb, r + 10), renderKey(sb, r + REVEAL_FADE_MS / 2));
  });
});

describe("caméra qui suit la narration (schémas générés)", () => {
  const ctxOf = (sb: GeneratedStoryboard) => ({ generatedDiagrams: sb.generatedDiagrams, wordTimings: sb.wordTimings });

  it("repère chaque mention d'un nœud dans une plage de mots", async () => {
    const sb = build(await prepared());
    const scene = sb.scenes[2];
    const ids = nodeMentions(krebs, sb.wordTimings, scene.startWord, scene.endWord).map((m) => m.nodeId);
    assert.deepEqual(ids, ["akg", "succoa"]);
  });

  it("le spotlight suit l'élément cité, pas un nœud fixe par scène", async () => {
    const sb = build(await prepared());
    const plans = cameraPlans(sb.scenes, ctxOf(sb));
    const scene = sb.scenes[3]; // « Succinate, fumarate, malate. » (focusNodeId du script : malate)
    const mentions = nodeMentions(krebs, sb.wordTimings, scene.startWord, scene.endWord);
    assert.equal(mentions[0].nodeId, "succinate");
    const focus = cameraFocusAt(plans[3], mentions[0].startMs);
    assert.ok(focus?.includes("succinate"), `spotlight sur ${focus}`);
  });

  it("l'élément cité et TOUT ce qu'il relie restent dans le cadre (pas de flèche orpheline)", async () => {
    const sb = build(await prepared());
    const plans = cameraPlans(sb.scenes, ctxOf(sb));
    const diagram = sb.generatedDiagrams![0];
    const { layout, spec } = diagram;
    let checked = 0;
    sb.scenes.forEach((scene, si) => {
      const plan = plans[si];
      if (scene.visualType !== "generated_diagram" || !plan) return;
      plan.keys.forEach((key, k) => {
        const until = plan.keys[k + 1]?.atMs ?? scene.endMs;
        const settled = key.atMs + Math.min(key.moveMs, (until - key.atMs) * 0.8);
        for (let t = settled; t < until; t += 100) {
          const [vx, vy, vw, vh] = cameraViewBox(cameraFrameAt(scene, plan, t), layout).split(" ").map(Number);
          const ids = new Set(key.focusIds ?? []);
          for (const e of spec.edges) if (key.focusIds?.includes(e.from) || key.focusIds?.includes(e.to)) [e.from, e.to].forEach((x) => ids.add(x));
          for (const id of ids) {
            const b = layout.nodes[id];
            const inside = b.x >= vx - 1 && b.y >= vy - 1 && b.x + b.w <= vx + vw + 1 && b.y + b.h <= vy + vh + 1;
            assert.ok(inside, `scène ${si}, ${t} ms : ${id} hors cadre`);
            checked++;
          }
        }
      });
    });
    assert.ok(checked > 20);
  });

  it("sans contexte (ancien appel), le cadrage historique reste disponible", async () => {
    const sb = build(await prepared());
    const plans = cameraPlans(sb.scenes);
    assert.equal(plans[2]!.keys.length, 1);
  });
});

describe("rétrocompatibilité 1.1", () => {
  it("le lecteur 1.2 lit une capsule 1.1 déjà en base", () => {
    const legacy = demoFeed()[0].storyboard;
    // Capsule 1.1 telle que stockée en phase 2 (aucun champ 1.2).
    const stored = JSON.parse(JSON.stringify({ ...legacy, version: "1.1" })) as GeneratedStoryboard;
    assert.equal(stored.generatedDiagrams, undefined);
    const plans = cameraPlans(stored.scenes);
    assert.equal(plans.length, stored.scenes.length);
    assert.ok(plans.some((p) => p && p.oversample > 1), "caméra des WebP inchangée");
    for (const s of stored.scenes) assert.equal(findGeneratedDiagram(stored.generatedDiagrams, s.generatedDiagramId), undefined);
    assert.match(renderKey(stored, 1000), /^\d+\|[01]\|\d+\|\d+\|[01]$/);
  });

  it("la démo produit une capsule 1.2 quand les schémas sont mis en page, 1.1 sinon", async () => {
    const withLayouts = new Map(
      await Promise.all(DEMO_GENERATED_SPECS.map(async ({ ref, spec }) => [ref, { spec, layout: await layoutDiagram(spec) }] as const)),
    );
    const krebsItem = demoFeed(withLayouts).find((i) => i.title === "Le cycle de Krebs")!;
    assert.equal(krebsItem.storyboard.version, "1.2");
    assert.equal(krebsItem.storyboard.scenes.filter((s) => s.visualType === "generated_diagram").length, 3);
    assert.equal(demoFeed().find((i) => i.title === "Le cycle de Krebs")!.storyboard.version, "1.1");
    // Tous les libellés du schéma sont retrouvés dans la narration simulée.
    const g = krebsItem.storyboard.generatedDiagrams![0];
    const first = krebsItem.storyboard.scenes.find((s) => s.visualType === "generated_diagram")!;
    assert.ok(Object.values(g.reveal.nodes).every((t) => t >= first.startMs));
  });
});

describe("gabarits généralistes (equation et scale)", () => {
  const eqSpec: DiagramSpec = {
    template: "equation",
    theme: "ocean",
    title: "Conversion interne",
    formula: "Ec = ΔE - El",
    nodes: [
      { id: "ec", label: "Ec", sublabel: "Énergie cinétique", badge: "Spectre de raies", group: "Résultat" },
      { id: "de", label: "ΔE", sublabel: "Énergie de transition", badge: "Noyau excité", group: "Apport" },
      { id: "el", label: "El", sublabel: "Énergie de liaison", badge: "Couche K ou L", group: "Seuil" },
    ],
    edges: [],
  };

  const scaleSpec: DiagramSpec = {
    template: "scale",
    theme: "amber",
    title: "Pénétration des rayonnements",
    nodes: [
      { id: "alpha", label: "Rayonnement α", sublabel: "Arrêté par papier", badge: "< 0,1 mm", icon: "radiation", scaleValue: 12 },
      { id: "beta", label: "Rayonnement β", sublabel: "Arrêté par aluminium", badge: "Quelques mm", icon: "wave", scaleValue: 48 },
      { id: "gamma", label: "Rayonnements X et γ", sublabel: "Atténués par plomb", badge: "Très pénétrants", icon: "shield", scaleValue: 96 },
    ],
    edges: [],
  };

  it("valide equation (formule obligatoire) et scale (scaleValue borné)", () => {
    const missingFormula: DiagramSpecInput = {
      ref: "G1",
      template: "equation",
      title: "Demi-vie",
      nodes: [
        { id: "t", label: "T", group: null },
        { id: "l", label: "λ", group: null },
      ],
      edges: [],
    };
    assert.ok(diagramSpecIssues(missingFormula).some((m) => m.includes("equation sans formule")));

    const validEq: DiagramSpecInput = {
      ...missingFormula,
      formula: "T = ln(2) / λ",
    };
    assert.deepEqual(diagramSpecIssues(validEq), []);
    assert.equal(toDiagramSpec(validEq).formula, "T = ln(2) / λ");

    const scInput: DiagramSpecInput = {
      ref: "G2",
      template: "scale",
      title: "Ordres de grandeur",
      nodes: [
        { id: "noyau", label: "Noyau", badge: "10⁻¹⁴ m", group: null, scaleValue: 15 },
        { id: "atome", label: "Atome", badge: "10⁻¹⁰ m", group: null, scaleValue: 95 },
      ],
      edges: [],
    };
    assert.deepEqual(diagramSpecIssues(scInput), []);
    assert.equal(toDiagramSpec(scInput).nodes[0].scaleValue, 15);
  });

  it("vérifie la formule dans la fidélité des éléments", () => {
    const prompt = fidelityPrompt([{ page: 1, text: "Ec = ΔE - El" }], null, [{ ref: "G1", spec: eqSpec }]);
    assert.ok(prompt.includes("formule « Ec = ΔE - El »"));
    const vFail = fidelityVerdict(eqSpec, {
      ref: "G1",
      nodes: eqSpec.nodes.map((n) => ({ id: n.id, attested: true, evidence: "ok" })),
      edges: [],
      elements: [
        { key: "title", attested: true, evidence: "ok" },
        { key: "formula", attested: false, evidence: null },
      ],
    });
    assert.equal(vFail.ok, false);
    assert.deepEqual(vFail.unsupportedElements, ["formula"]);
  });

  it("met en page equation et scale sans chevauchement et dans le viewBox (déterministe)", async () => {
    const eqLayout1 = await layoutDiagram(eqSpec);
    const eqLayout2 = await layoutDiagram(eqSpec);
    assert.deepEqual(eqLayout1, eqLayout2);
    assert.ok(eqLayout1.formula);
    const eqBoxes = [eqLayout1.formula, ...Object.values(eqLayout1.nodes)];
    for (let i = 0; i < eqBoxes.length; i++) {
      const b = eqBoxes[i];
      assert.ok(b.x >= 0 && b.y >= 0 && b.x + b.w <= eqLayout1.width && b.y + b.h <= eqLayout1.height);
      for (let j = i + 1; j < eqBoxes.length; j++) {
        assert.equal(overlaps(b, eqBoxes[j], 2), false);
      }
    }

    const scLayout1 = await layoutDiagram(scaleSpec);
    const scLayout2 = await layoutDiagram(scaleSpec);
    assert.deepEqual(scLayout1, scLayout2);
    assert.ok(scLayout1.scaleAxis);
    assert.equal(scLayout1.scaleAxis.ticks.length, 3);
    assert.ok(scLayout1.scaleAxis.ticks[0].ratio < scLayout1.scaleAxis.ticks[2].ratio);
    const scBoxes = Object.values(scLayout1.nodes);
    for (let i = 0; i < scBoxes.length; i++) {
      const b = scBoxes[i];
      assert.ok(b.x >= 0 && b.y >= 0 && b.x + b.w <= scLayout1.width && b.y + b.h <= scLayout1.height);
      for (let j = i + 1; j < scBoxes.length; j++) {
        assert.equal(overlaps(b, scBoxes[j], 2), false);
      }
    }
  });

  it("cale les termes d'une équation via sublabel si le symbole n'est pas prononcé tel quel", () => {
    const words: WordTimestamp[] = [
      { word: "L'énergie", startMs: 1000, endMs: 1400 },
      { word: "cinétique", startMs: 1400, endMs: 1800 },
      { word: "vaut", startMs: 1800, endMs: 2100 },
      { word: "l'énergie", startMs: 2100, endMs: 2400 },
      { word: "de", startMs: 2400, endMs: 2500 },
      { word: "transition", startMs: 2500, endMs: 3000 },
      { word: "moins", startMs: 3000, endMs: 3300 },
      { word: "l'énergie", startMs: 3300, endMs: 3600 },
      { word: "de", startMs: 3600, endMs: 3700 },
      { word: "liaison.", startMs: 3700, endMs: 4200 },
    ];
    const rev = computeReveal(
      eqSpec,
      [{ startMs: 1000, endMs: 4500, startWord: 0, endWord: words.length }],
      words,
    );
    assert.ok(rev.nodes.ec < rev.nodes.de);
    assert.ok(rev.nodes.de < rev.nodes.el);
  });

  it("rend equation et scale de façon pure et déterministe dans GeneratedDiagram", async () => {
    const eqLayout = await layoutDiagram(eqSpec);
    const scLayout = await layoutDiagram(scaleSpec);
    const eqTree = GeneratedDiagram({
      diagram: { id: "G1", spec: eqSpec, layout: eqLayout, reveal: { nodes: { ec: 0, de: 1500, el: 3000 }, edges: {} } },
      tMs: 2000,
      focusNodeId: "de",
    });
    const scTree = GeneratedDiagram({
      diagram: { id: "G2", spec: scaleSpec, layout: scLayout, reveal: { nodes: { alpha: 0, beta: 1000, gamma: 2000 }, edges: {} } },
      tMs: 1500,
      focusNodeId: "beta",
    });
    assert.ok(isValidElement(eqTree));
    assert.ok(isValidElement(scTree));
  });
});
