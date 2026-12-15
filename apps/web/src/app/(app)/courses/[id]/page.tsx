import { notFound, redirect } from "next/navigation";
import { Suspense } from "react";
import { z } from "zod";
import { BackLink } from "@/components/shell/back-link";
import { Skeleton, SkeletonGroup } from "@/components/ui/skeleton";
import { getSession } from "@/lib/auth";
import { isDeveloper } from "@/lib/auth/dev";
import { getCourseOverview, type CourseOverview } from "@/lib/courses";
import { CourseView } from "./course-view";

export const metadata = { title: "Cours · Skema" };

export default function CoursePage({ params }: PageProps<"/courses/[id]">) {
  return (
    <div className="mx-auto flex w-full flex-1 flex-col gap-4 lg:max-w-[1040px]">
      <BackLink href="/courses" label="Mes cours" />
      <Suspense fallback={<CourseSkeleton />}>
        <CourseSection params={params} />
      </Suspense>
    </div>
  );
}

async function CourseSection({ params }: { params: PageProps<"/courses/[id]">["params"] }) {
  const { id } = await params;
  const session = await getSession();
  if (!session) redirect("/login");
  if (!z.uuid().safeParse(id).success) notFound();
  const overview = await getCourseOverview(session.user.id, id);
  if (!overview) notFound();
  const isDev = isDeveloper(session);
  // Même règle que GET /api/courses/[id] : rien de technique dans la charge utile hors dev.
  return <CourseView initial={isDev ? overview : withoutDevFields(overview)} isDev={isDev} />;
}

/** Copie de `withoutDevFields` de la route API (un Route Handler ne peut pas l'exporter). */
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

/** Reprend la forme réelle : onglet + fiche d'en-tête, puis trois fiches de chapitre. */
function CourseSkeleton() {
  return (
    <SkeletonGroup label="Chargement du cours…" className="flex flex-col gap-6 lg:grid lg:grid-cols-12 lg:items-start lg:gap-8">
      <div className="flex flex-col gap-6 lg:col-span-8">
        <div className="flex flex-col">
          <Skeleton className="h-6 w-24 rounded-b-none" />
          <Skeleton className="h-44 rounded-tl-none" />
        </div>
        <Skeleton className="h-7 w-32 rounded-full" />
        <div className="flex flex-col gap-3">
          <Skeleton className="h-36" />
          <Skeleton className="h-36" />
          <Skeleton className="h-36" />
        </div>
      </div>
      <Skeleton className="hidden h-64 lg:col-span-4 lg:block" />
    </SkeletonGroup>
  );
}
