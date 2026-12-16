import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Card } from "@/components/ui/card";
import { ProgressBar } from "@/components/ui/progress";
import { Skeleton, SkeletonGroup } from "@/components/ui/skeleton";
import { StatusPill } from "@/components/ui/status-pill";
import { getAdminOverview, type AdminUserSummary } from "@/lib/admin/queries";
import { getSession } from "@/lib/auth";
import { isDeveloper } from "@/lib/auth/dev";
import { fr, NBSP, nf, pct, plural, shortDate } from "@/lib/ui/fr";

export const metadata = { title: "Vue admin · Skema" };

function formatDateTime(d: Date | null): string {
  if (!d) return "jamais";
  return new Intl.DateTimeFormat("fr-FR", {
    day: "numeric",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    timeZone: "Europe/Paris",
  }).format(d);
}

/**
 * Vue admin (`/admin`) : suivi des utilisateurs, de leurs cours importés,
 * de leur progression et de leurs résultats aux quiz.
 * Réservée aux développeurs/admins (`isDeveloper`, côté serveur).
 */
export default function AdminPage() {
  return (
    <div className="mx-auto flex w-full max-w-[900px] flex-1 flex-col gap-6">
      <Suspense fallback={<AdminSkeleton />}>
        <AdminSection />
      </Suspense>
    </div>
  );
}

async function AdminSection() {
  const session = await getSession();
  if (!session || !isDeveloper(session)) notFound();

  const users = await getAdminOverview();
  // Affiche d'abord les autres comptes (ex. mahelpav@gmail.com) puis le compte admin courant.
  const sorted = [...users].sort((a, b) => {
    const aSelf = a.id === session.user.id ? 1 : 0;
    const bSelf = b.id === session.user.id ? 1 : 0;
    return aSelf - bSelf;
  });

  return (
    <>
      <header className="flex flex-col gap-1">
        <p className="text-eyebrow text-fg-muted uppercase">Administration</p>
        <h1 className="font-display text-display text-fg lg:text-display-lg">Suivi des révisions</h1>
      </header>

      {sorted.length === 0 ? (
        <Card>
          <p className="text-body text-fg-muted">Aucun utilisateur inscrit pour le moment.</p>
        </Card>
      ) : (
        <div className="flex flex-col gap-8">
          {sorted.map((user) => (
            <UserAdminCard key={user.id} user={user} isSelf={user.id === session.user.id} />
          ))}
        </div>
      )}
    </>
  );
}

function UserAdminCard({ user, isSelf }: { user: AdminUserSummary; isSelf: boolean }) {
  const { totals } = user;
  const watchRatio = totals.readyEpisodes > 0 ? (totals.watchedEpisodes / totals.readyEpisodes) * 100 : 0;
  const quizRatio = totals.quizAnswered > 0 ? (totals.quizCorrect / totals.quizAnswered) * 100 : null;

  return (
    <section aria-labelledby={`user-${user.id}`} className="flex flex-col gap-4">
      <Card variant="lined" className="flex flex-col gap-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 id={`user-${user.id}`} className="font-display text-title text-fg">
              {user.name || user.email}
              {isSelf && <span className="ml-2 text-small font-normal text-fg-muted">(toi)</span>}
            </h2>
            <p className="truncate text-small text-fg-muted">{user.email}</p>
          </div>
          <div className="text-right text-small text-fg-muted">
            <p>
              Dernière connexion{NBSP}: <span className="text-fg">{formatDateTime(user.lastLoginAt)}</span>
            </p>
            <p>
              Dernière révision{NBSP}: <span className="text-fg">{formatDateTime(user.lastActivityAt)}</span>
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <StatTile label="Cours" value={nf.format(totals.courses)} sub={`${nf.format(totals.readyCourses)} prêts`} />
          <StatTile
            label="Capsules vues"
            value={`${nf.format(totals.watchedEpisodes)} / ${nf.format(totals.readyEpisodes)}`}
            sub={totals.readyEpisodes > 0 ? pct(watchRatio) : "—"}
          />
          <StatTile
            label="Quiz réussis"
            value={quizRatio !== null ? pct(quizRatio) : "—"}
            sub={
              totals.quizAnswered > 0
                ? `${nf.format(totals.quizCorrect)} / ${nf.format(totals.quizAnswered)}`
                : "aucun"
            }
          />
          <StatTile
            label="Révisions"
            value={nf.format(totals.totalReviews)}
            sub={`${nf.format(totals.dueReviews)} à revoir · ${nf.format(totals.likedCount)} aimées`}
          />
        </div>

        <div className="flex flex-col gap-2">
          <h3 className="text-eyebrow text-fg-muted uppercase">Cours ({nf.format(user.courses.length)})</h3>
          {user.courses.length === 0 ? (
            <p className="text-small text-fg-muted">Aucun cours importé.</p>
          ) : (
            <ul className="flex flex-col divide-y divide-border">
              {user.courses.map((c) => {
                const courseRatio = c.readyEpisodes > 0 ? (c.watchedEpisodes / c.readyEpisodes) * 100 : 0;
                const courseQuiz = c.quizAnswered > 0 ? pct((c.quizCorrect / c.quizAnswered) * 100) : null;
                return (
                  <li key={c.id} className="flex flex-col gap-2 py-3 first:pt-1 last:pb-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <p className="truncate font-semibold text-fg">{fr(c.title)}</p>
                        <p className="text-small text-fg-muted">
                          {c.discipline ? `${c.discipline} · ` : ""}
                          {plural(c.pageCount, "page", "pages")} · {nf.format(c.readyChapters)}/
                          {nf.format(c.totalChapters)} chapitres · importé le {shortDate(c.createdAt)}
                        </p>
                      </div>
                      <StatusPill kind="course" status={c.status} size="sm" />
                    </div>

                    <div className="flex flex-wrap items-center gap-4 text-small text-fg-muted">
                      <div className="min-w-[160px] flex-1">
                        <ProgressBar
                          value={courseRatio}
                          label={`Progression sur ${c.title}`}
                          valueText={`${nf.format(c.watchedEpisodes)}/${nf.format(c.readyEpisodes)} capsules vues`}
                          size={4}
                        />
                      </div>
                      <span className="tnum shrink-0">
                        Quiz{NBSP}: {courseQuiz ?? "—"}
                      </span>
                      <span className="tnum shrink-0">
                        Révisions{NBSP}: {nf.format(c.totalReviews)}
                      </span>
                      {c.lastActivityAt && (
                        <span className="shrink-0">Activité{NBSP}: {formatDateTime(c.lastActivityAt)}</span>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="flex flex-col gap-2">
          <h3 className="text-eyebrow text-fg-muted uppercase">Activité récente</h3>
          {user.recentActivity.length === 0 ? (
            <p className="text-small text-fg-muted">Aucune capsule visionnée pour l&rsquo;instant.</p>
          ) : (
            <ul className="flex flex-col divide-y divide-border text-small">
              {user.recentActivity.map((a) => (
                <li key={a.episodeId} className="flex flex-wrap items-center justify-between gap-2 py-2 first:pt-0 last:pb-0">
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium text-fg">{fr(a.episodeTitle)}</p>
                    <p className="truncate text-fg-muted">{a.courseTitle ? fr(a.courseTitle) : "Cours supprimé"}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-3 tnum text-fg-muted">
                    <span>{pct(a.watchedPct)}</span>
                    <span>
                      {a.quizCorrect === true ? "Quiz OK" : a.quizCorrect === false ? "Quiz raté" : "—"}
                    </span>
                    <span>{plural(a.reviewCount, "rév.", "rév.")}</span>
                    <span>{formatDateTime(a.updatedAt)}</span>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      </Card>
    </section>
  );
}

function StatTile({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="rounded-[var(--radius-field)] border border-border bg-surface-2 px-3 py-2.5">
      <p className="text-eyebrow text-fg-muted uppercase">{label}</p>
      <p className="mt-0.5 font-display text-title text-fg tnum">{value}</p>
      <p className="text-small text-fg-muted tnum">{sub}</p>
    </div>
  );
}

function AdminSkeleton() {
  return (
    <SkeletonGroup className="flex flex-col gap-6">
      <Skeleton className="h-10 w-2/5" />
      <Skeleton className="h-72 w-full rounded-[var(--radius-fiche)]" />
    </SkeletonGroup>
  );
}
