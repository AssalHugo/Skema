"use client";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { SceneVisual as PlayerSceneVisual } from "@/components/player/SceneVisual";
import { BackLink } from "@/components/shell/back-link";
import { Alert } from "@/components/ui/alert";
import { Button, buttonClass } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DevDetails, DevRow } from "@/components/ui/dev-details";
import { Highlight } from "@/components/ui/highlight";
import { IconChevronDown, IconPlay, IconRefresh } from "@/components/ui/icons";
import { Segmented } from "@/components/ui/segmented";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusPill } from "@/components/ui/status-pill";
import { useToast } from "@/components/ui/toast";
import type { EpisodeForUser } from "@/lib/episodes/queries";
import { cameraFocusAt, cameraFrameAt, cameraPlans, findGeneratedDiagram, indexAt } from "@/lib/player/timeline";
import type { GeneratedStoryboard, StoryboardScene } from "@/lib/storyboard/types";
import { duration, fr, NBSP, rateLabel } from "@/lib/ui/fr";
import { Quiz } from "./quiz-card";
import { YoutubeDevDetails, YoutubeFrame, youtubeRange } from "./youtube-preview";

const RATES = [1, 1.25, 1.5];
const RATE_OPTIONS = RATES.map((r) => ({ value: String(r), label: rateLabel(r) }));

const dec1 = new Intl.NumberFormat("fr-FR", { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const sec1 = (ms: number) => `${dec1.format(ms / 1000)}${NBSP}s`;
const usd = (n: number | null | undefined) =>
  n == null ? "?" : `${new Intl.NumberFormat("fr-FR", { minimumFractionDigits: 4, maximumFractionDigits: 4 }).format(n)}${NBSP}$`;

/**
 * Fiche capsule (DESIGN.md §8.6). Vue utilisatrice : aperçu 9:16 (karaoké au Stabilo),
 * audio natif avec vitesse, quiz, puis retour vers la révision. Tout ce qui sert au
 * contrôle qualité vit dans « Détails techniques », monté seulement si `isDev`.
 */
export function EpisodePreview({ episode, isDev }: { episode: EpisodeForUser; isDev: boolean }) {
  const sb = episode.storyboard;
  const audioRef = useRef<HTMLAudioElement>(null);
  const [timeMs, setTimeMs] = useState(0);
  const [rate, setRate] = useState(1);
  const [playing, setPlaying] = useState(false);
  const [ended, setEnded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [relaunched, setRelaunched] = useState(false);
  const toast = useToast();
  const plans = useMemo(
    () => (sb ? cameraPlans(sb.scenes, { generatedDiagrams: sb.generatedDiagrams, wordTimings: sb.wordTimings }) : []),
    [sb],
  );

  useEffect(() => {
    if (!playing) return;
    let frame = 0;
    const loop = () => {
      const audio = audioRef.current;
      if (audio) setTimeMs(audio.currentTime * 1000);
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [playing]);

  function changeRate(r: number) {
    setRate(r);
    if (audioRef.current) audioRef.current.playbackRate = r;
  }

  /** Même API que la régénération existante ; `true` si la relance est acceptée. */
  async function regenerate(): Promise<boolean> {
    setBusy(true);
    try {
      const res = await fetch(`/api/episodes/${episode.id}/regenerate`, { method: "POST" });
      if (res.ok) return true;
      const body = (await res.json().catch(() => ({}))) as { error?: string };
      toast.show({ text: fr(body.error ?? `Erreur ${res.status}`), tone: "danger" });
      return false;
    } catch {
      toast.show({ text: "Impossible de joindre le serveur. Réessaie dans quelques secondes.", tone: "danger" });
      return false;
    } finally {
      setBusy(false);
    }
  }

  async function retry() {
    if (!(await regenerate())) return;
    setRelaunched(true);
    toast.show({ text: "C'est reparti. Elle sera prête dans quelques minutes." });
  }

  async function devRegenerate() {
    if (await regenerate()) {
      toast.show({ text: `Régénération lancée${NBSP}: suis l'avancement sur la page du cours.`, tone: "success" });
    }
  }

  const isYoutube = episode.engineType !== "generated";
  const back = episode.courseId ? (
    <BackLink href={`/courses/${episode.courseId}`} label={episode.courseTitle} />
  ) : (
    <BackLink href="/courses" label="Mes cours" />
  );
  const cta = episode.courseId ? (
    // Chapitre connu : session limitée au chapitre ; sinon (notion supprimée), tout le cours.
    <Link
      href={`/feed?course=${encodeURIComponent(episode.courseId)}${
        episode.chapterId ? `&chapter=${encodeURIComponent(episode.chapterId)}` : ""
      }`}
      className={buttonClass({ variant: "highlight", size: "lg", full: true })}
    >
      <IconPlay size={20} className="shrink-0" />
      {episode.chapterId ? "Réviser ce chapitre" : "Réviser tout le cours"}
    </Link>
  ) : null;

  const status = relaunched ? "pending" : episode.status;
  const durationLabel = isYoutube
    ? duration(youtubeRange(episode).end - youtubeRange(episode).start)
    : duration(episode.durationSec ?? (sb ? sb.totalDurationMs / 1000 : null));
  const header = (
    <EpisodeHeader eyebrow={isYoutube ? "Extrait vidéo" : "Capsule"} duration={status === "ready" ? durationLabel : ""}>
      {episode.title}
    </EpisodeHeader>
  );

  // Échec : une phrase qui dit quoi faire, le message brut reste côté dev.
  if (status === "failed") {
    return (
      <>
        {back}
        <CapsuleLayout
          header={header}
          aside={
            <Alert
              tone="danger"
              action={
                <Button
                  type="button"
                  variant="primary"
                  onClick={retry}
                  loading={busy}
                  loadingLabel="Relance en cours…"
                  icon={<IconRefresh size={20} />}
                >
                  Réessayer
                </Button>
              }
            >
              Cette capsule n&apos;a pas pu être créée.
            </Alert>
          }
        >
          {isDev && (
            <DevDetails>
              <DevRow label="Statut" status="danger">
                failed
              </DevRow>
              <DevRow label="Erreur">{episode.error ?? "?"}</DevRow>
              <DevRow label="Moteur">{episode.engineType}</DevRow>
              <DevRow label="Modèle">{episode.modelUsed ?? "?"}</DevRow>
              {!isYoutube && <DevRow label="Voix">{episode.ttsVoice ?? "?"}</DevRow>}
              <DevRow label="Coût">{usd(episode.costUsd)}</DevRow>
            </DevDetails>
          )}
        </CapsuleLayout>
      </>
    );
  }

  if (isYoutube && status === "ready") {
    return (
      <>
        {back}
        <CapsuleLayout header={header} aside={<YoutubeFrame episode={episode} />}>
          {episode.quiz && <QuizSection quiz={episode.quiz} highlight={false} />}
          {cta}
          {isDev && <YoutubeDevDetails episode={episode} onRegenerate={devRegenerate} busy={busy} />}
        </CapsuleLayout>
      </>
    );
  }

  // En attente, écriture, mise en voix (ou prête sans storyboard) : rien à lire pour l'instant.
  if (!sb || status !== "ready") {
    return (
      <>
        {back}
        <CapsuleLayout
          header={header}
          aside={
            <Card className="flex flex-col gap-3">
              <StatusPill kind="episode" status={status} className="self-start" />
              <p className="text-body text-fg">Elle sera prête dans quelques minutes.</p>
              <Skeleton className="mx-auto mt-1 aspect-[9/16] w-full max-w-[280px] rounded-[var(--radius-frame)]" />
            </Card>
          }
        >
          {isDev && (
            <DevDetails>
              <DevRow label="Statut">{status}</DevRow>
              <DevRow label="Moteur">{episode.engineType}</DevRow>
              {!sb && status === "ready" && (
                <DevRow label="Storyboard" status="warn">
                  absent
                </DevRow>
              )}
            </DevDetails>
          )}
        </CapsuleLayout>
      </>
    );
  }

  const sceneIndex = Math.max(0, indexAt(sb.scenes, timeMs));
  const scene = sb.scenes[sceneIndex];
  const segment = sb.displaySegments[Math.max(0, indexAt(sb.displaySegments, timeMs))];
  const wordIndex = indexAt(sb.wordTimings, timeMs);
  const metrics = (episode.metrics ?? {}) as Record<string, unknown>;
  const transcript = fr(sb.wordTimings.map((w) => w.word).join(" "));
  const generatedDiagram =
    scene.visualType === "generated_diagram" ? findGeneratedDiagram(sb.generatedDiagrams, scene.generatedDiagramId) : undefined;

  const aside = (
    <>
      <div className="player relative mx-auto aspect-[9/16] w-full max-w-[280px] overflow-hidden rounded-[var(--radius-frame)] bg-player-bg text-player-text shadow-[var(--shadow-card)]">
        {generatedDiagram || scene.visualType === "micro_scene" ? (
          <div className="absolute inset-0 flex items-center p-3 pt-20 pb-24">
            <PlayerSceneVisual
              scene={scene}
              timeMs={timeMs}
              generatedDiagram={generatedDiagram}
              frame={plans[sceneIndex] ? cameraFrameAt(scene, plans[sceneIndex]!, timeMs) : undefined}
              focusNodeIds={cameraFocusAt(plans[sceneIndex], timeMs)}
              instanceId={episode.id}
            />
          </div>
        ) : (
          <SceneVisual scene={scene} timeMs={timeMs} />
        )}
        {sceneIndex === 0 && (
          <p className="absolute inset-x-4 top-6 text-center font-display text-title text-player-text [text-shadow:0_2px_12px_rgba(0,0,0,.85)]">
            {fr(sb.hookTitle)}
          </p>
        )}
        {scene.calloutLabel && (
          <p className="absolute top-20 left-4 max-w-[calc(100%-2rem)] rounded-[var(--radius-btn)] bg-[var(--player-caption-box)] px-2 py-1 text-small font-bold text-player-text">
            {fr(scene.calloutLabel)}
          </p>
        )}
        {segment && (
          <p
            aria-live="off"
            className="absolute inset-x-3 bottom-8 text-center font-display text-[1.125rem] leading-snug font-extrabold [font-stretch:92%] [text-shadow:0_2px_12px_rgba(0,0,0,.85)]"
          >
            {sb.wordTimings.slice(segment.startWord, segment.endWord).map((w, k) => {
              const i = segment.startWord + k;
              return (
                <span key={i}>
                  {i === wordIndex ? (
                    <Highlight className="[text-shadow:none]">{w.word}</Highlight>
                  ) : (
                    <span className={i < wordIndex ? "text-player-text" : "text-player-faint"}>{w.word}</span>
                  )}{" "}
                </span>
              );
            })}
          </p>
        )}
      </div>

      <Card className="flex flex-col gap-3">
        <audio
          ref={audioRef}
          src={sb.audioUrl}
          controls
          preload="auto"
          className="w-full"
          onPlay={() => {
            setEnded(false);
            setPlaying(true);
          }}
          onPause={(e) => {
            setPlaying(false);
            setTimeMs(e.currentTarget.currentTime * 1000);
          }}
          onEnded={(e) => {
            setPlaying(false);
            setEnded(true);
            setTimeMs(e.currentTarget.currentTime * 1000);
          }}
          onSeeked={(e) => setTimeMs(e.currentTarget.currentTime * 1000)}
          onLoadedMetadata={(e) => (e.currentTarget.playbackRate = rate)}
        />
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <span aria-hidden className="text-small font-medium text-fg">
            Vitesse
          </span>
          <Segmented
            label="Vitesse de lecture"
            value={String(rate)}
            options={RATE_OPTIONS}
            onChange={(v) => changeRate(Number(v))}
            size="sm"
            className="font-mono"
          />
        </div>
        {/* §11 : les sous-titres karaoké restent `aria-live="off"`, le texte intégral est ici. */}
        <details className="group/transcript border-t border-border pt-1">
          <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 text-small font-medium text-fg select-none [&::-webkit-details-marker]:hidden">
            <span className="min-w-0 flex-1">Texte intégral</span>
            <IconChevronDown
              size={16}
              className="shrink-0 text-fg-muted transition-transform duration-200 ease-[cubic-bezier(.2,.8,.2,1)] group-open/transcript:rotate-180"
            />
          </summary>
          <p className="pb-1 text-body text-fg">{transcript}</p>
        </details>
      </Card>
    </>
  );

  return (
    <>
      {back}
      <CapsuleLayout header={header} aside={aside}>
        <QuizSection quiz={sb.quiz} highlight={ended} />
        {cta}
        {isDev && (
          <DevDetails>
            <DevRow label="Position">
              {sec1(timeMs)} / {sec1(sb.totalDurationMs)} · scène {sceneIndex + 1}/{sb.scenes.length}
            </DevRow>
            <Checks metrics={metrics} storyboard={sb} episode={episode} />
            <details className="mt-2">
              <summary className="flex min-h-11 cursor-pointer items-center font-semibold text-fg">Script annoté et SSML</summary>
              <p className="whitespace-pre-wrap">{sb.annotatedScript}</p>
              <pre className="mt-2 overflow-x-auto font-mono text-mono break-all whitespace-pre-wrap text-fg-muted">
                {sb.ssmlWithSub}
              </pre>
            </details>
            <Button
              type="button"
              variant="secondary"
              size="sm"
              onClick={devRegenerate}
              loading={busy}
              loadingLabel="Relance…"
              icon={<IconRefresh size={16} />}
              className="mt-2 self-start font-sans"
            >
              Régénérer la capsule
            </Button>
          </DevDetails>
        )}
      </CapsuleLayout>
    </>
  );
}

/** Eyebrow « CAPSULE · 58 s » (durée en mono) et titre de la capsule (h1 unique). */
function EpisodeHeader({ eyebrow, duration: d, children }: { eyebrow: string; duration: string; children: string }) {
  return (
    <header className="flex flex-col gap-1">
      <p className="text-eyebrow text-fg-muted uppercase">
        {eyebrow}
        {d && (
          <>
            {" · "}
            <span className="font-mono tracking-normal normal-case tnum">{d}</span>
          </>
        )}
      </p>
      <h1 className="font-display text-display text-fg lg:text-display-lg">{fr(children)}</h1>
    </header>
  );
}

/**
 * Mobile : en-tête, aperçu, puis le reste. Desktop : 2 colonnes, l'aperçu et l'audio
 * collent à gauche (360 px), titre, quiz, CTA et détails à droite.
 */
function CapsuleLayout({ header, aside, children }: { header: ReactNode; aside: ReactNode; children?: ReactNode }) {
  return (
    <div className="grid gap-6 lg:grid-cols-[360px_minmax(0,1fr)] lg:gap-x-12">
      <div className="lg:col-start-2 lg:row-start-1">{header}</div>
      <div className="flex flex-col gap-4 lg:sticky lg:top-10 lg:col-start-1 lg:row-span-2 lg:row-start-1 lg:self-start">
        {aside}
      </div>
      <div className="flex min-w-0 flex-col gap-6 lg:col-start-2">{children}</div>
    </div>
  );
}

function QuizSection({ quiz, highlight }: { quiz: Parameters<typeof Quiz>[0]["quiz"]; highlight: boolean }) {
  return (
    <section aria-labelledby="capsule-quiz" className="flex flex-col gap-3">
      <h2 id="capsule-quiz" className="font-display text-title text-fg">
        Quiz
      </h2>
      <Quiz quiz={quiz} highlight={highlight} />
    </section>
  );
}

function SceneVisual({ scene, timeMs }: { scene: StoryboardScene; timeMs: number }) {
  if ((scene.visualType === "diagram" || scene.visualType === "illustration") && scene.diagramUrl) {
    const isIllustration = scene.visualType === "illustration";
    const cam = scene.cameraMotion ?? { fromScale: 1, toScale: 1, focusX: 50, focusY: 50 };
    const span = Math.max(1, scene.endMs - scene.startMs);
    const p = Math.min(1, Math.max(0, (timeMs - scene.startMs) / span));
    const scale = cam.fromScale + (cam.toScale - cam.fromScale) * p;
    return (
      <div className={`absolute inset-0 flex items-center justify-center ${isIllustration ? "bg-player-surface" : "bg-white"}`}>
        {/* eslint-disable-next-line @next/next/no-img-element -- WebP/PNG déjà optimisé sur R2 */}
        <img
          src={scene.diagramUrl}
          crossOrigin="anonymous"
          alt={scene.calloutLabel ?? (isIllustration ? "Illustration du concept" : "Schéma du cours")}
          className="max-h-full max-w-full object-contain"
          style={{ transform: `scale(${scale})`, transformOrigin: `${cam.focusX}% ${cam.focusY}%` }}
        />
      </div>
    );
  }
  if (scene.visualType === "comparison_card" && scene.comparison) {
    const c = scene.comparison;
    return (
      <div className="absolute inset-0 grid grid-cols-2 gap-2 p-4 pt-28 text-small">
        {[
          [c.leftTitle, c.leftItems],
          [c.rightTitle, c.rightItems],
        ].map(([title, items], k) => (
          <div key={k} className="rounded-[var(--radius-btn)] border border-player-line bg-player-surface-2 p-2">
            <p className="mb-2 font-bold text-player-text">{fr(title as string)}</p>
            <ul className="flex flex-col gap-1 text-player-muted">
              {(items as string[]).map((it) => (
                <li key={it}>{fr(it)}</li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    );
  }
  return (
    <div className="absolute inset-0 flex items-center justify-center p-6">
      <p className="text-center font-display text-[1.75rem] leading-tight font-extrabold text-player-text">
        {scene.highlightText ? fr(scene.highlightText) : null}
      </p>
    </div>
  );
}

type Status = "ok" | "warn" | undefined;
const check = (v: boolean | undefined): Status => (v === undefined ? undefined : v ? "ok" : "warn");

/** Contrôles de fin de phase 2, en lignes clé / valeur (IconCheck / IconAlert au lieu des emoji). */
function Checks({
  metrics,
  storyboard,
  episode,
}: {
  metrics: Record<string, unknown>;
  storyboard: GeneratedStoryboard;
  episode: EpisodeForUser;
}) {
  const tts = (metrics.tts ?? {}) as {
    verdict?: { ok: boolean; fails: string[]; markCoveragePct?: number } | null;
    usedFallback?: boolean;
  };
  const unannotated = (metrics.unannotatedTerms as string[] | undefined) ?? [];
  const generated = metrics.generatedDiagrams as
    | {
        proposed: number;
        kept: number;
        rejected: number;
        details?: {
          ref: string;
          ok: boolean;
          unsupportedNodes: string[];
          unsupportedEdges: string[];
          /** Absent des capsules générées avant la vérification des titres / bilans / compartiments. */
          unsupportedElements?: string[];
          error?: string;
        }[];
      }
    | undefined;
  return (
    <>
      <p className="mt-2 font-semibold text-fg">Contrôles phase 2</p>
      <DevRow label="Mots" status={check(metrics.wordsInRange as boolean | undefined)}>
        {String(metrics.words ?? "?")} (cible 150–210) · {storyboard.scenes.length} scènes
      </DevRow>
      <DevRow label="Accroche" status={check(metrics.hookUnder5s as boolean | undefined)}>
        {sec1(storyboard.hookEndMs)} (cible &lt; 5{NBSP}s)
      </DevRow>
      <DevRow label="Seuils S.3" status={check(tts.verdict?.ok)}>
        marks {tts.verdict?.markCoveragePct ?? "?"}
        {" "}%{tts.verdict?.fails.length ? ` · ${tts.verdict.fails.join(", ")}` : ""}
        {tts.usedFallback ? " (repli TTS utilisé)" : ""}
      </DevRow>
      {generated && (
        <DevRow label="Schémas générés" status={check(generated.rejected === 0)}>
          {generated.kept}/{generated.proposed} retenus après vérification de fidélité
          {generated.details
            ?.filter((d) => !d.ok)
            .map(
              (d) =>
                ` · ${d.ref} refusé (${
                  [...d.unsupportedNodes, ...d.unsupportedEdges, ...(d.unsupportedElements ?? [])].join(", ") || d.error || "erreur"
                })`,
            )
            .join("")}
        </DevRow>
      )}
      <DevRow label="Termes non annotés" status={check(unannotated.length === 0)}>
        {unannotated.length ? unannotated.join(", ") : "aucun"}
      </DevRow>
      <DevRow label="Voix">{episode.ttsVoice ?? "?"}</DevRow>
      <DevRow label="Modèle">{episode.modelUsed ?? "?"}</DevRow>
      <DevRow label="Coût">{usd(episode.costUsd)}</DevRow>
      <p className="text-fg-muted">
        À l&apos;oreille{NBSP}: prononciation et calage du surlignage à 1× et 1,25×.
      </p>
    </>
  );
}
