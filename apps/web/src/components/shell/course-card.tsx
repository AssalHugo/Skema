import { Card } from "@/components/ui/card";
import { ProgressBar } from "@/components/ui/progress";
import { DuePill, StatusPill } from "@/components/ui/status-pill";
import type { CourseStudyStats } from "@/lib/courses";
import { courseTab } from "@/lib/ui/course-color";
import { NBSP, nf, plural, shortDate } from "@/lib/ui/fr";

export type CourseCardCourse = {
  id: string;
  title: string;
  status: string;
  pageCount: number;
  createdAt: Date;
};

/** « 12 vues sur 30 » : chiffres réels de `user_progress` (§1.6). */
export function seenLabel(seen: number, ready: number): string {
  return `${plural(seen, "vue", "vues")} sur ${nf.format(ready)}`;
}

/**
 * Carte de cours (accueil et Mes cours, DESIGN.md §8.1 et §8.4) : intercalaire au bord
 * gauche, titre, statut si le cours n'est pas prêt, sinon progression `seen / ready`
 * et pastille « à revoir ». `meta` ajoute la ligne mono « 84 p. · ajouté le 3 déc. ».
 */
export function CourseCard({
  course,
  stats,
  meta = false,
  headingAs: Heading = "h3",
}: {
  course: CourseCardCourse;
  stats: CourseStudyStats | undefined;
  meta?: boolean;
  /** Niveau du titre selon la page (`h3` sous la section « Mes cours » de l'accueil). */
  headingAs?: "h2" | "h3";
}) {
  const ready = stats?.ready ?? 0;
  const seen = stats?.seen ?? 0;
  const due = stats?.due ?? 0;
  const busy = course.status !== "ready";

  return (
    <Card as="li" href={`/courses/${course.id}`} interactive tab={courseTab(course.id)} tabStyle="edge">
      <div className="flex min-w-0 flex-col gap-2">
        <Heading className="line-clamp-2 font-sans text-body font-bold break-words text-fg">{course.title}</Heading>
        {meta && (
          <p className="font-mono text-mono text-fg-muted tnum">
            {course.pageCount > 0 && (
              <>
                {nf.format(course.pageCount)}
                {NBSP}p.{" · "}
              </>
            )}
            <span className="lg:hidden">ajouté le </span>
            {shortDate(course.createdAt)}
          </p>
        )}
        {busy ? (
          <div>
            <StatusPill kind="course" status={course.status} />
          </div>
        ) : ready > 0 ? (
          <>
            <ProgressBar
              value={(seen / ready) * 100}
              label={`Progression de ${course.title}`}
              valueText={seenLabel(seen, ready)}
              tone="success"
              size={4}
              showValue={false}
            />
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
              <span className="text-small text-fg-muted tnum">{seenLabel(seen, ready)}</span>
              <DuePill count={due} />
            </div>
          </>
        ) : (
          <p className="text-small text-fg-muted">Aucune capsule pour l&apos;instant</p>
        )}
      </div>
    </Card>
  );
}
