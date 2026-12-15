/** Feed vertical d'un utilisateur : capsules prêtes, dans l'ordre du cours. */
import "server-only";
import { and, asc, eq, inArray, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { feedEnv } from "@/lib/env";
import type { GeneratedStoryboard, QuizQuestion } from "@/lib/storyboard/types";
import { mixFeed } from "./mix";
import type { FeedItem } from "./types";

const { episodes, concepts, chapters, courses, userProgress } = schema;

/** Plafond par chargement : ~15 Ko de storyboard par capsule. */
export const FEED_LIMIT = 60;

export async function getFeedForUser(
  userId: string,
  filter: { courseId?: string; chapterId?: string } = {},
): Promise<FeedItem[]> {
  const ratio = feedEnv().FEED_GENERATED_PER_YOUTUBE;
  const engines = ratio > 0 ? (["generated", "youtube_clip", "youtube_short"] as const) : (["generated"] as const);
  const rows = await getDb()
    .select({
      episodeId: episodes.id,
      conceptId: episodes.conceptId,
      engineType: episodes.engineType,
      title: episodes.title,
      courseTitle: courses.title,
      chapterTitle: concepts.chapterTitle,
      storyboard: episodes.storyboardJson,
      youtubeVideoId: episodes.youtubeVideoId,
      ytStartSec: episodes.ytStartSec,
      ytEndSec: episodes.ytEndSec,
      quiz: episodes.quizJson,
      metrics: episodes.metrics,
      watchedPct: userProgress.watchedPct,
      quizCorrect: userProgress.quizCorrect,
      seen: sql<boolean>`${userProgress.episodeId} is not null`,
    })
    .from(episodes)
    .innerJoin(courses, eq(episodes.courseId, courses.id))
    .innerJoin(concepts, eq(episodes.conceptId, concepts.id))
    .leftJoin(chapters, eq(concepts.chapterId, chapters.id))
    .leftJoin(userProgress, and(eq(userProgress.episodeId, episodes.id), eq(userProgress.userId, userId)))
    .where(
      and(
        eq(courses.userId, userId),
        inArray(episodes.engineType, [...engines]),
        eq(episodes.status, "ready"),
        filter.courseId ? eq(episodes.courseId, filter.courseId) : undefined,
        filter.chapterId ? eq(concepts.chapterId, filter.chapterId) : undefined,
      ),
    )
    // 1) Révisions dues (next_review_at <= now()) ; 2) capsules jamais terminées ; 3) révisions futures.
    .orderBy(
      sql`case
        when ${userProgress.nextReviewAt} is not null and ${userProgress.nextReviewAt} <= now() then 0
        when coalesce(${userProgress.watchedPct}, 0) < 90 then 1
        else 2
      end`,
      asc(userProgress.nextReviewAt),
      asc(courses.createdAt),
      asc(chapters.orderIndex),
      asc(concepts.orderIndex),
    )
    .limit(FEED_LIMIT * 2);

  const items: FeedItem[] = rows.flatMap((r): FeedItem[] => {
    const base = {
      episodeId: r.episodeId,
      conceptId: r.conceptId ?? r.episodeId,
      title: r.title,
      courseTitle: r.courseTitle,
      chapterTitle: r.chapterTitle,
      progress: r.seen ? { watchedPct: r.watchedPct ?? 0, quizCorrect: r.quizCorrect } : null,
    };
    if (r.engineType === "generated") {
      return r.storyboard ? [{ ...base, kind: "generated", storyboard: r.storyboard as GeneratedStoryboard }] : [];
    }
    if (!r.youtubeVideoId || r.ytEndSec === null) return [];
    const m = (r.metrics ?? {}) as { channelTitle?: string | null; language?: string };
    return [
      {
        ...base,
        kind: "youtube",
        clip: {
          videoId: r.youtubeVideoId,
          startSec: r.ytStartSec ?? 0,
          endSec: r.ytEndSec,
          isShort: r.engineType === "youtube_short",
          channelTitle: m.channelTitle ?? null,
          language: m.language ?? "fr",
          quiz: (r.quiz ?? null) as QuizQuestion | null,
        },
      },
    ];
  });

  return mixFeed<FeedItem>(
    items.filter((i) => i.kind === "generated"),
    items.filter((i) => i.kind === "youtube"),
    ratio,
  ).slice(0, FEED_LIMIT);
}
