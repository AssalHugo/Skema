import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { HttpError, parseJson, withUser } from "@/lib/api/http";
import { getDb, schema } from "@/lib/db";
import { INITIAL_SM2_STATE, nextSm2State } from "@/lib/feed/sm2";

const { episodes, courses, userProgress } = schema;

const Body = z
  .object({
    episodeId: z.uuid(),
    watchedPct: z.number().min(0).max(100).optional(),
    quizCorrect: z.boolean().optional(),
  })
  .refine((b) => b.watchedPct !== undefined || b.quizCorrect !== undefined);

/**
 * Progression d'une capsule du feed : pourcentage regardé (on garde le maximum),
 * dernière réponse au quiz et planification SM-2 (`next_review_at`).
 */
export async function POST(request: Request) {
  return withUser(async (user) => {
    const body = await parseJson(request, Body);
    const db = getDb();
    const [owned] = await db
      .select({ id: episodes.id })
      .from(episodes)
      .innerJoin(courses, eq(episodes.courseId, courses.id))
      .where(and(eq(episodes.id, body.episodeId), eq(courses.userId, user.id)));
    if (!owned) throw new HttpError(404, "Capsule introuvable");

    const [existing] = await db
      .select({
        reviewCount: userProgress.reviewCount,
        intervalDays: userProgress.intervalDays,
        easeFactor: userProgress.easeFactor,
        nextReviewAt: userProgress.nextReviewAt,
      })
      .from(userProgress)
      .where(and(eq(userProgress.userId, user.id), eq(userProgress.episodeId, body.episodeId)));

    const sm2 = nextSm2State(existing ?? INITIAL_SM2_STATE, {
      quizCorrect: body.quizCorrect,
      watchedPct: body.watchedPct,
    });

    const pct = body.watchedPct ?? 0;
    const [row] = await db
      .insert(userProgress)
      .values({
        userId: user.id,
        episodeId: body.episodeId,
        watchedPct: pct,
        quizCorrect: body.quizCorrect ?? null,
        reviewCount: sm2.reviewCount,
        intervalDays: sm2.intervalDays,
        easeFactor: sm2.easeFactor,
        nextReviewAt: sm2.nextReviewAt,
      })
      .onConflictDoUpdate({
        target: [userProgress.userId, userProgress.episodeId],
        set: {
          watchedPct: sql`greatest(coalesce(${userProgress.watchedPct}, 0), excluded.watched_pct)`,
          ...(body.quizCorrect !== undefined ? { quizCorrect: body.quizCorrect } : {}),
          reviewCount: sm2.reviewCount,
          intervalDays: sm2.intervalDays,
          easeFactor: sm2.easeFactor,
          nextReviewAt: sm2.nextReviewAt,
          updatedAt: new Date(),
        },
      })
      .returning({
        watchedPct: userProgress.watchedPct,
        quizCorrect: userProgress.quizCorrect,
        nextReviewAt: userProgress.nextReviewAt,
        intervalDays: userProgress.intervalDays,
      });
    return Response.json(row);
  });
}
