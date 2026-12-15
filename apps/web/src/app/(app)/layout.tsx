import { AppShell } from "@/components/shell/app-shell";

/** Pages de l'app (accueil, cours, import, capsule, dev) : shell commun, URL inchangées. */
export default function AppLayout({ children }: LayoutProps<"/">) {
  return <AppShell>{children}</AppShell>;
}
