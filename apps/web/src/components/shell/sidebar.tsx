import Link from "next/link";
import { Suspense } from "react";
import { Skeleton } from "@/components/ui/skeleton";
import { courseTab } from "@/lib/ui/course-color";
import { AccountSlot } from "./account-slot";
import { getShellCourses, getShellSession } from "./data";
import { Logo } from "./logo";
import { NAV_ITEMS } from "./nav-items";
import { NavLink } from "./nav-link";

/** Cours affichés dans « Mes classeurs » avant le lien « Tout voir ». */
const MAX_COURSES = 5;

const ENTRY =
  "flex min-h-10 items-center gap-3 rounded-[10px] px-3 text-body font-medium text-fg-muted " +
  "transition-colors duration-100 hover:bg-surface-2 hover:text-fg focus-visible:rounded-[10px]! " +
  "aria-[current=page]:bg-primary-soft aria-[current=page]:font-bold aria-[current=page]:text-primary";

function NavEntries({ live }: { live: boolean }) {
  const L = live ? NavLink : Link;
  return NAV_ITEMS.map(({ href, label, Icon }) => (
    <li key={href}>
      <L href={href} className={ENTRY}>
        <Icon size={20} className="shrink-0" />
        {label}
      </L>
    </li>
  ));
}

const COURSE_ENTRY =
  "flex min-h-10 items-center gap-3 rounded-[10px] px-3 text-small text-fg " +
  "transition-colors duration-100 hover:bg-surface-2 focus-visible:rounded-[10px]! " +
  "aria-[current=page]:bg-primary-soft aria-[current=page]:font-bold aria-[current=page]:text-primary";

/** Liste « Mes classeurs » : 5 cours les plus récents, pastille d'intercalaire et statut si en lecture. */
async function CourseList() {
  const session = await getShellSession();
  if (!session) return null;
  const courses = await getShellCourses(session.user.id);
  if (courses.length === 0) {
    return (
      <Link
        href="/upload"
        className="flex min-h-10 items-center rounded-[10px] px-3 text-small font-semibold text-primary underline-offset-4 hover:underline focus-visible:rounded-[10px]!"
      >
        Importer un cours
      </Link>
    );
  }
  return (
    <>
      <ul className="flex flex-col gap-0.5">
        {courses.slice(0, MAX_COURSES).map((c) => (
          <li key={c.id}>
            <NavLink href={`/courses/${c.id}`} className={COURSE_ENTRY} title={c.title}>
              <span aria-hidden className="size-2 shrink-0 rounded-full" style={{ background: courseTab(c.id) }} />
              <span className="min-w-0 flex-1 truncate">{c.title}</span>
              {c.status === "processing" && (
                <span className="shrink-0 font-mono text-[0.75rem] font-normal text-fg-muted">lecture…</span>
              )}
            </NavLink>
          </li>
        ))}
      </ul>
      {courses.length > MAX_COURSES && (
        <Link
          href="/courses"
          className="flex min-h-10 items-center rounded-[10px] px-3 text-small font-semibold text-primary underline-offset-4 hover:underline focus-visible:rounded-[10px]!"
        >
          Tout voir
        </Link>
      )}
    </>
  );
}

function CourseListSkeleton() {
  return (
    <div className="flex flex-col gap-1 px-1" aria-hidden>
      <Skeleton className="h-8 rounded-[10px]!" />
      <Skeleton className="h-8 rounded-[10px]!" />
      <Skeleton className="h-8 rounded-[10px]!" />
    </div>
  );
}

/**
 * Barre latérale à partir de 1024 px (DESIGN.md §5.3) : logotype, navigation,
 * « Mes classeurs » (lu dans un `<Suspense>`) et avatar ouvrant le popover Réglages.
 */
export function Sidebar() {
  return (
    <aside className="fixed inset-y-0 left-0 z-40 hidden w-[264px] flex-col border-r border-border bg-bg pt-[env(safe-area-inset-top)] lg:flex">
      <div className="px-6 pt-6 pb-4">
        <Logo mark className="text-[1.75rem] leading-none" />
      </div>

      <nav aria-label="Navigation principale" className="px-3">
        <ul className="flex flex-col gap-1">
          <Suspense fallback={<NavEntries live={false} />}>
            <NavEntries live />
          </Suspense>
        </ul>
      </nav>

      <section aria-labelledby="sidebar-classeurs" className="mt-8 flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto px-3">
        <h2 id="sidebar-classeurs" className="px-3 text-eyebrow text-fg-muted uppercase">
          Mes classeurs
        </h2>
        <Suspense fallback={<CourseListSkeleton />}>
          <CourseList />
        </Suspense>
      </section>

      <div className="border-t border-border p-3 pb-[max(env(safe-area-inset-bottom),12px)]">
        <Suspense fallback={<Skeleton className="h-12 rounded-[10px]!" />}>
          <AccountSlot placement="sidebar" />
        </Suspense>
      </div>
    </aside>
  );
}
