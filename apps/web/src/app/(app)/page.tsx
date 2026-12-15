import Link from "next/link";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { CourseCard } from "@/components/shell/course-card";
import { EmptyClasseur } from "@/components/shell/empty-classeur";
import { getShellCourses, getShellSession } from "@/components/shell/data";
import { firstName } from "@/components/shell/user";
import { Alert } from "@/components/ui/alert";
import { buttonClass } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/ui/empty-state";
import { Highlight } from "@/components/ui/highlight";
import { IconPlay, IconPlus } from "@/components/ui/icons";
import { Skeleton, SkeletonGroup } from "@/components/ui/skeleton";
import { getMonthlyBudgetStatus } from "@/lib/ai/budget";
import { getStudyStats } from "@/lib/courses";
import { FEED_LIMIT } from "@/lib/feed/queries";
import { dayEyebrow, minutes, NBSP, nf, plural } from "@/lib/ui/fr";

export const metadata = { title: "Aujourd'hui · Skema" };

/** Cartes de cours affichées sur l'accueil (les plus récentes). */
const HOME_COURSES = 3;

export default function Home() {
  return (
    <div className="mx-auto w-full max-w-[1040px]">
      <Suspense fallback={<HomeSkeleton />}>
        <Today />
      </Suspense>
    </div>
  );
}

/**
 * 1ᵉʳ du mois suivant, pour la pause budget : « 1ᵉʳ janvier ». Le budget est compté par
 * mois UTC (`monthStartUtc`) : on prend donc le mois UTC courant, quel que soit le fuseau du serveur.
 */
function nextMonthLabel(now = new Date()): string {
  const next = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 15));
  const month = new Intl.DateTimeFormat("fr-FR", { month: "long", timeZone: "UTC" }).format(next);
  return `1ᵉʳ${NBSP}${month}`;
}

async function Today() {
  const session = await getShellSession();
  if (!session) redirect("/login");
  const userId = session.user.id;

  const [courses, stats, budget] = await Promise.all([
    getShellCourses(userId),
    getStudyStats(userId),
    // L'accueil ne lit que le dépassement : les montants vivent sur /dev.
    getMonthlyBudgetStatus().catch(() => null),
  ]);

  // Agrégats (§7) : mêmes catégories que le tri du feed (dues, puis jamais terminées).
  const total = stats.reduce(
    (acc, s) => ({
      ready: acc.ready + s.ready,
      due: acc.due + s.due,
      fresh: acc.fresh + s.fresh,
      sec: acc.sec + s.dueSec + s.freshSec,
    }),
    { ready: 0, due: 0, fresh: 0, sec: 0 },
  );
  const pending = total.due + total.fresh;
  // `/feed` charge au plus FEED_LIMIT capsules, dues en premier.
  const sessionCount = Math.min(pending, FEED_LIMIT);
  const dueShown = Math.min(total.due, FEED_LIMIT);
  const freshShown = Math.min(total.fresh, FEED_LIMIT - dueShown);
  const estSec = pending > 0 ? (total.sec * sessionCount) / pending : 0;

  const name = firstName(session.user.name);
  const hello = name ? `Salut ${name},` : "Salut,";
  const statsById = new Map(stats.map((s) => [s.courseId, s]));
  const recent = courses.slice(0, HOME_COURSES);

  const state: "empty" | "preparing" | "session" | "done" =
    courses.length === 0 ? "empty" : total.ready === 0 ? "preparing" : pending > 0 ? "session" : "done";

  const greeting =
    state === "empty" ? (
      <>{hello} bienvenue.</>
    ) : state === "preparing" ? (
      <>{hello} tes capsules arrivent.</>
    ) : state === "done" ? (
      <>{hello} tout est à jour.</>
    ) : (
      <>
        {hello}{" "}
        <Highlight variant="low" className="whitespace-nowrap">
          {plural(sessionCount, "capsule", "capsules")}
        </Highlight>{" "}
        {sessionCount > 1 ? "t'attendent." : "t'attend."}
      </>
    );

  const sessionLine = [
    dueShown > 0 ? `${nf.format(dueShown)}${NBSP}à revoir` : null,
    freshShown > 0 ? plural(freshShown, "nouvelle", "nouvelles") : null,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <div className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:gap-x-8 lg:gap-y-12">
      <header className="flex flex-col gap-2 lg:col-span-12">
        <p className="text-eyebrow text-fg-muted uppercase">{dayEyebrow()}</p>
        <h1 className="font-display text-display-xl text-fg text-balance">{greeting}</h1>
      </header>

      <div className="flex flex-col gap-4 lg:col-span-7">
        {budget?.exceeded && (
          <Alert tone="warning">
            La fabrique de capsules fait une pause jusqu&apos;au {nextMonthLabel()}. Tes capsules déjà prêtes
            restent disponibles.
          </Alert>
        )}

        {state === "empty" && (
          <EmptyClasseur />
        )}

        {state === "preparing" && recent[0] && (
          <Card as="section" className="flex flex-col gap-3">
            <h2 className="font-display text-heading text-fg">Rien à réviser pour l&apos;instant</h2>
            <p className="text-body text-fg-muted">Génère les capsules d&apos;un chapitre pour remplir ta session.</p>
            <Link
              href={`/courses/${recent[0].id}`}
              className={buttonClass({ variant: "primary", size: "lg", full: true, className: "mt-1" })}
            >
              <span className="min-w-0 truncate">Ouvrir {recent[0].title}</span>
            </Link>
          </Card>
        )}

        {state === "session" && (
          <Card as="section" className="flex flex-col gap-3">
            <p className="text-eyebrow text-fg-muted uppercase">
              Session du jour
            </p>
            <div className="flex flex-col gap-1">
              <h2 className="font-display text-heading text-fg tnum">{sessionLine}</h2>
              {estSec > 0 && <p className="text-small text-fg-muted tnum">{minutes(estSec)}</p>}
            </div>
            <Link
              href="/feed"
              className={buttonClass({ variant: "highlight", size: "lg", full: true, className: "mt-1" })}
            >
              <IconPlay size={20} />
              Lancer ma révision
            </Link>
            {dueShown > 0 && <p className="text-small text-fg-muted">Les révisions dues passent en premier.</p>}
          </Card>
        )}

        {state === "done" && (
          <EmptyState
            illustration="done"
            title="Rien à revoir aujourd'hui"
            text="Tu peux avancer sur un nouveau chapitre ou souffler un peu."
            action={
              <Link href="/feed" className={buttonClass({ variant: "secondary", size: "lg" })}>
                Revoir quand même
              </Link>
            }
          />
        )}
      </div>

      {state !== "empty" && (
        <section aria-labelledby="home-courses" className="flex flex-col gap-3 lg:col-span-5">
          <div className="flex items-center justify-between gap-3">
            <h2 id="home-courses" className="font-display text-title text-fg">
              Mes cours
            </h2>
            <Link href="/courses" className={buttonClass({ variant: "ghost", size: "sm" })}>
              Tout voir
            </Link>
          </div>
          <ul className="flex flex-col gap-3">
            {recent.map((c) => (
              <CourseCard key={c.id} course={c} stats={statsById.get(c.id)} />
            ))}
            <Card
              as="li"
              variant="dashed"
              href="/upload"
              className="flex min-h-14 items-center gap-3 font-bold text-primary transition-colors duration-100 hover:border-primary hover:bg-primary-soft focus-visible:rounded-[var(--radius-fiche)]!"
            >
              <IconPlus size={20} className="shrink-0" />
              Importer un cours
            </Card>
          </ul>
        </section>
      )}
    </div>
  );
}

/** Squelette de toute la partie dynamique : salutation 2 lignes, fiche de 180 px, 3 cartes de 72 px. */
function HomeSkeleton() {
  return (
    <SkeletonGroup className="grid grid-cols-1 gap-8 lg:grid-cols-12 lg:gap-x-8 lg:gap-y-12">
      <div className="flex flex-col gap-3 lg:col-span-12">
        <Skeleton className="h-4 w-40 rounded-full!" />
        <Skeleton className="h-9 w-3/4 rounded-[10px]!" />
        <Skeleton className="h-9 w-1/2 rounded-[10px]!" />
      </div>
      <Skeleton className="h-[180px] lg:col-span-7" />
      <div className="flex flex-col gap-3 lg:col-span-5">
        <Skeleton className="h-7 w-32 rounded-[10px]!" />
        <Skeleton className="h-[72px]" />
        <Skeleton className="h-[72px]" />
        <Skeleton className="h-[72px]" />
      </div>
    </SkeletonGroup>
  );
}
