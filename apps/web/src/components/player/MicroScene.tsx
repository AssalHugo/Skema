"use client";
import { AnimatePresence, motion } from "framer-motion";
import { type DiagramPalette, THEME_PALETTES } from "@/lib/diagrams/themes";
import {
  MICRO_SCENE_DEFAULT_STEPS,
  MICRO_SCENE_DEFAULT_THEME,
  atomZoomState,
  exponentialDecayState,
  fluxGradientState,
  particleEmissionState,
  waveTransitionState,
} from "@/lib/micro-scenes/presets";
import type { MicroSceneSpec } from "@/lib/storyboard/types";

const VIEWBOX = 360;
const CX = VIEWBOX / 2;
const CY = VIEWBOX / 2;

/**
 * Micro-scène SVG paramétrique (style 3Blue1Brown / Brilliant) pilotée par
 * `progress` (0..1) de la scène. Zéro dépendance WebGL : tout est rendu en SVG
 * vectoriel net et déterministe.
 */
export function MicroScene({
  spec,
  progress,
  calloutLabel,
  instanceId = "p",
}: {
  spec: MicroSceneSpec;
  progress: number;
  calloutLabel?: string;
  instanceId?: string;
}) {
  const theme = spec.theme ?? MICRO_SCENE_DEFAULT_THEME[spec.preset];
  const palette = THEME_PALETTES[theme];
  const steps = spec.stepCount ?? MICRO_SCENE_DEFAULT_STEPS[spec.preset];
  const safeId = instanceId.replace(/[^a-zA-Z0-9_-]/g, "");
  const uid = `ms-${safeId}-${spec.preset}`;

  return (
    <div className="relative flex h-full w-full items-center justify-center [container-type:size]">
      <div
        className="relative overflow-hidden rounded-3xl ring-1 ring-player-line"
        style={{
          aspectRatio: "1",
          width: "min(100cqw, 100cqh)",
          background: palette.background,
          boxShadow: `0 20px 60px -20px ${palette.panelShadow}`,
        }}
      >
        <svg
          viewBox={`0 0 ${VIEWBOX} ${VIEWBOX}`}
          className="h-full w-full select-none"
          role="img"
          aria-label={spec.accentLabel ?? calloutLabel ?? spec.preset}
        >
          <defs>
            <radialGradient id={`${uid}-bg`} cx="50%" cy="46%" r="68%">
              <stop offset="0%" stopColor={palette.bgCenter} />
              <stop offset="55%" stopColor={palette.bgMid} />
              <stop offset="100%" stopColor={palette.bgEdge} />
            </radialGradient>
            <pattern id={`${uid}-dots`} width="20" height="20" patternUnits="userSpaceOnUse">
              <circle cx="10" cy="10" r="1" fill={palette.dotColor} />
            </pattern>
            <filter id={`${uid}-glow`} x="-40%" y="-40%" width="180%" height="180%">
              <feGaussianBlur stdDeviation="3.5" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>

          <rect width={VIEWBOX} height={VIEWBOX} fill={`url(#${uid}-bg)`} />
          <rect width={VIEWBOX} height={VIEWBOX} fill={`url(#${uid}-dots)`} />

          {spec.preset === "atom_zoom" && <AtomZoomSvg spec={spec} progress={progress} palette={palette} uid={uid} />}
          {spec.preset === "wave_transition" && (
            <WaveTransitionSvg spec={spec} progress={progress} steps={steps} palette={palette} uid={uid} />
          )}
          {spec.preset === "particle_emission" && (
            <ParticleEmissionSvg spec={spec} progress={progress} steps={steps} palette={palette} uid={uid} />
          )}
          {spec.preset === "exponential_decay" && (
            <ExponentialDecaySvg spec={spec} progress={progress} steps={steps} palette={palette} />
          )}
          {spec.preset === "flux_gradient" && (
            <FluxGradientSvg spec={spec} progress={progress} steps={steps} palette={palette} uid={uid} />
          )}

          {/* Bandeau inférieur valeurs clé / secondaire */}
          {(spec.primaryValue || spec.secondaryValue) && (
            <g transform={`translate(${CX}, ${VIEWBOX - 28})`}>
              <rect
                x={-148}
                y={-18}
                width={296}
                height={34}
                rx={12}
                fill="rgba(8, 12, 20, 0.72)"
                stroke="rgba(255, 255, 255, 0.12)"
                strokeWidth={1}
              />
              {spec.primaryValue && (
                <text
                  x={spec.secondaryValue ? -134 : 0}
                  y={4}
                  textAnchor={spec.secondaryValue ? "start" : "middle"}
                  fill={palette.accent}
                  fontSize={14}
                  fontWeight={800}
                  fontFamily="var(--font-display), system-ui, sans-serif"
                >
                  {spec.primaryValue}
                </text>
              )}
              {spec.secondaryValue && (
                <text
                  x={spec.primaryValue ? 134 : 0}
                  y={4}
                  textAnchor={spec.primaryValue ? "end" : "middle"}
                  fill={palette.titleColor}
                  fontSize={12.5}
                  fontWeight={600}
                  opacity={0.85}
                  fontFamily="var(--font-display), system-ui, sans-serif"
                >
                  {spec.secondaryValue}
                </text>
              )}
            </g>
          )}
        </svg>

        <AnimatePresence>
          {(calloutLabel ?? spec.accentLabel) && (
            <motion.span
              key={calloutLabel ?? spec.accentLabel}
              initial={{ opacity: 0, y: -8, scale: 0.92 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -6 }}
              transition={{ delay: 0.12, type: "spring", stiffness: 420, damping: 26 }}
              className="pointer-events-none absolute left-3 top-3 inline-flex items-center gap-1.5 rounded-full bg-player-bg/85 px-3 py-1 text-xs font-bold shadow-lg ring-1 ring-player-line backdrop-blur"
              style={{ color: palette.accent }}
            >
              <span aria-hidden className="size-1.5 shrink-0 rounded-full bg-current" />
              {calloutLabel ?? spec.accentLabel}
            </motion.span>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// 1. atom_zoom : nuage électronique → noyau central dense
// ---------------------------------------------------------------------------

const NUCLEON_OFFSETS: readonly [number, number, boolean][] = [
  [0, 0, true],
  [-8, -5, false],
  [8, -4, true],
  [-6, 7, true],
  [7, 7, false],
  [0, -10, false],
  [-11, 1, true],
  [11, 2, false],
  [1, 11, true],
];

function AtomZoomSvg({
  spec,
  progress,
  palette,
  uid,
}: {
  spec: MicroSceneSpec;
  progress: number;
  palette: DiagramPalette;
  uid: string;
}) {
  const s = atomZoomState(progress);
  const orbits = [
    { rx: 118, ry: 44, rot: -26, speed: 1 },
    { rx: 118, ry: 44, rot: 34, speed: -1.2 },
    { rx: 118, ry: 44, rot: 90, speed: 0.85 },
  ];

  return (
    <g transform={`translate(${CX}, ${CY - 12})`}>
      {/* Nuage électronique & orbitales qui s'élargissent et s'estompent au zoom */}
      <g opacity={s.cloudOpacity} transform={`scale(${s.zoomScale})`}>
        <circle r={118} fill={palette.groups[0]} opacity={0.05} />
        <circle r={88} fill="none" stroke={palette.groups[0]} strokeWidth={0.8} strokeDasharray="3 5" opacity={0.35} />
        {orbits.map((o, i) => {
          const theta = ((s.orbitAngleDeg * o.speed + i * 110) * Math.PI) / 180;
          const ex = Math.cos(theta) * o.rx;
          const ey = Math.sin(theta) * o.ry;
          return (
            <g key={i} transform={`rotate(${o.rot})`}>
              <ellipse rx={o.rx} ry={o.ry} fill="none" stroke={palette.edgeStroke} strokeWidth={1.1} opacity={0.42} />
              <circle cx={ex} cy={ey} r={4.2} fill={palette.groups[1]} filter={`url(#${uid}-glow)`} />
            </g>
          );
        })}
      </g>

      {/* Noyau central dense (protons + neutrons) */}
      <g transform={`scale(${s.nucleusScale})`} filter={`url(#${uid}-glow)`}>
        <circle r={24} fill={palette.accent} opacity={0.18} />
        {NUCLEON_OFFSETS.map(([nx, ny, isProton], idx) => (
          <circle
            key={idx}
            cx={nx}
            cy={ny}
            r={5.8}
            fill={isProton ? palette.accent : palette.groups[2]}
            stroke="rgba(255,255,255,0.35)"
            strokeWidth={0.7}
          />
        ))}
      </g>

      {/* Réticule d'échelle */}
      <g opacity={s.detailAlpha} transform="translate(0, 74)">
        <line x1={-46} y1={0} x2={46} y2={0} stroke={palette.accent} strokeWidth={1.5} />
        <line x1={-46} y1={-5} x2={-46} y2={5} stroke={palette.accent} strokeWidth={1.5} />
        <line x1={46} y1={-5} x2={46} y2={5} stroke={palette.accent} strokeWidth={1.5} />
        <text
          y={16}
          textAnchor="middle"
          fill={palette.titleColor}
          fontSize={11.5}
          fontWeight={700}
          opacity={0.9}
          fontFamily="var(--font-display), system-ui, sans-serif"
        >
          {spec.accentLabel ?? "Noyau atomique"}
        </text>
      </g>
    </g>
  );
}

// ---------------------------------------------------------------------------
// 2. wave_transition : niveaux d'énergie + onde hν
// ---------------------------------------------------------------------------

function WaveTransitionSvg({
  progress,
  steps,
  palette,
  uid,
}: {
  spec: MicroSceneSpec;
  progress: number;
  steps: number;
  palette: DiagramPalette;
  uid: string;
}) {
  const s = waveTransitionState(progress, steps);
  const topY = 82;
  const bottomY = 264;
  const levelY = (idx: number) => bottomY - (idx / (steps - 1)) * (bottomY - topY);
  const electronY = levelY(s.electronLevel);
  const electronX = 112;

  // Onde sinusoïdale émise vers la droite
  const waveStartX = 148;
  const waveLen = 165 * s.waveProgress;
  const waveMidY = (levelY(steps - 1) + levelY(0)) / 2;
  const wavePoints: string[] = [];
  if (s.waveVisible && waveLen > 4) {
    const samples = 48;
    for (let i = 0; i <= samples; i++) {
      const u = i / samples;
      const x = waveStartX + u * waveLen;
      const env = Math.sin(u * Math.PI);
      const y = waveMidY + Math.sin(u * Math.PI * 6 - s.wavePhase) * 18 * env;
      wavePoints.push(`${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`);
    }
  }

  return (
    <g>
      {Array.from({ length: steps }, (_, i) => {
        const y = levelY(i);
        const active = Math.abs(s.electronLevel - i) < 0.35;
        return (
          <g key={i}>
            <line
              x1={56}
              y1={y}
              x2={166}
              y2={y}
              stroke={active ? palette.accent : palette.edgeStroke}
              strokeWidth={active ? 2.5 : 1.5}
              opacity={active ? 1 : 0.48}
            />
            <text
              x={44}
              y={y + 4}
              textAnchor="end"
              fill={palette.titleColor}
              fontSize={11}
              fontWeight={700}
              opacity={0.75}
              fontFamily="var(--font-display), system-ui, sans-serif"
            >
              E{i + 1}
            </text>
          </g>
        );
      })}

      {/* Flèche de transition */}
      <line
        x1={electronX}
        y1={levelY(steps - 1)}
        x2={electronX}
        y2={electronY}
        stroke={palette.groups[2]}
        strokeWidth={1.6}
        strokeDasharray="4 4"
        opacity={0.75}
      />

      {/* Électron */}
      <circle cx={electronX} cy={electronY} r={8} fill={palette.accent} filter={`url(#${uid}-glow)`} />
      <circle cx={electronX} cy={electronY} r={3.2} fill={palette.titleColor} />

      {/* Photon / onde électromagnétique */}
      {wavePoints.length > 1 && (
        <g filter={`url(#${uid}-glow)`}>
          <path d={wavePoints.join(" ")} fill="none" stroke={palette.groups[1]} strokeWidth={2.8} strokeLinecap="round" />
          <text
            x={waveStartX + waveLen * 0.55}
            y={waveMidY - 26}
            textAnchor="middle"
            fill={palette.groups[1]}
            fontSize={13}
            fontWeight={800}
            fontFamily="var(--font-display), system-ui, sans-serif"
          >
            hν
          </text>
        </g>
      )}
    </g>
  );
}

// ---------------------------------------------------------------------------
// 3. particle_emission : noyau parent → particule émise (α, β, γ)
// ---------------------------------------------------------------------------

function ParticleEmissionSvg({
  progress,
  steps,
  palette,
  uid,
}: {
  spec: MicroSceneSpec;
  progress: number;
  steps: number;
  palette: DiagramPalette;
  uid: string;
}) {
  const s = particleEmissionState(progress);
  const originX = 104 + s.recoilX;
  const originY = CY - 10;
  const particleX = 112 + s.particleProgress * 204;
  const particleY = originY - Math.sin(s.particleProgress * Math.PI * 0.25) * 14;
  const pulseScale = 1 + s.prePulse * 0.14;

  return (
    <g>
      {/* Barrières / couches traversées */}
      {Array.from({ length: steps }, (_, i) => {
        const bx = 184 + i * 38;
        const passed = particleX >= bx;
        return (
          <rect
            key={i}
            x={bx}
            y={94}
            width={6}
            height={172}
            rx={3}
            fill={passed ? palette.accent : palette.edgeStroke}
            opacity={passed ? 0.55 : 0.22}
          />
        );
      })}

      {/* Noyau parent / fils */}
      <g transform={`translate(${originX}, ${originY}) scale(${pulseScale})`} filter={`url(#${uid}-glow)`}>
        <circle r={34} fill={palette.accent} opacity={0.16} />
        {NUCLEON_OFFSETS.map(([nx, ny, isProton], idx) => (
          <circle
            key={idx}
            cx={nx * 1.35}
            cy={ny * 1.35}
            r={7}
            fill={isProton ? palette.accent : palette.groups[2]}
            stroke="rgba(255,255,255,0.3)"
            strokeWidth={0.8}
          />
        ))}
      </g>

      {/* Trajectoire et particule émise */}
      {s.emitted && (
        <g filter={`url(#${uid}-glow)`}>
          <line
            x1={originX + 18}
            y1={originY}
            x2={particleX}
            y2={particleY}
            stroke={palette.groups[1]}
            strokeWidth={2.5}
            strokeDasharray="5 4"
            opacity={0.75}
          />
          <circle cx={particleX} cy={particleY} r={11} fill={palette.groups[1]} opacity={0.28} />
          <circle cx={particleX} cy={particleY} r={6} fill={palette.groups[1]} stroke={palette.titleColor} strokeWidth={1.2} />
        </g>
      )}
    </g>
  );
}

// ---------------------------------------------------------------------------
// 4. exponential_decay : grille de noyaux + courbe N(t) = N₀ · 2^(-t/T)
// ---------------------------------------------------------------------------

// Permutation déterministe de 32 cellules pour une désintégration réaliste.
const DECAY_ORDER = [
  14, 3, 27, 9, 21, 0, 18, 30, 7, 24, 12, 5, 29, 16, 2, 22, 11, 26, 4, 19, 31, 8, 15, 1, 25, 10, 20, 6, 28, 13, 23, 17,
] as const;

function ExponentialDecaySvg({
  progress,
  steps,
  palette,
}: {
  spec: MicroSceneSpec;
  progress: number;
  steps: number;
  palette: DiagramPalette;
}) {
  const s = exponentialDecayState(progress, steps, 32);
  const decayedSet = new Set<number>(DECAY_ORDER.slice(0, s.decayedCount));

  // Courbe N(t) dans le tiers inférieur
  const gx = 52;
  const gy = 286;
  const gw = 256;
  const gh = 68;
  const curvePts: string[] = [];
  const samples = 36;
  const maxSample = Math.max(1, Math.round(samples * progress));
  for (let i = 0; i <= maxSample; i++) {
    const u = i / samples;
    const x = gx + u * gw;
    const y = gy - Math.pow(2, -u * steps) * gh;
    curvePts.push(`${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`);
  }

  return (
    <g>
      {/* Grille 8x4 de noyaux */}
      {Array.from({ length: 32 }, (_, idx) => {
        const col = idx % 8;
        const row = Math.floor(idx / 8);
        const cx = 64 + col * 33;
        const cy = 84 + row * 28;
        const decayed = decayedSet.has(idx);
        return (
          <circle
            key={idx}
            cx={cx}
            cy={cy}
            r={decayed ? 6.5 : 9}
            fill={decayed ? "rgba(255,255,255,0.08)" : palette.accent}
            stroke={decayed ? "rgba(255,255,255,0.18)" : palette.titleColor}
            strokeWidth={decayed ? 1 : 0.8}
            opacity={decayed ? 0.5 : 0.95}
          />
        );
      })}

      {/* Axes et repères de demi-vie T */}
      <line x1={gx} y1={gy} x2={gx + gw} y2={gy} stroke={palette.edgeStroke} strokeWidth={1.2} opacity={0.5} />
      <line x1={gx} y1={gy - gh - 6} x2={gx} y2={gy} stroke={palette.edgeStroke} strokeWidth={1.2} opacity={0.5} />
      {Array.from({ length: steps }, (_, i) => {
        const tx = gx + ((i + 1) / steps) * gw;
        const reached = s.elapsedHalfLives >= i + 1;
        return (
          <g key={i}>
            <line
              x1={tx}
              y1={gy - gh}
              x2={tx}
              y2={gy}
              stroke={reached ? palette.accent : palette.edgeStroke}
              strokeWidth={1}
              strokeDasharray="3 3"
              opacity={reached ? 0.7 : 0.25}
            />
            <text
              x={tx}
              y={gy + 13}
              textAnchor="middle"
              fill={reached ? palette.accent : palette.titleColor}
              fontSize={10}
              fontWeight={700}
              opacity={reached ? 1 : 0.55}
              fontFamily="var(--font-display), system-ui, sans-serif"
            >
              {i === 0 ? "T" : `${i + 1}T`}
            </text>
          </g>
        );
      })}

      {curvePts.length > 1 && (
        <path d={curvePts.join(" ")} fill="none" stroke={palette.accent} strokeWidth={2.8} strokeLinecap="round" />
      )}
    </g>
  );
}

// ---------------------------------------------------------------------------
// 5. flux_gradient : diffusion à travers un gradient / membrane
// ---------------------------------------------------------------------------

function FluxGradientSvg({
  progress,
  steps,
  palette,
  uid,
}: {
  spec: MicroSceneSpec;
  progress: number;
  steps: number;
  palette: DiagramPalette;
  uid: string;
}) {
  const s = fluxGradientState(progress);
  const particles = 12;

  return (
    <g>
      {/* Compartiment gauche (forte concentration) vs droit (faible) */}
      <rect x={40} y={84} width={126} height={196} rx={16} fill={palette.accent} opacity={0.08 + s.leftDensity * 0.08} />
      <rect x={194} y={84} width={126} height={196} rx={16} fill={palette.groups[1]} opacity={0.04 + s.rightDensity * 0.1} />

      {/* Membrane avec canaux */}
      <line x1={180} y1={84} x2={180} y2={280} stroke={palette.edgeStroke} strokeWidth={4} strokeDasharray="16 14" opacity={0.6} />

      {/* Particules qui traversent le gradient */}
      {Array.from({ length: particles }, (_, i) => {
        const lane = i % steps;
        const laneY = 112 + (lane / Math.max(1, steps - 1)) * 140;
        const phase = (i / particles + s.flowProgress * 1.15) % 1;
        const x = 62 + phase * 236;
        const jitterY = Math.sin(phase * Math.PI * 4 + i) * 7;
        return (
          <circle
            key={i}
            cx={x}
            cy={laneY + jitterY}
            r={5.5}
            fill={x < 180 ? palette.accent : palette.groups[1]}
            filter={`url(#${uid}-glow)`}
            opacity={0.9}
          />
        );
      })}

      {/* Flèche de gradient C₁ → C₂ */}
      <line x1={88} y1={70} x2={272} y2={70} stroke={palette.accent} strokeWidth={2} opacity={0.8} />
      <polygon points="272,65 284,70 272,75" fill={palette.accent} opacity={0.8} />
    </g>
  );
}
