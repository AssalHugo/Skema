/** Lectures des cours d'un utilisateur (pages et API). */
import "server-only";
import { and, asc, count, desc, eq, inArray, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { feedEnv } from "@/lib/env";

const { courses, chapters, concepts, courseDiagrams, episodes, userProgress } = schema;

/** Erreur posée sur un cours quand la tâche d'ingestion n'a pas pu être déclenchée. */
export const COURSE_LAUNCH_ERROR = "Déclenchement de l'ingestion impossible";

/**
 * Cause d'échec affichable à toutes et tous (contrairement à `error`, réservé aux devs) :
 * `launch` = l'analyse n'a pas pu démarrer (panne passagère), `read` = le document n'a pas été lu.
 */
export type CourseFailure = "launch" | "read";

export function courseFailure(status: string, error: string | null): CourseFailure | null {
  if (status !== "failed") return null;
  return error === COURSE_LAUNCH_ERROR ? "launch" : "read";
}

export type ChapterMetrics = {
  figures?: number;
  cropped?: number;
  cutTextRatio?: number;
  invalidBoxRatio?: number;
  concepts?: number;
  costUsd?: number;
  verdict?: { ok: boolean; fails: string[] };
};

export async function listCourses(userId: string) {
  return getDb()
    .select({
      id: courses.id,
      title: courses.title,
      status: courses.status,
      pageCount: courses.pageCount,
      createdAt: courses.createdAt,
    })
    .from(courses)
    .where(eq(courses.userId, userId))
    .orderBy(desc(courses.createdAt))
    .limit(50);
}

/** Seuil (en %) au-delà duquel une capsule compte comme vue, comme dans le tri du feed. */
const SEEN_PCT = 90;

export type CourseStudyStats = {
  courseId: string;
  /** Capsules prêtes (générées, plus extraits YouTube si le feed les mélange). */
  ready: number;
  /** Capsules regardées jusqu'au bout (≥ 90 %). */
  seen: number;
  /** Révisions dues maintenant (`next_review_at <= now()`). */
  due: number;
  /**
   * Capsules nouvelles ou pas finies (< 90 %) et non dues : la 2ᵉ catégorie du tri de
   * `getFeedForUser`. `due + fresh` est donc ce que `/feed` place en tête.
   */
  fresh: number;
  /** Durée cumulée des révisions dues, en secondes (60 s si la durée est inconnue). */
  dueSec: number;
  /** Durée cumulée des capsules `fresh`, en secondes (60 s si la durée est inconnue). */
  freshSec: number;
  /** Quiz réussis / quiz répondus. */
  quizCorrect: number;
  quizAnswered: number;
};

/** Progression par cours pour l'accueil : capsules prêtes, vues, révisions dues, quiz. */
export async function getStudyStats(userId: string): Promise<CourseStudyStats[]> {
  const engines =
    feedEnv().FEED_GENERATED_PER_YOUTUBE > 0
      ? (["generated", "youtube_clip", "youtube_short"] as const)
      : (["generated"] as const);
  // Mêmes catégories que le tri de `getFeedForUser` : 0 = dues, 1 = jamais terminées (non dues).
  const dueCond = sql`${userProgress.nextReviewAt} is not null and ${userProgress.nextReviewAt} <= now()`;
  const freshCond = sql`not (${dueCond}) and coalesce(${userProgress.watchedPct}, 0) < ${SEEN_PCT}`;
  // Durée réelle : `duration_sec`, sinon la longueur du segment YouTube, sinon 60 s (comme `feedItemDurationMs`).
  const durSec = sql`coalesce(${episodes.durationSec}, case when ${episodes.engineType} <> 'generated' then ${episodes.ytEndSec} - coalesce(${episodes.ytStartSec}, 0) end, 60)`;
  // Mêmes capsules que celles que `getFeedForUser` sait jouer : un concept, et un storyboard
  // (générée) ou un segment complet (YouTube). Sinon les chiffres ne correspondraient pas au feed.
  const playable = sql`${episodes.conceptId} is not null and (
    (${episodes.engineType} = 'generated' and ${episodes.storyboardJson} is not null)
    or (${episodes.engineType} <> 'generated' and ${episodes.youtubeVideoId} is not null and ${episodes.ytEndSec} is not null)
  )`;
  const rows = await getDb()
    .select({
      courseId: episodes.courseId,
      ready: count(),
      seen: sql<number>`count(*) filter (where coalesce(${userProgress.watchedPct}, 0) >= ${SEEN_PCT})`,
      due: sql<number>`count(*) filter (where ${dueCond})`,
      fresh: sql<number>`count(*) filter (where ${freshCond})`,
      dueSec: sql<number>`coalesce(sum(${durSec}) filter (where ${dueCond}), 0)::float8`,
      freshSec: sql<number>`coalesce(sum(${durSec}) filter (where ${freshCond}), 0)::float8`,
      quizCorrect: sql<number>`count(*) filter (where ${userProgress.quizCorrect} is true)`,
      quizAnswered: sql<number>`count(*) filter (where ${userProgress.quizCorrect} is not null)`,
    })
    .from(episodes)
    .innerJoin(courses, eq(episodes.courseId, courses.id))
    .leftJoin(userProgress, and(eq(userProgress.episodeId, episodes.id), eq(userProgress.userId, userId)))
    .where(
      and(eq(courses.userId, userId), eq(episodes.status, "ready"), inArray(episodes.engineType, [...engines]), playable),
    )
    .groupBy(episodes.courseId);
  return rows.map((r) => ({
    // Jointure interne sur `courses` : jamais nul ici.
    courseId: r.courseId ?? "",
    ready: Number(r.ready),
    seen: Number(r.seen),
    due: Number(r.due),
    fresh: Number(r.fresh),
    dueSec: Number(r.dueSec),
    freshSec: Number(r.freshSec),
    quizCorrect: Number(r.quizCorrect),
    quizAnswered: Number(r.quizAnswered),
  }));
}

export async function getCourseOverview(userId: string, courseId: string) {
  const db = getDb();
  const course = await db.query.courses.findFirst({
    where: and(eq(courses.id, courseId), eq(courses.userId, userId)),
    columns: {
      id: true,
      title: true,
      discipline: true,
      status: true,
      error: true,
      pageCount: true,
      structureSource: true,
    },
  });
  if (!course) return null;

  const [rows, conceptCounts, diagramCounts, capsules, clips] = await Promise.all([
    db
      .select({
        id: chapters.id,
        title: chapters.title,
        orderIndex: chapters.orderIndex,
        pageStart: chapters.pageStart,
        pageEnd: chapters.pageEnd,
        status: chapters.status,
        error: chapters.error,
        metrics: chapters.metrics,
        batches: chapters.batches,
      })
      .from(chapters)
      .where(eq(chapters.courseId, courseId))
      .orderBy(asc(chapters.orderIndex)),
    db
      .select({ chapterId: concepts.chapterId, n: count() })
      .from(concepts)
      .where(eq(concepts.courseId, courseId))
      .groupBy(concepts.chapterId),
    db
      .select({ chapterId: courseDiagrams.chapterId, n: count() })
      .from(courseDiagrams)
      .where(eq(courseDiagrams.courseId, courseId))
      .groupBy(courseDiagrams.chapterId),
    db
      .select({
        id: episodes.id,
        chapterId: concepts.chapterId,
        title: episodes.title,
        status: episodes.status,
        durationSec: episodes.durationSec,
        error: episodes.error,
      })
      .from(episodes)
      .innerJoin(concepts, eq(episodes.conceptId, concepts.id))
      .where(and(eq(episodes.courseId, courseId), eq(episodes.engineType, "generated")))
      .orderBy(asc(concepts.orderIndex)),
    // Extraits YouTube (moteur 1, phase 4).
    db
      .select({
        id: episodes.id,
        chapterId: concepts.chapterId,
        title: episodes.title,
        status: episodes.status,
        durationSec: episodes.durationSec,
        relevanceScore: episodes.relevanceScore,
      })
      .from(episodes)
      .innerJoin(concepts, eq(episodes.conceptId, concepts.id))
      .where(and(eq(episodes.courseId, courseId), inArray(episodes.engineType, ["youtube_clip", "youtube_short"])))
      .orderBy(asc(concepts.orderIndex)),
  ]);
  const byChapter = (list: { chapterId: string | null; n: number }[]) =>
    new Map(list.map((r) => [r.chapterId, Number(r.n)]));
  const nConcepts = byChapter(conceptCounts);
  const nDiagrams = byChapter(diagramCounts);

  return {
    course: { ...course, failure: courseFailure(course.status, course.error) },
    chapters: rows.map(({ batches, metrics, ...c }) => ({
      ...c,
      pages: c.pageEnd - c.pageStart + 1,
      batches: batches.length,
      concepts: nConcepts.get(c.id) ?? 0,
      diagrams: nDiagrams.get(c.id) ?? 0,
      metrics: (metrics ?? null) as ChapterMetrics | null,
      episodes: capsules
        .filter((e) => e.chapterId === c.id)
        .map((e) => ({ id: e.id, title: e.title, status: e.status, durationSec: e.durationSec, error: e.error })),
      clips: clips
        .filter((e) => e.chapterId === c.id)
        .map((e) => ({ id: e.id, title: e.title, status: e.status, durationSec: e.durationSec, relevanceScore: e.relevanceScore })),
    })),
  };
}

export type CourseOverview = NonNullable<Awaited<ReturnType<typeof getCourseOverview>>>;

export type DeleteCourseResult = { deleted: true; r2Keys: string[] } | { deleted: false; reason: "not_found" | "busy" };

/**
 * Supprime un cours et tout ce qui en dépend (chapitres, concepts, schémas, capsules : FK en
 * cascade). Refusé pendant une analyse en cours, pour ne pas laisser une tâche écrire dans le
 * vide. Renvoie les clés R2 du cours, que l'appelant efface ensuite.
 */
export async function deleteCourse(userId: string, courseId: string): Promise<DeleteCourseResult> {
  const db = getDb();
  const course = await db.query.courses.findFirst({
    where: and(eq(courses.id, courseId), eq(courses.userId, userId)),
    columns: { status: true, sourceR2Key: true, pdfR2Key: true },
  });
  if (!course) return { deleted: false, reason: "not_found" };
  if (course.status === "processing") return { deleted: false, reason: "busy" };

  const [chapterRows, diagramRows, audioRows] = await Promise.all([
    db
      .select({ status: chapters.status, batches: chapters.batches })
      .from(chapters)
      .where(eq(chapters.courseId, courseId)),
    db.select({ key: courseDiagrams.r2ImageKey }).from(courseDiagrams).where(eq(courseDiagrams.courseId, courseId)),
    db.select({ key: episodes.audioR2Key }).from(episodes).where(eq(episodes.courseId, courseId)),
  ]);
  if (chapterRows.some((c) => c.status === "processing")) return { deleted: false, reason: "busy" };

  const removed = await db
    .delete(courses)
    .where(and(eq(courses.id, courseId), eq(courses.userId, userId), sql`${courses.status} <> 'processing'`))
    .returning({ id: courses.id });
  if (!removed.length) return { deleted: false, reason: "busy" };

  const keys = new Set<string>([course.sourceR2Key]);
  if (course.pdfR2Key) keys.add(course.pdfR2Key);
  for (const c of chapterRows) for (const b of c.batches) if (b.r2Key) keys.add(b.r2Key);
  for (const d of diagramRows) keys.add(d.key);
  for (const a of audioRows) if (a.key) keys.add(a.key);
  return { deleted: true, r2Keys: [...keys] };
}
