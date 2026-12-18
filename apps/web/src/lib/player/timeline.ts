/**
 * Calculs purs du lecteur Live Web Rendering (phase 3) : position dans la
 * timeline, caméra sur les schémas, état karaoké des mots. Sans dépendance
 * navigateur, testés dans `player.test.ts`.
 */
import { nodeMentions } from "@/lib/diagrams/reveal";
import { edgeKey } from "@/lib/diagrams/text";
import type {
  CameraMotion,
  DiagramLayout,
  DisplaySegment,
  GeneratedDiagram,
  StoryboardScene,
  WordTimestamp,
} from "@/lib/storyboard/types";

/** Dernier élément dont `startMs` ≤ t (recherche dichotomique), ou -1. */
export function indexAt<T extends { startMs: number }>(items: readonly T[], t: number): number {
  let lo = 0;
  let hi = items.length - 1;
  let found = -1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    if (items[mid].startMs <= t) {
      found = mid;
      lo = mid + 1;
    } else hi = mid - 1;
  }
  return found;
}

export const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/** Ease-in-out cubique : départ et arrivée doux pour la caméra. */
export function easeInOut(p: number): number {
  const x = clamp(p, 0, 1);
  return x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2;
}

/** Progression 0..1 dans la scène (temps relatif à sa durée). */
export function sceneProgress(scene: Pick<StoryboardScene, "startMs" | "endMs">, t: number): number {
  return clamp((t - scene.startMs) / Math.max(1, scene.endMs - scene.startMs), 0, 1);
}

export interface CameraFrame {
  scale: number;
  /** Translation en % de la boîte du schéma (non zoomée). */
  translateX: number;
  translateY: number;
}

export const DEFAULT_CAMERA: CameraMotion = { fromScale: 1, toScale: 1, focusX: 50, focusY: 50 };

/** Part du panneau occupée par le schéma (object-contain), sur chaque axe, 0..1. */
export interface ContentBox {
  cw: number;
  ch: number;
}

const FULL_BOX: ContentBox = { cw: 1, ch: 1 };

/** Ratio largeur/hauteur du panneau : au plus carré, pour qu'un schéma paysage garde de la hauteur. */
export function diagramPanelRatio(width?: number, height?: number): number {
  if (!width || !height) return 1;
  return clamp(width / height, 0.75, 1);
}

/** Boîte du schéma dans son panneau (les bandes blanches de part et d'autre ne sont pas du contenu). */
export function diagramContentBox(width?: number, height?: number): ContentBox {
  if (!width || !height) return FULL_BOX;
  const r = width / height;
  const p = diagramPanelRatio(width, height);
  return r >= p ? { cw: 1, ch: p / r } : { cw: r / p, ch: 1 };
}

/**
 * Translation maximale (% du panneau) qui ne découvre pas les bords du schéma
 * au zoom `scale` : 0 tant que le schéma zoomé ne remplit pas cet axe.
 */
function maxShift(scale: number, content: number): number {
  return Math.max(0, ((content * scale - 1) / 2) * 100);
}

function boundedFrame(scale: number, tx: number, ty: number, box: ContentBox = FULL_BOX): CameraFrame {
  const b = (v: number, content: number) => clamp(v, -maxShift(scale, content), maxShift(scale, content)) + 0; // + 0 : pas de « -0 »
  return { scale, translateX: b(tx, box.cw), translateY: b(ty, box.ch) };
}

/**
 * Cadrage du schéma : le zoom passe de `fromScale` à `toScale` et le point
 * (focusX, focusY) glisse vers le centre de l'écran au fil de la scène.
 * À utiliser avec `transform: translate(tx%, ty%) scale(s)` et une origine au centre.
 */
export function cameraAt(cam: CameraMotion | undefined, progress: number, box: ContentBox = FULL_BOX): CameraFrame {
  const c = cam ?? DEFAULT_CAMERA;
  const k = easeInOut(progress);
  const scale = c.fromScale + (c.toScale - c.fromScale) * k;
  // Le point focal est à (f - 50) % du schéma, soit (f - 50) × contenu % du panneau,
  // et à s fois plus loin après zoom : on le recentre d'une fraction k.
  return boundedFrame(scale, (50 - c.focusX) * box.cw * scale * k, (50 - c.focusY) * box.ch * scale * k, box);
}

export type WordState = "past" | "current" | "future";

/** Mots de la ligne de sous-titres affichée à l'instant t, avec leur état karaoké. */
export function captionAt(
  segments: readonly DisplaySegment[],
  words: readonly WordTimestamp[],
  t: number,
): { segmentIndex: number; words: { word: string; state: WordState; index: number }[] } | null {
  const segmentIndex = indexAt(segments, t);
  if (segmentIndex < 0) return null;
  const seg = segments[segmentIndex];
  // Silence après la dernière ligne : on la garde affichée (pas de clignotement entre phrases).
  const current = indexAt(words, t);
  return {
    segmentIndex,
    words: words.slice(seg.startWord, seg.endWord).map((w, k) => {
      const index = seg.startWord + k;
      const state: WordState = index < current || (index === current && t >= w.endMs) ? "past" : index === current ? "current" : "future";
      return { word: w.word, state, index };
    }),
  };
}

/** Pourcentage regardé (0..100), arrondi, pour `user_progress.watched_pct`. */
export function watchedPct(maxTimeMs: number, totalMs: number): number {
  if (totalMs <= 0) return 0;
  return Math.round(clamp((maxTimeMs / totalMs) * 100, 0, 100));
}

export const PLAYBACK_RATES = [1, 1.25, 1.5] as const;

export function nextRate(rate: number): number {
  const i = PLAYBACK_RATES.indexOf(rate as (typeof PLAYBACK_RATES)[number]);
  return PLAYBACK_RATES[(i + 1) % PLAYBACK_RATES.length];
}

/** Fenêtre de virtualisation : cartes montées autour de la carte active (3 cartes). */
export function mountedWindow(active: number, count: number, radius = 1): { from: number; to: number } {
  return { from: Math.max(0, active - radius), to: Math.min(count - 1, active + radius) };
}

/**
 * Rang d'apparition (0..leftLen + rightLen - 1) de l'élément `index` dans la
 * colonne `col` (0 = gauche, 1 = droite) d'une `comparison_card` : alterne
 * gauche/droite puis écoule le surplus de la colonne la plus longue.
 */
export function comparisonItemOrder(col: 0 | 1, index: number, leftLen: number, rightLen: number): number {
  const common = Math.min(leftLen, rightLen);
  return index < common ? index * 2 + col : common + index;
}

// ---------------------------------------------------------------------------
// Caméra continue entre scènes
// ---------------------------------------------------------------------------

/** Durée du travelling vers la zone commentée : de MIN à MAX selon la distance parcourue. */
export const CAMERA_MOVE_MS = { min: 900, max: 2400, perPercent: 12 } as const;
/** Travelling interne à une scène (d'un élément cité au suivant) : plus vif. */
export const CAMERA_STEP_MS = { min: 650, max: 1400, perPercent: 8 } as const;
/** Léger zoom continu une fois la zone atteinte (le plan ne se fige jamais). */
export const CAMERA_DRIFT = 0.05;
/** La caméra part un peu avant le mot : elle arrive pendant qu'il est prononcé. */
export const CAMERA_LEAD_MS = 450;
/** Durée minimale d'un plan : en deçà, les éléments cités sont cadrés ensemble. */
export const CAMERA_MIN_HOLD_MS = 1600;
/** Vue d'ensemble tenue à l'arrivée sur un schéma du cours, avant le zoom. */
export const OVERVIEW_HOLD_MS = 900;
/** Zoom maximal sur un schéma généré (au-delà, on perd le contexte). */
export const GENERATED_MAX_SCALE = 1.7;
/** Zoom maximal sur un schéma du cours (WebP) : cadrage estimé par l'IA, on garde du contexte. */
export const COURSE_MAX_SCALE = 1.8;

/** Un plan de caméra : travelling de `from` vers `to` à partir de `atMs`. */
export interface CameraKey {
  atMs: number;
  from: CameraFrame;
  to: CameraFrame;
  moveMs: number;
  /** Nœuds commentés pendant ce plan (spotlight des schémas générés). */
  focusIds?: string[];
  /** Plan fixe (vue d'ensemble tenue) : pas de dérive. */
  hold?: boolean;
}

export interface CameraPlan {
  /** Plans successifs de la scène (au moins un, le premier à `scene.startMs`). */
  keys: CameraKey[];
  /** Cadrage au début de la scène. */
  from: CameraFrame;
  /** Cadrage visé par le dernier plan. */
  to: CameraFrame;
  box: ContentBox;
  /** Facteur de sur-échantillonnage du schéma (précalculé pour éviter un scan par image). */
  oversample: number;
}

/** Ease-in-out sinusoïdal : vitesse de pointe ×1,57 (contre ×3 en cubique), plus doux pour une caméra. */
export function easeInOutSine(p: number): number {
  return (1 - Math.cos(Math.PI * clamp(p, 0, 1))) / 2;
}

function moveDuration(from: CameraFrame, to: CameraFrame, bounds: { min: number; max: number; perPercent: number } = CAMERA_MOVE_MS): number {
  // Distance perçue : translation (en % du panneau) + changement de zoom (×100).
  const distance = Math.hypot(to.translateX - from.translateX, to.translateY - from.translateY) + Math.abs(to.scale - from.scale) * 100;
  if (distance < 0.5) return bounds.min;
  return clamp(bounds.min + distance * bounds.perPercent, bounds.min, bounds.max);
}

const lerp = (a: number, b: number, k: number) => a + (b - a) * k;

/** Plan actif à l'instant t (le premier avant son début). */
function keyAt(plan: CameraPlan, t: number): { key: CameraKey; next?: CameraKey; index: number } {
  let index = 0;
  for (let i = 1; i < plan.keys.length; i++) if (plan.keys[i].atMs <= t) index = i;
  return { key: plan.keys[index], next: plan.keys[index + 1], index };
}

function frameInKey(key: CameraKey, until: number, box: ContentBox, t: number): CameraFrame {
  const span = Math.max(1, until - key.atMs);
  const elapsed = clamp(t - key.atMs, 0, span);
  const moveMs = Math.max(1, Math.min(key.moveMs, span * 0.8));
  const k = easeInOutSine(elapsed / moveMs);
  const drift = key.hold ? 1 : 1 + CAMERA_DRIFT * clamp((elapsed - moveMs) / Math.max(1, span - moveMs), 0, 1);
  // Translation proportionnelle au zoom : le point focal reste au même endroit pendant la dérive.
  return boundedFrame(
    lerp(key.from.scale, key.to.scale, k) * drift,
    lerp(key.from.translateX, key.to.translateX, k) * drift,
    lerp(key.from.translateY, key.to.translateY, k) * drift,
    box,
  );
}

/**
 * Cadrage d'une scène à l'instant t : travelling du plan actif (ease-in-out
 * sinusoïdal, 80 % du plan au plus), puis dérive lente qui garde la zone centrée.
 */
export function cameraFrameAt(scene: Pick<StoryboardScene, "startMs" | "endMs">, plan: CameraPlan, t: number): CameraFrame {
  const { key, next } = keyAt(plan, t);
  return frameInKey(key, next ? next.atMs : Math.max(key.atMs + 1, scene.endMs), plan.box, t);
}

/** Nœuds commentés à l'instant t (spotlight), ou undefined hors schéma généré. */
export function cameraFocusAt(plan: CameraPlan | null | undefined, t: number): string[] | undefined {
  if (!plan) return undefined;
  return keyAt(plan, t).key.focusIds;
}

export interface CameraContext {
  generatedDiagrams?: readonly GeneratedDiagram[];
  wordTimings?: readonly WordTimestamp[];
}

interface CameraTarget {
  atMs: number;
  frame: CameraFrame;
  focusIds?: string[];
  step?: boolean;
  hold?: boolean;
}

/**
 * Plan de caméra de chaque scène. Quand deux scènes consécutives montrent le
 * même schéma, la seconde part exactement du cadrage où la première s'arrête :
 * un seul travelling continu, sans fondu ni retour au plan large.
 *
 * Schémas générés (avec `ctx`) : la caméra suit la narration — à chaque élément
 * cité, elle cadre cet élément ET ceux qu'il relie (les deux bouts de chaque
 * flèche restent visibles), et le spotlight suit le même élément.
 * Schémas du cours : vue d'ensemble tenue un instant, puis zoom borné sur la zone.
 */
export function cameraPlans(scenes: readonly StoryboardScene[], ctx: CameraContext = {}): (CameraPlan | null)[] {
  const plans: (CameraPlan | null)[] = [];
  const oversamples = new Map<string, number>();
  scenes.forEach((s, i) => {
    const key = diagramKey(s);
    if (!key) {
      plans.push(null);
      return;
    }
    const box = diagramContentBox(s.diagramWidth, s.diagramHeight);
    const prev = scenes[i - 1];
    const prevPlan = plans[i - 1];
    const continued = Boolean(prev && prevPlan && diagramKey(prev) === key);
    const generated = s.visualType === "generated_diagram" ? findGeneratedDiagram(ctx.generatedDiagrams, s.generatedDiagramId) : undefined;

    let targets: CameraTarget[];
    let start: CameraFrame;
    if (generated && ctx.wordTimings?.length) {
      targets = generatedTargets(s, generated, ctx.wordTimings, box);
      start = continued ? cameraFrameAt(prev!, prevPlan!, prev!.endMs) : overviewFrame();
    } else {
      const motion = s.visualType === "diagram" ? capCamera(s.cameraMotion, COURSE_MAX_SCALE) : s.cameraMotion;
      start = continued ? cameraFrameAt(prev!, prevPlan!, prev!.endMs) : cameraAt(motion, 0, box);
      const to = cameraAt(motion, 1, box);
      const hold = !continued && s.visualType === "diagram" && s.endMs - s.startMs > 3 * OVERVIEW_HOLD_MS;
      targets = hold
        ? [
            { atMs: s.startMs, frame: start, hold: true },
            { atMs: s.startMs + OVERVIEW_HOLD_MS, frame: to },
          ]
        : [{ atMs: s.startMs, frame: to }];
    }

    const keys: CameraKey[] = [];
    let cursor = start;
    targets.forEach((target, k) => {
      const atMs = k === 0 ? s.startMs : target.atMs;
      if (k > 0) {
        const prevKey = keys[k - 1];
        cursor = frameInKey(prevKey, atMs, box, atMs);
      }
      const bounds = target.step ? CAMERA_STEP_MS : CAMERA_MOVE_MS;
      keys.push({
        atMs,
        from: cursor,
        to: target.frame,
        moveMs: moveDuration(cursor, target.frame, bounds),
        ...(target.focusIds ? { focusIds: target.focusIds } : {}),
        ...(target.hold ? { hold: true } : {}),
      });
    });

    // Le SVG d'un schéma généré est vectoriel : pas de sur-échantillonnage.
    let oversample = s.diagramUrl ? oversamples.get(s.diagramUrl) : 1;
    if (oversample === undefined && s.diagramUrl) {
      oversample = diagramOversample(scenes, s.diagramUrl);
      oversamples.set(s.diagramUrl, oversample);
    }
    oversample ??= 1;
    plans.push({ keys, from: keys[0].from, to: keys[keys.length - 1].to, box, oversample });
  });
  return plans;
}

function overviewFrame(): CameraFrame {
  return { scale: 1, translateX: 0, translateY: 0 };
}

function capCamera(cam: CameraMotion | undefined, max: number): CameraMotion | undefined {
  if (!cam) return cam;
  return { ...cam, fromScale: Math.min(cam.fromScale, max), toScale: Math.min(cam.toScale, max) };
}

interface Rect {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

function union(a: Rect | null, b: Rect | null): Rect | null {
  if (!a) return b;
  if (!b) return a;
  return { x1: Math.min(a.x1, b.x1), y1: Math.min(a.y1, b.y1), x2: Math.max(a.x2, b.x2), y2: Math.max(a.y2, b.y2) };
}

function rectOf(b: { x: number; y: number; w: number; h: number } | undefined): Rect | null {
  return b ? { x1: b.x, y1: b.y, x2: b.x + b.w, y2: b.y + b.h } : null;
}

/**
 * Zone à cadrer pour un ensemble de nœuds cités : les nœuds, leurs voisins
 * directs (les deux bouts de chaque flèche), le tracé et l'étiquette des liens
 * concernés, et la formule d'une équation (référence des termes).
 */
export function focusRegion(diagram: Pick<GeneratedDiagram, "spec" | "layout">, ids: readonly string[]): Rect | null {
  const { spec, layout } = diagram;
  const set = new Set(ids.filter((id) => layout.nodes[id]));
  if (!set.size) return null;
  let r: Rect | null = null;
  const nodes = new Set(set);
  for (const e of spec.edges) {
    if (!set.has(e.from) && !set.has(e.to)) continue;
    nodes.add(e.from);
    nodes.add(e.to);
    const geo = layout.edges[edgeKey(e.from, e.to)];
    if (geo) {
      for (const [x, y] of geo.points) r = union(r, { x1: x, y1: y, x2: x, y2: y });
      r = union(r, rectOf(geo.label));
    }
  }
  for (const id of nodes) r = union(r, rectOf(layout.nodes[id]));
  if (spec.template === "equation") r = union(r, rectOf(layout.formula));
  return r;
}

/** Cadrage qui montre `region` en entier (avec une marge), zoom borné à `maxScale`. */
export function frameForRegion(
  region: Rect | null,
  layout: Pick<DiagramLayout, "width" | "height">,
  box: ContentBox,
  maxScale = GENERATED_MAX_SCALE,
): CameraFrame {
  if (!region) return overviewFrame();
  const padX = Math.max(28, 0.07 * layout.width);
  const padY = Math.max(28, 0.07 * layout.height);
  const w = region.x2 - region.x1 + 2 * padX;
  const h = region.y2 - region.y1 + 2 * padY;
  // Au zoom s, on voit layout.width / (cw × s) unités en largeur (idem en hauteur).
  const scale = clamp(Math.min(layout.width / (box.cw * w), layout.height / (box.ch * h)), 1, maxScale);
  if (scale <= 1.04) return overviewFrame();
  const focusX = (((region.x1 + region.x2) / 2) / layout.width) * 100;
  const focusY = (((region.y1 + region.y2) / 2) / layout.height) * 100;
  return cameraAt({ fromScale: scale, toScale: scale, focusX, focusY }, 1, box);
}

/** Le cadrage `outer` montre-t-il déjà `region` (marge comprise) ? */
function frameContains(outer: CameraFrame, region: Rect | null, layout: Pick<DiagramLayout, "width" | "height">, box: ContentBox): boolean {
  if (!region) return outer.scale <= 1.04;
  const pw = layout.width / box.cw;
  const ph = layout.height / box.ch;
  const viewW = pw / outer.scale;
  const viewH = ph / outer.scale;
  const cx = layout.width / 2 - (outer.translateX / outer.scale / 100) * pw;
  const cy = layout.height / 2 - (outer.translateY / outer.scale / 100) * ph;
  const m = 12;
  return (
    region.x1 >= cx - viewW / 2 + m &&
    region.x2 <= cx + viewW / 2 - m &&
    region.y1 >= cy - viewH / 2 + m &&
    region.y2 <= cy + viewH / 2 - m
  );
}

/**
 * Plans d'une scène de schéma généré, calés sur la voix-off : chaque mention
 * d'un nœud déclenche un plan (un peu avant le mot) ; des mentions trop
 * rapprochées sont cadrées ensemble ; un plan qui ne changerait rien est sauté.
 */
function generatedTargets(
  scene: StoryboardScene,
  diagram: GeneratedDiagram,
  wordTimings: readonly WordTimestamp[],
  box: ContentBox,
): CameraTarget[] {
  const mentions = nodeMentions(diagram.spec, wordTimings, scene.startWord, scene.endWord);
  const layout = diagram.layout;
  const fallback = scene.focusNodeId && layout.nodes[scene.focusNodeId] ? [scene.focusNodeId] : [];
  if (!mentions.length) {
    return [{ atMs: scene.startMs, frame: frameForRegion(focusRegion(diagram, fallback), layout, box), focusIds: fallback.length ? fallback : undefined }];
  }

  // Regroupement : mentions à moins de CAMERA_MIN_HOLD_MS l'une de l'autre → même plan.
  const groups: { atMs: number; ids: string[] }[] = [];
  for (const m of mentions) {
    const at = Math.max(scene.startMs, m.startMs - CAMERA_LEAD_MS);
    const last = groups[groups.length - 1];
    if (last && (at - last.atMs < CAMERA_MIN_HOLD_MS || at <= scene.startMs)) {
      if (!last.ids.includes(m.nodeId)) last.ids.push(m.nodeId);
    } else groups.push({ atMs: at, ids: [m.nodeId] });
  }
  // Premier plan dès le début de la scène (cadrage anticipé du premier élément cité,
  // ou du nœud annoncé par le script s'il est cité plus tard).
  if (groups[0].atMs > scene.startMs) {
    const early = groups[0].atMs - scene.startMs < CAMERA_MIN_HOLD_MS || !fallback.length;
    if (early) groups[0].atMs = scene.startMs;
    else groups.unshift({ atMs: scene.startMs, ids: fallback });
  }

  const targets: CameraTarget[] = [];
  for (const g of groups) {
    const frame = frameForRegion(focusRegion(diagram, g.ids), layout, box);
    const prev = targets[targets.length - 1];
    if (prev && frameContains(prev.frame, focusRegion(diagram, g.ids), layout, box) && frame.scale <= prev.frame.scale + 0.05) {
      // Déjà dans le cadre : pas de mouvement, seul le spotlight change.
      targets.push({ atMs: g.atMs, frame: prev.frame, focusIds: g.ids, step: true });
      continue;
    }
    targets.push({ atMs: g.atMs, frame, focusIds: g.ids, step: targets.length > 0 });
  }
  return targets;
}

/**
 * Identité du schéma montré par une scène (WebP du cours ou schéma généré), ou
 * null : deux scènes consécutives de même clé partagent un seul travelling.
 */
export function diagramKey(scene: StoryboardScene): string | null {
  if ((scene.visualType === "diagram" || scene.visualType === "illustration") && scene.diagramUrl) return scene.diagramUrl;
  if (scene.visualType === "generated_diagram" && scene.generatedDiagramId) return `generated:${scene.generatedDiagramId}`;
  return null;
}

/** Zoom maximal atteint sur un schéma (sur-échantillonnage de l'image, borné à 2). */
export function diagramOversample(scenes: readonly StoryboardScene[], url: string): number {
  let max = 1;
  for (const s of scenes) {
    if (s.diagramUrl !== url || !s.cameraMotion) continue;
    const cam = s.visualType === "diagram" ? capCamera(s.cameraMotion, COURSE_MAX_SCALE)! : s.cameraMotion;
    max = Math.max(max, cam.fromScale, cam.toScale);
  }
  return Math.min(2, max * (1 + CAMERA_DRIFT));
}

/** `transform` CSS d'une image sur-échantillonnée ×S, centrée dans son panneau. */
export function cameraTransform(frame: CameraFrame, oversample: number): string {
  const s = oversample;
  const r = (v: number) => Math.round(v * 1000) / 1000;
  return `translate(-50%, -50%) translate3d(${r(frame.translateX / s)}%, ${r(frame.translateY / s)}%, 0) scale(${r(frame.scale / s)})`;
}

/**
 * `viewBox` du SVG d'un schéma généré pour un cadrage : équivalent vectoriel de
 * `cameraTransform` (netteté garantie à tout zoom, y compris sur WebKit/iOS).
 * Le SVG occupe tout son panneau (ratio `diagramPanelRatio`) : le viewBox de
 * base couvre le panneau, le schéma centré dedans.
 */
export function cameraViewBox(frame: CameraFrame, layout: Pick<DiagramLayout, "width" | "height">): string {
  const ratio = diagramPanelRatio(layout.width, layout.height);
  const baseW = layout.width / layout.height >= ratio ? layout.width : layout.height * ratio;
  const baseH = baseW / ratio;
  const w = baseW / frame.scale;
  const h = baseH / frame.scale;
  // Point du panneau affiché au centre : -translate / scale (en % du panneau).
  const cx = layout.width / 2 - (frame.translateX / frame.scale / 100) * baseW;
  const cy = layout.height / 2 - (frame.translateY / frame.scale / 100) * baseH;
  const r = (v: number) => Math.round(v * 100) / 100;
  return `${r(cx - w / 2)} ${r(cy - h / 2)} ${r(w)} ${r(h)}`;
}

// ---------------------------------------------------------------------------
// Schémas générés : apparitions
// ---------------------------------------------------------------------------

/** Durée du fondu d'apparition d'un nœud ou d'un lien. */
export const REVEAL_FADE_MS = 250;
/** Paliers de re-rendu React pendant un fondu (le reste est continu). */
const REVEAL_STEPS = 8;

/** Progression 0..1 de l'apparition d'un élément (fonction pure de t). */
export function revealProgress(revealMs: number | undefined, t: number): number {
  if (revealMs === undefined) return 1;
  return easeInOutSine((t - revealMs) / REVEAL_FADE_MS);
}

/** Palier d'apparition de l'ensemble du schéma : change ~8 fois par fondu, constant sinon. */
export function revealStep(diagram: Pick<GeneratedDiagram, "reveal">, t: number): number {
  let step = 0;
  for (const times of [diagram.reveal.nodes, diagram.reveal.edges]) {
    for (const r of Object.values(times)) step += clamp(Math.floor(((t - r) / REVEAL_FADE_MS) * REVEAL_STEPS) + 1, 0, REVEAL_STEPS + 1);
  }
  return step;
}

export function findGeneratedDiagram(
  diagrams: readonly GeneratedDiagram[] | undefined,
  id: string | undefined,
): GeneratedDiagram | undefined {
  return id ? diagrams?.find((d) => d.id === id) : undefined;
}

// ---------------------------------------------------------------------------
// Horloge lissée
// ---------------------------------------------------------------------------

/**
 * `audio.currentTime` n'avance que par paliers sur Safari iOS et Firefox
 * (jusqu'à ~250 ms) : la caméra saccaderait. L'horloge extrapole avec
 * `performance.now()` depuis le dernier palier, rattrape l'écart en douceur,
 * reste monotone pendant la lecture et se recale d'un coup sur un saut (seek).
 */
export class SmoothClock {
  private anchorAudio = 0;
  private anchorPerf = 0;
  private lastRaw = Number.NaN;
  private lastPerf = Number.NaN;
  private out = 0;

  /** Temps lissé (ms) pour l'image courante. */
  sample(rawMs: number, perfNow: number, rate: number): number {
    if (rawMs !== this.lastRaw) {
      this.lastRaw = rawMs;
      this.anchorAudio = rawMs;
      this.anchorPerf = perfNow;
    }
    // Pas d'extrapolation au-delà de 300 ms sans nouveau palier (mise en mémoire tampon).
    const target = Math.min(this.anchorAudio + (perfNow - this.anchorPerf) * rate, rawMs + 300 * rate);
    if (Number.isNaN(this.lastPerf) || Math.abs(target - this.out) > 250) {
      this.out = target;
    } else {
      const step = this.out + (perfNow - this.lastPerf) * rate;
      this.out = Math.max(this.out, step + (target - step) * 0.2);
    }
    this.lastPerf = perfNow;
    return this.out;
  }

  /** À appeler en pause / après un seek : le prochain échantillon repart de l'audio. */
  reset(rawMs = 0) {
    this.lastRaw = Number.NaN;
    this.lastPerf = Number.NaN;
    this.out = rawMs;
  }
}

/** Visibilité du titre d'accroche en début de capsule. */
export function hookVisible(hookEndMs: number, t: number): boolean {
  return t <= Math.max(hookEndMs, 1500) + 600;
}

/**
 * Clé de rendu React : ne change que quand le texte affiché change (mot, ligne,
 * scène, accroche, apparition des lignes d'une carte). Le reste (caméra, barre de
 * progression) est peint directement à chaque image, sans re-rendu.
 */
export function renderKey(
  sb: {
    scenes: readonly StoryboardScene[];
    wordTimings: readonly WordTimestamp[];
    hookEndMs?: number;
    generatedDiagrams?: readonly GeneratedDiagram[];
  },
  t: number,
): string {
  const w = indexAt(sb.wordTimings, t);
  const wordDone = w >= 0 && t >= sb.wordTimings[w].endMs;
  const si = Math.max(0, indexAt(sb.scenes, t));
  const scene = sb.scenes[si];
  let step = 0;
  if (scene?.visualType === "comparison_card") step = Math.floor(sceneProgress(scene, t) * 20);
  else if (scene?.visualType === "micro_scene") step = Math.floor(t / 33);
  else if (scene?.visualType === "generated_diagram") {
    const diagram = findGeneratedDiagram(sb.generatedDiagrams, scene.generatedDiagramId);
    if (diagram) step = revealStep(diagram, t);
  }
  const hook = sb.hookEndMs !== undefined && hookVisible(sb.hookEndMs, t) ? 1 : 0;
  return `${w}|${wordDone ? 1 : 0}|${si}|${step}|${hook}`;
}

// ---------------------------------------------------------------------------
// Navigation dans le temps (barre de progression déplaçable)
// ---------------------------------------------------------------------------

/** Saut des flèches gauche / droite (ordinateur). */
export const SEEK_STEP_MS = 5000;

/**
 * Instant visé par le doigt sur la barre segmentée (un segment par scène, de
 * largeur proportionnelle à sa durée, séparés par de petits espaces) : la
 * position dans le segment touché donne la position dans la scène.
 */
export function scrubTimeAt(
  scenes: readonly Pick<StoryboardScene, "startMs" | "endMs">[],
  rects: readonly ({ left: number; right: number } | null)[],
  clientX: number,
  totalMs: number,
): number {
  const max = Math.max(0, totalMs - 1);
  let best: { i: number; d: number } | null = null;
  for (let i = 0; i < scenes.length; i++) {
    const r = rects[i];
    if (!r) continue;
    if (clientX >= r.left && clientX <= r.right) {
      best = { i, d: 0 };
      break;
    }
    const d = clientX < r.left ? r.left - clientX : clientX - r.right;
    if (!best || d < best.d) best = { i, d };
  }
  if (!best) return 0;
  const r = rects[best.i]!;
  const s = scenes[best.i];
  const frac = clamp((clientX - r.left) / Math.max(1, r.right - r.left), 0, 1);
  return clamp(s.startMs + frac * (s.endMs - s.startMs), 0, max);
}
