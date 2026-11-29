import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { HttpError, parseJson, withUser } from "@/lib/api/http";
import { getDb, schema } from "@/lib/db";
import { getEpisodeForUser } from "@/lib/episodes/queries";
import { isPermanentYoutubeError } from "@/lib/player/youtube";
import { markVideoUnplayable } from "@/lib/youtube/curator";

const { episodes } = schema;

const Body = z.object({ code: z.number().int() });

/**
 * Erreur du lecteur YouTube dans le feed (phase 4). Les erreurs définitives
 * (100 : vidéo supprimée ou privée, 101 / 150 : intégration refusée) retirent
 * l'extrait du feed et marquent la vidéo non intégrable dans le cache.
 */
export async function POST(request: Request, ctx: RouteContext<"/api/episodes/[id]/unavailable">) {
  return withUser(async (user) => {
    const { id } = await ctx.params;
    if (!z.uuid().safeParse(id).success) throw new HttpError(404, "Capsule introuvable");
    const { code } = await parseJson(request, Body);
    const episode = await getEpisodeForUser(user.id, id);
    if (!episode || episode.engineType === "generated") throw new HttpError(404, "Extrait introuvable");
    if (!isPermanentYoutubeError(code)) return Response.json({ episodeId: id, disabled: false });

    await getDb()
      .update(episodes)
      .set({ status: "failed", error: `Lecture YouTube intégrée impossible (erreur ${code})` })
      .where(and(eq(episodes.id, id), inArray(episodes.engineType, ["youtube_clip", "youtube_short"])));
    if (episode.youtubeVideoId) await markVideoUnplayable(episode.youtubeVideoId);
    return Response.json({ episodeId: id, disabled: true });
  });
}
