import { redirect } from "next/navigation";
import { Suspense } from "react";
import { BackLink } from "@/components/shell/back-link";
import { Skeleton, SkeletonGroup } from "@/components/ui/skeleton";
import { getSession } from "@/lib/auth";
import { NBSP } from "@/lib/ui/fr";
import { UploadForm } from "./upload-form";

export const metadata = { title: "Importer un cours · Skema" };

/**
 * `/upload` « Importer un cours » (DESIGN.md §8.3). Colonne de 720 px sur desktop ;
 * le `<main id="contenu">`, ses marges et la TabBar viennent du shell `(app)` (`AppShell`).
 */
export default function UploadPage() {
  return (
    <div className="mx-auto flex w-full max-w-[720px] flex-col gap-6">
      <BackLink href="/" label="Retour" />
      <header className="flex flex-col gap-2">
        <h1 className="font-display text-display text-fg">Importer un cours</h1>
        <p className="text-body text-fg-muted">Skema le découpe en chapitres, puis en capsules de 60{NBSP}s.</p>
      </header>
      <Suspense fallback={<UploadFormSkeleton />}>
        <AuthenticatedForm />
      </Suspense>
    </div>
  );
}

async function AuthenticatedForm() {
  const session = await getSession();
  if (!session) redirect("/login");
  return <UploadForm />;
}

/** Squelette : la zone d'import (200 px) puis le bouton. */
function UploadFormSkeleton() {
  return (
    <SkeletonGroup className="flex flex-col gap-6">
      <Skeleton className="h-[200px] w-full rounded-[var(--radius-zone)]" />
      <Skeleton className="h-[52px] w-full rounded-[var(--radius-btn)]" />
    </SkeletonGroup>
  );
}
