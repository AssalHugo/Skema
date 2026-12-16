import Link from "next/link";
import { connection } from "next/server";
import { Suspense } from "react";
import { buttonClass } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Highlight } from "@/components/ui/highlight";
import { Skeleton, SkeletonGroup } from "@/components/ui/skeleton";
import { NBSP } from "@/lib/ui/fr";
import { LoginForm } from "./login-form";

export const metadata = { title: "Connexion · Skema" };

/**
 * `/login` (DESIGN.md §8.2) : plein écran, hors shell. Sur desktop, la fiche est posée
 * de biais avec une seconde fiche vide derrière (décor statique, aucune animation).
 */
export default function LoginPage({ searchParams }: PageProps<"/login">) {
  return (
    <>
      {/* Bande sous la barre d'état iOS (`black-translucent`, §5.4) : la page est hors du shell. */}
      <div aria-hidden className="statusbar-band fixed inset-x-0 top-0 z-40" />
      <main
        id="contenu"
        className="flex min-h-dvh flex-col items-center justify-center bg-bg px-5 pt-[max(env(safe-area-inset-top),2.5rem)] pb-[max(env(safe-area-inset-bottom),2.5rem)] lg:px-8 lg:py-16"
      >
        <div className="flex w-full max-w-[420px] flex-col gap-6 lg:gap-8">
          <header className="flex flex-col items-center gap-1 text-center">
            <p className="font-display text-[2.125rem] leading-[2.5rem] font-extrabold tracking-[-0.02em] text-fg">
              <span className="sr-only">Skema</span>
              <span aria-hidden>
                Sk
                <Highlight variant="low">ema</Highlight>
              </span>
            </p>
            <p className="text-small text-fg-muted">Tes cours en capsules de 60{NBSP}s.</p>
          </header>

          <div className="relative">
            {/* Seconde fiche vide, derrière (desktop seulement). */}
            <div
              aria-hidden
              className="fiche-lined absolute inset-0 hidden rotate-[2deg] rounded-[var(--radius-fiche)] border border-border bg-surface opacity-60 shadow-[var(--shadow-card)] lg:block"
            />
            <div className="relative lg:rotate-[-0.6deg]">
              <Suspense fallback={<LoginFormSkeleton />}>
                <LoginFormSection searchParams={searchParams} />
              </Suspense>
            </div>
          </div>

          <div className="flex justify-center">
            <Link href="/demo" className={buttonClass({ variant: "ghost" })}>
              Voir une capsule de démo
            </Link>
          </div>
        </div>
      </main>
    </>
  );
}

async function LoginFormSection({ searchParams }: { searchParams: PageProps<"/login">["searchParams"] }) {
  await connection();
  const raw = await searchParams;
  const initialErrorCode = typeof raw.error === "string" && raw.error.length > 0 ? raw.error : undefined;
  const googleEnabled = Boolean(
    process.env.GOOGLE_OAUTH_CLIENT_ID && process.env.GOOGLE_OAUTH_CLIENT_SECRET,
  );
  return <LoginForm googleEnabled={googleEnabled} initialErrorCode={initialErrorCode} />;
}

/** Squelette de la fiche : onglets, titre, deux champs et le bouton. */
function LoginFormSkeleton() {
  return (
    <Card variant="lined">
      <SkeletonGroup className="flex flex-col gap-5">
        <Skeleton className="h-[52px] w-full rounded-[10px]" />
        <Skeleton className="h-7 w-2/3" />
        <div className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <Skeleton className="h-4 w-16" />
            <Skeleton className="h-12 w-full rounded-[var(--radius-field)]" />
          </div>
          <div className="flex flex-col gap-1.5">
            <Skeleton className="h-4 w-28" />
            <Skeleton className="h-12 w-full rounded-[var(--radius-field)]" />
          </div>
        </div>
        <Skeleton className="h-[52px] w-full rounded-[var(--radius-btn)]" />
      </SkeletonGroup>
    </Card>
  );
}
