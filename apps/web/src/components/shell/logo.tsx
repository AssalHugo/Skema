import Link from "next/link";
import { Highlight } from "@/components/ui/highlight";

/**
 * Logotype « Skema » (Bricolage 800), lien vers l'accueil. Avec `mark`, trait de Stabilo
 * bas sous « ema » : réservé à la barre latérale et au login (DESIGN.md §4.2, usage 7).
 */
export function Logo({ mark = false, className = "" }: { mark?: boolean; className?: string }) {
  return (
    <Link
      href="/"
      aria-label="Skema, aujourd'hui"
      className={`inline-flex min-h-11 items-center font-display font-extrabold tracking-[-0.02em] text-fg focus-visible:rounded-[6px]! ${className}`.trim()}
    >
      {mark ? (
        <span aria-hidden>
          Sk
          <Highlight variant="low" draw={false}>
            ema
          </Highlight>
        </span>
      ) : (
        <span aria-hidden>Skema</span>
      )}
    </Link>
  );
}
