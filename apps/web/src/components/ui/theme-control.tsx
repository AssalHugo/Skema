"use client";
import { useEffect, useSyncExternalStore } from "react";
import { IconMonitor, IconMoon, IconSun } from "./icons";
import { Segmented, type SegmentedOption } from "./segmented";

/** Préférence de thème, stockée dans `localStorage` (même clé que le script inline du root layout). */
export type ThemePreference = "system" | "light" | "dark";

const STORAGE_KEY = "skema-theme";
/** Événement interne : synchronise les `ThemeControl` d'un même onglet (l'événement `storage` ne couvre que les autres). */
const CHANGE_EVENT = "skema-theme-change";
const DARK_QUERY = "(prefers-color-scheme: dark)";

const OPTIONS: readonly SegmentedOption<ThemePreference>[] = [
  { value: "system", label: "Auto", icon: <IconMonitor size={18} /> },
  { value: "light", label: "Clair", icon: <IconSun size={18} /> },
  { value: "dark", label: "Sombre", icon: <IconMoon size={18} /> },
];

function readPreference(): ThemePreference {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    return stored === "light" || stored === "dark" ? stored : "system";
  } catch {
    return "system";
  }
}

function subscribe(onChange: () => void) {
  const onStorage = (e: StorageEvent) => {
    if (e.key !== null && e.key !== STORAGE_KEY) return;
    // Choix fait dans un autre onglet : on l'applique ici aussi.
    applyTheme(readPreference());
    onChange();
  };
  window.addEventListener("storage", onStorage);
  window.addEventListener(CHANGE_EVENT, onChange);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener(CHANGE_EVENT, onChange);
  };
}

/** Pose `data-theme` sur `<html>`, comme le script inline du `<head>`. */
function applyTheme(preference: ThemePreference) {
  const dark = preference === "dark" || (preference === "system" && window.matchMedia(DARK_QUERY).matches);
  document.documentElement.dataset.theme = dark ? "dark" : "light";
}

function savePreference(preference: ThemePreference) {
  try {
    localStorage.setItem(STORAGE_KEY, preference);
  } catch {
    // Stockage indisponible (navigation privée stricte) : le choix vaut pour la page en cours.
  }
  applyTheme(preference);
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

export type ThemeControlProps = {
  /** Affiche le libellé « Apparence » au-dessus du contrôle (défaut : oui). */
  showLabel?: boolean;
  className?: string;
};

/**
 * Réglage « Apparence » : Auto / Clair / Sombre (DESIGN.md §5.4 et §6.15).
 *
 * Lit et écrit `localStorage["skema-theme"]`, applique `data-theme` sur `<html>` et, en mode Auto,
 * suit les changements de `prefers-color-scheme`. Aucun cookie : compatible cacheComponents.
 * Au rendu serveur, la valeur affichée est « Auto », corrigée dès l'hydratation.
 */
export function ThemeControl({ showLabel = true, className = "" }: ThemeControlProps) {
  const preference = useSyncExternalStore<ThemePreference>(subscribe, readPreference, () => "system");

  // En mode Auto, suit les changements du système. Le thème initial est déjà posé par le script
  // inline : on ne le réapplique pas au montage (l'hydratation passe d'abord par « Auto »).
  useEffect(() => {
    if (preference !== "system") return;
    const mq = window.matchMedia(DARK_QUERY);
    const onChange = () => applyTheme("system");
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, [preference]);

  return (
    <div className={`flex flex-col gap-2 ${className}`}>
      {showLabel && (
        <p aria-hidden className="text-small font-medium text-fg">
          Apparence
        </p>
      )}
      <Segmented<ThemePreference>
        label="Apparence"
        value={preference}
        options={OPTIONS}
        onChange={savePreference}
        full
      />
    </div>
  );
}
