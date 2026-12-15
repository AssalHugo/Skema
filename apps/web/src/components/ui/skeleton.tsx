import type { CSSProperties, ReactNode } from "react";

/**
 * Bloc de squelette (DESIGN.md §6.11) : `bg-surface-2` et reflet qui glisse en 1,6 s
 * (figé en mouvement réduit). La forme vient du `className` et doit reprendre celle du
 * contenu réel : fiche de 96 px (`h-24`), lignes de texte (`h-4 w-2/3`), pastille
 * (`h-6 w-24 rounded-full`). Le radius par défaut est celui des fiches.
 */
export function Skeleton({ className = "", style }: { className?: string; style?: CSSProperties }) {
  return <div aria-hidden className={`skeleton-shimmer rounded-[var(--radius-fiche)] ${className}`.trim()} style={style} />;
}

/**
 * Conteneur des squelettes d'un fallback `<Suspense>` : annonce le chargement aux lecteurs
 * d'écran sans afficher de texte de chargement à l'écran.
 */
export function SkeletonGroup({
  label = "Chargement en cours",
  className = "",
  children,
}: {
  label?: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div role="status" aria-busy="true" className={className}>
      <span className="sr-only">{label}</span>
      {children}
    </div>
  );
}
