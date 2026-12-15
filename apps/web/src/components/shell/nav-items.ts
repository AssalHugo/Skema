import { IconBook, IconHome, IconUpload } from "@/components/ui/icons";

/** Entrées de la navigation principale (TabBar et barre latérale), DESIGN.md §5.2. */
export const NAV_ITEMS = [
  { href: "/", label: "Aujourd'hui", Icon: IconHome },
  { href: "/courses", label: "Mes cours", Icon: IconBook },
  { href: "/upload", label: "Importer", Icon: IconUpload },
] as const;
