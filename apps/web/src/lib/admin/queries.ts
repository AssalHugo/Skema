import "server-only";
import { desc, eq, max } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";

export interface AdminCourseSummary {
  id: string;
  title: string;
  discipline: string | null;
  pageCount: number;
  status: "processing" | "ready" | "failed";
  createdAt: Date;
  totalChapters: number;
  readyChapters: number;
  readyEpisodes: number;
  watchedEpisodes: number;
  totalReviews: number;
  quizAnswered: number;
  quizCorrect: number;
  likedCount: number;
  lastActivityAt: Date | null;
}

export interface AdminRecentActivity {
  episodeId: string;
  episodeTitle: string;
  courseId: string | null;
  courseTitle: string | null;
  engineType: "generated" | "youtube_short" | "youtube_clip";
  watchedPct: number;
  quizCorrect: boolean | null;
  liked: boolean;
  reviewCount: number;
  nextReviewAt: Date | null;
  updatedAt: Date;
}

export interface AdminUserSummary {
  id: string;
  name: string;
  email: string;
  createdAt: Date;
  lastLoginAt: Date | null;
  lastActivityAt: Date | null;
  totals: {
    courses: number;
    readyCourses: number;
    chapters: number;
    readyChapters: number;
    readyEpisodes: number;
    watchedEpisodes: number;
    totalReviews: number;
    quizAnswered: number;
    quizCorrect: number;
    likedCount: number;
    dueReviews: number;
  };
  courses: AdminCourseSummary[];
  recentActivity: AdminRecentActivity[];
}

export async function getAdminOverview(): Promise<AdminUserSummary[]> {
  const db = getDb();
  const now = new Date();

  const [users, lastLogins, allCourses, allChapters, allEpisodes, allProgress] = await Promise.all([
    db
      .select({
        id: schema.user.id,
        name: schema.user.name,
        email: schema.user.email,
        createdAt: schema.user.createdAt,
      })
      .from(schema.user)
      .orderBy(schema.user.createdAt),
    db
      .select({
        userId: schema.session.userId,
        lastLoginAt: max(schema.session.createdAt),
      })
      .from(schema.session)
      .groupBy(schema.session.userId),
    db
      .select({
        id: schema.courses.id,
        userId: schema.courses.userId,
        title: schema.courses.title,
        discipline: schema.courses.discipline,
        pageCount: schema.courses.pageCount,
        status: schema.courses.status,
        createdAt: schema.courses.createdAt,
      })
      .from(schema.courses)
      .orderBy(desc(schema.courses.createdAt)),
    db
      .select({
        courseId: schema.chapters.courseId,
        status: schema.chapters.status,
      })
      .from(schema.chapters),
    db
      .select({
        id: schema.episodes.id,
        courseId: schema.episodes.courseId,
        status: schema.episodes.status,
      })
      .from(schema.episodes),
    db
      .select({
        userId: schema.userProgress.userId,
        episodeId: schema.userProgress.episodeId,
        watchedPct: schema.userProgress.watchedPct,
        quizCorrect: schema.userProgress.quizCorrect,
        liked: schema.userProgress.liked,
        reviewCount: schema.userProgress.reviewCount,
        nextReviewAt: schema.userProgress.nextReviewAt,
        updatedAt: schema.userProgress.updatedAt,
        episodeTitle: schema.episodes.title,
        engineType: schema.episodes.engineType,
        courseId: schema.episodes.courseId,
        courseTitle: schema.courses.title,
      })
      .from(schema.userProgress)
      .innerJoin(schema.episodes, eq(schema.userProgress.episodeId, schema.episodes.id))
      .leftJoin(schema.courses, eq(schema.episodes.courseId, schema.courses.id))
      .orderBy(desc(schema.userProgress.updatedAt)),
  ]);

  const loginByUser = new Map(lastLogins.map((r) => [r.userId, r.lastLoginAt]));

  const chaptersByCourse = new Map<string, { total: number; ready: number }>();
  for (const ch of allChapters) {
    const entry = chaptersByCourse.get(ch.courseId) ?? { total: 0, ready: 0 };
    entry.total += 1;
    if (ch.status === "ready") entry.ready += 1;
    chaptersByCourse.set(ch.courseId, entry);
  }

  const readyEpisodesByCourse = new Map<string, number>();
  for (const ep of allEpisodes) {
    if (!ep.courseId || ep.status !== "ready") continue;
    readyEpisodesByCourse.set(ep.courseId, (readyEpisodesByCourse.get(ep.courseId) ?? 0) + 1);
  }

  return users.map((u) => {
    const userCourses = allCourses.filter((c) => c.userId === u.id);
    const userProgressRows = allProgress.filter((p) => p.userId === u.id);

    const progressByCourse = new Map<
      string,
      {
        watched: number;
        reviews: number;
        quizAnswered: number;
        quizCorrect: number;
        liked: number;
        lastActivityAt: Date | null;
      }
    >();

    let watchedEpisodes = 0;
    let totalReviews = 0;
    let quizAnswered = 0;
    let quizCorrect = 0;
    let likedCount = 0;
    let dueReviews = 0;

    for (const p of userProgressRows) {
      const watched = (p.watchedPct ?? 0) > 0 || p.reviewCount > 0;
      if (watched) watchedEpisodes += 1;
      totalReviews += p.reviewCount;
      if (p.quizCorrect !== null) {
        quizAnswered += 1;
        if (p.quizCorrect) quizCorrect += 1;
      }
      if (p.liked) likedCount += 1;
      if (p.nextReviewAt && p.nextReviewAt <= now) dueReviews += 1;

      if (p.courseId) {
        const entry = progressByCourse.get(p.courseId) ?? {
          watched: 0,
          reviews: 0,
          quizAnswered: 0,
          quizCorrect: 0,
          liked: 0,
          lastActivityAt: null,
        };
        if (watched) entry.watched += 1;
        entry.reviews += p.reviewCount;
        if (p.quizCorrect !== null) {
          entry.quizAnswered += 1;
          if (p.quizCorrect) entry.quizCorrect += 1;
        }
        if (p.liked) entry.liked += 1;
        if (!entry.lastActivityAt || p.updatedAt > entry.lastActivityAt) {
          entry.lastActivityAt = p.updatedAt;
        }
        progressByCourse.set(p.courseId, entry);
      }
    }

    let totalChapters = 0;
    let readyChapters = 0;
    let totalReadyEpisodes = 0;

    const courses: AdminCourseSummary[] = userCourses.map((c) => {
      const ch = chaptersByCourse.get(c.id) ?? { total: 0, ready: 0 };
      const readyEp = readyEpisodesByCourse.get(c.id) ?? 0;
      const prog = progressByCourse.get(c.id);

      totalChapters += ch.total;
      readyChapters += ch.ready;
      totalReadyEpisodes += readyEp;

      return {
        id: c.id,
        title: c.title,
        discipline: c.discipline,
        pageCount: c.pageCount,
        status: c.status,
        createdAt: c.createdAt,
        totalChapters: ch.total,
        readyChapters: ch.ready,
        readyEpisodes: readyEp,
        watchedEpisodes: prog?.watched ?? 0,
        totalReviews: prog?.reviews ?? 0,
        quizAnswered: prog?.quizAnswered ?? 0,
        quizCorrect: prog?.quizCorrect ?? 0,
        likedCount: prog?.liked ?? 0,
        lastActivityAt: prog?.lastActivityAt ?? null,
      };
    });

    const recentActivity: AdminRecentActivity[] = userProgressRows.slice(0, 15).map((p) => ({
      episodeId: p.episodeId,
      episodeTitle: p.episodeTitle,
      courseId: p.courseId,
      courseTitle: p.courseTitle,
      engineType: p.engineType,
      watchedPct: p.watchedPct ?? 0,
      quizCorrect: p.quizCorrect,
      liked: Boolean(p.liked),
      reviewCount: p.reviewCount,
      nextReviewAt: p.nextReviewAt,
      updatedAt: p.updatedAt,
    }));

    return {
      id: u.id,
      name: u.name,
      email: u.email,
      createdAt: u.createdAt,
      lastLoginAt: loginByUser.get(u.id) ?? null,
      lastActivityAt: userProgressRows[0]?.updatedAt ?? null,
      totals: {
        courses: userCourses.length,
        readyCourses: userCourses.filter((c) => c.status === "ready").length,
        chapters: totalChapters,
        readyChapters,
        readyEpisodes: totalReadyEpisodes,
        watchedEpisodes,
        totalReviews,
        quizAnswered,
        quizCorrect,
        likedCount,
        dueReviews,
      },
      courses,
      recentActivity,
    };
  });
}
