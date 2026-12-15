import Link from "next/link";
import { buttonClass } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { NBSP } from "@/lib/ui/fr";

/** État « aucun cours » partagé par l'accueil et Mes cours (DESIGN.md §8.1, §8.4). */
export function EmptyClasseur() {
  return (
    <EmptyState
      illustration="binder"
      title="Ton classeur est vide"
      text={`Importe un PDF ou un PowerPoint de cours${NBSP}: Skema le découpe en chapitres, puis en capsules de 60${NBSP}secondes.`}
      action={
        <Link href="/upload" className={buttonClass({ variant: "primary", size: "lg" })}>
          Importer mon premier cours
        </Link>
      }
    />
  );
}
