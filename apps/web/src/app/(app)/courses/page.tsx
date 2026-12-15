import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { CourseCard } from "@/components/shell/course-card";
import { EmptyClasseur } from "@/components/shell/empty-classeur";
import { getShellCourses, getShellSession } from "@/components/shell/data";
import { buttonClass } from "@/components/ui/button";
import { IconPlus } from "@/components/ui/icons";
import { Skeleton, SkeletonGroup } from "@/components/ui/skeleton";
import { getStudyStats } from "@/lib/courses";

export const metadata = { title: "Mes cours · Skema" };

function ImportLink({ className }: { className?: string }) {
  return (
    <Link href="/upload" className={buttonClass({ variant: "primary", size: "lg", className })}>
      <IconPlus size={20} />
      Importer un cours
    </Link>
  );
}

/** « Mes cours » (DESIGN.md §8.4) : tous les cours, du plus récent au plus ancien. */
export default function CoursesPage() {
  return (
    <div className="mx-auto flex w-full max-w-[1040px] flex-col gap-6 lg:gap-8">
      <div className="flex items-center justify-between gap-4">
        <h1 className="font-display text-display text-fg">Mes cours</h1>
        <Suspense fallback={null}>
          <DesktopImport />
        </Suspense>
      </div>
      <Suspense fallback={<CoursesSkeleton />}>
        <CourseGrid />
      </Suspense>
    </div>
  );
}

/**
 * Bouton « Importer un cours » à côté du titre sur desktop, seulement s'il y a déjà des cours :
 * sinon l'état vide porte la seule action de l'écran (« Importer mon premier cours », §1.4).
 * Les lectures sont dédupliquées avec `CourseGrid` (`cache()`).
 */
async function DesktopImport() {
  const session = await getShellSession();
  if (!session) return null;
  const courses = await getShellCourses(session.user.id);
  return courses.length > 0 ? <ImportLink className="hidden lg:inline-flex" /> : null;
}

async function CourseGrid() {
  const session = await getShellSession();
  if (!session) redirect("/login");
  const [courses, stats] = await Promise.all([
    getShellCourses(session.user.id),
    getStudyStats(session.user.id),
  ]);

  if (courses.length === 0) {
    return <EmptyClasseur />;
  }

  const statsById = new Map(stats.map((s) => [s.courseId, s]));
  return (
    <div className="flex flex-col gap-6">
      <ul className="grid grid-cols-1 gap-3 lg:grid-cols-2 lg:gap-4">
        {courses.map((c) => (
          <CourseCard key={c.id} course={c} stats={statsById.get(c.id)} meta headingAs="h2" />
        ))}
      </ul>
      <ImportLink className="w-full lg:hidden" />
    </div>
  );
}

function CoursesSkeleton() {
  return (
    <SkeletonGroup className="grid grid-cols-1 gap-3 lg:grid-cols-2 lg:gap-4">
      <Skeleton className="h-24" />
      <Skeleton className="h-24" />
      <Skeleton className="h-24" />
      <Skeleton className="h-24" />
    </SkeletonGroup>
  );
}
