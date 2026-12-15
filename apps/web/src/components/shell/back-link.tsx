import Link from "next/link";
import { IconChevronLeft } from "@/components/ui/icons";

/**
 * Lien retour « ‹ <parent> » en tête du contenu des sous-pages (§5.2, §5.3).
 * Rendu par chaque sous-page (le layout ne connaît pas le parent) : visible sur
 * mobile comme sur desktop. Cible de 44 px, sans hook (utilisable côté serveur).
 */
export function BackLink({ href, label }: { href: string; label: string }) {
  return (
    <Link
      href={href}
      className="-ml-2 inline-flex min-h-11 max-w-full items-center gap-1 self-start rounded-[10px] py-2 pr-3 pl-1 text-small font-semibold text-fg-muted transition-colors duration-100 hover:bg-surface-2 hover:text-fg focus-visible:rounded-[10px]!"
    >
      <IconChevronLeft size={20} className="shrink-0" />
      <span className="truncate">{label}</span>
    </Link>
  );
}
