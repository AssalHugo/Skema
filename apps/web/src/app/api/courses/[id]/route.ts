import { z } from "zod";
import { HttpError, withUser } from "@/lib/api/http";
import { isDeveloper } from "@/lib/auth/dev";
import { getCourseOverview, type CourseOverview } from "@/lib/courses";

/**
 * Vue « utilisatrice » d'un cours (DESIGN.md §1.5, §6.14) : les métriques, le nombre de lots
 * et les erreurs brutes ne quittent le serveur que pour un développeur. Les clés restent
 * présentes (valeurs neutres) pour garder la forme de `CourseOverview`.
 */
function withoutDevFields(overview: CourseOverview): CourseOverview {
  return {
    course: { ...overview.course, error: null },
    chapters: overview.chapters.map((c) => ({
      ...c,
      error: null,
      metrics: null,
      batches: 0,
      episodes: c.episodes.map((e) => ({ ...e, error: null })),
    })),
  };
}

/** État d'un cours et de ses chapitres (suivi de l'ingestion par l'interface). */
export async function GET(_request: Request, ctx: RouteContext<"/api/courses/[id]">) {
  return withUser(async (user) => {
    const { id } = await ctx.params;
    if (!z.uuid().safeParse(id).success) throw new HttpError(404, "Cours introuvable");
    const overview = await getCourseOverview(user.id, id);
    if (!overview) throw new HttpError(404, "Cours introuvable");
    return Response.json(isDeveloper({ user }) ? overview : withoutDevFields(overview));
  });
}
