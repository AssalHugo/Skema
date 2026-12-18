import type { Ref } from "react";
import { ICON_GLYPHS, type IconPrimitive } from "@/lib/diagrams/icons";
import {
  CYCLE_MEDALLION_R,
  EDGE_FONT,
  FORMULA_FONT,
  NODE_BADGE_FONT,
  NODE_BADGE_HEIGHT,
  NODE_FONT,
  NODE_ICON_SLOT,
  NODE_LINE_HEIGHT,
  NODE_PAD_X,
  NODE_SUB_FONT,
  NODE_SUB_HEIGHT,
  SCALE_BAR_HEIGHT,
  TITLE_FONT,
  edgeKey,
  wrapLabel,
} from "@/lib/diagrams/text";
import { THEME_PALETTES, resolveNodeColors } from "@/lib/diagrams/themes";
import { type CameraFrame, cameraViewBox, revealProgress } from "@/lib/player/timeline";
import type { DiagramIcon, DiagramSpec, EdgeLayout, GeneratedDiagram as Diagram } from "@/lib/storyboard/types";

/** Rétrocompatibilité des exports utilisés par les tests ou anciens appelants. */
export const GROUP_COLORS = THEME_PALETTES.emerald.groups;
export const DIAGRAM_BACKGROUND = THEME_PALETTES.emerald.background;

const OVERVIEW: CameraFrame = { scale: 1, translateX: 0, translateY: 0 };

/** Couleur de chaque nœud selon son groupe, dans la palette thématique du schéma. */
export function nodeColors(diagram: Pick<Diagram, "spec">): Record<string, string> {
  const { byNode } = resolveNodeColors(diagram.spec);
  return Object.fromEntries(Object.entries(byNode).map(([id, info]) => [id, info.color]));
}

const r2 = (v: number) => Math.round(v * 1000) / 1000;

/** Léger rebond d'entrée (fonction pure de p ∈ [0, 1], sans état). */
function easeOutBack(p: number): number {
  const x = Math.min(1, Math.max(0, p));
  const c1 = 1.35;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

/** Arrondit les coudes d'une polyligne orthogonale avec des courbes quadratiques `Q`. */
export function buildEdgePath(geo: EdgeLayout): string {
  const pts = geo.points;
  if (pts.length < 2) return "";
  if (geo.arc) {
    const first = pts[0];
    const last = pts[pts.length - 1];
    return `M ${first[0]} ${first[1]} A ${geo.arc.r} ${geo.arc.r} 0 ${geo.arc.largeArc} ${geo.arc.sweep} ${last[0]} ${last[1]}`;
  }
  if (geo.curved && pts.length === 2) {
    const [x0, y0] = pts[0];
    const [x1, y1] = pts[1];
    const midY = r2((y0 + y1) / 2);
    return `M ${x0} ${y0} C ${x0} ${midY} ${x1} ${midY} ${x1} ${y1}`;
  }
  if (pts.length === 2) {
    return `M ${pts[0][0]} ${pts[0][1]} L ${pts[1][0]} ${pts[1][1]}`;
  }
  const radius = 12;
  let d = `M ${pts[0][0]} ${pts[0][1]}`;
  for (let i = 1; i < pts.length - 1; i++) {
    const [x0, y0] = pts[i - 1];
    const [x1, y1] = pts[i];
    const [x2, y2] = pts[i + 1];
    const v1x = x0 - x1;
    const v1y = y0 - y1;
    const v2x = x2 - x1;
    const v2y = y2 - y1;
    const l1 = Math.hypot(v1x, v1y);
    const l2 = Math.hypot(v2x, v2y);
    if (l1 < 1 || l2 < 1) {
      d += ` L ${x1} ${y1}`;
      continue;
    }
    const rad = Math.min(radius, l1 / 2, l2 / 2);
    const sx = r2(x1 + (v1x / l1) * rad);
    const sy = r2(y1 + (v1y / l1) * rad);
    const ex = r2(x1 + (v2x / l2) * rad);
    const ey = r2(y1 + (v2y / l2) * rad);
    d += ` L ${sx} ${sy} Q ${x1} ${y1} ${ex} ${ey}`;
  }
  const last = pts[pts.length - 1];
  return `${d} L ${last[0]} ${last[1]}`;
}

function renderIconPrimitive(prim: IconPrimitive, color: string, key: number) {
  const sw = prim.sw ?? 1.4;
  const opacity = prim.opacity;
  if (prim.kind === "circle") {
    return (
      <circle
        key={key}
        cx={prim.cx}
        cy={prim.cy}
        r={prim.r}
        fill={prim.fill ? color : "none"}
        stroke={prim.fill ? "none" : color}
        strokeWidth={sw}
        strokeDasharray={prim.dash}
        opacity={opacity}
      />
    );
  }
  if (prim.kind === "ellipse") {
    return (
      <ellipse
        key={key}
        cx={prim.cx}
        cy={prim.cy}
        rx={prim.rx}
        ry={prim.ry}
        fill="none"
        stroke={color}
        strokeWidth={sw}
        strokeDasharray={prim.dash}
        opacity={opacity}
      />
    );
  }
  if (prim.kind === "line") {
    return (
      <line
        key={key}
        x1={prim.x1}
        y1={prim.y1}
        x2={prim.x2}
        y2={prim.y2}
        stroke={color}
        strokeWidth={sw}
        strokeDasharray={prim.dash}
        strokeLinecap="round"
        opacity={opacity}
      />
    );
  }
  return (
    <path
      key={key}
      d={prim.d}
      fill={prim.fill ? color : "none"}
      stroke={prim.fill ? "none" : color}
      strokeWidth={sw}
      strokeDasharray={prim.dash}
      strokeLinecap="round"
      strokeLinejoin="round"
      opacity={opacity}
    />
  );
}

function renderNodeGlyph(icon: DiagramIcon, x: number, y: number, color: string) {
  const prims = ICON_GLYPHS[icon];
  if (!prims) return null;
  return (
    <g transform={`translate(${r2(x)} ${r2(y)})`} opacity={0.92}>
      {prims.map((p, i) => renderIconPrimitive(p, color, i))}
    </g>
  );
}

const ENERGY_LABEL = /(\bATP\b|\bGTP\b|\bNADH\b|\bNADPH\b|\bFADH|CO₂|\+\s*\d*\s*P\b|H⁺)/i;

/** Découpe une formule en segments pour illuminer chaque terme lié à un nœud. */
function tokenizeFormula(formula: string, nodes: DiagramSpec["nodes"]): { text: string; nodeId?: string }[] {
  const candidates = nodes
    .map((n) => ({ id: n.id, label: n.label.trim() }))
    .filter((c) => c.label.length > 0)
    .sort((a, b) => b.label.length - a.label.length);
  if (!candidates.length) return [{ text: formula }];

  const out: { text: string; nodeId?: string }[] = [];
  let i = 0;
  let plain = "";
  while (i < formula.length) {
    const match = candidates.find((c) => formula.startsWith(c.label, i));
    if (match) {
      if (plain) {
        out.push({ text: plain });
        plain = "";
      }
      out.push({ text: match.label, nodeId: match.id });
      i += match.label.length;
    } else {
      plain += formula[i];
      i++;
    }
  }
  if (plain) out.push({ text: plain });
  return out;
}

/**
 * Schéma 2D généré, fonction PURE de `(diagram, frame, tMs)` : synchrone, sans
 * état ni animation déclarative, sans elkjs (mise en page déjà calculée côté
 * serveur). La même entrée donne toujours le même SVG, que `tMs` soit atteint
 * en lecture continue ou par un saut — et le composant peut être enveloppé tel
 * quel dans une composition Remotion pour un export MP4.
 *
 * - palette thématique adaptée à la discipline (jamais bloquée sur du vert) ;
 * - fond éditorial (dégradé radial + grille de points) ;
 * - squelette fantôme avant apparition, rebond doux à l'entrée, spotlight sur les nœuds commentés
 *   (`focusNodeIds`, qui suivent la narration) sans estomper ce qu'ils relient ;
 * - coudes arrondis `Q`, vrais arcs `A` (`cycle`), liens typés (`inhibit` ⊣, `reversible` ⇄, `transport`),
 *   badges numérotés (`stages`), médaillon bilan central (`cycle`), légende auto des groupes.
 */
export function GeneratedDiagram({
  diagram,
  tMs,
  frame = OVERVIEW,
  focusNodeId,
  focusNodeIds,
  svgRef,
  idPrefix = "gd",
}: {
  diagram: Diagram;
  tMs: number;
  frame?: CameraFrame;
  /** Nœud commenté (rétrocompatibilité ; `focusNodeIds` prime). */
  focusNodeId?: string;
  /** Nœuds commentés à cet instant (suivent la narration). */
  focusNodeIds?: readonly string[];
  svgRef?: Ref<SVGSVGElement>;
  /** Préfixe des `id` SVG internes (gradients, marqueurs, filtres), unique par instance montée. */
  idPrefix?: string;
}) {
  const { spec, layout, reveal } = diagram;
  const { palette, legend, byNode } = resolveNodeColors(spec);

  const bgId = `${idPrefix}-bg`;
  const dotsId = `${idPrefix}-dots`;
  const arrowId = `${idPrefix}-arrow`;
  const arrowActiveId = `${idPrefix}-arrow-active`;
  const inhibitId = `${idPrefix}-inhibit`;
  const glowId = `${idPrefix}-glow`;
  const shadowId = `${idPrefix}-shadow`;

  const focusSet = new Set((focusNodeIds ?? (focusNodeId ? [focusNodeId] : [])).filter((id) => layout.nodes[id]));
  const hasFocus = focusSet.size > 0;
  // Voisins des nœuds commentés : cadrés par la caméra, ils ne sont pas estompés (on voit ce qui est relié).
  const contextSet = new Set<string>();
  for (const e of spec.edges) {
    if (focusSet.has(e.from)) contextSet.add(e.to);
    if (focusSet.has(e.to)) contextSet.add(e.from);
  }
  const compartments = layout.compartments
    ? Object.entries(layout.compartments).sort(([, a], [, b]) => a.depth - b.depth)
    : [];
  const parentCompIds = new Set((spec.compartments ?? []).map((c) => c.parentId).filter(Boolean));

  // Instants de déverrouillage progressif du médaillon central (`cycle`).
  const sortedNodeTimes = spec.nodes.map((n) => reveal.nodes[n.id] ?? 0).sort((a, b) => a - b);
  const summaryItems = spec.summary ?? [];

  return (
    <svg
      ref={svgRef}
      viewBox={cameraViewBox(frame, layout)}
      preserveAspectRatio="xMidYMid meet"
      width="100%"
      height="100%"
      role="img"
      aria-label={spec.title ?? spec.nodes.map((n) => n.label).join(", ")}
      className="block select-none"
      style={{ fontFamily: "ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif" }}
    >
      <defs>
        <radialGradient id={bgId} cx="50%" cy="42%" r="68%">
          <stop offset="0%" stopColor={palette.bgCenter} />
          <stop offset="60%" stopColor={palette.bgMid} />
          <stop offset="100%" stopColor={palette.bgEdge} />
        </radialGradient>
        <pattern id={dotsId} width="22" height="22" patternUnits="userSpaceOnUse">
          <circle cx="2" cy="2" r="1" fill={palette.dotColor} />
        </pattern>
        <filter id={glowId} x="-28%" y="-28%" width="156%" height="156%">
          <feDropShadow dx="0" dy="0" stdDeviation="6" floodColor={palette.accent} floodOpacity="0.45" />
        </filter>
        <filter id={shadowId} x="-15%" y="-15%" width="130%" height="145%">
          <feDropShadow dx="0" dy="5" stdDeviation="5" floodColor="#000000" floodOpacity="0.42" />
        </filter>
        {/* refX="9.5" : la pointe arrive exactement au bord de la boîte sans se faire rogner dessous. */}
        <marker id={arrowId} viewBox="0 0 10 10" refX="9.5" refY="5" markerWidth="6.5" markerHeight="6.5" orient="auto-start-reverse">
          <path d="M 0.5 1 L 9.5 5 L 0.5 9 Q 2.8 5 0.5 1 z" fill="rgba(226,232,240,0.88)" />
        </marker>
        <marker id={arrowActiveId} viewBox="0 0 10 10" refX="9.5" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
          <path d="M 0.5 1 L 9.5 5 L 0.5 9 Q 2.8 5 0.5 1 z" fill={palette.activeEdgeStroke} />
        </marker>
        <marker id={inhibitId} viewBox="0 0 10 12" refX="8.5" refY="6" markerWidth="8" markerHeight="9" orient="auto">
          <line x1="8.5" y1="1" x2="8.5" y2="11" stroke={palette.inhibitColor} strokeWidth="2.4" strokeLinecap="round" />
        </marker>
        {palette.groups.map((hex, i) => (
          <linearGradient key={`g-${i}`} id={`${idPrefix}-grad-${i}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={hex} stopOpacity="0.24" />
            <stop offset="100%" stopColor={hex} stopOpacity="0.08" />
          </linearGradient>
        ))}
        {palette.groups.map((hex, i) => (
          <linearGradient key={`gf-${i}`} id={`${idPrefix}-grad-focus-${i}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={hex} stopOpacity="0.4" />
            <stop offset="100%" stopColor={hex} stopOpacity="0.16" />
          </linearGradient>
        ))}
      </defs>

      {/* Fond éditorial surdimensionné : aucun bord nu même lors d'un travelling caméra. */}
      <rect x={-layout.width} y={-layout.height} width={layout.width * 3} height={layout.height * 3} fill={`url(#${bgId})`} />
      <rect x={-layout.width} y={-layout.height} width={layout.width * 3} height={layout.height * 3} fill={`url(#${dotsId})`} />

      {/* Titre + trait d'accent thématique */}
      {layout.title && spec.title && (
        <g>
          <text
            x={r2(layout.title.x + layout.title.w / 2)}
            y={r2(layout.title.y + layout.title.h * 0.42)}
            textAnchor="middle"
            dominantBaseline="central"
            fontSize={TITLE_FONT}
            fontWeight={800}
            fill={palette.titleColor}
            letterSpacing="0.06em"
          >
            {spec.title.toUpperCase()}
          </text>
          <line
            x1={r2(layout.title.x + layout.title.w / 2 - 32)}
            y1={r2(layout.title.y + layout.title.h - 4)}
            x2={r2(layout.title.x + layout.title.w / 2 + 32)}
            y2={r2(layout.title.y + layout.title.h - 4)}
            stroke={palette.accent}
            strokeWidth={2.2}
            strokeLinecap="round"
            opacity={0.85}
          />
        </g>
      )}

      {/* Bandeau formule clé (`equation`) + tiges vers les termes */}
      {layout.formula && (spec.formula || spec.title) && (
        <g>
          {spec.nodes.map((n) => {
            const box = layout.nodes[n.id];
            if (!box) return null;
            const p = revealProgress(reveal.nodes[n.id], tMs);
            const col = byNode[n.id]?.color ?? palette.accent;
            const focused = focusSet.has(n.id);
            const x1 = r2(box.x + box.w / 2);
            const y1 = r2(layout.formula!.y + layout.formula!.h);
            const y2 = r2(box.y);
            return (
              <line
                key={`eq-stem-${n.id}`}
                x1={x1}
                y1={y1}
                x2={x1}
                y2={y2}
                stroke={p > 0 ? col : "rgba(255,255,255,0.12)"}
                strokeOpacity={p > 0 ? (focused ? 0.9 : 0.45 * p) : 1}
                strokeWidth={focused ? 2 : 1.4}
                strokeDasharray={p > 0 ? undefined : "4 4"}
              />
            );
          })}
          <rect
            x={layout.formula.x}
            y={layout.formula.y}
            width={layout.formula.w}
            height={layout.formula.h}
            rx={14}
            fill={palette.cardBase}
            stroke={palette.accent}
            strokeOpacity={0.55}
            strokeWidth={1.8}
            filter={`url(#${shadowId})`}
          />
          <text
            x={r2(layout.formula.x + layout.formula.w / 2)}
            y={r2(layout.formula.y + layout.formula.h / 2)}
            textAnchor="middle"
            dominantBaseline="central"
            fontSize={FORMULA_FONT}
            fontWeight={800}
            letterSpacing="0.02em"
          >
            {tokenizeFormula(spec.formula ?? spec.title ?? "", spec.nodes).map((tok, idx) => {
              if (!tok.nodeId) {
                return (
                  <tspan key={idx} fill="rgba(226,232,240,0.85)">
                    {tok.text}
                  </tspan>
                );
              }
              const p = revealProgress(reveal.nodes[tok.nodeId], tMs);
              const col = byNode[tok.nodeId]?.color ?? palette.accent;
              const focused = focusSet.has(tok.nodeId);
              return (
                <tspan
                  key={idx}
                  fill={p > 0 ? col : "rgba(226,232,240,0.42)"}
                  fontWeight={focused ? 900 : 800}
                  opacity={hasFocus && !focused ? 0.55 : 1}
                >
                  {tok.text}
                </tspan>
              );
            })}
          </text>
        </g>
      )}

      {/* Axe gradué vertical (`scale`) */}
      {layout.scaleAxis && (
        <g>
          <line
            x1={layout.scaleAxis.x}
            y1={Math.max(0, layout.scaleAxis.y1 - 16)}
            x2={layout.scaleAxis.x}
            y2={layout.scaleAxis.y2 + 16}
            stroke="rgba(226,232,240,0.28)"
            strokeWidth={2}
            strokeLinecap="round"
          />
          {layout.scaleAxis.ticks.map((tick) => {
            const box = layout.nodes[tick.nodeId];
            if (!box) return null;
            const p = revealProgress(reveal.nodes[tick.nodeId], tMs);
            const col = byNode[tick.nodeId]?.color ?? palette.accent;
            const focused = focusSet.has(tick.nodeId);
            return (
              <g key={`tick-${tick.nodeId}`}>
                <line
                  x1={layout.scaleAxis!.x}
                  y1={tick.y}
                  x2={box.x}
                  y2={tick.y}
                  stroke={p > 0 ? col : "rgba(255,255,255,0.14)"}
                  strokeOpacity={p > 0 ? (focused ? 0.95 : 0.6 * p) : 1}
                  strokeWidth={focused ? 2.2 : 1.5}
                  strokeDasharray={p > 0 ? undefined : "3 3"}
                />
                <circle
                  cx={layout.scaleAxis!.x}
                  cy={tick.y}
                  r={focused ? 5.5 : 4.2}
                  fill={p > 0 ? col : palette.cardBase}
                  stroke={col}
                  strokeWidth={1.6}
                  opacity={p > 0 ? 1 : 0.45}
                />
              </g>
            );
          })}
        </g>
      )}

      {/* Compartiments imbriqués (`compartments`) */}
      {compartments.map(([id, comp], idx) => {
        const col = palette.groups[idx % palette.groups.length];
        const hasChildren = parentCompIds.has(id);
        const dashed = comp.depth === 0 && !hasChildren;
        return (
          <g key={`comp-${id}`}>
            <rect
              x={comp.x}
              y={comp.y}
              width={comp.w}
              height={comp.h}
              rx={16}
              fill={col}
              fillOpacity={0.055}
              stroke={col}
              strokeOpacity={hasChildren ? 0.45 : 0.34}
              strokeWidth={hasChildren ? 2 : 1.4}
              strokeDasharray={dashed ? "7 5" : undefined}
            />
            {hasChildren && (
              <rect
                x={comp.x + 4.5}
                y={comp.y + 4.5}
                width={Math.max(0, comp.w - 9)}
                height={Math.max(0, comp.h - 9)}
                rx={12}
                fill="none"
                stroke={col}
                strokeOpacity={0.2}
                strokeWidth={1}
              />
            )}
            <text
              x={comp.x + 13}
              y={comp.y + 19}
              fontSize={11}
              fontWeight={700}
              fill={col}
              opacity={0.9}
              letterSpacing="0.06em"
            >
              {comp.label.toUpperCase()}
            </text>
          </g>
        );
      })}

      {/* Anneau de guidage et médaillon bilan central (`cycle`) */}
      {layout.center && (
        <g>
          <circle
            cx={layout.center.cx}
            cy={layout.center.cy}
            r={layout.center.r}
            fill="none"
            stroke="rgba(255,255,255,0.08)"
            strokeWidth={1.5}
            strokeDasharray="5 6"
          />
          {summaryItems.length > 0 && (
            <g>
              <circle
                cx={layout.center.cx}
                cy={layout.center.cy}
                r={CYCLE_MEDALLION_R}
                fill={palette.cardBase}
                fillOpacity={0.86}
                stroke={palette.accent}
                strokeOpacity={0.26}
                strokeWidth={1.2}
              />
              <text
                x={layout.center.cx}
                y={layout.center.cy - 34}
                textAnchor="middle"
                fontSize={9.5}
                fontWeight={800}
                fill={palette.accent}
                opacity={0.85}
                letterSpacing="0.1em"
              >
                BILAN
              </text>
              {summaryItems.slice(0, 4).map((text, idx) => {
                const unlockIdx = Math.min(
                  sortedNodeTimes.length - 1,
                  Math.floor(((idx + 1) / (summaryItems.length + 0.5)) * sortedNodeTimes.length),
                );
                const p = revealProgress(sortedNodeTimes[unlockIdx] ?? 0, tMs);
                const cols = summaryItems.length <= 2 ? 1 : 2;
                const row = Math.floor(idx / cols);
                const col = idx % cols;
                const totalRows = Math.ceil(Math.min(4, summaryItems.length) / cols);
                const ix = layout.center!.cx + (cols === 2 ? (col === 0 ? -25 : 25) : 0);
                const iy = layout.center!.cy - (totalRows === 1 ? -4 : 6) + row * 24;
                const pillColor = palette.groups[idx % palette.groups.length];
                const op = r2(0.24 + 0.76 * p);
                const pw = cols === 2 ? 46 : 82;
                return (
                  <g key={`sum-${idx}`} opacity={op}>
                    <rect
                      x={r2(ix - pw / 2)}
                      y={r2(iy - 9.5)}
                      width={pw}
                      height={19}
                      rx={9.5}
                      fill={pillColor}
                      fillOpacity={r2(0.08 + 0.16 * p)}
                      stroke={pillColor}
                      strokeOpacity={r2(0.22 + 0.6 * p)}
                      strokeWidth={1}
                    />
                    <text
                      x={r2(ix)}
                      y={r2(iy + 0.5)}
                      textAnchor="middle"
                      dominantBaseline="central"
                      fontSize={9.8}
                      fontWeight={700}
                      fill="#ffffff"
                    >
                      {text}
                    </text>
                  </g>
                );
              })}
            </g>
          )}
        </g>
      )}

      {/* Liens sous les nœuds : squelette fantôme avant apparition, puis tracé progressif et flèche */}
      {spec.edges.map((e) => {
        const key = edgeKey(e.from, e.to);
        const geo = layout.edges[key];
        if (!geo || geo.points.length < 2) return null;
        const d = buildEdgePath(geo);
        const p = revealProgress(reveal.edges[key], tMs);
        const isFocusedEdge = hasFocus && (focusSet.has(e.from) || focusSet.has(e.to));
        const dimFactor = hasFocus && !isFocusedEdge ? 0.42 : 1;

        const isInhibit = e.kind === "inhibit";
        const isTransport = e.kind === "transport";
        const isReversible = e.kind === "reversible";

        const strokeColor = isInhibit
          ? palette.inhibitColor
          : isFocusedEdge
            ? palette.activeEdgeStroke
            : isTransport
              ? palette.transportColor
              : palette.edgeStroke;

        const markerEnd = isInhibit
          ? p >= 0.72
            ? `url(#${inhibitId})`
            : undefined
          : p >= 0.72
            ? `url(#${isFocusedEdge ? arrowActiveId : arrowId})`
            : undefined;
        const markerStart =
          isReversible && p >= 0.85 ? `url(#${isFocusedEdge ? arrowActiveId : arrowId})` : undefined;

        const useDashedFinal = (isInhibit || isTransport) && p >= 0.99;

        const energyTone = Boolean(e.label && ENERGY_LABEL.test(e.label));
        const pillFill = isInhibit ? "#2a1219" : palette.cardBase;
        const pillStroke = isInhibit
          ? "rgba(251,113,133,0.55)"
          : energyTone
            ? palette.accent
            : "rgba(255,255,255,0.22)";
        const pillText = isInhibit ? "#fda4af" : energyTone ? palette.accent : "#f1f5f9";

        return (
          <g key={key}>
            {/* Squelette fantôme avant la fin du tracé */}
            {p < 0.99 && (
              <path
                d={d}
                fill="none"
                stroke="rgba(255,255,255,0.09)"
                strokeWidth={1.6}
                strokeDasharray="4 5"
              />
            )}
            {p > 0 && (
              <g opacity={r2(Math.min(1, p * 2) * dimFactor)}>
                <path
                  d={d}
                  pathLength={useDashedFinal ? undefined : 1}
                  fill="none"
                  stroke={strokeColor}
                  strokeWidth={isFocusedEdge ? 2.7 : 2.1}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeDasharray={useDashedFinal ? "6 4" : "1 1"}
                  strokeDashoffset={useDashedFinal ? undefined : r2(1 - p)}
                  markerEnd={markerEnd}
                  markerStart={markerStart}
                />
                {geo.label && e.label && (
                  <g opacity={r2(p)}>
                    <rect
                      x={geo.label.x}
                      y={geo.label.y}
                      width={geo.label.w}
                      height={geo.label.h}
                      rx={r2(geo.label.h / 2)}
                      fill={pillFill}
                      stroke={pillStroke}
                      strokeOpacity={energyTone ? 0.55 : 1}
                      strokeWidth={1.1}
                    />
                    <text
                      x={r2(geo.label.x + geo.label.w / 2)}
                      y={r2(geo.label.y + geo.label.h / 2 + 0.4)}
                      textAnchor="middle"
                      dominantBaseline="central"
                      fontSize={EDGE_FONT}
                      fontWeight={600}
                      fill={pillText}
                    >
                      {e.label}
                    </text>
                  </g>
                )}
              </g>
            )}
          </g>
        );
      })}

      {/* Nœuds : squelette fantôme puis carte éditoriale avec barre d'accent, icône/badge/numéro */}
      {spec.nodes.map((n, nodeIdx) => {
        const box = layout.nodes[n.id];
        if (!box) return null;
        const p = revealProgress(reveal.nodes[n.id], tMs);
        const info = byNode[n.id];
        const color = info?.color ?? palette.accent;
        const gIdx = info?.groupIndex ?? 0;
        const focused = focusSet.has(n.id);
        const dimmed = hasFocus && !focused && !contextSet.has(n.id);

        const cx = box.x + box.w / 2;
        const cy = box.y + box.h / 2;
        const isPill = n.role === "start" || n.role === "end";
        const rx = isPill ? r2(box.h / 2) : 12;

        const spring = easeOutBack(p);
        const scale = 0.87 + 0.13 * spring;
        const dy = (1 - spring) * 5;

        const scaleTick = layout.scaleAxis?.ticks.find((t) => t.nodeId === n.id);
        const lines = wrapLabel(n.label);
        const contentH =
          lines.length * NODE_LINE_HEIGHT +
          (n.sublabel ? NODE_SUB_HEIGHT + 2 : 0) +
          (n.badge ? NODE_BADGE_HEIGHT + 2 : 0);
        const textTop = cy - (scaleTick ? SCALE_BAR_HEIGHT / 2 : 0) - contentH / 2;
        const hasIcon = Boolean(n.icon && ICON_GLYPHS[n.icon]);
        const textX = hasIcon ? box.x + NODE_PAD_X + NODE_ICON_SLOT : cx;
        const textAnchor = hasIcon ? "start" : "middle";

        return (
          <g key={n.id}>
            {/* Squelette fantôme avant apparition */}
            {p < 0.99 && (
              <rect
                x={box.x}
                y={box.y}
                width={box.w}
                height={box.h}
                rx={rx}
                fill="rgba(255,255,255,0.025)"
                stroke={color}
                strokeOpacity={0.22}
                strokeWidth={1.2}
                strokeDasharray="4 4"
              />
            )}
            {p > 0 && (
              <g
                opacity={r2(p * (dimmed ? 0.54 : 1))}
                transform={`translate(${r2(cx)} ${r2(cy + dy)}) scale(${r2(scale)}) translate(${r2(-cx)} ${r2(-cy)})`}
                filter={focused ? `url(#${glowId})` : `url(#${shadowId})`}
              >
                {focused && (
                  <rect
                    x={box.x - 4}
                    y={box.y - 4}
                    width={box.w + 8}
                    height={box.h + 8}
                    rx={rx + 4}
                    fill="none"
                    stroke={color}
                    strokeWidth={1.8}
                    opacity={0.5}
                  />
                )}
                {/* Base opaque sombre + dégradé thématique */}
                <rect x={box.x} y={box.y} width={box.w} height={box.h} rx={rx} fill={palette.cardBase} />
                <rect
                  x={box.x}
                  y={box.y}
                  width={box.w}
                  height={box.h}
                  rx={rx}
                  fill={`url(#${idPrefix}-${focused ? "grad-focus" : "grad"}-${gIdx})`}
                  stroke={color}
                  strokeWidth={focused ? 2.6 : 1.5}
                />
                {/* Barre d'accent latérale (style éditorial sur les cartes standards) */}
                {!isPill && (
                  <rect
                    x={r2(box.x + 1.5)}
                    y={r2(box.y + 8)}
                    width={3.5}
                    height={Math.max(8, r2(box.h - 16))}
                    rx={2}
                    fill={color}
                    opacity={0.9}
                  />
                )}
                {/* Badge numéroté automatique sur le gabarit `stages` */}
                {spec.template === "stages" && (
                  <g>
                    <rect x={r2(box.x - 8)} y={r2(box.y - 8)} width={23} height={19} rx={6.5} fill={color} />
                    <text
                      x={r2(box.x + 3.5)}
                      y={r2(box.y + 1.8)}
                      textAnchor="middle"
                      dominantBaseline="central"
                      fontSize={10.2}
                      fontWeight={900}
                      fill={palette.bgEdge}
                    >
                      {String(nodeIdx + 1).padStart(2, "0")}
                    </text>
                  </g>
                )}
                {/* Glyphe vectoriel fermé si fourni */}
                {hasIcon && n.icon && renderNodeGlyph(n.icon, box.x + NODE_PAD_X - 2, cy - 14, color)}
                {/* Libellé principal */}
                <text textAnchor={textAnchor} fontSize={NODE_FONT} fontWeight={700} fill="#ffffff">
                  {lines.map((line, i) => (
                    <tspan
                      key={i}
                      x={r2(textX)}
                      y={r2(textTop + NODE_LINE_HEIGHT * (i + 0.5))}
                      dominantBaseline="central"
                    >
                      {line}
                    </tspan>
                  ))}
                </text>
                {/* Sous-libellé facultatif */}
                {n.sublabel && (
                  <text
                    x={r2(textX)}
                    y={r2(textTop + lines.length * NODE_LINE_HEIGHT + NODE_SUB_HEIGHT * 0.5 + 2)}
                    textAnchor={textAnchor}
                    dominantBaseline="central"
                    fontSize={NODE_SUB_FONT}
                    fontWeight={500}
                    fill="rgba(226,232,240,0.78)"
                  >
                    {n.sublabel}
                  </text>
                )}
                {/* Badge court facultatif (ex. « 6 C », « +2 ATP », « ~1 ms ») */}
                {n.badge && (
                  <text
                    x={r2(textX)}
                    y={r2(
                      textTop +
                        lines.length * NODE_LINE_HEIGHT +
                        (n.sublabel ? NODE_SUB_HEIGHT + 2 : 0) +
                        NODE_BADGE_HEIGHT * 0.5 +
                        2,
                    )}
                    textAnchor={textAnchor}
                    dominantBaseline="central"
                    fontSize={NODE_BADGE_FONT}
                    fontWeight={700}
                    fill={color}
                  >
                    {n.badge}
                  </text>
                )}
                {/* Barre proportionnelle (`scale`) */}
                {scaleTick && (
                  <g>
                    <rect
                      x={r2(box.x + NODE_PAD_X)}
                      y={r2(box.y + box.h - SCALE_BAR_HEIGHT - 4)}
                      width={Math.max(12, r2(box.w - 2 * NODE_PAD_X))}
                      height={6}
                      rx={3}
                      fill="rgba(255,255,255,0.08)"
                    />
                    <rect
                      x={r2(box.x + NODE_PAD_X)}
                      y={r2(box.y + box.h - SCALE_BAR_HEIGHT - 4)}
                      width={Math.max(4, r2((box.w - 2 * NODE_PAD_X) * scaleTick.ratio * p))}
                      height={6}
                      rx={3}
                      fill={color}
                      opacity={0.92}
                    />
                  </g>
                )}
              </g>
            )}
          </g>
        );
      })}

      {/* Légende automatique des groupes (≥ 2 groupes nommés) */}
      {layout.legend && legend.length >= 2 && (
        <g opacity={0.92}>
          {legend.map(({ name: gName, color: col }, i) => {
            const slotW = layout.legend!.w / legend.length;
            const gx = layout.legend!.x + slotW * (i + 0.5);
            const gy = layout.legend!.y + layout.legend!.h / 2;
            const labelHalf = Math.min(slotW / 2 - 12, gName.length * 3.1);
            return (
              <g key={`leg-${gName}`}>
                <circle cx={r2(gx - labelHalf - 6)} cy={r2(gy)} r={3.8} fill={col} />
                <text
                  x={r2(gx + 3)}
                  y={r2(gy + 0.5)}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fontSize={10.8}
                  fontWeight={600}
                  fill="rgba(226,232,240,0.85)"
                >
                  {gName}
                </text>
              </g>
            );
          })}
        </g>
      )}
    </svg>
  );
}
