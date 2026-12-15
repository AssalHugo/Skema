"use client";
import { AnimatePresence, motion } from "framer-motion";
import { resolveDiagramPalette } from "@/lib/diagrams/themes";
import { type CameraFrame, comparisonItemOrder, diagramPanelRatio, sceneProgress } from "@/lib/player/timeline";
import type { GeneratedDiagram as Diagram, StoryboardScene } from "@/lib/storyboard/types";
import { GeneratedDiagram } from "./GeneratedDiagram";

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
  instanceId,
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
  /** Identifiant de carte/épisode : isole les `<defs>` SVG entre cartes montées dans le feed. */
  instanceId?: string;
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

  if (scene.visualType === "diagram" && scene.diagramUrl) {
    const ratio = diagramPanelRatio(scene.diagramWidth, scene.diagramHeight);
    return (
      <div className="relative flex h-full w-full items-center justify-center [container-type:size]">
        <div
          className="relative overflow-hidden rounded-3xl bg-white shadow-[0_20px_60px_-20px_rgb(0_0_0/0.6)] ring-1 ring-player-line"
          style={{ aspectRatio: String(ratio), width: `min(100cqw, calc(100cqh * ${ratio}))` }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element -- WebP déjà optimisé sur R2 */}
          <img
            ref={cameraRef}
            src={scene.diagramUrl}
            crossOrigin="anonymous"
            alt={scene.calloutLabel ?? "Schéma du cours"}
            draggable={false}
            decoding="async"
            // Image ×oversample réduite par la caméra : rastérisée une fois en haute
            // définition, elle reste nette au zoom et ne se re-rastérise pas à chaque image.
            className="absolute left-1/2 top-1/2 max-w-none select-none object-contain will-change-transform [backface-visibility:hidden]"
            style={{
              width: `${oversample * 100}%`,
              height: `${oversample * 100}%`,
              padding: `${0.5 * oversample}rem`,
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
                className="absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-full bg-player-bg/90 px-3 py-1 text-sm font-bold text-player-text shadow-lg ring-1 ring-player-line"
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

  const text = scene.highlightText ?? scene.calloutLabel ?? "";
  return (
    <div className="flex h-full w-full items-center justify-center">
      <p
        className="text-balance text-center font-display font-extrabold leading-[1.15] tracking-tight text-player-text"
        style={{ fontSize: text.length <= 10 ? "3.4rem" : text.length <= 20 ? "2.5rem" : "1.9rem" }}
      >
        {kineticWords(text).map((word, i) => (
          <motion.span
            key={`${scene.id}-${i}`}
            initial={{ opacity: 0, y: 24, rotate: -4 }}
            animate={{ opacity: 1, y: 0, rotate: 0 }}
            transition={{ delay: 0.08 * i, type: "spring", stiffness: 300, damping: 18 }}
            className="mx-[0.12em] inline-block pb-[0.08em]"
          >
            {word}
          </motion.span>
        ))}
      </p>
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
