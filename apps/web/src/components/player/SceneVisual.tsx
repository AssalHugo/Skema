"use client";
import { AnimatePresence, motion } from "framer-motion";
import { resolveDiagramPalette } from "@/lib/diagrams/themes";
import { isMicroScenePreset } from "@/lib/micro-scenes/presets";
import { type CameraFrame, comparisonItemOrder, diagramPanelRatio, sceneProgress } from "@/lib/player/timeline";
import type { GeneratedDiagram as Diagram, StoryboardScene } from "@/lib/storyboard/types";
import { GeneratedDiagram } from "./GeneratedDiagram";
import { MicroScene } from "./MicroScene";

/**
 * Élément sur lequel le lecteur peint la caméra à chaque image (hors rendu
 * React) : `<img>` d'un schéma du cours (transform CSS) ou `<svg>` d'un schéma
 * généré (`viewBox`).
 */
export type CameraTarget = (el: HTMLImageElement | SVGSVGElement | null) => void | (() => void);

/**
 * Visuel d'une scène : schéma du cours ou schéma généré (caméra peinte par le
 * lecteur via `cameraRef`), texte cinétique ou carte comparative.
 */
export function SceneVisual({
  scene,
  timeMs,
  cameraRef,
  oversample = 1,
  generatedDiagram,
  frame,
  focusNodeIds,
  instanceId,
  hookTitle,
}: {
  scene: StoryboardScene;
  timeMs: number;
  cameraRef?: CameraTarget;
  /** Facteur de sur-échantillonnage du schéma (zoom maximal de ses scènes). */
  oversample?: number;
  /** Schéma généré référencé par la scène (`generatedDiagramId`). */
  generatedDiagram?: Diagram;
  /** Cadrage à `timeMs` (schéma généré ; le lecteur le repeint ensuite à chaque image). */
  frame?: CameraFrame;
  /** Nœuds du schéma généré commentés à `timeMs` (spotlight qui suit la narration). */
  focusNodeIds?: readonly string[];
  /** Identifiant de carte/épisode : isole les `<defs>` SVG entre cartes montées dans le feed. */
  instanceId?: string;
  /** Accroche actuellement affichée au-dessus (évite la redondance visuelle en scène 1). */
  hookTitle?: string;
}) {
  const progress = sceneProgress(scene, timeMs);

  if (scene.visualType === "generated_diagram" && generatedDiagram) {
    const ratio = diagramPanelRatio(generatedDiagram.layout.width, generatedDiagram.layout.height);
    const palette = resolveDiagramPalette(generatedDiagram.spec);
    const safeInstance = (instanceId ?? "p").replace(/[^a-zA-Z0-9_-]/g, "");
    return (
      <div className="relative flex h-full w-full items-center justify-center [container-type:size]">
        <div
          className="relative overflow-hidden rounded-3xl ring-1 ring-player-line"
          style={{
            aspectRatio: String(ratio),
            width: `min(100cqw, calc(100cqh * ${ratio}))`,
            background: palette.background,
            boxShadow: `0 20px 60px -20px ${palette.panelShadow}`,
          }}
        >
          <GeneratedDiagram
            diagram={generatedDiagram}
            tMs={timeMs}
            frame={frame}
            focusNodeId={scene.focusNodeId}
            focusNodeIds={focusNodeIds}
            svgRef={cameraRef}
            idPrefix={`gd-${safeInstance}-${generatedDiagram.id}`}
          />
          <AnimatePresence>
            {scene.calloutLabel && (
              <motion.span
                key={scene.calloutLabel}
                initial={{ opacity: 0, y: -8, scale: 0.92 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ delay: 0.15, type: "spring", stiffness: 420, damping: 26 }}
                className="pointer-events-none absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-full bg-player-bg/85 px-3 py-1 text-xs font-bold shadow-lg ring-1 ring-player-line backdrop-blur"
                style={{ color: palette.accent }}
              >
                <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-current" />
                {scene.calloutLabel}
              </motion.span>
            )}
          </AnimatePresence>
        </div>
      </div>
    );
  }

  if ((scene.visualType === "diagram" || scene.visualType === "illustration") && scene.diagramUrl) {
    const isIllustration = scene.visualType === "illustration";
    const ratio = diagramPanelRatio(scene.diagramWidth, scene.diagramHeight);
    return (
      <div className="relative flex h-full w-full items-center justify-center [container-type:size]">
        <div
          className={`relative overflow-hidden rounded-3xl shadow-[0_20px_60px_-20px_rgb(0_0_0/0.6)] ring-1 ring-player-line ${
            isIllustration ? "bg-player-surface" : "bg-white"
          }`}
          style={{ aspectRatio: String(ratio), width: `min(100cqw, calc(100cqh * ${ratio}))` }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- WebP/PNG déjà optimisé sur R2 */}
          <img
            ref={cameraRef}
            src={scene.diagramUrl}
            crossOrigin="anonymous"
            alt={scene.calloutLabel ?? (isIllustration ? "Illustration du concept" : "Schéma du cours")}
            draggable={false}
            decoding="async"
            // Image ×oversample réduite par la caméra : rastérisée une fois en haute
            // définition, elle reste nette au zoom et ne se re-rastérise pas à chaque image.
            className={`absolute left-1/2 top-1/2 max-w-none select-none will-change-transform [backface-visibility:hidden] ${
              isIllustration ? "object-cover" : "object-contain"
            }`}
            style={{
              width: `${oversample * 100}%`,
              height: `${oversample * 100}%`,
              padding: isIllustration ? undefined : `${0.5 * oversample}rem`,
              transform: `translate(-50%, -50%) scale(${1 / oversample})`,
            }}
          />
          <AnimatePresence>
            {scene.calloutLabel && (
              <motion.span
                key={scene.calloutLabel}
                initial={{ opacity: 0, y: -8, scale: 0.9 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ delay: 0.25, type: "spring", stiffness: 420, damping: 26 }}
                className="absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-full bg-player-bg/90 px-3 py-1 text-sm font-bold text-player-text shadow-lg ring-1 ring-player-line backdrop-blur"
              >
                <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-current" />
                {scene.calloutLabel}
              </motion.span>
            )}
          </AnimatePresence>
        </div>
      </div>
    );
  }

  if (scene.visualType === "micro_scene" && scene.microScene && isMicroScenePreset(scene.microScene.preset)) {
    return (
      <MicroScene
        spec={scene.microScene}
        progress={progress}
        calloutLabel={scene.calloutLabel}
        instanceId={instanceId}
      />
    );
  }

  if (scene.visualType === "comparison_card" && scene.comparison) {
    const c = scene.comparison;
    const columns: {
      title: string;
      items: string[];
      cardClass: string;
      dotClass: string;
      badgeClass: string;
      barClass: string;
    }[] = [
      {
        title: c.leftTitle,
        items: c.leftItems,
        cardClass: "text-sky-300 border-sky-300/35 bg-sky-300/[0.06]",
        dotClass: "bg-sky-400",
        badgeClass: "bg-sky-400/20 text-sky-200",
        barClass: "border-l-2 border-l-sky-400/70",
      },
      {
        title: c.rightTitle,
        items: c.rightItems,
        cardClass: "text-violet-300 border-violet-300/35 bg-violet-300/[0.06]",
        dotClass: "bg-violet-400",
        badgeClass: "bg-violet-400/20 text-violet-200",
        barClass: "border-l-2 border-l-violet-400/70",
      },
    ];
    const total = c.leftItems.length + c.rightItems.length;
    // Les lignes apparaissent au fil de la scène (sur ses 70 premiers pourcents).
    const shown = Math.ceil(Math.min(1, progress / 0.7) * total);
    return (
      <div className="relative grid h-full w-full grid-cols-2 content-center gap-3">
        <span
          aria-hidden
          className="pointer-events-none absolute left-1/2 top-1/2 z-10 -translate-x-1/2 -translate-y-1/2 rounded-full border border-player-line bg-player-bg/95 px-2.5 py-1 text-[10px] font-black tracking-widest text-player-text/80 shadow-md backdrop-blur"
        >
          VS
        </span>
        {columns.map((colData, col) => (
          <div key={col} className={`flex flex-col gap-2.5 rounded-3xl border p-4 shadow-inner ${colData.cardClass}`}>
            <div className="flex items-center justify-between gap-2">
              <p className="flex items-center gap-2 font-display text-base font-extrabold uppercase tracking-wide">
                <span aria-hidden className={`size-2 shrink-0 rounded-full ${colData.dotClass}`} />
                {colData.title}
              </p>
              <span className={`rounded-full px-2 py-0.5 text-[10px] font-bold ${colData.badgeClass}`}>
                {colData.items.length}
              </span>
            </div>
            <ul className="flex flex-col gap-2 text-[0.9rem] leading-snug text-player-text">
              {colData.items.map((it, k) => {
                const visible = comparisonItemOrder(col as 0 | 1, k, c.leftItems.length, c.rightItems.length) < Math.max(1, shown);
                return (
                  <motion.li
                    key={`${col}-${k}`}
                    initial={false}
                    animate={{ opacity: visible ? 1 : 0, x: visible ? 0 : col === 0 ? -12 : 12 }}
                    transition={{ duration: 0.3 }}
                    className={`flex items-start gap-2 rounded-xl bg-white/[0.05] px-2.5 py-1.5 ${colData.barClass}`}
                  >
                    <span className={`mt-0.5 inline-flex size-4 shrink-0 items-center justify-center rounded-md text-[10px] font-bold ${colData.badgeClass}`}>
                      {k + 1}
                    </span>
                    <span>{it}</span>
                  </motion.li>
                );
              })}
            </ul>
          </div>
        ))}
      </div>
    );
  }

  const rawText = scene.highlightText ?? scene.calloutLabel ?? "";
  const redundantWithHook = Boolean(hookTitle && areTextsRedundant(hookTitle, rawText));
  const text =
    redundantWithHook && scene.calloutLabel && !areTextsRedundant(hookTitle, scene.calloutLabel)
      ? scene.calloutLabel
      : redundantWithHook
        ? extractKineticFocus(rawText) ?? ""
        : rawText;
  const showCalloutPill =
    Boolean(scene.calloutLabel) &&
    !areTextsRedundant(scene.calloutLabel, text) &&
    !(hookTitle && areTextsRedundant(hookTitle, scene.calloutLabel));
  const words = kineticWords(text);

  return (
    <div className="relative flex h-full w-full flex-col items-center justify-center overflow-hidden rounded-3xl px-4 [container-type:size]">
      {/* Fond géométrique subtil : halo radial + trame de points estompée sur les bords */}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            "radial-gradient(circle at 50% 45%, rgba(56, 189, 248, 0.14), rgba(139, 92, 246, 0.06) 48%, transparent 75%)",
        }}
      />
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0"
        style={{
          backgroundImage: "radial-gradient(rgba(255, 255, 255, 0.08) 1px, transparent 1px)",
          backgroundSize: "22px 22px",
          maskImage: "radial-gradient(circle at center, black 35%, transparent 80%)",
          WebkitMaskImage: "radial-gradient(circle at center, black 35%, transparent 80%)",
        }}
      />

      {showCalloutPill && (
        <motion.span
          key={`pill-${scene.id}-${scene.calloutLabel}`}
          initial={{ opacity: 0, y: -8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25 }}
          className="relative z-10 mb-4 inline-flex items-center gap-1.5 rounded-full bg-sky-400/10 px-3 py-1 text-xs font-bold uppercase tracking-wider text-sky-300 ring-1 ring-sky-400/25"
        >
          <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-current" />
          {scene.calloutLabel}
        </motion.span>
      )}

      {words.length > 0 ? (
        <p
          className="relative z-10 text-balance text-center font-display font-extrabold leading-[1.2] tracking-tight text-player-text"
          style={{
            fontSize:
              text.length <= 10
                ? "clamp(2.2rem, 8cqw, 3.4rem)"
                : text.length <= 22
                  ? "clamp(1.65rem, 6cqw, 2.45rem)"
                  : "clamp(1.35rem, 4.8cqw, 1.9rem)",
          }}
        >
          {words.map((word, i) => {
            const highlight = isKineticMetricOrFormula(word);
            return (
              <motion.span
                key={`${scene.id}-${i}`}
                initial={{ opacity: 0, y: 20, scale: highlight ? 0.86 : 1, rotate: highlight ? 0 : -3 }}
                animate={{ opacity: 1, y: 0, scale: 1, rotate: 0 }}
                transition={{ delay: 0.07 * i, type: "spring", stiffness: 320, damping: 20 }}
                className={
                  highlight
                    ? "mx-[0.12em] my-[0.06em] inline-block rounded-xl bg-sky-400/15 px-2.5 py-0.5 text-sky-300 ring-1 ring-sky-400/35 shadow-[0_0_24px_-6px_rgba(56,189,248,0.45)]"
                    : "mx-[0.12em] inline-block pb-[0.08em]"
                }
              >
                {word}
              </motion.span>
            );
          })}
        </p>
      ) : (
        <motion.div
          aria-hidden
          initial={{ opacity: 0, scale: 0.85 }}
          animate={{ opacity: 1, scale: 1 }}
          transition={{ duration: 0.35 }}
          className="relative z-10 size-20 rounded-full border border-sky-400/30 bg-sky-400/10 shadow-[0_0_40px_-8px_rgba(56,189,248,0.4)]"
        />
      )}
    </div>
  );
}

/** Mots du texte cinétique ; la ponctuation haute française reste collée au mot précédent. */
function kineticWords(text: string): string[] {
  const out: string[] = [];
  for (const w of text.split(/\s+/).filter(Boolean)) {
    if (/^[:;!?»%]+$/.test(w) && out.length) out[out.length - 1] += `\u00a0${w}`;
    else out.push(w);
  }
  return out;
}

/** Met en valeur chiffres, pourcentages, unités, formules et sigles scientifiques. */
export function isKineticMetricOrFormula(token: string): boolean {
  const clean = token.replace(/^[("'«]+|[)"'».,;!?]+$/gu, "");
  if (!clean) return false;
  if (/\d|[⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁼₀₁₂₃₄₅₆₇₈₉]/.test(clean)) return true;
  if (/[αβγδεζηθικλμνξπρστυφχψωΔΩΣΦΨ→⇄⊣=≈≤≥±×÷µ°%]/.test(clean)) return true;
  if (/^(?:[A-Z]{2,6}|keV|MeV|GeV|pH|mol\/L)$/.test(clean)) return true;
  return false;
}

function normalizeForComparison(s: string): string[] {
  return s
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/[^\p{L}\p{N}\s]/gu, " ")
    .split(/\s+/)
    .filter((w) => w.length >= 2);
}

/** Vrai si deux textes disent essentiellement la même chose (évite la redondance accroche / centre). */
export function areTextsRedundant(a: string | undefined, b: string | undefined): boolean {
  if (!a || !b) return false;
  const wa = normalizeForComparison(a);
  const wb = normalizeForComparison(b);
  if (!wa.length || !wb.length) return false;
  const setA = new Set(wa);
  const setB = new Set(wb);
  let overlap = 0;
  for (const w of setA) if (setB.has(w)) overlap++;
  return overlap / Math.min(setA.size, setB.size) >= 0.75;
}

/** Extrait les termes chiffrés ou formules d'un texte redondant avec l'accroche. */
function extractKineticFocus(text: string): string | undefined {
  const tokens = kineticWords(text).filter(isKineticMetricOrFormula);
  return tokens.length ? tokens.slice(0, 3).join(" ") : undefined;
}
