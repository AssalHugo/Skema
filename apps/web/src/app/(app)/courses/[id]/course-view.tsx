"use client";
import { AnimatePresence, motion } from "framer-motion";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { Alert } from "@/components/ui/alert";
import { Button, buttonClass } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { DevDetails, DevRow } from "@/components/ui/dev-details";
import { ConfirmDialog } from "@/components/ui/dialog";
import {
  IconAlert,
  IconChevronDown,
  IconChevronRight,
  IconCircleDashed,
  IconPlay,
  IconRefresh,
  IconSparkles,
  IconTrash,
  IconUpload,
  IconYoutube,
} from "@/components/ui/icons";
import { Menu } from "@/components/ui/menu";
import { LiveDot, ProgressBar, Stepper } from "@/components/ui/progress";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusPill } from "@/components/ui/status-pill";
import { useToast } from "@/components/ui/toast";
import type { CourseOverview } from "@/lib/courses";
import { courseShortName, courseTab } from "@/lib/ui/course-color";
import { NBSP, NNBSP, nf, pct, plural } from "@/lib/ui/fr";

const POLL_MS = 4000;

const EPISODE_BUSY = new Set(["pending", "scripting", "tts"]);

const STRUCTURE_LABEL: Record<string, string> = {
  outline: "signets du PDF",
  headings: "titres «\u00a0Chapitre …\u00a0» détectés",
  fixed: "tranches régulières (aucune structure détectée)",
  single: "document court",
};

const usd = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "USD", maximumFractionDigits: 3 });

/** Au-delà, la liste des capsules d'un chapitre est repliée par défaut. */
const OPEN_MAX = 4;

type Chapter = CourseOverview["chapters"][number];

const chapterNumber = (c: Chapter) => c.orderIndex + 1;
const readyCount = (c: Chapter) => c.episodes.filter((e) => e.status === "ready").length;
const hasReady = (c: Chapter) => c.episodes.some((e) => e.status === "ready");

/** « 23 capsules prêtes sur 31 » (« 1 capsule prête sur 4 »). */
const readyText = (ready: number, total: number) =>
  `${plural(ready, "capsule prête", "capsules prêtes")} sur ${nf.format(total)}`;

/** « La fabrique de capsules fait une pause jusqu'au 1ᵉʳ janvier. … » (1ᵉʳ du mois suivant). */
function budgetPauseText(now = new Date()): string {
  const next = new Date(now.getFullYear(), now.getMonth() + 1, 1);
  const month = new Intl.DateTimeFormat("fr-FR", { month: "long" }).format(next);
  return `La fabrique de capsules fait une pause jusqu'au 1ᵉʳ${NBSP}${month}. Tes capsules déjà prêtes restent disponibles.`;
}

/** Message en langage courant pour un refus de `POST /api/chapters/[id]/generate`. */
function generateErrorText(status: number): string {
  if (status === 402) return budgetPauseText();
  if (status === 409) return "Ce chapitre est déjà en préparation.";
  return "La génération n'a pas pu démarrer. Réessaie dans quelques minutes.";
}

/** Annonce sr-only d'une transition de statut de chapitre (seulement Prêt et Échec). */
function transitionText(c: Chapter): string | null {
  if (c.status === "ready") return `Chapitre ${chapterNumber(c)}, ${c.title}${NBSP}: capsules prêtes.`;
  if (c.status === "failed") return `Chapitre ${chapterNumber(c)}${NBSP}: la préparation a échoué.`;
  return null;
}

export function CourseView({ initial, isDev }: { initial: CourseOverview; isDev: boolean }) {
  const toast = useToast();
  const router = useRouter();
  const [data, setData] = useState(initial);
  const [error, setError] = useState<string | null>(null);
  const [batchMode, setBatchMode] = useState(false);
  const [submitting, setSubmitting] = useState<Record<string, boolean>>({});
  const [announcement, setAnnouncement] = useState("");
  const [flashIds, setFlashIds] = useState<ReadonlySet<string>>(() => new Set());
  const [confirm, setConfirm] = useState<{ id: string; title: string } | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const prevStatus = useRef(new Map(initial.chapters.map((c) => [c.id, c.status] as const)));
  const pollFailing = useRef(false);
  const { course, chapters } = data;
  const busy =
    course.status === "processing" ||
    chapters.some((c) => c.status === "processing" || c.episodes.some((e) => EPISODE_BUSY.has(e.status)));

  /** Applique un état frais et repère les transitions de chapitre (annonce + flash). */
  const applyData = useCallback((next: CourseOverview) => {
    const messages: string[] = [];
    const nowReady: string[] = [];
    for (const c of next.chapters) {
      const before = prevStatus.current.get(c.id);
      if (before !== undefined && before !== c.status) {
        const text = transitionText(c);
        if (text) messages.push(text);
        if (c.status === "ready") nowReady.push(c.id);
      }
    }
    prevStatus.current = new Map(next.chapters.map((c) => [c.id, c.status] as const));
    if (messages.length > 0) setAnnouncement(messages.join(" "));
    setFlashIds((prev) => (nowReady.length === 0 && prev.size === 0 ? prev : new Set(nowReady)));
    setData(next);
  }, []);

  const refresh = useCallback(async () => {
    try {
      const res = await fetch(`/api/courses/${course.id}`, { cache: "no-store" });
      if (res.ok) applyData((await res.json()) as CourseOverview);
      if (res.status >= 500) throw new Error(`HTTP ${res.status}`);
      pollFailing.current = false;
    } catch {
      // Erreur réseau transitoire : le prochain poll reprendra. Un seul toast par série d'échecs.
      if (!pollFailing.current) {
        pollFailing.current = true;
        toast.show({ text: "Impossible de joindre le serveur. Je réessaie dans quelques secondes.", tone: "danger" });
      }
    }
  }, [course.id, applyData, toast]);

  useEffect(() => {
    if (!busy) return;
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      await refresh();
      if (!cancelled) timer = setTimeout(tick, POLL_MS);
    };
    timer = setTimeout(tick, POLL_MS);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [busy, refresh]);

  async function generate(chapterId: string, force: boolean, title: string) {
    setError(null);
    setSubmitting((s) => ({ ...s, [chapterId]: true }));
    try {
      const qs = new URLSearchParams();
      if (force) qs.set("force", "1");
      if (batchMode) qs.set("batch", "1");
      const query = qs.toString();
      const res = await fetch(`/api/chapters/${chapterId}/generate${query ? `?${query}` : ""}`, { method: "POST" });
      if (res.ok) {
        toast.show({ text: `C'est parti pour ${title}. Je te préviens ici quand c'est prêt.` });
      } else {
        const raw = ((await res.json().catch(() => ({}))) as { error?: string }).error ?? `Erreur ${res.status}`;
        setError(raw);
        toast.show({ text: generateErrorText(res.status), tone: "danger" });
      }
      await refresh();
    } catch {
      setError("Impossible de contacter le serveur");
      toast.show({ text: "Impossible de joindre le serveur. Vérifie ta connexion et réessaie.", tone: "danger" });
    } finally {
      setSubmitting((s) => ({ ...s, [chapterId]: false }));
    }
  }

  async function confirmRegenerate() {
    if (!confirm) return;
    await generate(confirm.id, true, confirm.title);
    setConfirm(null);
  }

  async function removeCourse() {
    setDeleting(true);
    try {
      const res = await fetch(`/api/courses/${course.id}`, { method: "DELETE" });
      if (res.ok || res.status === 404) {
        toast.show({ text: `${course.title} a été supprimé.` });
        router.replace("/courses");
        router.refresh();
        return;
      }
      const body = (await res.json().catch(() => null)) as { error?: string } | null;
      toast.show({ text: body?.error ?? "La suppression a échoué. Réessaie dans un instant.", tone: "danger" });
    } catch {
      toast.show({ text: "Impossible de joindre le serveur. Vérifie ta connexion et réessaie.", tone: "danger" });
    }
    setDeleting(false);
    setDeleteOpen(false);
  }

  const totalEpisodes = chapters.reduce((n, c) => n + c.episodes.length, 0);
  const totalReady = chapters.reduce((n, c) => n + readyCount(c), 0);
  const canReviewCourse = chapters.some(hasReady);
  const reviewHref = `/feed?course=${course.id}`;
  const firstPendingId = chapters.find((c) => c.status === "pending")?.id;
  const showAside = course.status === "ready";

  const meta = [
    course.pageCount ? `${nf.format(course.pageCount)}${NBSP}p.` : null,
    course.status === "ready" ? plural(chapters.length, "chapitre", "chapitres") : null,
  ].filter(Boolean);

  const progressBlock =
    course.status !== "ready" ? null : totalEpisodes > 0 ? (
      <div className="flex flex-col gap-1.5">
        <ProgressBar
          value={(totalReady / totalEpisodes) * 100}
          label="Capsules prêtes du cours"
          valueText={readyText(totalReady, totalEpisodes)}
          tone="success"
          size={4}
          showValue={false}
        />
        <p className="text-small text-fg tnum">{readyText(totalReady, totalEpisodes)}</p>
      </div>
    ) : (
      <p className="text-small text-fg-muted">Aucune capsule pour l&apos;instant</p>
    );

  const reviewCourseButton = canReviewCourse ? (
    <Link href={reviewHref} className={buttonClass({ variant: "highlight", size: "lg", full: true })}>
      <IconPlay size={20} aria-hidden />
      Réviser tout le cours
    </Link>
  ) : null;

  return (
    <>
      <div aria-live="polite" aria-atomic="true" className="sr-only">
        {announcement}
      </div>

      <div className="flex flex-col gap-6 lg:grid lg:grid-cols-12 lg:items-start lg:gap-8">
        <div className="flex min-w-0 flex-col gap-6 lg:col-span-8">
          <Card as="section" tab={courseTab(course.id)} tabStyle="top" tabLabel={courseShortName(course.title)}>
            <div className="flex flex-col gap-3">
              <h1 className="font-display text-display break-words text-fg lg:text-display-lg">{course.title}</h1>
              {meta.length > 0 && <p className="font-mono text-mono text-fg-muted tnum">{meta.join(" · ")}</p>}
              <StatusPill kind="course" status={course.status} className="self-start" />
              {(progressBlock || reviewCourseButton) && (
                <div className={`flex flex-col gap-4 ${showAside ? "lg:hidden" : ""}`}>
                  {progressBlock}
                  {reviewCourseButton}
                </div>
              )}
            </div>
          </Card>

          {busy && <LiveDot label="Mise à jour automatique" />}

          {isDev && (
            <DevDetails>
              <DevRow label="Découpage">
                {STRUCTURE_LABEL[course.structureSource ?? ""] ?? course.structureSource ?? "—"}
              </DevRow>
              <DevRow label="Pages">{course.pageCount ?? "—"}</DevRow>
              <DevRow label="Chapitres">{chapters.length}</DevRow>
              <DevRow label="Lots">{chapters.reduce((n, c) => n + c.batches, 0)}</DevRow>
              <DevRow label="Capsules prêtes">
                {totalReady}/{totalEpisodes}
              </DevRow>
              {course.error && (
                <DevRow label="Erreur du cours" status="danger">
                  {course.error}
                </DevRow>
              )}
              {error && (
                <DevRow label="Dernière erreur API" status="danger">
                  {error}
                </DevRow>
              )}
              {course.status === "ready" && (
                <label className="mt-1 flex min-h-11 cursor-pointer items-center gap-3">
                  <input
                    type="checkbox"
                    checked={batchMode}
                    onChange={(e) => setBatchMode(e.target.checked)}
                    className="size-4 shrink-0 accent-primary"
                  />
                  <span>Mode économique Gemini Batch (−50{NNBSP}%, plus lent)</span>
                </label>
              )}
            </DevDetails>
          )}

          <section aria-labelledby="chapitres-titre" className="flex flex-col gap-3">
            <h2 id="chapitres-titre" className="font-display text-title text-fg">
              Chapitres
            </h2>
            {course.status === "processing" ? (
              <CourseProcessing />
            ) : course.status === "failed" ? (
              <Alert
                tone="danger"
                title={course.failure === "launch" ? "L'analyse n'a pas démarré" : "Document illisible"}
                action={
                  <Link href="/upload" className={buttonClass({ variant: "primary" })}>
                    <IconUpload size={20} aria-hidden />
                    Réimporter
                  </Link>
                }
              >
                {course.failure === "launch"
                  ? "Le serveur n'a pas pu lancer la lecture de ce document (panne passagère, ton fichier n'y est pour rien). Réimporte-le : ça devrait passer."
                  : "Je n'ai pas réussi à lire ce document. Essaie de le réexporter en PDF, puis réimporte-le."}
              </Alert>
            ) : (
              <ol className="flex flex-col gap-3">
                {chapters.map((c, i) => (
                  <motion.li
                    key={c.id}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ duration: 0.2, delay: Math.min(i, 10) * 0.03, ease: [0.2, 0.8, 0.2, 1] }}
                  >
                    <ChapterCard
                      chapter={c}
                      courseId={course.id}
                      courseReady={course.status === "ready"}
                      isDev={isDev}
                      flash={flashIds.has(c.id)}
                      submitting={Boolean(submitting[c.id])}
                      showHelp={c.id === firstPendingId}
                      onGenerate={(force) => void generate(c.id, force, c.title)}
                      onRegenerate={() => setConfirm({ id: c.id, title: c.title })}
                    />
                  </motion.li>
                ))}
              </ol>
            )}
            {course.status !== "processing" && (
              <Button variant="ghost" size="sm" className="self-start text-danger" onClick={() => setDeleteOpen(true)}>
                <IconTrash size={16} aria-hidden />
                Supprimer ce cours
              </Button>
            )}
          </section>
        </div>

        {showAside && (
          <aside aria-labelledby="reviser-titre" className="hidden lg:sticky lg:top-8 lg:col-span-4 lg:block">
            <Card className="flex flex-col gap-4">
              <h2 id="reviser-titre" className="text-eyebrow text-fg-muted uppercase">
                Réviser
              </h2>
              {progressBlock}
              {reviewCourseButton}
              {chapters.some(hasReady) && (
                <div className="flex flex-col gap-1 border-t border-border pt-3">
                  <h3 className="text-small font-bold text-fg">Par chapitre</h3>
                  <ul className="flex flex-col">
                    {chapters.filter(hasReady).map((c) => (
                      <li key={c.id} className="flex min-h-11 items-center gap-2">
                        <span className="min-w-0 flex-1 truncate text-small text-fg" title={c.title}>
                          <span className="font-mono text-mono text-fg-muted tnum">{chapterNumber(c)}.</span> {c.title}
                        </span>
                        <Link
                          href={`/feed?course=${course.id}&chapter=${c.id}`}
                          aria-label={`Réviser ${c.title}`}
                          className="grid size-11 shrink-0 place-items-center rounded-[var(--radius-btn)] text-fg transition-colors duration-100 hover:bg-surface-2 focus-visible:rounded-[var(--radius-btn)]!"
                        >
                          <IconPlay size={16} />
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </Card>
          </aside>
        )}
      </div>

      <ConfirmDialog
        open={confirm !== null}
        onClose={() => setConfirm(null)}
        onConfirm={() => void confirmRegenerate()}
        title={`Régénérer ce chapitre${NNBSP}?`}
        text="Les capsules actuelles seront remplacées par de nouvelles versions."
        confirmLabel="Régénérer"
        loading={confirm ? Boolean(submitting[confirm.id]) : false}
        loadingLabel="Relance…"
      />

      <ConfirmDialog
        open={deleteOpen}
        onClose={() => setDeleteOpen(false)}
        onConfirm={() => void removeCourse()}
        title={`Supprimer ce cours${NNBSP}?`}
        text="Le document, ses chapitres et ses capsules seront définitivement effacés, ainsi que ta progression sur ce cours."
        confirmLabel="Supprimer"
        loading={deleting}
        loadingLabel="Suppression…"
      />
    </>
  );
}

/** Cours en cours d'analyse : étapes, phrase rassurante et trois fiches fantômes. */
function CourseProcessing() {
  return (
    <div className="flex flex-col gap-3">
      <Card className="flex flex-col gap-4">
        <Stepper steps={["Envoi", "Lecture", "Chapitres"]} current={1} />
        <div className="flex flex-col gap-1">
          <p className="font-display text-heading text-fg">Je lis ton cours…</p>
          <p className="text-small text-fg-muted">Je repère les chapitres, ça prend une minute ou deux.</p>
        </div>
      </Card>
      <ol aria-busy="true" aria-label="Chapitres en cours de repérage" className="flex flex-col gap-3">
        {[0, 1, 2].map((i) => (
          <li key={i}>
            <Skeleton className="h-32" />
          </li>
        ))}
      </ol>
    </div>
  );
}

type ChapterCardProps = {
  chapter: Chapter;
  courseId: string;
  courseReady: boolean;
  isDev: boolean;
  flash: boolean;
  submitting: boolean;
  /** Aide « Ça prend quelques minutes… » : premier chapitre à générer seulement. */
  showHelp: boolean;
  onGenerate: (force: boolean) => void;
  onRegenerate: () => void;
};

function ChapterCard({
  chapter: c,
  courseId,
  courseReady,
  isDev,
  flash,
  submitting,
  showHelp,
  onGenerate,
  onRegenerate,
}: ChapterCardProps) {
  const ready = readyCount(c);
  const total = c.episodes.length;
  const titleId = `chapitre-${c.id}`;
  const cut = c.metrics?.cutTextRatio;

  return (
    <Card as="article" variant={c.status === "pending" ? "dashed" : "plain"} flash={flash}>
      <div className="flex flex-col gap-3">
        <div className="flex items-start gap-2">
          <div className="flex min-w-0 flex-1 flex-col gap-1 pt-1">
            <p className="text-eyebrow text-fg-muted uppercase">
              CH.{NBSP}
              {chapterNumber(c)} <span aria-hidden>·</span>{" "}
              <span className="font-mono text-mono font-medium tracking-normal normal-case tnum">
                p.{NBSP}
                {c.pageStart}–{c.pageEnd}
              </span>
            </p>
            <h3 id={titleId} className="font-display text-heading break-words text-fg">
              {c.title}
            </h3>
          </div>
          {courseReady && c.status === "ready" && (
            <Menu
              label={`Plus d'actions pour ${c.title}`}
              title={c.title}
              className="-mt-1 -mr-2"
              items={[
                { label: "Régénérer les capsules…", icon: <IconRefresh size={20} />, onSelect: onRegenerate, disabled: submitting },
              ]}
            />
          )}
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <AnimatePresence mode="wait" initial={false}>
            <motion.span
              key={c.status}
              className="inline-flex"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.08 }}
            >
              <StatusPill kind="chapter" status={c.status} progress={{ ready, total }} />
            </motion.span>
          </AnimatePresence>
          {c.status === "ready" && (c.concepts > 0 || c.diagrams > 0) && (
            <span className="text-small text-fg-muted tnum">
              {plural(c.concepts, "notion", "notions")} · {plural(c.diagrams, "schéma", "schémas")}
            </span>
          )}
        </div>

        {c.status === "processing" && (
          <ProgressBar
            value={total > 0 ? (ready / total) * 100 : null}
            label={`Préparation du chapitre ${chapterNumber(c)}`}
            valueText={total > 0 ? readyText(ready, total) : "Préparation…"}
            tone="success"
            size={4}
            showValue={false}
          />
        )}

        {c.status === "failed" && <Alert tone="danger">La préparation a échoué. Tu peux réessayer.</Alert>}

        {/* Action principale unique, selon le statut (§8.5). */}
        {c.status === "ready" && hasReady(c) && (
          <Link
            href={`/feed?course=${courseId}&chapter=${c.id}`}
            className={buttonClass({ variant: "highlight", size: "md", full: true })}
          >
            <IconPlay size={20} aria-hidden />
            Réviser ce chapitre
          </Link>
        )}
        {courseReady && c.status === "pending" && (
          <div className="flex flex-col gap-2">
            <Button
              type="button"
              variant="primary"
              full
              icon={<IconSparkles size={20} />}
              loading={submitting}
              loadingLabel="Lancement…"
              onClick={() => onGenerate(false)}
            >
              Générer les capsules
            </Button>
            {showHelp && <p className="text-small text-fg-muted">{"Ça prend quelques minutes, tu peux fermer l'app."}</p>}
          </div>
        )}
        {courseReady && c.status === "failed" && (
          <Button
            type="button"
            variant="primary"
            full
            icon={<IconRefresh size={20} />}
            loading={submitting}
            loadingLabel="Relance…"
            onClick={() => onGenerate(false)}
          >
            Réessayer
          </Button>
        )}

        {(c.episodes.length > 0 || c.clips.length > 0) && <CapsuleList chapter={c} />}

        {isDev && (
          <DevDetails
            inline
            title={[
              plural(c.pages, "page", "pages"),
              plural(c.batches, "lot", "lots"),
              cut !== undefined ? `légendes ${pct(cut * 100)}` : null,
            ]
              .filter(Boolean)
              .join(" · ")}
          >
            <DevRow label="Pages">
              {c.pageStart}–{c.pageEnd} ({c.pages})
            </DevRow>
            <DevRow label="Lots">{c.batches}</DevRow>
            {cut !== undefined && (
              <DevRow label="Légendes coupées" status={c.metrics?.verdict?.ok === false ? "warn" : "ok"}>
                {pct(cut * 100)}
              </DevRow>
            )}
            {c.metrics?.verdict && c.metrics.verdict.fails.length > 0 && (
              <DevRow label="Contrôles phase 2" status="warn">
                {c.metrics.verdict.fails.join(", ")}
              </DevRow>
            )}
            {c.metrics?.figures !== undefined && (
              <DevRow label="Figures">
                {c.metrics.figures}
                {c.metrics.cropped !== undefined ? ` (${c.metrics.cropped} recadrées)` : ""}
              </DevRow>
            )}
            {c.metrics?.costUsd !== undefined && <DevRow label="Coût">{usd.format(c.metrics.costUsd)}</DevRow>}
            {c.clips.length > 0 && (
              <DevRow label="Extraits YouTube">
                {c.clips.filter((e) => e.status === "ready").length} pour {c.concepts} concepts
              </DevRow>
            )}
            {c.error && (
              <DevRow label="Erreur brute" status="danger">
                {c.error}
              </DevRow>
            )}
            {c.episodes
              .filter((e) => e.error)
              .map((e) => (
                <DevRow key={e.id} label={`Capsule «${NBSP}${e.title}${NBSP}»`} status="danger">
                  {e.error}
                </DevRow>
              ))}
            {courseReady && c.status !== "processing" && (
              <Button
                type="button"
                variant="secondary"
                size="sm"
                className="mt-1 self-start"
                icon={<IconRefresh size={16} />}
                loading={submitting}
                loadingLabel="Lancement…"
                onClick={() => onGenerate(true)}
              >
                Régénérer (force)
              </Button>
            )}
          </DevDetails>
        )}
      </div>
    </Card>
  );
}

const ROW = "flex min-h-12 items-center gap-3 rounded-[var(--radius-field)] px-2 -mx-2";
const ROW_LINK = `${ROW} transition-colors duration-100 hover:bg-surface-2 focus-visible:rounded-[var(--radius-field)]!`;

/** Capsules et extraits d'un chapitre, en accordéon ouvert par défaut s'il y en a peu. */
function CapsuleList({ chapter: c }: { chapter: Chapter }) {
  const count = c.episodes.length + c.clips.length;
  const [open, setOpen] = useState(() => count <= OPEN_MAX);

  return (
    <details open={open} onToggle={(e) => setOpen(e.currentTarget.open)} className="group/caps border-t border-border pt-1">
      <summary className="-mx-2 flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-[var(--radius-field)] px-2 select-none hover:bg-surface-2 focus-visible:rounded-[var(--radius-field)]! [&::-webkit-details-marker]:hidden">
        <span className="min-w-0 flex-1 text-small font-bold text-fg">
          Capsules <span className="tnum">({nf.format(c.episodes.length)})</span>
          {c.clips.length > 0 && (
            <span className="font-normal text-fg-muted"> · {plural(c.clips.length, "extrait vidéo", "extraits vidéo")}</span>
          )}
        </span>
        <IconChevronDown
          size={20}
          className="shrink-0 text-fg-muted transition-transform duration-200 ease-[cubic-bezier(.2,.8,.2,1)] group-open/caps:rotate-180"
        />
      </summary>
      <ul className="flex flex-col pb-1">
        {c.episodes.map((e) => {
          const clickable = e.status === "ready" || e.status === "failed";
          const icon =
            e.status === "ready" ? (
              <IconPlay size={16} className="shrink-0 text-primary" />
            ) : e.status === "failed" ? (
              <IconAlert size={16} className="shrink-0 text-danger" />
            ) : (
              <IconCircleDashed size={16} className="shrink-0 text-fg-muted" />
            );
          const body = (
            <>
              {icon}
              <span className={`min-w-0 flex-1 truncate text-small ${clickable ? "text-fg" : "text-fg-muted"}`}>
                {e.title}
              </span>
              <StatusPill kind="episode" status={e.status} durationSec={e.durationSec} size="sm" />
            </>
          );
          return (
            <li key={e.id}>
              {clickable ? (
                <Link href={`/episodes/${e.id}`} className={ROW_LINK}>
                  {body}
                  <IconChevronRight size={16} className="shrink-0 text-fg-muted" />
                </Link>
              ) : (
                <div className={ROW}>{body}</div>
              )}
            </li>
          );
        })}
        {c.clips.map((e) => (
          <li key={e.id}>
            <Link href={`/episodes/${e.id}`} className={ROW_LINK}>
              <IconYoutube size={16} className="shrink-0 text-fg-muted" />
              <span className="min-w-0 flex-1 truncate text-small text-fg">
                <span className="text-fg-muted">Extrait vidéo · </span>
                {e.title}
              </span>
              <StatusPill kind="episode" status={e.status} durationSec={e.durationSec} size="sm" />
              <IconChevronRight size={16} className="shrink-0 text-fg-muted" />
            </Link>
          </li>
        ))}
      </ul>
    </details>
  );
}
