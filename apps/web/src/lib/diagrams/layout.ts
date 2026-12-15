/**
 * Mise en page des schémas générés (phase 3.5), côté serveur uniquement :
 * elkjs (~1,4 Mo, asynchrone) reste hors du bundle PWA. Le résultat
 * (`DiagramLayout`) est figé dans le storyboard : le lecteur n'a plus qu'à
 * dessiner, de façon synchrone et reproductible.
 *
 * Gabarits :
 * - `pathway`      : elk `layered`, flux vers le bas, repli en colonnes si la chaîne est longue ;
 * - `stages`       : serpentin fluide si chaîne linéaire (badges 01..N, zéro retour qui traverse), sinon elk `layered` ;
 * - `cycle`        : cercle fixe (sens horaire depuis midi), vrais arcs SVG, décalage des liens réversibles, médaillon central ;
 * - `compartments` : nœuds composés natifs d'elkjs (organites / zones imbriquées) ;
 * - `hierarchy`    : arbre elk `layered` (sans repli), connecteurs Bézier doux.
 */
import "server-only";
import ELK, { type ElkExtendedEdge, type ElkNode } from "elkjs/lib/elk.bundled.js";
import type {
  CompartmentLayout,
  DiagramLayout,
  DiagramSpec,
  EdgeLayout,
  LayoutBox,
  ScaleAxisLayout,
} from "@/lib/storyboard/types";
import {
  CYCLE_MEDALLION_R,
  FORMULA_FONT,
  FORMULA_HEIGHT,
  LEGEND_HEIGHT,
  SCALE_BAR_HEIGHT,
  TITLE_FONT,
  TITLE_HEIGHT,
  edgeKey,
  edgeLabelSize,
  estimateTextWidth,
  groupKey,
  namedGroupCount,
  nodeSize,
} from "./text";

/** Marge autour du schéma (unités du viewBox). */
export const LAYOUT_PADDING = 18;
/** Écart minimal entre deux boîtes (nœuds, étiquettes). */
export const BOX_GAP = 4;
/** Rapport largeur/hauteur visé : proche du panneau du lecteur (0,75 à 1). */
const ASPECT_RATIO = 0.85;

let elk: InstanceType<typeof ELK> | null = null;
const getElk = () => (elk ??= new ELK());

export async function layoutDiagram(spec: DiagramSpec): Promise<DiagramLayout> {
  let raw: RawLayout;
  if (spec.template === "equation") {
    raw = layoutEquation(spec);
  } else if (spec.template === "scale") {
    raw = layoutScale(spec);
  } else if (spec.template === "cycle") {
    raw = layoutCycle(spec);
  } else if (spec.template === "compartments" && spec.compartments?.length) {
    raw = await layoutCompartments(spec);
  } else if (spec.template === "hierarchy") {
    raw = await layoutHierarchy(spec);
  } else if (spec.template === "stages" && isLinearStages(spec)) {
    raw = layoutStagesSerpentine(spec);
  } else {
    raw = await layoutLayered(spec);
  }
  return finalize(spec, raw);
}

interface RawLayout {
  nodes: Record<string, LayoutBox>;
  edges: Record<string, EdgeLayout>;
  compartments?: Record<string, CompartmentLayout>;
  formula?: LayoutBox;
  scaleAxis?: ScaleAxisLayout;
  center?: { cx: number; cy: number; r: number };
}

// ---------------------------------------------------------------------------
// pathway / stages (avec branches) : elk layered
// ---------------------------------------------------------------------------

async function layoutLayered(spec: DiagramSpec): Promise<RawLayout> {
  const down = spec.template !== "stages";
  const labelSizes = spec.edges.map((e) => (e.label ? edgeLabelSize(e.label) : null));
  const widest = Math.max(0, ...labelSizes.map((s) => s?.w ?? 0));
  const hasLabels = widest > 0;
  const betweenLayers = !hasLabels ? 42 : down ? 62 : Math.max(62, widest + 26);

  const graph: ElkNode = {
    id: "root",
    layoutOptions: {
      "elk.algorithm": "layered",
      "elk.direction": down ? "DOWN" : "RIGHT",
      "elk.edgeRouting": "ORTHOGONAL",
      "elk.aspectRatio": String(ASPECT_RATIO),
      "elk.layered.wrapping.strategy": "MULTI_EDGE",
      "elk.layered.wrapping.additionalEdgeSpacing": "14",
      "elk.layered.considerModelOrder.strategy": "NODES_AND_EDGES",
      "elk.layered.nodePlacement.strategy": "NETWORK_SIMPLEX",
      "elk.layered.spacing.nodeNodeBetweenLayers": String(betweenLayers),
      "elk.spacing.nodeNode": "28",
      "elk.spacing.edgeNode": "16",
      "elk.spacing.edgeEdge": "12",
      "elk.padding": "[top=0,left=0,bottom=0,right=0]",
    },
    children: spec.nodes.map((n) => ({ id: n.id, ...size(nodeSize(n)) })),
    edges: spec.edges.map((e, i) => ({ id: `e${i}`, sources: [e.from], targets: [e.to] })),
  };
  const out = await getElk().layout(graph);

  const nodes: RawLayout["nodes"] = {};
  for (const c of out.children ?? []) nodes[c.id] = { x: c.x ?? 0, y: c.y ?? 0, w: c.width ?? 0, h: c.height ?? 0 };

  const edges: RawLayout["edges"] = {};
  const placed: LayoutBox[] = [];
  spec.edges.forEach((e, i) => {
    const laid = out.edges?.find((x) => x.id === `e${i}`);
    const points = extractElkEdgePoints(laid, 0, 0);
    const labelSize = labelSizes[i];
    const label = labelSize ? placeLabel(labelSize, segmentCandidates(points), nodes, placed) : undefined;
    edges[edgeKey(e.from, e.to)] = { points, ...(label ? { label } : {}) };
  });
  return { nodes, edges };
}

// ---------------------------------------------------------------------------
// hierarchy : arbre propre vers le bas, connecteurs Bézier
// ---------------------------------------------------------------------------

async function layoutHierarchy(spec: DiagramSpec): Promise<RawLayout> {
  const labelSizes = spec.edges.map((e) => (e.label ? edgeLabelSize(e.label) : null));
  const hasLabels = labelSizes.some(Boolean);
  const graph: ElkNode = {
    id: "root",
    layoutOptions: {
      "elk.algorithm": "layered",
      "elk.direction": "DOWN",
      "elk.edgeRouting": "POLYLINE",
      "elk.layered.considerModelOrder.strategy": "NODES_AND_EDGES",
      "elk.layered.nodePlacement.strategy": "BRANDES_KOEPF",
      "elk.layered.spacing.nodeNodeBetweenLayers": String(hasLabels ? 64 : 52),
      "elk.spacing.nodeNode": "22",
      "elk.spacing.edgeNode": "14",
      "elk.padding": "[top=0,left=0,bottom=0,right=0]",
    },
    children: spec.nodes.map((n) => ({ id: n.id, ...size(nodeSize(n)) })),
    edges: spec.edges.map((e, i) => ({ id: `e${i}`, sources: [e.from], targets: [e.to] })),
  };
  const out = await getElk().layout(graph);

  const nodes: RawLayout["nodes"] = {};
  for (const c of out.children ?? []) nodes[c.id] = { x: c.x ?? 0, y: c.y ?? 0, w: c.width ?? 0, h: c.height ?? 0 };

  const edges: RawLayout["edges"] = {};
  const placed: LayoutBox[] = [];
  spec.edges.forEach((e, i) => {
    const fromBox = nodes[e.from];
    const toBox = nodes[e.to];
    let points: [number, number][];
    let curved = false;
    if (fromBox && toBox && toBox.y > fromBox.y + fromBox.h) {
      points = [
        [fromBox.x + fromBox.w / 2, fromBox.y + fromBox.h],
        [toBox.x + toBox.w / 2, toBox.y],
      ];
      curved = true;
    } else {
      points = extractElkEdgePoints(out.edges?.find((x) => x.id === `e${i}`), 0, 0);
    }
    const labelSize = labelSizes[i];
    const label = labelSize ? placeLabel(labelSize, segmentCandidates(points), nodes, placed) : undefined;
    edges[edgeKey(e.from, e.to)] = { points, ...(curved ? { curved: true } : {}), ...(label ? { label } : {}) };
  });
  return { nodes, edges };
}

// ---------------------------------------------------------------------------
// stages : serpentin éditorial pour les séquences linéaires (2 à 12 étapes)
// ---------------------------------------------------------------------------

function isLinearStages(spec: DiagramSpec): boolean {
  const index = new Map(spec.nodes.map((n, i) => [n.id, i]));
  return spec.edges.every((e) => {
    const i = index.get(e.from);
    const j = index.get(e.to);
    return i !== undefined && j !== undefined && j === i + 1;
  });
}

function layoutStagesSerpentine(spec: DiagramSpec): RawLayout {
  const n = spec.nodes.length;
  const cols = n <= 3 ? 1 : n <= 8 ? 2 : 3;
  const sizes = spec.nodes.map((node) => nodeSize(node));
  const colW = Math.max(...sizes.map((s) => s.w));
  const rowH = Math.max(...sizes.map((s) => s.h));
  const edgeMap = new Map(spec.edges.map((e) => [edgeKey(e.from, e.to), e]));
  const labelSizes = spec.edges.map((e) => (e.label ? edgeLabelSize(e.label) : null));
  const maxLabelW = Math.max(0, ...labelSizes.map((s) => s?.w ?? 0));

  const gapX = cols === 1 ? 0 : Math.max(46, Math.min(92, maxLabelW + 22));
  const gapY = labelSizes.some(Boolean) ? 58 : 44;

  const nodes: RawLayout["nodes"] = {};
  const coords: { row: number; col: number; box: LayoutBox }[] = [];
  spec.nodes.forEach((node, i) => {
    const row = Math.floor(i / cols);
    const inRow = i % cols;
    const isLastRow = row === Math.floor((n - 1) / cols);
    const countInRow = isLastRow ? n - row * cols : cols;
    const reversed = row % 2 === 1;
    const col = reversed ? cols - 1 - inRow : inRow;
    // Centrer la dernière ligne lorsqu'elle comporte un seul élément (ex. 5 étapes → 2+2+1).
    let x = col * (colW + gapX);
    if (isLastRow && countInRow === 1 && cols > 1) {
      x = ((cols - 1) * (colW + gapX)) / 2;
    }
    const y = row * (rowH + gapY);
    const s = sizes[i];
    const box: LayoutBox = { x: x + (colW - s.w) / 2, y: y + (rowH - s.h) / 2, w: s.w, h: s.h };
    nodes[node.id] = box;
    coords.push({ row, col, box });
  });

  const edges: RawLayout["edges"] = {};
  const placed: LayoutBox[] = [];
  for (let i = 0; i < n - 1; i++) {
    const fromNode = spec.nodes[i];
    const toNode = spec.nodes[i + 1];
    const key = edgeKey(fromNode.id, toNode.id);
    const e = edgeMap.get(key);
    if (!e) continue;
    const a = coords[i];
    const b = coords[i + 1];
    let points: [number, number][];
    if (a.row === b.row) {
      // Même ligne : lien horizontal (gauche→droite ou droite→gauche).
      const y = (a.box.y + a.box.h / 2 + b.box.y + b.box.h / 2) / 2;
      points =
        b.box.x > a.box.x
          ? [
              [a.box.x + a.box.w, y],
              [b.box.x, y],
            ]
          : [
              [a.box.x, y],
              [b.box.x + b.box.w, y],
            ];
    } else {
      // Changement de ligne : descente verticale (avec coude orthogonal si centré).
      const ax = a.box.x + a.box.w / 2;
      const bx = b.box.x + b.box.w / 2;
      const ay = a.box.y + a.box.h;
      const by = b.box.y;
      if (Math.abs(ax - bx) < 2) {
        points = [
          [ax, ay],
          [bx, by],
        ];
      } else {
        const midY = (ay + by) / 2;
        points = [
          [ax, ay],
          [ax, midY],
          [bx, midY],
          [bx, by],
        ];
      }
    }
    const labelSize = e.label ? edgeLabelSize(e.label) : null;
    const label = labelSize ? placeLabel(labelSize, segmentCandidates(points), nodes, placed) : undefined;
    edges[key] = { points, ...(label ? { label } : {}) };
  }
  return { nodes, edges };
}

// ---------------------------------------------------------------------------
// compartments : boîtes imbriquées (elkjs horizontal à l'intérieur, empilé
// verticalement entre compartiments → ratio ~0,85 idéal sur mobile)
// ---------------------------------------------------------------------------

const COMP_HEADER = 34;
const COMP_PAD = 16;
const COMP_GAP_Y = 26;

async function layoutCompartments(spec: DiagramSpec): Promise<RawLayout> {
  const comps = spec.compartments ?? [];
  const compById = new Map(comps.map((c) => [c.id, c]));
  const depthOf = (id: string): number => {
    let d = 0;
    let cur = compById.get(id)?.parentId;
    while (cur && d < 8) {
      d++;
      cur = compById.get(cur)?.parentId;
    }
    return d;
  };

  interface SubBox {
    w: number;
    h: number;
    nodes: Record<string, LayoutBox>;
    compartments: Record<string, CompartmentLayout>;
    edges: Record<string, [number, number][]>;
  }

  const shiftSub = (sub: SubBox, dx: number, dy: number): SubBox => ({
    w: sub.w,
    h: sub.h,
    nodes: Object.fromEntries(Object.entries(sub.nodes).map(([k, b]) => [k, { ...b, x: b.x + dx, y: b.y + dy }])),
    compartments: Object.fromEntries(
      Object.entries(sub.compartments).map(([k, b]) => [k, { ...b, x: b.x + dx, y: b.y + dy }]),
    ),
    edges: Object.fromEntries(
      Object.entries(sub.edges).map(([k, pts]) => [k, pts.map(([x, y]) => [x + dx, y + dy] as [number, number])]),
    ),
  });

  const layoutNodeSet = async (nodeList: typeof spec.nodes): Promise<SubBox> => {
    if (!nodeList.length) return { w: 120, h: 48, nodes: {}, compartments: {}, edges: {} };
    const idSet = new Set(nodeList.map((n) => n.id));
    const internalEdges = spec.edges.filter((e) => idSet.has(e.from) && idSet.has(e.to));
    const hasLabels = internalEdges.some((e) => e.label);
    const graph: ElkNode = {
      id: "sub",
      layoutOptions: {
        "elk.algorithm": "layered",
        "elk.direction": "RIGHT",
        "elk.edgeRouting": "ORTHOGONAL",
        "elk.layered.considerModelOrder.strategy": "NODES_AND_EDGES",
        "elk.layered.spacing.nodeNodeBetweenLayers": String(hasLabels ? 56 : 34),
        "elk.spacing.nodeNode": "22",
        "elk.padding": "[top=0,left=0,bottom=0,right=0]",
      },
      children: nodeList.map((n) => ({ id: n.id, ...size(nodeSize(n)) })),
      edges: internalEdges.map((e, i) => ({ id: `ie${i}`, sources: [e.from], targets: [e.to] })),
    };
    const out = await getElk().layout(graph);
    const nodes: Record<string, LayoutBox> = {};
    for (const c of out.children ?? []) {
      nodes[c.id] = { x: c.x ?? 0, y: c.y ?? 0, w: c.width ?? 0, h: c.height ?? 0 };
    }
    const edges: Record<string, [number, number][]> = {};
    internalEdges.forEach((e, i) => {
      edges[edgeKey(e.from, e.to)] = extractElkEdgePoints(out.edges?.find((x) => x.id === `ie${i}`), 0, 0);
    });
    return { w: out.width ?? 120, h: out.height ?? 48, nodes, compartments: {}, edges };
  };

  const buildComp = async (id: string): Promise<SubBox> => {
    const def = compById.get(id)!;
    const childComps = comps.filter((c) => c.parentId === id);
    const directNodes = spec.nodes.filter((n) => n.compartmentId === id);
    const blocks: { kind: "comp" | "nodes"; compId?: string; sub: SubBox }[] = [];
    if (directNodes.length) blocks.push({ kind: "nodes", sub: await layoutNodeSet(directNodes) });
    for (const cc of childComps) blocks.push({ kind: "comp", compId: cc.id, sub: await buildComp(cc.id) });

    const labelMinW = estimateTextWidth(def.label, 11.5, { bold: true, uppercase: true, letterSpacingEm: 0.06 }) + 28;
    const innerW = Math.max(labelMinW, ...blocks.map((b) => b.sub.w), 120);
    let y = COMP_HEADER;
    const nodes: Record<string, LayoutBox> = {};
    const compartments: Record<string, CompartmentLayout> = {};
    const edges: Record<string, [number, number][]> = {};

    for (const blk of blocks) {
      const dx = COMP_PAD + (innerW - blk.sub.w) / 2;
      const shifted = shiftSub(blk.sub, dx, y);
      Object.assign(nodes, shifted.nodes);
      Object.assign(compartments, shifted.compartments);
      Object.assign(edges, shifted.edges);
      // Étire les sous-compartiments à la largeur commune pour un alignement éditorial net.
      if (blk.kind === "comp" && blk.compId && compartments[blk.compId]) {
        compartments[blk.compId] = { ...compartments[blk.compId], x: COMP_PAD, w: innerW };
      }
      y += blk.sub.h + COMP_GAP_Y;
    }
    const h = Math.max(COMP_HEADER + COMP_PAD + 40, (blocks.length ? y - COMP_GAP_Y : COMP_HEADER + 40) + COMP_PAD);
    const w = innerW + 2 * COMP_PAD;
    compartments[id] = { x: 0, y: 0, w, h, label: def.label, depth: depthOf(id) };
    return { w, h, nodes, compartments, edges };
  };

  const topComps = comps.filter((c) => !c.parentId);
  const looseNodes = spec.nodes.filter((n) => !n.compartmentId);
  const topBlocks: { compId?: string; sub: SubBox }[] = [];
  for (const tc of topComps) topBlocks.push({ compId: tc.id, sub: await buildComp(tc.id) });
  if (looseNodes.length) topBlocks.push({ sub: await layoutNodeSet(looseNodes) });

  const totalW = Math.max(...topBlocks.map((b) => b.sub.w), 160);
  const nodes: RawLayout["nodes"] = {};
  const compartments: Record<string, CompartmentLayout> = {};
  const internalEdgePoints: Record<string, [number, number][]> = {};
  let y = 0;
  for (const blk of topBlocks) {
    const dx = (totalW - blk.sub.w) / 2;
    const shifted = shiftSub(blk.sub, dx, y);
    Object.assign(nodes, shifted.nodes);
    Object.assign(compartments, shifted.compartments);
    Object.assign(internalEdgePoints, shifted.edges);
    if (blk.compId && compartments[blk.compId]) {
      compartments[blk.compId] = { ...compartments[blk.compId], x: 0, w: totalW };
    }
    y += blk.sub.h + COMP_GAP_Y;
  }

  // Routage des liens : points elkjs internes ou coude orthogonal propre entre compartiments.
  const edges: RawLayout["edges"] = {};
  const placed: LayoutBox[] = [];
  spec.edges.forEach((e) => {
    const key = edgeKey(e.from, e.to);
    let points = internalEdgePoints[key];
    if (!points || points.length < 2) {
      const a = nodes[e.from];
      const b = nodes[e.to];
      if (a && b) {
        const ax = a.x + a.w / 2;
        const bx = b.x + b.w / 2;
        if (b.y >= a.y + a.h) {
          const ay = a.y + a.h;
          const by = b.y;
          const midY = (ay + by) / 2;
          points = Math.abs(ax - bx) < 2 ? [[ax, ay], [bx, by]] : [[ax, ay], [ax, midY], [bx, midY], [bx, by]];
        } else if (a.y >= b.y + b.h) {
          const ay = a.y;
          const by = b.y + b.h;
          const midY = (ay + by) / 2;
          points = Math.abs(ax - bx) < 2 ? [[ax, ay], [bx, by]] : [[ax, ay], [ax, midY], [bx, midY], [bx, by]];
        } else {
          const ay = a.y + a.h / 2;
          const by = b.y + b.h / 2;
          points =
            b.x > a.x
              ? [[a.x + a.w, ay], [b.x, by]]
              : [[a.x, ay], [b.x + b.w, by]];
        }
      } else {
        points = [];
      }
    }
    const labelSize = e.label ? edgeLabelSize(e.label) : null;
    const label = labelSize ? placeLabel(labelSize, segmentCandidates(points), nodes, placed) : undefined;
    edges[key] = { points, ...(label ? { label } : {}) };
  });
  return { nodes, edges, compartments };
}

function extractElkEdgePoints(laid: ElkExtendedEdge | undefined, ox: number, oy: number): [number, number][] {
  const points: [number, number][] = [];
  for (const s of laid?.sections ?? []) {
    for (const p of [s.startPoint, ...(s.bendPoints ?? []), s.endPoint]) {
      const x = p.x + ox;
      const y = p.y + oy;
      const last = points.at(-1);
      if (!last || last[0] !== x || last[1] !== y) points.push([x, y]);
    }
  }
  return points;
}

/**
 * Centres candidats d'une étiquette le long des segments (du plus long au plus
 * court) : teste le milieu, puis 35 % / 65 %, puis un léger décalage latéral.
 */
function segmentCandidates(points: [number, number][]): [number, number][] {
  const segs: { len: number; x0: number; y0: number; x1: number; y1: number }[] = [];
  for (let i = 1; i < points.length; i++) {
    const [x0, y0] = points[i - 1];
    const [x1, y1] = points[i];
    segs.push({ len: Math.hypot(x1 - x0, y1 - y0), x0, y0, x1, y1 });
  }
  segs.sort((a, b) => b.len - a.len);
  const out: [number, number][] = [];
  for (const s of segs) {
    if (s.len < 8) continue;
    const dx = (s.x1 - s.x0) / s.len;
    const dy = (s.y1 - s.y0) / s.len;
    const nx = -dy;
    const ny = dx;
    for (const f of [0.5, 0.36, 0.64]) {
      out.push([s.x0 + (s.x1 - s.x0) * f, s.y0 + (s.y1 - s.y0) * f]);
    }
    const mx = (s.x0 + s.x1) / 2;
    const my = (s.y0 + s.y1) / 2;
    out.push([mx + nx * 16, my + ny * 16], [mx - nx * 16, my - ny * 16]);
  }
  return out;
}

// ---------------------------------------------------------------------------
// cycle : cercle, sens horaire depuis midi, vrais arcs SVG & médaillon central
// ---------------------------------------------------------------------------

const ARC_STEP = Math.PI / 180; // 1° pour un découpage précis au bord des boîtes
const ARC_SAMPLES = 16;

function layoutCycle(spec: DiagramSpec): RawLayout {
  const n = spec.nodes.length;
  const sizes = spec.nodes.map((node) => nodeSize(node));
  const angle = (i: number) => -Math.PI / 2 + (2 * Math.PI * i) / n;
  const boxesAt = (r: number) =>
    sizes.map((s, i) => ({ x: r * Math.cos(angle(i)) - s.w / 2, y: r * Math.sin(angle(i)) - s.h / 2, w: s.w, h: s.h }));

  // Espace central réservé pour le médaillon bilan si `spec.summary` est fourni.
  const hasCenterSummary = Boolean(spec.summary?.length);
  const maxHalfDiag = Math.max(...sizes.map((s) => Math.hypot(s.w, s.h) / 2));
  const minR = hasCenterSummary ? Math.max(136, Math.ceil(maxHalfDiag + 74)) : Math.max(68, ...sizes.map((s) => s.h));

  let r = minR;
  for (; r < 2000; r += 4) {
    const boxes = boxesAt(r);
    let ok = true;
    for (let i = 0; i < n && ok; i++) for (let j = i + 1; j < n && ok; j++) ok = !overlaps(boxes[i], boxes[j], 26);
    if (ok) break;
  }
  const boxes = boxesAt(r);
  const nodes: RawLayout["nodes"] = {};
  spec.nodes.forEach((node, i) => (nodes[node.id] = boxes[i]));
  const index = new Map(spec.nodes.map((node, i) => [node.id, i]));
  const edgeSet = new Set(spec.edges.map((e) => edgeKey(e.from, e.to)));

  // Zone interdite aux étiquettes de liens : le médaillon central éventuel (jamais plus petite que lui).
  const centerR = hasCenterSummary ? Math.max(CYCLE_MEDALLION_R + BOX_GAP, Math.min(68, r - maxHalfDiag - 12)) : 0;
  const reserved: LayoutBox[] = centerR
    ? [{ x: -centerR, y: -centerR, w: centerR * 2, h: centerR * 2 }]
    : [];

  const edges: RawLayout["edges"] = {};
  const placed: LayoutBox[] = [...reserved];
  for (const e of spec.edges) {
    const i = index.get(e.from)!;
    const j = index.get(e.to)!;
    const forward = (i + 1) % n === j;
    const backward = (j + 1) % n === i;
    const bidirectional = n >= 3 && edgeSet.has(edgeKey(e.to, e.from));
    let points: [number, number][];
    let candidates: [number, number][];
    let arc: EdgeLayout["arc"];
    const labelSize = e.label ? edgeLabelSize(e.label) : null;

    if (forward || backward) {
      // Décalage radial pour les paires réversibles (A→B et B→A) afin qu'elles ne se recouvrent pas.
      const edgeR = bidirectional ? (forward ? r + 7 : Math.max(24, r - 7)) : r;
      const a0 = angle(i);
      let a1 = angle(j);
      if (forward && a1 <= a0) a1 += 2 * Math.PI;
      if (!forward && a1 >= a0) a1 -= 2 * Math.PI;
      const steps = Math.max(4, Math.ceil(Math.abs(a1 - a0) / ARC_STEP));
      let startA = a0;
      let endA = a1;
      let foundStart = false;
      for (let k = 0; k <= steps; k++) {
        const a = a0 + ((a1 - a0) * k) / steps;
        const p: [number, number] = [edgeR * Math.cos(a), edgeR * Math.sin(a)];
        if (!inside(p, boxes[i], 7) && !inside(p, boxes[j], 7)) {
          if (!foundStart) {
            startA = a;
            foundStart = true;
          }
          endA = a;
        }
      }
      points = [];
      if (foundStart && Math.abs(endA - startA) > 0.01) {
        for (let k = 0; k <= ARC_SAMPLES; k++) {
          const a = startA + ((endA - startA) * k) / ARC_SAMPLES;
          points.push([edgeR * Math.cos(a), edgeR * Math.sin(a)]);
        }
        arc = {
          r: Math.round(edgeR * 10) / 10,
          largeArc: Math.abs(endA - startA) > Math.PI ? 1 : 0,
          sweep: forward ? 1 : 0,
        };
      }
      const mid = (a0 + a1) / 2;
      const off = labelSize ? Math.hypot(labelSize.w, labelSize.h) / 2 + 8 : 0;
      candidates = [
        [edgeR + off, mid],
        [edgeR - off, mid],
        [edgeR + off + 10, mid],
        [edgeR + off, mid + 0.09],
        [edgeR + off, mid - 0.09],
        [edgeR, mid],
      ].map(([rr, aa]) => [rr * Math.cos(aa), rr * Math.sin(aa)] as [number, number]);
    } else {
      // Raccourci à travers le cercle : segment entre les bords des deux boîtes.
      const c0 = center(boxes[i]);
      const c1 = center(boxes[j]);
      points = [clipToBox(c1, c0, boxes[i], 7), clipToBox(c0, c1, boxes[j], 7)];
      candidates = [0.5, 0.35, 0.65].map(
        (f) => [points[0][0] + (points[1][0] - points[0][0]) * f, points[0][1] + (points[1][1] - points[0][1]) * f] as [number, number],
      );
    }
    const label = labelSize ? placeLabel(labelSize, candidates, nodes, placed) : undefined;
    edges[edgeKey(e.from, e.to)] = {
      points: points.length >= 2 ? points : [],
      ...(arc ? { arc } : {}),
      ...(label ? { label } : {}),
    };
  }
  return { nodes, edges, center: { cx: 0, cy: 0, r } };
}

// ---------------------------------------------------------------------------
// equation : bandeau formule clé + grille équilibrée des termes annotés
// ---------------------------------------------------------------------------

function layoutEquation(spec: DiagramSpec): RawLayout {
  const gapX = 16;
  const gapY = 20;
  const formulaGap = 28;
  const nCount = spec.nodes.length;
  const cols = nCount <= 3 ? nCount : nCount === 4 ? 2 : nCount <= 9 ? 3 : 4;
  const sizes = spec.nodes.map((n) => nodeSize(n));

  const rows: { idx: number; w: number; h: number }[][] = [];
  for (let i = 0; i < nCount; i += cols) {
    const chunk = spec.nodes.slice(i, i + cols).map((_, k) => ({
      idx: i + k,
      w: sizes[i + k].w,
      h: sizes[i + k].h,
    }));
    rows.push(chunk);
  }

  const rowWidths = rows.map((r) => r.reduce((s, item) => s + item.w, 0) + Math.max(0, r.length - 1) * gapX);
  const maxRowW = Math.max(0, ...rowWidths);
  const formulaText = spec.formula ?? spec.title ?? spec.nodes.map((n) => n.label).join(" ");
  const formulaTextW = estimateTextWidth(formulaText, FORMULA_FONT, { bold: true });
  const formulaW = Math.max(220, formulaTextW + 52, Math.round(maxRowW * 0.88));

  const formula: LayoutBox = {
    x: -formulaW / 2,
    y: 0,
    w: formulaW,
    h: FORMULA_HEIGHT,
  };

  const nodes: RawLayout["nodes"] = {};
  let curY = FORMULA_HEIGHT + formulaGap;
  rows.forEach((row, rIdx) => {
    const rw = rowWidths[rIdx];
    const rowH = Math.max(...row.map((item) => item.h));
    let curX = -rw / 2;
    for (const item of row) {
      const node = spec.nodes[item.idx];
      nodes[node.id] = { x: curX, y: curY + (rowH - item.h) / 2, w: item.w, h: item.h };
      curX += item.w + gapX;
    }
    curY += rowH + gapY;
  });

  const edges: RawLayout["edges"] = {};
  const placed: LayoutBox[] = [];
  for (const e of spec.edges) {
    const fromBox = nodes[e.from];
    const toBox = nodes[e.to];
    if (!fromBox || !toBox) continue;
    const c0 = center(fromBox);
    const c1 = center(toBox);
    const points = [clipToBox(c1, c0, fromBox, 4), clipToBox(c0, c1, toBox, 4)];
    const labelSize = e.label ? edgeLabelSize(e.label) : null;
    const label = labelSize
      ? placeLabel(
          labelSize,
          [0.5, 0.35, 0.65].map(
            (f) => [points[0][0] + (points[1][0] - points[0][0]) * f, points[0][1] + (points[1][1] - points[0][1]) * f] as [number, number],
          ),
          nodes,
          placed,
        )
      : undefined;
    edges[edgeKey(e.from, e.to)] = { points, ...(label ? { label } : {}) };
  }

  return { nodes, edges, formula };
}

// ---------------------------------------------------------------------------
// scale : axe gradué vertical + barres proportionnelles
// ---------------------------------------------------------------------------

function layoutScale(spec: DiagramSpec): RawLayout {
  const axisX = 14;
  const nodeX = 48;
  const gapY = 18;
  const rawSizes = spec.nodes.map((n) => nodeSize(n));
  const cardW = Math.max(210, ...rawSizes.map((s) => s.w));

  const nodes: RawLayout["nodes"] = {};
  const ticks: ScaleAxisLayout["ticks"] = [];
  let curY = 0;

  spec.nodes.forEach((n, i) => {
    const h = rawSizes[i].h + SCALE_BAR_HEIGHT + 4;
    const box: LayoutBox = { x: nodeX, y: curY, w: cardW, h };
    nodes[n.id] = box;
    const ratio =
      typeof n.scaleValue === "number" && Number.isFinite(n.scaleValue)
        ? Math.min(1, Math.max(0.06, n.scaleValue / 100))
        : (i + 1) / spec.nodes.length;
    ticks.push({ nodeId: n.id, y: box.y + box.h / 2, ratio });
    curY += h + gapY;
  });

  const scaleAxis: ScaleAxisLayout = {
    x: axisX,
    y1: ticks[0]?.y ?? 0,
    y2: ticks.at(-1)?.y ?? 0,
    ticks,
  };

  const edges: RawLayout["edges"] = {};
  const placed: LayoutBox[] = [];
  for (const e of spec.edges) {
    const fromBox = nodes[e.from];
    const toBox = nodes[e.to];
    if (!fromBox || !toBox) continue;
    const c0 = center(fromBox);
    const c1 = center(toBox);
    const points = [clipToBox(c1, c0, fromBox, 4), clipToBox(c0, c1, toBox, 4)];
    const labelSize = e.label ? edgeLabelSize(e.label) : null;
    const label = labelSize
      ? placeLabel(
          labelSize,
          [0.5, 0.35, 0.65].map(
            (f) => [points[0][0] + (points[1][0] - points[0][0]) * f, points[0][1] + (points[1][1] - points[0][1]) * f] as [number, number],
          ),
          nodes,
          placed,
        )
      : undefined;
    edges[edgeKey(e.from, e.to)] = { points, ...(label ? { label } : {}) };
  }

  return { nodes, edges, scaleAxis };
}

// ---------------------------------------------------------------------------
// Géométrie
// ---------------------------------------------------------------------------

const size = (s: { w: number; h: number }) => ({ width: s.w, height: s.h });
const center = (b: LayoutBox): [number, number] => [b.x + b.w / 2, b.y + b.h / 2];

export function overlaps(a: LayoutBox, b: LayoutBox, gap = 0): boolean {
  return a.x < b.x + b.w + gap && b.x < a.x + a.w + gap && a.y < b.y + b.h + gap && b.y < a.y + a.h + gap;
}

function inside([x, y]: [number, number], b: LayoutBox, margin: number): boolean {
  return x > b.x - margin && x < b.x + b.w + margin && y > b.y - margin && y < b.y + b.h + margin;
}

/** Point où le segment `from → to` (to = centre de `box`) entre dans `box` élargie de `margin`. */
function clipToBox(from: [number, number], to: [number, number], box: LayoutBox, margin: number): [number, number] {
  const [cx, cy] = to;
  const dx = from[0] - cx;
  const dy = from[1] - cy;
  const hw = box.w / 2 + margin;
  const hh = box.h / 2 + margin;
  const k = Math.min(dx ? hw / Math.abs(dx) : Infinity, dy ? hh / Math.abs(dy) : Infinity, 1);
  return [cx + dx * k, cy + dy * k];
}

/** Première position candidate qui ne chevauche ni un nœud ni une étiquette déjà placée (sinon pas d'étiquette). */
function placeLabel(
  s: { w: number; h: number },
  candidates: [number, number][],
  nodes: Record<string, LayoutBox>,
  placed: LayoutBox[],
): LayoutBox | undefined {
  for (const [cx, cy] of candidates) {
    const box = { x: cx - s.w / 2, y: cy - s.h / 2, w: s.w, h: s.h };
    if (Object.values(nodes).some((n) => overlaps(box, n, BOX_GAP))) continue;
    if (placed.some((p) => overlaps(box, p, BOX_GAP))) continue;
    placed.push(box);
    return box;
  }
  return undefined;
}

/** Recadre à l'origine avec une marge, réserve titre + légende éventuelle et arrondit. */
function finalize(spec: DiagramSpec, raw: RawLayout): DiagramLayout {
  const boxes: LayoutBox[] = [
    ...Object.values(raw.nodes),
    ...Object.values(raw.edges).flatMap((e) => (e.label ? [e.label] : [])),
    ...Object.values(raw.compartments ?? {}),
    ...(raw.formula ? [raw.formula] : []),
  ];
  const xs = [
    ...boxes.flatMap((b) => [b.x, b.x + b.w]),
    ...Object.values(raw.edges).flatMap((e) => e.points.map((p) => p[0])),
    ...(raw.scaleAxis ? [raw.scaleAxis.x - 8] : []),
  ];
  const ys = [
    ...boxes.flatMap((b) => [b.y, b.y + b.h]),
    ...Object.values(raw.edges).flatMap((e) => e.points.map((p) => p[1])),
    ...(raw.scaleAxis ? [raw.scaleAxis.y1, raw.scaleAxis.y2] : []),
  ];
  const minX = Math.min(...xs);
  const minY = Math.min(...ys);
  let contentW = Math.max(...xs) - minX;
  const contentH = Math.max(...ys) - minY;

  const titleW = spec.title
    ? estimateTextWidth(spec.title, TITLE_FONT, { bold: true, uppercase: true, letterSpacingEm: 0.06 }) + 16
    : 0;
  const top = spec.title ? TITLE_HEIGHT + 10 : 0;

  // Mêmes groupes que le rendu (`resolveNodeColors`) : insensibles à la casse, premier libellé rencontré.
  const namedGroups = [...new Map(spec.nodes.filter((n) => groupKey(n.group)).map((n) => [groupKey(n.group), n.group!.trim()])).values()];
  const hasLegend = namedGroupCount(spec.nodes) >= 2;
  const legendW = hasLegend
    ? namedGroups.reduce((sum, g) => sum + estimateTextWidth(g, 11, { bold: true }) + 28, 0)
    : 0;
  const bottom = hasLegend ? LEGEND_HEIGHT + 10 : 0;

  const targetW = Math.max(contentW, titleW, legendW);
  const extraX = (targetW - contentW) / 2;
  contentW = targetW;

  const dx = LAYOUT_PADDING + extraX - minX;
  const dy = LAYOUT_PADDING + top - minY;
  const r = (v: number) => Math.round(v * 10) / 10;
  const move = (b: LayoutBox): LayoutBox => ({ x: r(b.x + dx), y: r(b.y + dy), w: r(b.w), h: r(b.h) });

  const width = r(contentW + 2 * LAYOUT_PADDING);
  const height = r(contentH + top + bottom + 2 * LAYOUT_PADDING);
  return {
    width,
    height,
    nodes: Object.fromEntries(Object.entries(raw.nodes).map(([id, b]) => [id, move(b)])),
    edges: Object.fromEntries(
      Object.entries(raw.edges).map(([k, e]) => [
        k,
        {
          points: e.points.map(([x, y]) => [r(x + dx), r(y + dy)] as [number, number]),
          ...(e.label ? { label: move(e.label) } : {}),
          ...(e.arc ? { arc: e.arc } : {}),
          ...(e.curved ? { curved: true } : {}),
        },
      ]),
    ),
    ...(raw.compartments && Object.keys(raw.compartments).length
      ? {
          compartments: Object.fromEntries(
            Object.entries(raw.compartments).map(([id, c]) => [id, { ...move(c), label: c.label, depth: c.depth }]),
          ),
        }
      : {}),
    ...(spec.title ? { title: { x: LAYOUT_PADDING, y: LAYOUT_PADDING, w: r(contentW), h: TITLE_HEIGHT } } : {}),
    ...(raw.formula ? { formula: move(raw.formula) } : {}),
    ...(raw.scaleAxis
      ? {
          scaleAxis: {
            x: r(raw.scaleAxis.x + dx),
            y1: r(raw.scaleAxis.y1 + dy),
            y2: r(raw.scaleAxis.y2 + dy),
            ticks: raw.scaleAxis.ticks.map((t) => ({ nodeId: t.nodeId, y: r(t.y + dy), ratio: t.ratio })),
          },
        }
      : {}),
    ...(raw.center ? { center: { cx: r(raw.center.cx + dx), cy: r(raw.center.cy + dy), r: r(raw.center.r) } } : {}),
    ...(hasLegend
      ? {
          legend: {
            x: LAYOUT_PADDING,
            y: r(LAYOUT_PADDING + top + contentH + 10),
            w: r(contentW),
            h: LEGEND_HEIGHT,
          },
        }
      : {}),
  };
}
