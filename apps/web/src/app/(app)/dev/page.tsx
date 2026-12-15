import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { DevDetails, DevRow } from "@/components/ui/dev-details";
import { IconChevronRight } from "@/components/ui/icons";
import { ProgressBar } from "@/components/ui/progress";
import { Skeleton, SkeletonGroup } from "@/components/ui/skeleton";
import { StatusPill } from "@/components/ui/status-pill";
import { getMonthlyBudgetStatus, getTtsMonthlyUsage, type TtsQuotaStatus } from "@/lib/ai/budget";
import { getSession } from "@/lib/auth";
import { isDeveloper } from "@/lib/auth/dev";
import { listCourses } from "@/lib/courses";
import { eur, fr, nf, NBSP, pct } from "@/lib/ui/fr";

export const metadata = { title: "Détails techniques · Skema" };

/** Remplissage de la barre selon le seuil (le composant n'a que primary / success). */
const FILL = {
  primary: "",
  warning: "[&_[role=progressbar]>div]:bg-warning!",
  danger: "[&_[role=progressbar]>div]:bg-danger!",
} as const;

/**
 * « Détails techniques » (DESIGN.md §8.11) : budget du mois, quotas TTS et liens utiles.
 * Réservé aux développeurs (`isDeveloper`, côté serveur) : `notFound()` pour les autres,
 * y compris le titre, qui reste dans la frontière `<Suspense>`.
 */
export default function DevPage() {
  return (
    // Le `<main id="contenu">`, ses marges et le dégagement de la TabBar viennent d'`AppShell`.
    <div className="mx-auto flex w-full max-w-[720px] flex-1 flex-col gap-6">
      <Suspense fallback={<DevSkeleton />}>
        <DevSection />
      </Suspense>
    </div>
  );
}

async function DevSection() {
  const session = await getSession();
  if (!session || !isDeveloper(session)) notFound();
  const [budget, quotas, courses] = await Promise.all([
    getMonthlyBudgetStatus().catch(() => null),
    getTtsMonthlyUsage().catch(() => null),
    listCourses(session.user.id),
  ]);

  return (
    <>
      <h1 className="font-display text-display text-fg lg:text-display-lg">Détails techniques</h1>

      <DevDetails title="Budget du mois" defaultOpen>
        {budget ? (
          <>
            <p className="text-fg tnum">
              {eur.format(budget.spentEur)} / {eur.format(budget.limitEur)}
            </p>
            <ProgressBar
              value={budget.ratio * 100}
              label="Budget du mois consommé"
              valueText={`${pct(budget.ratio * 100)} du budget`}
              className={budget.exceeded ? FILL.danger : FILL.primary}
            />
            {budget.exceeded && (
              <DevRow label="Génération" status="danger">
                Plafond atteint{NBSP}: génération suspendue
              </DevRow>
            )}
            <DevRow label="Reste">{eur.format(budget.remainingEur)}</DevRow>
            <DevRow label="Dépensé (USD)">
              {new Intl.NumberFormat("fr-FR", { minimumFractionDigits: 2, maximumFractionDigits: 4 }).format(budget.spentUsd)}
              {NBSP}$
            </DevRow>
            <DevRow label="Depuis">{budget.monthStart.toISOString().slice(0, 10)}</DevRow>
          </>
        ) : (
          <DevRow label="Budget" status="warn">
            lecture impossible (voir les logs serveur)
          </DevRow>
        )}
      </DevDetails>

      <DevDetails title="Quotas TTS" defaultOpen>
        {quotas === null ? (
          <DevRow label="TTS" status="warn">
            lecture impossible (voir les logs serveur)
          </DevRow>
        ) : quotas.length === 0 ? (
          <p className="text-fg-muted">Aucune synthèse ce mois-ci.</p>
        ) : (
          quotas.map((q) => <TtsQuota key={q.family} quota={q} />)
        )}
      </DevDetails>

      <DevDetails title="Liens" defaultOpen>
        <ul className="flex flex-col">
          <DevLink href="/demo">Démo</DevLink>
          <DevLink href="/courses">Mes cours</DevLink>
          {courses.map((c) => (
            <DevLink key={c.id} href={`/courses/${c.id}`} status={c.status}>
              {fr(c.title)}
            </DevLink>
          ))}
        </ul>
      </DevDetails>
    </>
  );
}

function TtsQuota({ quota: q }: { quota: TtsQuotaStatus }) {
  const hasFreeTier = q.freeCharsPerMonth > 0;
  const tone = q.exhausted ? FILL.danger : q.warning ? FILL.warning : FILL.primary;
  return (
    <div className="flex flex-col gap-1.5 py-1">
      <p className="text-fg">
        TTS {q.family}
        {NBSP}: {hasFreeTier ? `${pct(q.ratio * 100)} du palier gratuit` : "pas de palier gratuit"}
      </p>
      {hasFreeTier && (
        <ProgressBar
          value={q.ratio * 100}
          label={`Palier gratuit TTS ${q.family}`}
          valueText={`${pct(q.ratio * 100)} du palier gratuit`}
          showValue={false}
          size={4}
          className={tone}
        />
      )}
      <DevRow label="Caractères" status={q.exhausted ? "danger" : q.warning ? "warn" : undefined}>
        {nf.format(q.usedChars)} / {nf.format(q.freeCharsPerMonth)}
      </DevRow>
    </div>
  );
}

function DevLink({ href, status, children }: { href: string; status?: string; children: string }) {
  return (
    <li>
      <Link
        href={href}
        className="flex min-h-11 items-center gap-2 rounded-[var(--radius-field)] px-2 font-sans text-small text-primary hover:bg-surface-2 hover:underline focus-visible:rounded-[var(--radius-field)]!"
      >
        <span className="min-w-0 flex-1 truncate">{children}</span>
        {status && <StatusPill kind="course" status={status} size="sm" />}
        <IconChevronRight size={16} className="shrink-0 text-fg-muted" />
      </Link>
    </li>
  );
}

function DevSkeleton() {
  return (
    <SkeletonGroup className="flex flex-col gap-6">
      <Skeleton className="h-10 w-3/5" />
      <Skeleton className="h-36 w-full rounded-[var(--radius-zone)]" />
      <Skeleton className="h-28 w-full rounded-[var(--radius-zone)]" />
      <Skeleton className="h-40 w-full rounded-[var(--radius-zone)]" />
    </SkeletonGroup>
  );
}
