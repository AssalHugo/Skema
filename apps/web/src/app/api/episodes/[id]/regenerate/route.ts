import { tasks } from "@trigger.dev/sdk";
import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { HttpError, withUser } from "@/lib/api/http";
import { getDb, schema } from "@/lib/db";
import { getEpisodeForUser } from "@/lib/episodes/queries";
import type { curateYoutube } from "@/trigger/curate-youtube";
import type { generateEpisode } from "@/trigger/generate-episode";

const { episodes } = schema;

/** Régénère une capsule du moteur 2 (script, voix-off, storyboard) ou relance la curation d'un extrait YouTube (moteur 1). */
export async function POST(_request: Request, ctx: RouteContext<"/api/episodes/[id]/regenerate">) {
  return withUser(async (user) => {
    const { id } = await ctx.params;
    if (!z.uuid().safeParse(id).success) throw new HttpError(404, "Capsule introuvable");
    const episode = await getEpisodeForUser(user.id, id);
    if (!episode || !episode.conceptId) throw new HttpError(404, "Capsule introuvable");

    // Passage atomique en « pending » : deux clics ne lancent qu'une génération.
    const [claimed] = await getDb()
      .update(episodes)
      .set({ status: "pending", error: null })
      .where(and(eq(episodes.id, id), inArray(episodes.status, ["ready", "failed"])))
      .returning({ id: episodes.id });
    if (!claimed) throw new HttpError(409, "Génération déjà en cours");

    try {
      const options = { tags: [`episode:${id}`, `user:${user.id}`] };
      const payload = { conceptId: episode.conceptId, force: true };
      const handle =
        episode.engineType === "generated"
          ? await tasks.trigger<typeof generateEpisode>("generate-episode", payload, options)
          : await tasks.trigger<typeof curateYoutube>(
              "curate-youtube",
              // Statut d'avant le « pending » : un extrait désactivé ne redevient pas prêt si la relance échoue.
              { ...payload, previousStatus: episode.status === "ready" ? "ready" : "failed" },
              options,
            );
      return Response.json({ episodeId: id, status: "pending", runId: handle.id }, { status: 202 });
    } catch (err) {
      console.error("[regenerate] déclenchement Trigger.dev impossible", err);
      await getDb().update(episodes).set({ status: episode.status, error: episode.error }).where(eq(episodes.id, id));
      throw new HttpError(502, "Régénération non lancée (Trigger.dev indisponible)");
    }
  });
}
