import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { Skeleton, SkeletonGroup } from "@/components/ui/skeleton";
import { getSession } from "@/lib/auth";
import { isDeveloper } from "@/lib/auth/dev";
import { getEpisodeForUser, type EpisodeForUser } from "@/lib/episodes/queries";
import { EpisodePreview } from "./episode-preview";

export const metadata = { title: "Capsule · Skema" };

/**
 * Fiche capsule (DESIGN.md §8.6) : aperçu 9:16, audio, quiz et retour vers la révision.
 * Les blocs de contrôle (métriques, script annoté, SSML, curation, coûts) ne sont envoyés
 * que si le serveur a déterminé `isDev`.
 */
export default function EpisodePage({ params }: PageProps<"/episodes/[id]">) {
  return (
    // Le `<main id="contenu">`, ses marges et le dégagement de la TabBar viennent d'`AppShell`.
    <div className="mx-auto flex w-full max-w-[720px] flex-1 flex-col gap-4 lg:max-w-[1040px]">
      <Suspense fallback={<EpisodeSkeleton />}>
        <EpisodeSection params={params} />
      </Suspense>
    </div>
  );
}

async function EpisodeSection({ params }: { params: PageProps<"/episodes/[id]">["params"] }) {
  const { id } = await params;
  const session = await getSession();
  if (!session) redirect("/login");
  if (!z.uuid().safeParse(id).success) notFound();
  const episode = await getEpisodeForUser(session.user.id, id);
  if (!episode) notFound();
  const isDev = isDeveloper(session);
  return <EpisodePreview episode={isDev ? episode : forUser(episode)} isDev={isDev} />;
}

/**
 * Vue utilisatrice : on n'envoie pas au client ce qui ne sert qu'au contrôle qualité
 * (§1.5 : métriques, erreur brute, modèle, voix, coût, script annoté, SSML). Seuls le titre
 * et la chaîne de la vidéo d'un extrait YouTube restent lus dans `metrics`.
 */
function forUser(episode: EpisodeForUser): EpisodeForUser {
  const m = (episode.metrics ?? {}) as { videoTitle?: unknown; channelTitle?: unknown };
  return {
    ...episode,
    metrics: episode.engineType === "generated" ? null : { videoTitle: m.videoTitle, channelTitle: m.channelTitle },
    error: null,
    modelUsed: null,
    ttsVoice: null,
    costUsd: null,
    relevanceScore: null,
    storyboard: episode.storyboard ? { ...episode.storyboard, annotatedScript: "", ssmlWithSub: "" } : null,
  };
}

/** Même gabarit que la fiche : lien retour, eyebrow, titre, cadre 9:16, carte audio, quiz. */
function EpisodeSkeleton() {
  return (
    <SkeletonGroup className="flex flex-col gap-4">
      <Skeleton className="h-11 w-48" />
      <div className="grid gap-6 lg:grid-cols-[360px_minmax(0,1fr)] lg:gap-x-12">
        <div className="flex flex-col gap-2 lg:col-start-2 lg:row-start-1">
          <Skeleton className="h-4 w-28" />
          <Skeleton className="h-9 w-4/5" />
        </div>
        <div className="flex flex-col gap-4 lg:col-start-1 lg:row-span-2 lg:row-start-1">
          <Skeleton className="mx-auto aspect-[9/16] w-full max-w-[280px] rounded-[var(--radius-frame)]" />
          <Skeleton className="h-28 w-full" />
        </div>
        <div className="flex flex-col gap-3 lg:col-start-2">
          <Skeleton className="h-7 w-20" />
          <Skeleton className="h-64 w-full" />
        </div>
      </div>
    </SkeletonGroup>
  );
}
