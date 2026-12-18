/**
 * Assemblage déterministe du `storyboard_json` (contrat `GeneratedStoryboard`)
 * à partir du script Gemini et de l'horodatage TTS. Module pur, testé dans
 * `storyboard.test.ts`.
 */
import { computeReveal } from "@/lib/diagrams/reveal";
import { normalizeRef } from "@/lib/diagrams/spec";
import { normalizeMicroSceneSpec } from "@/lib/micro-scenes/presets";
import type {
  CameraMotion,
  DiagramLayout,
  DiagramSpec,
  DisplaySegment,
  GeneratedDiagram,
  GeneratedStoryboard,
  QuizQuestion,
  StoryboardScene,
  VisualType,
  WordTimestamp,
} from "@/lib/storyboard/types";
import { diagramContentBox } from "@/lib/player/timeline";
import { countWords, displayText, toSsml } from "@/lib/tts/ssml";
import { annotatedScript, type EpisodeScript } from "./script";

export interface StoryboardDiagram {
  id: string;
  url: string;
  width: number;
  height: number;
}

/** Schéma généré validé (fidélité) et mis en page (elkjs), prêt à être référencé. */
export interface PreparedDiagram {
  spec: DiagramSpec;
  layout: DiagramLayout;
}

/** Part de la largeur (ou hauteur) du schéma qu'occupe le nœud cadré, au zoom d'arrivée. */
export const FOCUS_NODE_SHARE = 0.42;
export const FOCUS_MAX_SCALE = 1.8;

/**
 * Caméra d'une scène de schéma généré : vue d'ensemble sans `focusNodeId`,
 * sinon zoom centré sur le nœud (réutilise `cameraPlans` / `cameraFrameAt`).
 */
export function focusCamera(layout: DiagramLayout, focusNodeId: string | undefined): CameraMotion {
  const box = focusNodeId ? layout.nodes[focusNodeId] : undefined;
  if (!box) return { fromScale: 1, toScale: 1, focusX: 50, focusY: 50 };
  const scale = Math.min(FOCUS_NODE_SHARE * (layout.width / box.w), FOCUS_NODE_SHARE * (layout.height / box.h));
  return {
    fromScale: 1,
    toScale: round2(clamp(scale, 1, FOCUS_MAX_SCALE)),
    focusX: round2(clamp(((box.x + box.w / 2) / layout.width) * 100, 0, 100)),
    focusY: round2(clamp(((box.y + box.h / 2) / layout.height) * 100, 0, 100)),
  };
}

/** Mots par ligne de sous-titres (au plus). */
export const CAPTION_MAX_WORDS = 7;
export const HOOK_MAX_MS = 5000;

const DEFAULT_CAMERA: CameraMotion = { fromScale: 1, toScale: 1.25, focusX: 50, focusY: 50 };

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : lo));
const round2 = (v: number) => Math.round(v * 100) / 100;

const DANGLING_FR_WORDS = new Set([
  "de", "du", "des", "le", "la", "les", "un", "une", "et", "ou",
  "à", "en", "par", "pour", "avec", "donc", "mais", "car", "qui",
  "que", "dans", "sur", "au", "aux", "son", "sa", "ses", "ce", "cet", "cette",
]);

/** Coupe un texte proprement à la frontière de mot sans troncature brutale (« … » uniquement si un mot seul dépasse max). */
export function clipHighlight(text: string | null | undefined, max = 44): string | undefined {
  if (!text) return undefined;
  const clean = displayText(text).replace(/\s+/g, " ").trim();
  if (!clean) return undefined;
  if (clean.length <= max) return clean;
  const words = clean.split(" ");
  const kept: string[] = [];
  let len = 0;
  for (const w of words) {
    const nextLen = len ? len + 1 + w.length : w.length;
    if (nextLen > max) break;
    kept.push(w);
    len = nextLen;
  }
  if (!kept.length) return `${clean.slice(0, max - 1).trimEnd()}…`;
  while (kept.length > 2 && DANGLING_FR_WORDS.has(kept[kept.length - 1].toLowerCase().replace(/[,;:.!?…]+$/u, ""))) {
    kept.pop();
  }
  return kept.join(" ").replace(/[,;:]+$/u, "").trim();
}

/**
 * Repli propre pour `kinetic_text` quand `highlightText` est absent :
 * réutilise `calloutLabel` si présent, sinon extrait la 1re phrase ou proposition
 * courte (≤ max car.) sans troncature brutale au milieu d'un mot.
 */
export function fallbackHighlight(narration: string, calloutLabel?: string, max = 44): string | undefined {
  if (calloutLabel?.trim()) return clipHighlight(calloutLabel, max);
  const clean = displayText(narration).replace(/\s+/g, " ").trim();
  if (!clean) return undefined;
  const firstSentence = clean.split(/(?<=[.!?…])\s+/u)[0]?.trim() ?? clean;
  if (firstSentence.length <= max) return firstSentence;
  const clauses = firstSentence
    .split(/[,;:]\s+|\s+[—–-]\s+/u)
    .map((c) => c.trim())
    .filter(Boolean);
  const shortClause = clauses.find((c) => c.length >= 8 && c.length <= max);
  if (shortClause) return shortClause.replace(/[,;:]+$/u, "").trim();
  return clipHighlight(clauses[0] ?? firstSentence, max);
}

/** Texte affiché propre (annotations éventuelles résolues), tronqué. */
function label(text: string | null | undefined, max: number): string | undefined {
  if (!text) return undefined;
  const clean = displayText(text).trim();
  if (!clean) return undefined;
  return clean.length > max ? `${clean.slice(0, max - 1).trimEnd()}…` : clean;
}

/** Zoom maximal d'un cadrage calculé depuis une boîte englobante (contexte conservé). */
export const BOX_MAX_SCALE = 1.8;
/** Marge autour de la boîte (part de sa taille, de chaque côté). */
const BOX_PADDING = 0.12;

/**
 * Cadrage d'un schéma du cours depuis une boîte [ymin, xmin, ymax, xmax] (0..1000,
 * format natif de détection de Gemini) : la zone entière tient à l'écran, marge
 * comprise ; null si la boîte est invalide.
 */
export function cameraFromBox(
  boxIn: readonly number[] | null | undefined,
  width?: number,
  height?: number,
  fromScale = 1,
): CameraMotion | null {
  if (!boxIn || boxIn.length !== 4 || boxIn.some((v) => !Number.isFinite(v))) return null;
  const [y1, x1, y2, x2] = boxIn.map((v) => clamp(v, 0, 1000) / 1000);
  const [left, right] = x1 <= x2 ? [x1, x2] : [x2, x1];
  const [top, bottom] = y1 <= y2 ? [y1, y2] : [y2, y1];
  const bw = right - left;
  const bh = bottom - top;
  if (bw < 0.02 || bh < 0.02) return null;
  const content = diagramContentBox(width, height);
  const pw = Math.min(1, bw * (1 + 2 * BOX_PADDING));
  const ph = Math.min(1, bh * (1 + 2 * BOX_PADDING));
  // Au zoom s, on voit 1 / (s × cw) de la largeur du schéma (idem en hauteur).
  const scale = clamp(Math.min(1 / (content.cw * pw), 1 / (content.ch * ph)), 1, BOX_MAX_SCALE);
  return {
    fromScale: round2(clamp(Math.min(fromScale, scale), 1, 1.3)),
    toScale: round2(scale),
    focusX: round2(((left + right) / 2) * 100),
    focusY: round2(((top + bottom) / 2) * 100),
  };
}

export function normalizeCamera(
  c: EpisodeScript["scenes"][number]["camera"],
  dims?: { width?: number; height?: number },
): CameraMotion {
  if (!c) return DEFAULT_CAMERA;
  const fromBox = cameraFromBox(c.focusBox, dims?.width, dims?.height, c.fromScale);
  if (fromBox) return fromBox;
  return {
    fromScale: round2(clamp(c.fromScale, 1, 3)),
    toScale: round2(clamp(c.toScale, 1, 3)),
    focusX: round2(clamp(c.focusX, 0, 100)),
    focusY: round2(clamp(c.focusY, 0, 100)),
  };
}

/** Plage de mots [start, end[ de chaque scène dans le script complet. */
export function sceneWordRanges(scenes: { narration: string }[]): { start: number; end: number }[] {
  let cursor = 0;
  return scenes.map((s) => {
    const start = cursor;
    cursor += countWords(s.narration);
    return { start, end: cursor };
  });
}

const SENTENCE_END = /[.!?…]["»”)]*$/u;
const CLAUSE_END = /[,;:]["»”)]*$/u;

/**
 * Lignes de sous-titres : coupure en fin de phrase, en fin de proposition si
 * la ligne a déjà 3 mots, sinon tous les `maxWords` mots ; jamais à cheval sur deux scènes.
 */
export function buildDisplaySegments(
  words: WordTimestamp[],
  ranges: { start: number; end: number }[],
  maxWords = CAPTION_MAX_WORDS,
): DisplaySegment[] {
  const segments: DisplaySegment[] = [];
  ranges.forEach((r, sceneIndex) => {
    let start = r.start;
    for (let i = r.start; i < r.end; i++) {
      const len = i - start + 1;
      const w = words[i].word;
      const cut = i === r.end - 1 || len >= maxWords || SENTENCE_END.test(w) || (len >= 3 && CLAUSE_END.test(w));
      if (cut) {
        segments.push({
          text: words
            .slice(start, i + 1)
            .map((x) => x.word)
            .join(" "),
          startWord: start,
          endWord: i + 1,
          startMs: words[start].startMs,
          endMs: words[i].endMs,
          sceneIndex,
        });
        start = i + 1;
      }
    }
  });
  return segments;
}

/** Fin de la première phrase de la scène 1 (accroche). */
export function hookEndMs(words: WordTimestamp[], firstScene: { start: number; end: number }): number {
  for (let i = firstScene.start; i < firstScene.end; i++) {
    if (SENTENCE_END.test(words[i].word)) return words[i].endMs;
  }
  return words[Math.max(firstScene.start, firstScene.end - 1)]?.endMs ?? 0;
}

/** Mélange déterministe (graine = identifiant de l'épisode) : le bon choix n'est pas toujours le premier. */
export function shuffleQuiz(quiz: EpisodeScript["quiz"], seed: string): QuizQuestion {
  const choices = quiz.choices.map((text, i) => ({ text: label(text, 200) ?? text, correct: i === quiz.correctIndex }));
  let h = 2166136261;
  for (const ch of seed) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  for (let i = choices.length - 1; i > 0; i--) {
    h = Math.imul(h ^ (h >>> 15), 2246822507) >>> 0;
    const j = h % (i + 1);
    [choices[i], choices[j]] = [choices[j], choices[i]];
  }
  return {
    question: label(quiz.question, 300) ?? quiz.question,
    choices: choices.map((c) => c.text),
    correctIndex: choices.findIndex((c) => c.correct),
    explanation: label(quiz.explanation, 400) ?? quiz.explanation,
  };
}

export interface BuildStoryboardInput {
  script: EpisodeScript;
  /** Schémas proposés à Gemini, par référence (S1, S2…). */
  diagrams: Map<string, StoryboardDiagram>;
  /** Schémas générés retenus (fidélité vérifiée, mise en page faite), par référence (G1, G2…). */
  generatedDiagrams?: Map<string, PreparedDiagram>;
  /** Illustrations IA générées (index de scène 0..N-1 → image sur R2). */
  illustrations?: Map<number, StoryboardDiagram>;
  wordTimings: WordTimestamp[];
  durationMs: number;
  audioUrl: string;
  audioMimeType: string;
  seed: string;
}

export function buildStoryboard(input: BuildStoryboardInput): GeneratedStoryboard {
  const { script, wordTimings } = input;
  const ranges = sceneWordRanges(script.scenes);
  const total = ranges.at(-1)?.end ?? 0;
  if (total !== wordTimings.length) {
    throw new Error(`Horodatage incohérent : ${wordTimings.length} mots pour ${total} attendus`);
  }

  const scenes: StoryboardScene[] = script.scenes.map((s, i) => {
    const r = ranges[i];
    const next = ranges[i + 1];
    const startMs = i === 0 ? 0 : wordTimings[r.start].startMs;
    const endMs = next ? wordTimings[next.start].startMs : input.durationMs;
    const diagram = s.diagramRef ? input.diagrams.get(normalizeRef(s.diagramRef)) : undefined;
    const generatedRef = s.generatedDiagramRef ? normalizeRef(s.generatedDiagramRef) : undefined;
    const generated = generatedRef ? input.generatedDiagrams?.get(generatedRef) : undefined;
    const illustration = input.illustrations?.get(i);
    const rawComparison = s.comparison
      ? {
          leftTitle: label(s.comparison.leftTitle, 40) ?? "",
          leftItems: s.comparison.leftItems.map((x) => label(x, 60) ?? "").filter(Boolean),
          rightTitle: label(s.comparison.rightTitle, 40) ?? "",
          rightItems: s.comparison.rightItems.map((x) => label(x, 60) ?? "").filter(Boolean),
        }
      : undefined;
    const comparison =
      rawComparison && rawComparison.leftItems.length && rawComparison.rightItems.length ? rawComparison : undefined;
    const microScene = s.visualType === "micro_scene" ? normalizeMicroSceneSpec(s.microScene) : undefined;

    // Visuel demandé mais inutilisable (schéma inconnu, micro-scène invalide, illustration absente, comparaison vide) → texte animé.
    let visualType: VisualType = s.visualType;
    if (visualType === "diagram" && !diagram) visualType = "kinetic_text";
    // Schéma généré absent, refusé par la vérification de fidélité ou sans mise en page → texte animé.
    if (visualType === "generated_diagram" && !generated) visualType = "kinetic_text";
    if (visualType === "micro_scene" && !microScene) visualType = "kinetic_text";
    if (visualType === "illustration" && !illustration) visualType = "kinetic_text";
    if (visualType === "comparison_card" && !comparison) visualType = "kinetic_text";

    const scene: StoryboardScene = {
      id: `s${i + 1}`,
      startMs,
      endMs: Math.max(endMs, startMs),
      startWord: r.start,
      endWord: r.end,
      visualType,
      calloutLabel: label(s.calloutLabel, 40),
      highlightText: clipHighlight(s.highlightText, 44),
    };
    if (visualType === "diagram" && diagram) {
      Object.assign(scene, {
        diagramId: diagram.id,
        diagramUrl: diagram.url,
        diagramWidth: diagram.width,
        diagramHeight: diagram.height,
        cameraMotion: normalizeCamera(s.camera, diagram),
      });
    }
    if (visualType === "illustration" && illustration) {
      Object.assign(scene, {
        diagramId: illustration.id,
        diagramUrl: illustration.url,
        diagramWidth: illustration.width,
        diagramHeight: illustration.height,
        cameraMotion: normalizeCamera(s.camera),
      });
    }
    if (visualType === "generated_diagram" && generated && generatedRef) {
      const focus = s.focusNodeId && generated.layout.nodes[s.focusNodeId] ? s.focusNodeId : undefined;
      Object.assign(scene, {
        generatedDiagramId: generatedRef,
        ...(focus ? { focusNodeId: focus } : {}),
        diagramWidth: generated.layout.width,
        diagramHeight: generated.layout.height,
        cameraMotion: focusCamera(generated.layout, focus),
      });
    }
    if (visualType === "comparison_card") scene.comparison = comparison;
    if (visualType === "micro_scene" && microScene) scene.microScene = microScene;
    if (visualType === "kinetic_text" && !scene.highlightText) {
      // Repli : valeur clé de la micro-scène éventuelle, sinon calloutLabel ou segment court de la scène.
      scene.highlightText =
        label(s.microScene?.primaryValue ?? s.microScene?.accentLabel, 40) ??
        fallbackHighlight(s.narration, scene.calloutLabel);
    }
    return scene;
  });

  // Schémas générés effectivement montrés : déclarés une fois, apparitions calées sur la voix-off.
  const generatedDiagrams: GeneratedDiagram[] = [];
  for (const [ref, prepared] of input.generatedDiagrams ?? []) {
    const shown = scenes.filter((sc) => sc.generatedDiagramId === ref);
    if (!shown.length) continue;
    generatedDiagrams.push({
      id: ref,
      spec: prepared.spec,
      layout: prepared.layout,
      reveal: computeReveal(prepared.spec, shown, wordTimings),
    });
  }

  const fullScript = annotatedScript(script.scenes);
  return {
    version: generatedDiagrams.length ? "1.2" : "1.1",
    totalDurationMs: input.durationMs,
    hookTitle: label(script.hookTitle, 60) ?? label(script.title, 60) ?? "",
    hookEndMs: hookEndMs(wordTimings, ranges[0]),
    audioUrl: input.audioUrl,
    audioMimeType: input.audioMimeType,
    annotatedScript: fullScript,
    ssmlWithSub: toSsml(fullScript, 0),
    displaySegments: buildDisplaySegments(wordTimings, ranges),
    scenes,
    wordTimings,
    quiz: shuffleQuiz(script.quiz, input.seed),
    ...(generatedDiagrams.length ? { generatedDiagrams } : {}),
  };
}
