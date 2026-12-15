/**
 * Bibliothèque fermée des micro-scènes animées paramétriques (Piste 4).
 *
 * Module pur (client & serveur) : définit les presets autorisés, la validation/
 * normalisation des paramètres, les thèmes par défaut et les fonctions d'état
 * déterministes pilotées par `progress` (0..1).
 */
import { DIAGRAM_THEMES } from "@/lib/diagrams/themes";
import type { DiagramTheme, MicroScenePreset, MicroSceneSpec } from "@/lib/storyboard/types";
import { displayText } from "@/lib/tts/ssml";

export const MICRO_SCENE_PRESETS = [
  "atom_zoom",
  "wave_transition",
  "particle_emission",
  "exponential_decay",
  "flux_gradient",
] as const satisfies readonly MicroScenePreset[];

export const MICRO_SCENE_STEP_BOUNDS = { min: 2, max: 6 } as const;

export const MICRO_SCENE_DEFAULT_THEME: Record<MicroScenePreset, DiagramTheme> = {
  atom_zoom: "ocean",
  wave_transition: "violet",
  particle_emission: "amber",
  exponential_decay: "emerald",
  flux_gradient: "rose",
};

export const MICRO_SCENE_DEFAULT_STEPS: Record<MicroScenePreset, number> = {
  atom_zoom: 3,
  wave_transition: 3,
  particle_emission: 3,
  exponential_decay: 4,
  flux_gradient: 4,
};

const PRESET_SET = new Set<string>(MICRO_SCENE_PRESETS);
const THEME_SET = new Set<string>(DIAGRAM_THEMES);

export function isMicroScenePreset(value: unknown): value is MicroScenePreset {
  return typeof value === "string" && PRESET_SET.has(value);
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, Number.isFinite(v) ? v : lo));

function cleanText(value: string | null | undefined, max: number): string | undefined {
  if (!value) return undefined;
  const clean = displayText(value).trim();
  if (!clean) return undefined;
  return clean.length > max ? `${clean.slice(0, max - 1).trimEnd()}…` : clean;
}

export interface RawMicroSceneInput {
  preset?: unknown;
  theme?: string | null;
  accentLabel?: string | null;
  primaryValue?: string | null;
  secondaryValue?: string | null;
  stepCount?: number | null;
}

/**
 * Valide et normalise une spec de micro-scène. Retourne `undefined` si le preset
 * est absent ou inconnu (le storyboard bascule alors proprement sur `kinetic_text`).
 */
export function normalizeMicroSceneSpec(raw: RawMicroSceneInput | null | undefined): MicroSceneSpec | undefined {
  if (!raw || !isMicroScenePreset(raw.preset)) return undefined;
  const preset = raw.preset;
  const theme = typeof raw.theme === "string" && THEME_SET.has(raw.theme) ? (raw.theme as DiagramTheme) : undefined;
  const accentLabel = cleanText(raw.accentLabel, 36);
  const primaryValue = cleanText(raw.primaryValue, 24);
  const secondaryValue = cleanText(raw.secondaryValue, 24);
  const stepCount =
    typeof raw.stepCount === "number" && Number.isFinite(raw.stepCount)
      ? Math.round(clamp(raw.stepCount, MICRO_SCENE_STEP_BOUNDS.min, MICRO_SCENE_STEP_BOUNDS.max))
      : undefined;

  return {
    preset,
    ...(theme ? { theme } : {}),
    ...(accentLabel ? { accentLabel } : {}),
    ...(primaryValue ? { primaryValue } : {}),
    ...(secondaryValue ? { secondaryValue } : {}),
    ...(stepCount !== undefined ? { stepCount } : {}),
  };
}

/** Ease-in-out cubique locale (sans dépendance vers `player/timeline.ts`). */
export function easeInOutCubic(p: number): number {
  const x = clamp(p, 0, 1);
  return x < 0.5 ? 4 * x * x * x : 1 - (-2 * x + 2) ** 3 / 2;
}

// ---------------------------------------------------------------------------
// États paramétriques déterministes pilotés par `progress` (0..1)
// ---------------------------------------------------------------------------

export interface AtomZoomState {
  /** Facteur de zoom global sur le noyau (1 → 4.2). */
  zoomScale: number;
  /** Opacité des orbitales électroniques périphériques (1 → 0.14). */
  cloudOpacity: number;
  /** Échelle visuelle du noyau central (0.38 → 1.35). */
  nucleusScale: number;
  /** Apparition du label de masse/échelle (0..1). */
  detailAlpha: number;
  /** Angle de rotation des électrons (degrés). */
  orbitAngleDeg: number;
}

export function atomZoomState(progress: number): AtomZoomState {
  const p = clamp(progress, 0, 1);
  const k = easeInOutCubic(clamp((p - 0.1) / 0.75, 0, 1));
  return {
    zoomScale: 1 + k * 3.2,
    cloudOpacity: 1 - k * 0.86,
    nucleusScale: 0.38 + k * 0.97,
    detailAlpha: clamp((p - 0.55) / 0.25, 0, 1),
    orbitAngleDeg: p * 360,
  };
}

export interface WaveTransitionState {
  /** Niveau d'énergie courant de l'électron (index 0 = bas, stepCount-1 = haut). */
  electronLevel: number;
  /** Progression 0..1 de l'onde émise après la transition. */
  waveProgress: number;
  /** Phase de l'onde (radians). */
  wavePhase: number;
  /** L'onde électromagnétique est-elle visible ? */
  waveVisible: boolean;
}

export function waveTransitionState(progress: number, stepCount = 3): WaveTransitionState {
  const p = clamp(progress, 0, 1);
  const levels = Math.max(2, Math.round(stepCount));
  const topLevel = levels - 1;
  // Descente du niveau haut vers le niveau 0 entre p=0.18 et p=0.48
  const jumpK = easeInOutCubic(clamp((p - 0.18) / 0.3, 0, 1));
  const electronLevel = topLevel * (1 - jumpK);
  const waveProgress = clamp((p - 0.38) / 0.58, 0, 1);
  return {
    electronLevel,
    waveProgress,
    wavePhase: p * Math.PI * 8,
    waveVisible: p >= 0.38,
  };
}

export interface ParticleEmissionState {
  /** Légère pulsation du noyau parent avant émission (0..1). */
  prePulse: number;
  /** Progression 0..1 de la particule émise le long de sa trajectoire. */
  particleProgress: number;
  /** Recul du noyau fils (px dans le repère SVG). */
  recoilX: number;
  /** La particule a-t-elle quitté le noyau ? */
  emitted: boolean;
}

export function particleEmissionState(progress: number): ParticleEmissionState {
  const p = clamp(progress, 0, 1);
  const emitted = p >= 0.22;
  const prePulse = emitted ? 0 : Math.sin(clamp(p / 0.22, 0, 1) * Math.PI);
  const particleProgress = emitted ? easeInOutCubic(clamp((p - 0.22) / 0.72, 0, 1)) : 0;
  return {
    prePulse,
    particleProgress,
    recoilX: emitted ? -Math.min(1, particleProgress * 2.5) * 10 : 0,
    emitted,
  };
}

export interface ExponentialDecayState {
  /** Nombre de demi-vies écoulées (0..stepCount). */
  elapsedHalfLives: number;
  /** Nombre de noyaux désintégrés sur `totalCells`. */
  decayedCount: number;
  /** Nombre de noyaux restants sur `totalCells`. */
  remainingCount: number;
  /** Fraction restante théorique 2^(-t/T). */
  remainingFraction: number;
}

export function exponentialDecayState(progress: number, stepCount = 4, totalCells = 32): ExponentialDecayState {
  const p = clamp(progress, 0, 1);
  const steps = Math.max(2, Math.round(stepCount));
  const elapsedHalfLives = p * steps;
  const remainingFraction = Math.pow(2, -elapsedHalfLives);
  const remainingCount = Math.max(0, Math.min(totalCells, Math.round(totalCells * remainingFraction)));
  return {
    elapsedHalfLives,
    decayedCount: totalCells - remainingCount,
    remainingCount,
    remainingFraction,
  };
}

export interface FluxGradientState {
  /** Progression normalisée du flux (0..1). */
  flowProgress: number;
  /** Concentration relative côté gauche (1 → 0.55). */
  leftDensity: number;
  /** Concentration relative côté droit (0.1 → 0.45). */
  rightDensity: number;
}

export function fluxGradientState(progress: number): FluxGradientState {
  const p = clamp(progress, 0, 1);
  const k = easeInOutCubic(p);
  return {
    flowProgress: p,
    leftDensity: 1 - k * 0.45,
    rightDensity: 0.1 + k * 0.35,
  };
}
