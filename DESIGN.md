# Skema : spec de refonte UI/UX (document de référence)

> Statut : référence d'implémentation, décembre 2026. Direction retenue : **« Fiche & Stabilo »**, en version épurée. Elle reprend la discipline de **Hémalun** (une seule action principale par écran, statuts écrits en langage courant, séparation stricte des infos de dev) et l'honnêteté des données d'**Ancrage** (n'afficher que des chiffres issus d'une vraie colonne).
> Vérifié dans le dépôt : `next` 16.4.6 expose `Bricolage_Grotesque` (axes `opsz`, `wdth`), `Atkinson_Hyperlegible_Next` et `Spline_Sans_Mono` dans `next/font/google`. Statuts réels : course `processing|ready|failed`, chapter `pending|processing|ready|failed`, episode `pending|scripting|tts|ready|failed`. `FEED_LIMIT = 60`. `episodes.durationSec` est nullable. `getStudyStats(userId)` existe déjà dans `src/lib/courses.ts` (modification non commitée) : ready, seen, due, quizCorrect et quizAnswered par cours. `src/components/ui/icons.tsx` existe déjà (convention `IconXxx`, plus `Spinner`).

---

## 0. Scores des trois directions

| Critère (/10) | Fiche & Stabilo | Hémalun | Ancrage |
|---|---|---|---|
| Adéquation à l'utilisatrice et à la matière | **9** : fiches bristol, Stabilo, intercalaires par UE, c'est exactement le bureau d'une étudiante en PASS/LAS. | **7** : la référence à la coloration HES est fine mais ne parle qu'à l'histologie. Calme et juste, peu incarné. | **8** : rendre visible ce qui est mémorisé colle à SM-2. Plus abstrait pour elle. |
| Originalité (pas un template) | **9** : le « coup de Stabilo » se reconnaît dès le premier écran. | **6** : violet + barre latérale à la Linear + pile de cartes, ça ressemble de près à un SaaS haut de gamme. | **8** : cadran de pastilles original, mais le rose et le fond marine sont plus attendus. |
| Clarté du flux « que dois-je réviser maintenant » | **8** : salutation + chiffre surligné + fiche session + CTA jaune. Un peu de décor à canaliser. | **9** : la pile du jour avec un seul bouton, la hiérarchie la plus nette. | **7** : un cadran à 24 pastilles demande un temps de lecture. Les stats sur 7 jours diluent l'action. |
| Faisabilité dans les contraintes | **6** : 4 polices, beaucoup de décor (lignes bristol, fiches de biais, annotations manuscrites), couleur par cours. Tout se fait sans dépendance. | **8** : 3 polices. Le morph et `/feed?from=` sont optionnels et risqués. Un cookie dans le shell le rend dynamique. | **5** : nouvelles agrégations par chapitre et par épisode, cadran SVG, 4 états de pastille, animation « goutte d'encre », retour d'API à étendre. |
| Accessibilité | **7** : contrastes de texte solides. Le bouton jaune sur fond clair n'a pas de contour perceptible et les bordures de champ proposées (~1,8:1) échouent au 1.4.11 : corrigé ci-dessous. | **9** : la plus rigoureuse (subtle limité à ≥ 18 px, live region dédupliquée). | **8** : les formes de pastilles portent le sens sans la couleur. Rose saturé fatigant sur OLED. |
| **Total** | **39** | **39** | **36** |

**Décision.** Égalité de points entre Fiche & Stabilo et Hémalun. On retient **Fiche & Stabilo**. Le brief demande une refonte que sa copine aimera ouvrir, et l'univers Stabilo/fiche est le seul qui lui soit vraiment personnel. Ses deux faiblesses (surcharge décorative et poids des polices) se corrigent par des règles. Le manque de personnalité d'Hémalun ne se corrige pas.

**Greffes retenues :**
- d'**Hémalun** : une seule chose importante par écran ; statuts en langage courant (« Préparation… 3/8 ») ; erreurs qui disent toujours quoi faire ; `isDeveloper` côté serveur via `SKEMA_DEV_EMAILS` ; Batch hors de son interface ; aria-live dédupliqué ; chapitres en accordéon ; ordre de livraison en petits lots ; alerte sur `statusBarStyle`.
- d'**Ancrage** : règle d'honnêteté (n'afficher que des chiffres adossés à une colonne réelle de `user_progress` ou `episodes`) ; progression par cours « 12 vues sur 30 · 2 à revoir » issue de `getStudyStats` ; textes en `rem` ; pas d'écran de fin ajouté comme section du scroll-snap ; aucune série (streak) en v1.
- **Écarté de Fiche & Stabilo** : la 4ᵉ police (Shantell Sans, annotations manuscrites) ; les annotations dans la marge ; « posé de biais » partout sauf au login et à l'écran de lancement ; Spline Mono pour *tous* les nombres (on utilise `tabular-nums` dans la police de texte, le mono est réservé aux pages, durées, compteurs et au panneau dev).

---

## 1. Principes (à relire avant chaque PR)

1. **Jaune = réviser.** Le Stabilo ne marque que ce qui mène à la révision ou en fait partie. Jamais en décoration, jamais pour une action système. La liste fermée de ses usages est au §4.
2. **Bleu Bic = agir sur l'outil.** Importer, générer, se connecter, liens, focus.
3. **Une couleur d'intercalaire par cours**, calculée à partir de l'id. Purement décorative, jamais porteuse de texte ni de statut.
4. **Une action principale par écran.** Les autres actions sont secondaires, en ghost ou dans le menu `⋯`.
5. **Rien de technique pour elle.** Pas d'euros, de TTS, de Gemini, de lot, de SSML ni de pourcentage de légendes. Tout cela vit dans « Détails techniques », envoyé par le serveur seulement si `isDev`.
6. **Chiffres honnêtes.** Chaque nombre affiché correspond à une colonne ou un `count` réel. Sinon, on affiche le texte sans chiffre.
7. **Le lecteur reste toujours sombre** et sa logique (audio, scroll-snap, `start()`, `stopPropagation`, structure des `<section>`) n'est **pas modifiée**. Seuls les `className`, les SVG et le JSX décoratif changent.

---

## 2. Design tokens

### 2.1 Fichier `src/app/globals.css` (remplace intégralement l'actuel)

```css
@import "tailwindcss";

/* Le thème est résolu par le script inline du <head> : data-theme vaut toujours "light" ou "dark". */
@custom-variant dark (&:where([data-theme="dark"], [data-theme="dark"] *));

:root {
  color-scheme: light;
  /* Surfaces */
  --bg: #F3F5F9;             /* fond de page : gris-bleu de classeur */
  --surface: #FFFFFF;        /* fiche bristol, cartes */
  --surface-2: #EBEEF5;      /* pistes, segmented, survol, squelettes */
  --surface-raised: #FFFFFF; /* sheets, menus, dialogues (avec --shadow-pop) */
  --border: #DCE4F1;         /* filets, séparateurs, contour des fiches */
  --border-strong: #848EA3;  /* bordure de champ, dropzone, bouton secondaire (3,3:1 sur blanc) */
  /* Texte */
  --text: #171A23;           /* 16:1 sur --bg */
  --text-muted: #5A6377;     /* 6:1 sur --surface, 5,5:1 sur --bg */
  --text-faint: #8A93A6;     /* désactivé ou décoratif uniquement (jamais d'info) */
  /* Action (Bic) */
  --primary: #1F3FB8;        /* 8,5:1 sur blanc */
  --primary-hover: #19349A;
  --primary-contrast: #FFFFFF;
  --primary-soft: #E7ECFB;   /* onglet actif, sélection, survol */
  /* Signature (Stabilo) */
  --highlight: #FFEF3A;
  --highlight-contrast: #171A23; /* ~15:1 */
  --highlight-edge: #D9C400;     /* « épaisseur du feutre » sous le bouton */
  /* Sémantique */
  --success: #17703B;        /* 6,1:1 sur blanc */
  --success-soft: #DDF5D2;
  --warning: #99500F;        /* 6:1 sur blanc */
  --warning-soft: #FFE9CC;
  --danger: #C8302C;         /* 5,4:1 sur blanc */
  --danger-soft: #FDECEB;
  --focus: #1F3FB8;
  /* Dev */
  --dev-bg: #FFF8D6;
  --dev-border: #B39A2E;
  /* Intercalaires de cours (décoratifs, jamais de texte dessus sauf --text) */
  --tab-1: #FF8BC9; /* rose */
  --tab-2: #7FD3FF; /* ciel */
  --tab-3: #C6A6FF; /* lilas */
  --tab-4: #6FE0CF; /* turquoise */
  --tab-5: #FFB59C; /* pêche */
  /* Divers */
  --scrim: rgb(13 15 21 / 0.45);
  --statusbar: #171A23;      /* bande sous la barre d'état iOS (voir §5.4) */
  --shadow-card: 0 1px 0 var(--border), 0 3px 8px -4px rgb(23 26 35 / 0.10);
  --shadow-pop: 0 12px 32px -8px rgb(23 26 35 / 0.25);
  --shadow-highlight: 0 2px 0 var(--highlight-edge);

  /* Lecteur : fixe, indépendant du thème */
  --player-bg: #0D0F15;
  --player-surface: #191C25;
  --player-surface-2: #232734;
  --player-text: #F4F5F8;
  --player-muted: rgb(244 245 248 / 0.72); /* ≥ 9:1 */
  --player-faint: rgb(244 245 248 / 0.45); /* décoratif uniquement */
  --player-line: rgb(255 255 255 / 0.12);
  --player-caption-box: rgb(13 15 21 / 0.78);
  --player-focus: #FFE83D;
  --player-ok-mark: #A6F27F;   /* trait vert « bonne réponse », texte #171A23 dessus */
  --player-ok-text: #93E6A9;
  --player-danger: #FF7A72;
  --player-highlight: #FFE83D;
}

[data-theme="dark"] {
  color-scheme: dark;
  --bg: #11131A;             /* bleu-encre, pas noir neutre */
  --surface: #1A1D26;
  --surface-2: #232734;
  --surface-raised: #232734;
  --border: #2B3142;
  --border-strong: #646D85;  /* 3,2:1 sur --surface */
  --text: #ECEEF4;
  --text-muted: #9AA3B8;     /* 6,6:1 sur --surface */
  --text-faint: #646D82;
  --primary: #8EA4FF;
  --primary-hover: #A9BAFF;
  --primary-contrast: #0E1430;
  --primary-soft: #1E2646;
  --highlight: #FFE83D;
  --highlight-contrast: #171A23;
  --highlight-edge: #C9B400;
  --success: #93E6A9;
  --success-soft: #1C3324;
  --warning: #FFC27A;
  --warning-soft: #3A2A12;
  --danger: #FF7A72;
  --danger-soft: #3A1C1F;
  --focus: #8EA4FF;
  --dev-bg: #2A2716;
  --dev-border: #7A6B2C;
  --tab-1: #E57AB4; --tab-2: #6BB8E0; --tab-3: #A98BE0; --tab-4: #5AC2B3; --tab-5: #E09A83;
  --scrim: rgb(0 0 0 / 0.6);
  --statusbar: #11131A;
  --shadow-card: none;       /* en sombre, la bordure suffit */
  --shadow-pop: 0 12px 32px -8px rgb(0 0 0 / 0.6);
}

@theme inline {
  /* Couleurs → classes bg-bg, bg-surface, text-fg, text-fg-muted, border-border, bg-primary, bg-highlight… */
  --color-bg: var(--bg);
  --color-surface: var(--surface);
  --color-surface-2: var(--surface-2);
  --color-surface-raised: var(--surface-raised);
  --color-border: var(--border);
  --color-border-strong: var(--border-strong);
  --color-fg: var(--text);
  --color-fg-muted: var(--text-muted);
  --color-fg-faint: var(--text-faint);
  --color-primary: var(--primary);
  --color-primary-hover: var(--primary-hover);
  --color-primary-contrast: var(--primary-contrast);
  --color-primary-soft: var(--primary-soft);
  --color-highlight: var(--highlight);
  --color-highlight-contrast: var(--highlight-contrast);
  --color-success: var(--success);
  --color-success-soft: var(--success-soft);
  --color-warning: var(--warning);
  --color-warning-soft: var(--warning-soft);
  --color-danger: var(--danger);
  --color-danger-soft: var(--danger-soft);
  --color-focus: var(--focus);
  --color-dev-bg: var(--dev-bg);
  --color-dev-border: var(--dev-border);
  --color-player-bg: var(--player-bg);
  --color-player-surface: var(--player-surface);
  --color-player-surface-2: var(--player-surface-2);
  --color-player-text: var(--player-text);
  --color-player-muted: var(--player-muted);
  --color-player-faint: var(--player-faint);
  --color-player-line: var(--player-line);
  --color-player-highlight: var(--player-highlight);
  --color-player-ok: var(--player-ok-mark);
  --color-player-ok-text: var(--player-ok-text);
  --color-player-danger: var(--player-danger);

  /* Polices (voir §3) */
  --font-display: var(--nf-display), ui-sans-serif, system-ui, sans-serif;
  --font-sans: var(--nf-body), ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif;
  --font-mono: var(--nf-mono), ui-monospace, "SF Mono", Menlo, monospace;

  /* Échelle typographique (voir §3.2) */
  --text-display-2xl: 3.25rem;  --text-display-2xl--line-height: 3.5rem;   --text-display-2xl--letter-spacing: -0.02em; --text-display-2xl--font-weight: 800;
  --text-display-xl: 2.25rem;   --text-display-xl--line-height: 2.5rem;    --text-display-xl--letter-spacing: -0.02em;  --text-display-xl--font-weight: 800;
  --text-display-lg: 2.5rem;    --text-display-lg--line-height: 2.75rem;   --text-display-lg--letter-spacing: -0.02em;  --text-display-lg--font-weight: 750;
  --text-display: 1.875rem;     --text-display--line-height: 2.125rem;     --text-display--letter-spacing: -0.02em;     --text-display--font-weight: 750;
  --text-title: 1.375rem;       --text-title--line-height: 1.75rem;        --text-title--letter-spacing: -0.01em;       --text-title--font-weight: 750;
  --text-heading: 1.125rem;     --text-heading--line-height: 1.5rem;       --text-heading--letter-spacing: -0.01em;     --text-heading--font-weight: 650;
  --text-body: 1rem;            --text-body--line-height: 1.5rem;
  --text-small: 0.875rem;       --text-small--line-height: 1.25rem;
  --text-eyebrow: 0.75rem;      --text-eyebrow--line-height: 1rem;         --text-eyebrow--letter-spacing: 0.08em;      --text-eyebrow--font-weight: 700;
  --text-mono: 0.8125rem;       --text-mono--line-height: 1.125rem;
  --text-hook: 1.875rem;        --text-hook--line-height: 2.125rem;        --text-hook--font-weight: 800;               /* accroche du lecteur */
  --text-caption: 1.5rem;       --text-caption--line-height: 1.875rem;     --text-caption--font-weight: 800;            /* karaoké */

  /* Rayons */
  --radius-fiche: 6px;   /* cartes / fiches */
  --radius-field: 8px;   /* champs */
  --radius-btn: 10px;    /* boutons, choix du quiz, menus */
  --radius-zone: 12px;   /* dropzone, panneau dev, bannières */
  --radius-frame: 16px;  /* cadre 9:16 */
  --radius-sheet: 20px;  /* bottom sheets, quiz */

  --shadow-card: var(--shadow-card);
  --shadow-pop: var(--shadow-pop);

  --animate-shimmer: shimmer 1.6s linear infinite;
  --animate-pulse-dot: pulse-dot 1.6s ease-in-out infinite;
}

@keyframes shimmer { from { background-position: 200% 0 } to { background-position: -200% 0 } }
@keyframes pulse-dot { 0%,100% { opacity: 1 } 50% { opacity: .35 } }

html { -webkit-text-size-adjust: 100%; scroll-padding-bottom: calc(64px + env(safe-area-inset-bottom) + 16px); }
@media (min-width: 1024px) { html { scroll-padding-bottom: 16px; } }
body { background: var(--bg); color: var(--text); font-family: var(--font-sans); font-feature-settings: "kern"; }
h1, h2, h3 { text-wrap: balance; }
p { text-wrap: pretty; }
.tnum { font-variant-numeric: tabular-nums; }

:focus-visible { outline: 2px solid var(--focus); outline-offset: 2px; border-radius: 4px; }
.player :focus-visible { outline-color: var(--player-focus); }
.player { color-scheme: dark; }

@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { animation-duration: 0.001ms !important; animation-iteration-count: 1 !important; transition-duration: 0.001ms !important; }
}
```

La recette du surligneur (`.stabilo`) se trouve au §4. Elle est ajoutée dans ce même fichier.

**Migration :** `--background`, `--foreground`, `--muted` et `--accent` sont **supprimés**. Dans le lecteur, `bg-accent text-black` devient `bg-highlight text-highlight-contrast`, `text-accent` devient `text-player-muted` (eyebrows) et `text-white/xx` devient `text-player-muted` ou `text-player-faint`. Un `grep -rn "accent" src/` doit renvoyer 0 résultat à la fin.

### 2.2 Espacement

- Base 4 px (échelle Tailwind par défaut).
- Gouttière de page : `px-5` (20 px) sur mobile, `lg:px-8` (32 px) sur desktop.
- Entre sections : `gap-8` (32 px) sur mobile, `lg:gap-12` (48 px).
- Padding des cartes : `p-4` sur mobile, `lg:p-5`.
- Écart vertical dans une carte : `gap-3` (12 px). Dans une liste de lignes : `gap-2`.
- Largeur max des pages de lecture (cours, capsule, import) : `max-w-[720px]`. Accueil et Mes cours sur desktop : `max-w-[1040px]`. Formulaire de login : `max-w-[420px]`.

### 2.3 Couches z-index

| Couche | z | Usage |
|---|---|---|
| contenu | 0 | |
| en-tête de page collant | 30 | `AppHeader` |
| barre d'onglets / barre latérale | 40 | `TabBar`, `Sidebar` |
| scrim | 50 | fond des sheets et dialogues |
| sheet / popover / menu | 60 | Réglages, menu `⋯` |
| dialog | 70 | `<dialog>` natif (top layer, valeur indicative) |
| toast | 80 | `Toaster` |
| lecteur | indépendant | le lecteur est hors du shell ; ses z internes (quiz z-20, lancement z-40) ne changent pas |

---

## 3. Typographie

### 3.1 Polices (`src/app/fonts.ts`, importé par `layout.tsx`)

```ts
import { Bricolage_Grotesque, Atkinson_Hyperlegible_Next, Spline_Sans_Mono } from "next/font/google";

export const display = Bricolage_Grotesque({
  subsets: ["latin", "latin-ext"], axes: ["opsz", "wdth"], display: "swap", variable: "--nf-display",
});
export const body = Atkinson_Hyperlegible_Next({
  subsets: ["latin", "latin-ext"], weight: ["400", "500", "700"], display: "swap", variable: "--nf-body",
});
export const mono = Spline_Sans_Mono({
  subsets: ["latin"], weight: ["400", "500"], display: "swap", variable: "--nf-mono", preload: false,
});
// <html className={`${display.variable} ${body.variable} ${mono.variable}`}>
```

Les variables next/font sont préfixées `--nf-*`, et Tailwind expose ensuite `--font-display`, `--font-sans` et `--font-mono`. On ne les nomme pas directement `--font-mono` pour éviter la référence circulaire `--font-mono: var(--font-mono)` dans `@theme`. Classes : `font-display`, `font-sans` (par défaut sur `body`), `font-mono`.

| Rôle | Police | Usages |
|---|---|---|
| Display | **Bricolage Grotesque** (variable : wght 200–800, opsz, wdth) | Logotype, titres de page et de section, titres de carte de cours, chiffre clé de l'accueil, accroche et karaoké du lecteur, question du quiz. `font-optical-sizing: auto` (défaut) gère l'axe opsz. |
| Texte / UI | **Atkinson Hyperlegible Next** 400/500/700 | Tout le reste : paragraphes, libellés, boutons, champs, choix du quiz, statuts. |
| Utilitaire | **Spline Sans Mono** 400/500 | Plages de pages « p. 41–58 », durées « 58 s », compteur « 3/12 », vitesse « 1,25× », badge de type de fichier « PDF », pourcentage d'envoi, **tout le panneau Détails techniques**. |

### 3.2 Échelle et classes

| Token | Mobile | Desktop (lg) | Classes | Usage |
|---|---|---|---|---|
| display-xl | 36/40, 800 | 52/56 | `font-display text-display-xl lg:text-display-2xl` | Salutation de l'accueil |
| display | 30/34, 750 | 40/44 | `font-display text-display lg:text-display-lg` | h1 des pages (Mes cours, titre de cours, Importer), titre de lancement |
| title | 22/28, 750 | idem | `font-display text-title` | h2 de section, titre de fiche session |
| heading | 18/24, 650 | idem | `font-display text-heading` | Titre de chapitre, de capsule, d'état vide |
| body | 16/24, 400 | idem | `text-body` | Paragraphes. **Champs toujours en 16 px** (sinon zoom iOS). |
| small | 14/20, 400–500 | idem | `text-small` | Métadonnées, aides, libellés de champ (500) |
| eyebrow | 12/16, 700, +0,08em | idem | `text-eyebrow uppercase text-fg-muted` | « SESSION DU JOUR », « CH. 3 ». **Une par bloc au maximum.** |
| mono | 13/18, 500 | idem | `font-mono text-mono tnum` | Voir le tableau ci-dessus |
| hook (lecteur) | 30/34, 800 | idem | `font-display text-hook` | Accroche de scène (taille actuelle conservée si le calage en dépend) |
| caption (lecteur) | 24/30, 800, `font-stretch: 92%` | 26/32 | `font-display text-caption [font-stretch:92%]` | Sous-titres karaoké |

**Règles :**
- Au maximum deux graisses de Bricolage par écran (750 et 800 en pratique). Pas d'italique. Pas de majuscules sur les boutons.
- Les titres de cours issus du PDF (casse imprévisible) sont en Atkinson 700 sur les cartes de liste et en Bricolage uniquement en en-tête de page.
- Les nombres dans le texte courant utilisent la classe `tnum` (Atkinson), pas le mono.
- Virgule décimale (« 1,25× », « 42,8 Mo »), unités « Mo / Go », 24 h avec « h » (« 14 h 30 »).

### 3.3 Typographie française : `src/lib/ui/fr.ts`

```ts
const NNBSP = " ", NBSP = " ";
/** Espace fine insécable avant ; ! ? : % € et insécable à l'intérieur de « ». Idempotent. */
export function fr(s: string): string {
  return s
    .replace(/[   ]?([;!?:%€])/g, (m, p, off, str) => (p === ":" && /\d$/.test(str.slice(0, off)) ? m : NNBSP + p))
    .replace(/«[   ]?/g, "«" + NBSP)
    .replace(/[   ]?»/g, NBSP + "»");
}
export const nf = new Intl.NumberFormat("fr-FR");
export const pct = (n: number) => `${Math.round(n)}${NNBSP}%`;
export const eur = new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" });
export const mo = (bytes: number) => `${new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 1 }).format(bytes / 1_000_000)}${NBSP}Mo`;
export function duration(sec: number | null | undefined) {
  if (!sec) return "";
  const s = Math.round(sec);
  return s < 60 ? `${s}${NBSP}s` : `${Math.floor(s / 60)}${NBSP}min${NBSP}${String(s % 60).padStart(2, "0")}`;
}
export const dayEyebrow = (d = new Date()) =>
  new Intl.DateTimeFormat("fr-FR", { weekday: "long", day: "numeric", month: "long", timeZone: "Europe/Paris" }).format(d);
export const shortDate = (d: Date) => new Intl.DateTimeFormat("fr-FR", { day: "numeric", month: "short", timeZone: "Europe/Paris" }).format(d);
export const plural = (n: number, one: string, many: string) => `${nf.format(n)}${NBSP}${n > 1 ? many : one}`;
```

Les chaînes du §9 contiennent déjà les espaces correctes. `fr()` sert de filet de sécurité pour les chaînes dynamiques (titres de quiz, messages d'API).

---

## 4. Élément signature : le coup de Stabilo

Un trait de surligneur jaune aux bords légèrement irréguliers, incliné, qui se trace de gauche à droite derrière un mot.

### 4.1 Recette CSS (dans `globals.css`)

```css
.stabilo {
  position: relative; isolation: isolate;
  color: var(--highlight-contrast);
  -webkit-box-decoration-break: clone; box-decoration-break: clone;
}
.stabilo::before {
  content: ""; position: absolute; z-index: -1;
  inset: 0.08em -0.18em 0.02em -0.14em;
  background: var(--stabilo-color, var(--highlight));
  border-radius: 0.28em 0.5em 0.32em 0.55em / 0.55em 0.3em 0.6em 0.35em;
  transform: rotate(-1.2deg) skewX(-6deg);
  clip-path: inset(0 0 0 0);
  transition: clip-path var(--stabilo-dur, 180ms) cubic-bezier(.2,.8,.2,1);
}
.stabilo[data-drawing="true"]::before { clip-path: inset(0 100% 0 0); }
/* « Marque basse » pour les grands titres sur fond clair : le trait passe sous l'encre */
.stabilo-low { color: inherit; }
.stabilo-low::before { inset-block-start: 0.45em; }
:root:not([data-theme="dark"]) .stabilo-low::before { mix-blend-mode: multiply; }
/* Variante verte (bonne réponse au quiz) */
.stabilo-ok { --stabilo-color: var(--player-ok-mark); }
/* Dans le lecteur : aplat plein, sans blend, tracé plus rapide */
.player .stabilo { --stabilo-dur: 90ms; --stabilo-color: var(--player-highlight); }
.player .stabilo.stabilo-ok { --stabilo-color: var(--player-ok-mark); }
/* Fond de schéma très clair : contour de sécurité */
.player .stabilo::before { box-shadow: 0 0 0 1px rgb(0 0 0 / 0.25); }
```

Composant `src/components/ui/highlight.tsx` :
```tsx
<Highlight as="span" variant="default|low|ok" draw?: boolean>{children}</Highlight>
```
Avec `draw` (par défaut true), le composant pose `data-drawing="true"` au montage puis le retire au frame suivant (`requestAnimationFrame`) pour déclencher le tracé. Si `useReducedMotion()` est vrai, il n'y a pas de tracé. **On n'écrit jamais `.stabilo` ou `bg-highlight` directement** : on passe par `<Highlight>` ou par `buttonClass({variant:"highlight"})`.

### 4.2 Liste fermée des usages (et nulle part ailleurs)

1. **Karaoké** (`DynamicCaptions`, et l'aperçu de `/episodes/[id]`) : le mot courant reçoit `.stabilo` (tracé en 90 ms) et **le `scale-110` actuel est supprimé** (il provoque du reflow). Mots passés en `--player-text`, mots à venir en `--player-faint`.
2. **Accueil** : le groupe chiffré de la salutation (« **12 capsules** t'attendent »), en variante `low` en clair.
3. **Écran de lancement du feed** : le dernier mot du titre sur la fiche blanche.
4. **Bouton `highlight`** : uniquement pour « Lancer ma révision », « Réviser tout le cours », « Réviser ce chapitre », « Lancer la session », « Capsule suivante », « Terminer la session ».
5. **Barre de progression du lecteur** : segment en cours rempli en `--player-highlight`.
6. **Quiz** : la bonne réponse reçoit la variante **verte** `stabilo-ok`.
7. **Logotype** « Skema » : trait bas sous « ema » (login et barre latérale uniquement).

### 4.3 Motif secondaire : l'intercalaire de cours

`src/lib/ui/course-color.ts` :
```ts
export const TAB_VARS = ["--tab-1","--tab-2","--tab-3","--tab-4","--tab-5"] as const;
export function courseTab(id: string): string {          // retourne "var(--tab-n)"
  let h = 0; for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return `var(${TAB_VARS[h % 5]})`;
}
```
Usages :
- bord gauche de 6 px des cartes de cours ;
- onglet trapézoïdal au-dessus de l'en-tête de la page cours (`clip-path: polygon(8% 0, 92% 0, 100% 100%, 0 100%)`, hauteur 24, texte `--text` 12/700 : nom court = premier segment avant « · », 12 caractères max) ;
- pastille de 8 px devant chaque cours dans la barre latérale ;
- pastille de 8 px dans l'en-tête du lecteur ;
- liseré de 4 px en haut de la feuille quiz.

Pour la couleur dans le lecteur : la `courseId` est passée si elle est déjà présente dans l'item du feed. Sinon, on n'affiche pas la pastille (on n'ajoute pas de donnée au lecteur juste pour ça).

### 4.4 Variante « fiche lignée » (décor rare)

`repeating-linear-gradient(transparent 0 27px, var(--border) 27px 28px)` plus une ligne de marge verticale à 28 px (`#F4A9A6` en clair, `#5E2A30` en sombre, `#F4A9A6` sur la fiche blanche du lecteur). **Uniquement** sur : la fiche du login, les états vides, la fiche de lancement du feed.

---

## 5. Shell et navigation

### 5.1 Arborescence

```
src/app/layout.tsx                  ← polices, script de thème, viewport, <Providers> (MotionConfig + Toaster)
src/app/(app)/layout.tsx            ← <AppShell> (TabBar mobile/tablette, Sidebar ≥1024)
src/app/(app)/page.tsx              ← / « Aujourd'hui »
src/app/(app)/courses/page.tsx      ← NOUVEAU /courses « Mes cours »
src/app/(app)/courses/[id]/…        ← déplacé
src/app/(app)/upload/…              ← déplacé
src/app/(app)/episodes/[id]/…       ← déplacé
src/app/(app)/dev/page.tsx          ← NOUVEAU /dev « Détails techniques » (notFound() si !isDev)
src/app/login, src/app/feed, src/app/demo   ← hors shell (plein écran)
src/components/shell/{app-shell.tsx, app-header.tsx, tab-bar.tsx, sidebar.tsx, nav-link.tsx, account-menu.tsx}
```
Le déplacement dans `(app)` se fait dans un commit séparé, purement mécanique : les URL ne changent pas, mais les imports relatifs (par exemple `./sign-out-button`) doivent être corrigés.

### 5.2 Mobile et tablette (< 1024 px)

```
┌───────────────────────────────────┐
│▓▓▓▓▓▓▓▓▓▓▓ barre d'état ▓▓▓▓▓▓▓▓▓▓│ hauteur env(safe-area-inset-top), fond --statusbar
│ Skema                         (L) │ AppHeader 56 px, bg-bg/90 + backdrop-blur, sticky
│ ‹ Mes cours       (sur les sous-pages) │
│ …contenu…  (pb = 64 + safe-bottom + 24) │
├───────────────────────────────────┤
│  ⌂            ▤            ⇪      │ TabBar 64 px + max(env(safe-area-inset-bottom), 12px)
│ Aujourd'hui  Mes cours   Importer │ libellés 12/700 toujours visibles
└───────────────────────────────────┘
```
- **TabBar** : `fixed inset-x-0 bottom-0 z-40`, fond `bg-surface/90 backdrop-blur-md`, `border-t border-border`. Trois `<NavLink>` de 64 × ≥ 72 px. Onglet actif : icône et libellé en `text-primary`, pastille `bg-primary-soft` 56 × 32 px (radius 999) derrière l'icône, `aria-current="page"`. Inactif : `text-fg-muted`. `<nav aria-label="Navigation principale">`.
- Onglets : « Aujourd'hui » `/` (IconHome), « Mes cours » `/courses` et `/courses/*` (IconBook), « Importer » `/upload` (IconUpload).
- **AppHeader** : à gauche, le logotype « Skema » (Bricolage 800, 22 px) sur `/`, ou un lien retour `‹ <parent>` sur les sous-pages (cible de 44 px). À droite, l'**avatar** 36 px : initiale du prénom en Bricolage 700, `bg-primary-soft text-primary`. Il ouvre la **feuille Réglages** (§6.15).
- Tablette (768–1023 px) : même barre d'onglets, contenu `max-w-[640px] mx-auto`.
- La TabBar est **masquée sur /login, /feed et /demo** (ces routes sont hors du groupe).

### 5.3 Desktop (≥ 1024 px)

```
┌──────────────────┬──────────────────────────────────────────────┐
│ Sk[e]ma          │                                              │
│                  │   contenu max-w 1040 (accueil, Mes cours)    │
│ ⌂ Aujourd'hui    │   ou 720 (cours, import, capsule)            │
│ ▤ Mes cours      │   px-8, pt-10                                │
│ ⇪ Importer       │                                              │
│                  │                                              │
│ MES CLASSEURS    │                                              │
│ ● UE 1 · Bioch…  │ ← pastille intercalaire + titre tronqué       │
│ ● UE 2 · Physi…  │   + statut mono 12 (« lecture… ») si busy    │
│ ● UE 3 · Anat…   │   5 cours max, puis « Tout voir »            │
│                  │                                              │
│ (L) <Prénom>      ⚙   │ ← ouvre le popover Réglages (280 px)         │
└──────────────────┴──────────────────────────────────────────────┘
```
- Sidebar `fixed left-0 inset-y-0 w-[264px] z-40 bg-bg border-r border-border`. Contenu décalé de `lg:pl-[264px]`. Pas d'AppHeader sur desktop, sauf le lien retour qui reste en haut du contenu.
- Entrées de navigation de 40 px, radius 10. Actif : `bg-primary-soft text-primary font-bold`. Survol : `bg-surface-2`.
- La liste « Mes classeurs » lit `listCourses` dans un `<Suspense>` dont le fallback est 3 lignes `Skeleton` de 32 px (contrainte cacheComponents).

### 5.4 Safe areas, PWA et thème

- `viewport` : `viewportFit: "cover"` (déjà présent), `themeColor: [{ media: "(prefers-color-scheme: light)", color: "#F3F5F9" }, { media: "(prefers-color-scheme: dark)", color: "#11131A" }]`.
- `manifest.ts` : `background_color: "#11131A"`, `theme_color: "#11131A"`.
- **Barre d'état iOS** : on conserve `statusBarStyle: "black-translucent"`, parce que le lecteur doit rester immersif. Le texte de la barre d'état est alors blanc. Le shell peint donc une bande `--statusbar` de hauteur `env(safe-area-inset-top)` (encre `#171A23` en clair, comme le dos d'un classeur, et `--bg` en sombre). **À valider sur son iPhone.** Si le rendu déplaît, l'alternative documentée est `statusBarStyle: "default"`, et le lecteur perd alors l'affichage sous la barre d'état.
- **Script de thème** : statique, inline dans le `<head>` du root layout, avec `suppressHydrationWarning` sur `<html>`. Il ne lit **aucun cookie** (compatibilité cacheComponents) :
```html
<script>(function(){try{var p=localStorage.getItem("skema-theme")||"system";var d=p==="dark"||(p==="system"&&matchMedia("(prefers-color-scheme: dark)").matches);document.documentElement.dataset.theme=d?"dark":"light";}catch(e){document.documentElement.dataset.theme="light"}})()</script>
```
  Le composant client `ThemeControl` écrit `localStorage` puis applique `data-theme`. En mode `system`, il écoute `matchMedia(...).onchange`.
- **Lecteur** : son conteneur racine reçoit `className="player"` et un `bg-player-bg`. Les tokens `--player-*` ne dépendent pas du thème.
- `min-h-dvh` au lieu de `min-h-screen`. `@media (display-mode: standalone)` sert à masquer tout indice d'installation (aucun n'est prévu en v1).

---

## 6. Composants partagés (`src/components/ui/`)

Tous les composants sont sans dépendance, stylés avec les tokens Tailwind. Leurs props sont données en TypeScript.

### 6.1 Icônes : `icons.tsx` (le fichier existe, on le complète)

Grille 24, trait 1,75, `stroke="currentColor"`, extrémités rondes, `aria-hidden` par défaut, tailles 16/20/24.

| Besoin | Icône | État |
|---|---|---|
| Aujourd'hui | `IconHome` | existe |
| Mes cours | `IconBook` | existe |
| Importer | `IconUpload` | existe |
| Lecture / pause | `IconPlay` (plein), `IconPause` | existent |
| Fermer | `IconClose` | existe |
| Revoir | `IconReplay` | existe |
| Régénérer / réessayer | `IconRefresh` | existe |
| Navigation | `IconChevronLeft/Right/Down`, `IconArrowDown`, `IconArrowRight` | existent |
| Statuts | `IconCheck`, `IconAlert`, `IconInfo`, `IconClock`, `Spinner` | existent |
| **À générer** | `IconCircleDashed` (cercle en pointillés `strokeDasharray="3 3"`) | **à créer** |
| Fichier | `IconFile` | existe |
| Ajouter | `IconPlus` | existe |
| Son | `IconVolume` | existe |
| **Glisser vers le haut** | `IconSwipeUp` (main + flèche haut) | **à créer** |
| **Toucher** | `IconTap` (doigt + onde) | **à créer** |
| Menu | `IconMore` (3 points horizontaux, cercles r = 1,25 pleins) | **à créer** |
| Mot de passe | `IconEye`, `IconEyeOff` | existent |
| Déconnexion | `IconLogout` | existe |
| Dev | `IconWrench` | existe |
| **Thème** | `IconSun`, `IconMoon`, `IconMonitor` | **à créer** |
| Vidéo | `IconYoutube` (plein `#FF0033`) | existe |
| **Google** | `IconGoogle` (logo G officiel 4 couleurs, `fill`, sans stroke) | **à créer** |
| Lien externe | `IconExternal` | existe |
| Nouveauté | `IconSparkles` | existe (bouton Générer) |

Après la refonte, aucun glyphe unicode ▶ ✕ ↺ ↗ ✅ ⚠️ ✓ ne doit rester dans le JSX (vérification par `grep`).

### 6.2 Button : `button.tsx`

```ts
type Variant = "highlight" | "primary" | "secondary" | "ghost" | "danger";
type Size = "sm" | "md" | "lg" | "xl";
export function buttonClass(o: { variant?: Variant; size?: Size; full?: boolean; className?: string }): string;
export function Button(p: ButtonHTMLAttributes & { variant?; size?; full?; loading?: boolean; loadingLabel?: string; icon?: ReactNode });
```
| Variante | Style | Usage |
|---|---|---|
| `highlight` | `bg-highlight text-highlight-contrast shadow-[var(--shadow-highlight)]`, radius `0.6em 0.75em 0.6em 0.8em / 0.7em 0.6em 0.75em 0.6em` (irrégularité douce), pressé : `translate-y-px shadow-none` | **Révision uniquement** (liste du §4.2) |
| `primary` | `bg-primary text-primary-contrast hover:bg-primary-hover`, pressé `scale-[.98]` | Importer, Générer, Se connecter, Réessayer |
| `secondary` | `border-[1.5px] border-border-strong text-fg bg-transparent hover:bg-primary-soft` | Continuer avec Google, Annuler, Revoir |
| `ghost` | `text-primary hover:underline underline-offset-4`, sans bord, padding horizontal 8 | « Changer », « Tout voir », liens d'action |
| `danger` | `border-[1.5px] border-danger/40 text-danger hover:bg-danger-soft` | Dialogues de confirmation uniquement |

Tailles : `sm` 36 px (dev et desktop uniquement, zone cliquable étendue à 44 par `before:` inset), `md` 44 px, `lg` 52 px (CTA principal), `xl` 56 px (lancement, quiz). Radius `--radius-btn` (sauf `highlight`). Texte Atkinson 700, 16 px (`sm` : 14). `gap-2`, icône à gauche, 20 px.
États :
- `disabled` → `opacity-45 cursor-not-allowed`, sans changement de couleur ;
- `loading` → `Spinner` 16 px à la place de l'icône, libellé remplacé par `loadingLabel`, `aria-busy="true"`, bouton désactivé ;
- focus-visible → anneau global (§2.1).

### 6.3 Card / Fiche : `card.tsx`

```ts
Card({ as?: "div"|"section"|"article"|"li"; variant?: "plain"|"lined"|"dashed"; tab?: string /* courseTab(id) */; tabStyle?: "edge"|"top"; interactive?: boolean; flash?: boolean; className? })
```
- `plain` : `bg-surface rounded-[var(--radius-fiche)] border border-border shadow-[var(--shadow-card)] p-4 lg:p-5`.
- `lined` : `plain` + lignes bristol + marge (§4.4).
- `dashed` : `border-2 border-dashed border-border-strong bg-transparent shadow-none` (ligne « Importer un cours », chapitre à générer).
- `tab` + `edge` : `border-l-[6px]` de la couleur du cours. `tab` + `top` : onglet trapézoïdal au-dessus.
- `interactive` (carte entièrement cliquable, rendue en `<Link>`) : `hover:bg-surface-2 active:scale-[.995]`, chevron à droite.
- `flash` : fond `success-soft` pendant 600 ms (chapitre qui passe à « Prêt »).

### 6.4 StatusPill : `status-pill.tsx`

```ts
StatusPill({ kind: "course"|"chapter"|"episode"; status: string; progress?: { ready: number; total: number }; size?: "sm"|"md" })
```
Hauteur 24, radius 999, `px-2.5`, Atkinson 700 12 px, icône 14 px **plus** texte. La couleur n'est jamais seule à porter l'information.

| kind | status | Ton | Icône | Libellé |
|---|---|---|---|---|
| course | `processing` | warning-soft / warning | Spinner | « Lecture du cours… » |
| course | `ready` | n'affiche pas de pastille (la carte montre la progression) | – | – |
| course | `failed` | danger-soft / danger | IconAlert | « Lecture impossible » |
| chapter | `pending` | surface-2 / fg-muted | IconCircleDashed | « À générer » |
| chapter | `processing` | warning-soft / warning | Spinner | « Préparation… » ou « Préparation… 3/8 » si `progress.total > 0` |
| chapter | `ready` | success-soft / success | IconCheck | « Prêt » |
| chapter | `failed` | danger-soft / danger | IconAlert | « Échec » |
| episode | `pending` | surface-2 / fg-muted | IconClock | « En attente » |
| episode | `scripting` | warning-soft / warning | Spinner | « Écriture… » |
| episode | `tts` | warning-soft / warning | Spinner | « Mise en voix… » |
| episode | `ready` | pas de pastille : durée en mono `text-fg-muted` (« 58 s ») | – | – |
| episode | `failed` | danger-soft / danger | IconAlert | « Échec » |
| (cours) | `due > 0` | primary-soft / primary | IconClock | « 2 à revoir » |

Dans le lecteur, le Spinner reste visible même en reduced motion, mais figé (il ne tourne pas).

### 6.5 Field et PasswordField : `field.tsx`

```ts
Field({ id, label, hint?, error?, children /* <input> */ })
TextInput(InputHTMLAttributes & { invalid?: boolean })
PasswordField({ id, label, hint?, error?, autoComplete: "current-password"|"new-password", ...input })
```
- Le libellé est **au-dessus**, `text-small font-medium text-fg`, en `<label htmlFor>`. Le placeholder n'est jamais le seul libellé ; s'il est présent, il utilise `placeholder:text-fg-muted`.
- Le champ : 48 px, `rounded-[var(--radius-field)] border-[1.5px] border-border-strong bg-surface px-3.5 text-body`. Au focus : `border-primary` et `shadow-[0_0_0_3px_var(--primary-soft)]`, sans outline par défaut (remplacé par le ring).
- L'aide est en `text-small text-fg-muted` avec `id={id+"-hint"}`.
- L'erreur : `border-danger`, puis un message `text-small text-danger` avec `IconAlert` 16 px, `id={id+"-error"}` et `role="alert"`. Le champ reçoit `aria-invalid` et `aria-describedby="hint error"`.
- PasswordField : un bouton œil de 44 × 44 est collé à droite à l'intérieur du champ (`pr-12`). Il porte `aria-label` « Afficher le mot de passe » ou « Masquer le mot de passe » et `aria-pressed`. Le type de l'input bascule entre `password` et `text`.
- Désactivé : `opacity-50`.

### 6.6 SegmentedControl : `segmented.tsx`

```ts
Segmented<T extends string>({ label: string; value: T; options: { value: T; label: string; icon? }[]; onChange(v: T); size?: "md"|"sm"; tone?: "app"|"player" })
```
Piste `bg-surface-2 rounded-[10px] p-1`, segments de 44 px de haut (`sm` : 36 px, avec une cible étendue). Segment actif : `bg-surface shadow-[var(--shadow-card)] text-fg font-bold`. L'indicateur glisse via `layoutId` (framer-motion), sauf en reduced motion. Sémantique `role="radiogroup"` et `role="radio"` avec `aria-checked`. Utilisé pour : Connexion / Inscription, Apparence, vitesse de l'aperçu de capsule.

### 6.7 Dropzone et FileCard : `dropzone.tsx`

```ts
Dropzone({ accept: string /* ACCEPT_ATTRIBUTE */; disabled?: boolean; error?: string | null; onFile(f: File | null): void })
FileCard({ file: File; onChange(): void; progress?: number | null; disabled?: boolean })
```
- Un `<label>` enveloppe `<input type="file" className="sr-only">`, ce qui rend la zone accessible au clavier (focus visible sur le label via `has-[:focus-visible]:outline`). 200 px de haut, `border-2 border-dashed border-border-strong rounded-[var(--radius-zone)]`, contenu centré.
- États :
  - repos ;
  - survol ou `dragover` : `border-primary bg-primary-soft`, icône `-translate-y-0.5`, texte « Lâche ton fichier ici » ;
  - erreur : `border-danger` et message sous la zone ;
  - désactivé : `opacity-50`.
- `onDragOver` / `onDrop` appellent le **même** `onFile` que l'input. La logique de validation existante (`uploadExtension`, `MAX_UPLOAD_BYTES`) ne change pas.
- FileCard : badge de type 40 px (`font-mono` 12/500, `bg-primary-soft text-primary`, « PDF » / « PPTX » / « PPT » / « ODP »), nom tronqué au milieu (`…`), taille `mo(size)`, bouton ghost « Changer » (rouvre l'input).

### 6.8 ProgressBar, Stepper et LiveDot : `progress.tsx`

```ts
ProgressBar({ value?: number | null /* null = indéterminée */; label: string; valueText?: string; tone?: "primary"|"success"; size?: 4|6 })
Stepper({ steps: string[]; current: number; failed?: boolean })
LiveDot({ label: string })  // point pulsant + texte, pour « Mise à jour automatique »
```
- Barre : piste `bg-surface-2`, radius 999, remplissage `bg-primary` (envoi) ou `bg-success` (capsules prêtes), transition de largeur 200 ms. `role="progressbar"` avec `aria-valuemin=0`, `aria-valuemax=100`, `aria-valuenow` et `aria-valuetext` (« 64 % envoyés »). Le pourcentage s'affiche à droite en `font-mono text-mono`.
- Indéterminée : une bande de 30 % glisse en 1,2 s. En reduced motion, la barre est **statique à 40 %** et le libellé textuel reste affiché.
- Stepper (3 étapes, horizontal) : cercles de 24 px avec numéro mono. À venir : contour `border-strong`. Actif : `bg-primary text-primary-contrast`. Fait : `bg-success-soft text-success` avec IconCheck. Échec : `bg-danger-soft text-danger` avec IconAlert. Libellés `text-small` sous chaque cercle ; l'étape active est en `font-bold`. Liste `<ol>` avec `aria-current="step"`.

### 6.9 Alert / Banner : `alert.tsx`

```ts
Alert({ tone: "info"|"warning"|"danger"|"success"; title?: string; children; action?: ReactNode; live?: boolean })
```
Fond `bg-{tone}-soft`, `border-l-4 border-{tone}` (info → `primary`), radius 12, `p-3.5`, icône 20 px (Info, Clock pour la pause, Alert, Check), texte `text-small text-fg`, titre `font-bold`. Avec `live`, on ajoute `role="alert"` pour danger et `role="status"` pour les autres.

### 6.10 EmptyState : `empty-state.tsx`

```ts
EmptyState({ illustration?: "binder"|"cards"|"done"; title: string; text: string; action: ReactNode })
```
Card `lined`, contenu centré, illustration SVG au trait `--primary` de 96 px (une fiche et un surligneur ; « done » : une fiche avec une coche), titre `heading`, texte `body text-fg-muted max-w-[36ch]`, **une seule** action.

### 6.11 Skeleton : `skeleton.tsx`

```ts
Skeleton({ className })   // bg-surface-2 + dégradé shimmer 1,6 s (coupé en reduced motion)
```
Les blocs reprennent la forme réelle (fiche de 96 px, deux lignes, pastille). **Tous les fallbacks `<Suspense>`** des pages les utilisent. Le texte seul « Chargement… » est interdit.

### 6.12 Sheet, Popover, Menu et Dialog : `sheet.tsx`, `menu.tsx`, `dialog.tsx`

- **Sheet** (mobile < 1024 px) : `<dialog>` natif ouvert avec `showModal()`, fond `::backdrop` en `var(--scrim)`, panneau collé en bas `bg-surface-raised rounded-t-[20px]`, poignée 36 × 4 `bg-border-strong`, padding bas `max(env(safe-area-inset-bottom),16px)`. Glisser vers le bas ferme la feuille (`drag="y"`, seuil 80 px). Échap ferme aussi. Le focus est piégé par le navigateur.
- **Popover** (desktop) : même contenu, 280 px de large, ancré à l'avatar, `shadow-[var(--shadow-pop)] rounded-[10px]`.
- **Menu `⋯`** : bouton icône 44 × 44 avec `aria-label` « Plus d'actions pour <titre> » et `aria-haspopup="menu"`. Les éléments font 44 px, `role="menuitem"`. Sur mobile, le menu s'ouvre en Sheet.
- **ConfirmDialog** : `<dialog>` natif, en sheet sur mobile, centré sur desktop (`max-w-[400px] rounded-[20px]`). Il contient un titre `heading`, un texte `body text-fg-muted`, puis [Annuler `secondary`] [Action `danger` ou `primary`].

### 6.13 Toast : `toast.tsx`

`useToast().show({ text, tone?: "default"|"danger", icon? })`. Pilule `bg-fg text-bg` (en sombre : `bg-surface-raised text-fg`), radius 12, 14 px, icône. Position : en bas au centre, `bottom: calc(64px + env(safe-area-inset-bottom) + 12px)` sur mobile, 24 px sur desktop. Durée 4 s. Le conteneur porte `role="status" aria-live="polite"`. Au maximum un toast visible : le nouveau remplace l'ancien.

### 6.14 DevDetails : `dev-details.tsx` (« Détails techniques »)

```ts
DevDetails({ title?: string = "Détails techniques"; inline?: boolean; defaultOpen?: boolean; children })
```
- Rendu **uniquement si le serveur a déterminé `isDev`**. Le parent ne monte pas le composant sinon : on ne masque jamais en CSS.
- Bloc : `<details>` avec `bg-dev-bg border-[1.5px] border-dashed border-dev-border rounded-[12px] font-mono text-mono`. Le `<summary>` affiche IconWrench, « Détails techniques » et un chevron qui pivote. Replié par défaut. Contenu en grille clé / valeur.
- Variante `inline` (dans une fiche de chapitre) : une seule ligne mono `border-t border-dashed border-dev-border pt-2 mt-3`, dépliable.
- Les ✅/⚠️ deviennent IconCheck `text-success` et IconAlert `text-warning`.

**Accès** : `src/lib/auth/dev.ts`
```ts
import "server-only";
export function isDeveloper(session: { user: { email: string } } | null): boolean {
  if (!session) return false;
  if (process.env.NODE_ENV === "development") return true;
  const list = (process.env.SKEMA_DEV_EMAILS ?? "").split(",").map(s => s.trim().toLowerCase()).filter(Boolean);
  return list.includes(session.user.email.toLowerCase());
}
```
`SKEMA_DEV_EMAILS` est ajouté au schéma de `env.ts`. Le booléen est passé en prop `isDev` aux composants clients (`CourseView`, `EpisodePreview`, `YoutubePreview`). Recommandé mais non bloquant : `/api/courses/[id]` retire `metrics`, `batches` et les `error` bruts si `!isDev`.

### 6.15 Feuille et popover Réglages : `account-menu.tsx`

```
┌───────────────────────────────────┐
│            ───                    │ poignée
│ (L)  <Prénom>                          │ heading
│      <e-mail>               │ small muted
│ ───────────────────────────────── │
│ Apparence                         │ small 500
│ [ Auto | Clair | Sombre ]         │ Segmented (IconMonitor/Sun/Moon)
│ ───────────────────────────────── │
│ ▷  Voir une capsule de démo     › │ ligne 48 px → /demo
│ ⚒  Détails techniques           › │ DEV SEULEMENT → /dev
│ ⎋  Se déconnecter                 │ ligne 48 px, text-danger
└───────────────────────────────────┘
```
« Se déconnecter » réutilise la logique de `sign-out-button.tsx`.

### 6.16 NavLink (client)

Utilise `usePathname()`. Actif si le chemin est égal à `href`, ou s'il commence par `href + "/"` (sauf `/`). Pose `aria-current="page"`.

---

## 7. Données (lectures additives, aucune migration)

- **Accueil** : on agrège `getStudyStats(userId)` (existe déjà) :
  - `due = Σ due` ;
  - `fresh = Σ (ready − seen)` ;
  - `ready = Σ ready` ;
  - `sessionCount = min(due + fresh, FEED_LIMIT)` (doit correspondre à ce que `/feed` chargera ; à vérifier contre le tri de `getFeedForUser`).
  - **Durée estimée** : on ajoute à `getStudyStats` les colonnes `dueSec` et `freshSec`, calculées par `sum(coalesce(episodes.durationSec, 60)) filter (...)`, puis `estMin = ceil((dueSec + freshSec) / 60)` plafonné de façon cohérente avec `FEED_LIMIT`. Sans ce changement, on n'affiche pas de durée.
- **Carte de cours** : `getStudyStats` joint par `courseId` → « 12 vues sur 30 », « 2 à revoir », barre `seen/ready`.
- **Chapitre « Préparation… 3/8 »** : `episodes` du chapitre (déjà dans la réponse de `/api/courses/[id]`) : `ready` divisé par le total des épisodes `engineType = "generated"`. Si le total vaut 0, on affiche « Préparation… » sans chiffre.
- **Écran de lancement « 5 à revoir · 7 nouvelles »** : déjà en mémoire (`items[i].progress != null` donne « à revoir », sinon « nouvelle »). Durée via `feedItemDurationMs` (existe).
- **Budget** : l'accueil ne lit que `budget.exceeded` (un booléen). Les montants et quotas TTS sont rendus **uniquement** sur `/dev`.

---

## 8. Écrans

Notation des maquettes :
- `[■ …]` = bouton highlight (révision) ;
- `[■■ …]` = bouton primary ;
- `[□ …]` = bouton secondary ;
- `‹…›` = bouton ghost ;
- `▌` = intercalaire de cours ;
- `( )` = pastille de statut.

### 8.1 `/` « Aujourd'hui »

**Mobile**
```
┌───────────────────────────────────┐
│ Skema                         (L) │
│                                   │
│ MARDI 15 DÉCEMBRE                 │ eyebrow (dayEyebrow, uppercase)
│ Salut <Prénom>,                        │ display-xl
│ [12 capsules] t'attendent.        │ <Highlight variant="low"> sur « 12 capsules »
│                                   │
│ ┌───────────────────────────────┐ │ Card plain
│ │ SESSION DU JOUR               │ │ eyebrow
│ │ 5 à revoir · 7 nouvelles      │ │ heading
│ │ ≈ 12 min                      │ │ small muted (si estMin connu)
│ │ [■ ▶  Lancer ma révision     ]│ │ lg, full → /feed
│ │ Les révisions dues passent    │ │ small muted
│ │ en premier.                   │ │
│ └───────────────────────────────┘ │
│                                   │
│ Mes cours                ‹Tout voir›│ title + ghost → /courses
│ ┌▌──────────────────────────────┐ │ Card tab edge, interactive → /courses/[id]
│ │▌UE 1 · Biochimie            › │ │ Atkinson 700 16
│ │▌━━━━━━━━━━━━──────            │ │ ProgressBar 4 success (seen/ready)
│ │▌12 vues sur 30  (◷ 2 à revoir)│ │ small muted + pill due
│ └───────────────────────────────┘ │
│ ┌▌──────────────────────────────┐ │
│ │▌UE 2 · Physiologie          › │ │
│ │▌(◌ Lecture du cours…)          │ │ pill course processing
│ └───────────────────────────────┘ │
│ ┌ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┐ │ Card dashed, Link → /upload
│   +  Importer un cours            │
│ └ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┘ │
├───────────────────────────────────┤
│   ⌂ Aujourd'hui  ▤ Mes cours  ⇪ Importer │
└───────────────────────────────────┘
```
**Desktop ≥ 1024** : grille `grid-cols-12 gap-8`. Salutation pleine largeur. Fiche session sur `col-span-7`. Colonne « Mes cours » (3 cartes + ligne Importer) sur `col-span-5`.

**États du bloc principal** (exclusifs, dans cet ordre) :

| Condition | Salutation | Fiche |
|---|---|---|
| 0 cours | « Salut <Prénom>, bienvenue. » | **EmptyState** « binder » : « Ton classeur est vide » + [■■ Importer mon premier cours]. La section « Mes cours » est masquée. |
| des cours, `ready = 0` | « Salut <Prénom>, tes capsules arrivent. » | « Rien à réviser pour l'instant » + texte + [■■ Ouvrir <cours le plus récent>] |
| `due + fresh > 0` | « Salut <Prénom>, **N capsules** t'attendent. » (1 → « **1 capsule** t'attend. ») | Fiche session (ci-dessus) |
| `ready > 0`, `due + fresh = 0` | « Salut <Prénom>, tout est à jour. » | EmptyState « done » : « Rien à revoir aujourd'hui » + [□ Revoir quand même] → /feed |

- Sans prénom (nom contenant « @ » ou vide) : « Salut, … ».
- `budget.exceeded` : `Alert tone="warning"` au-dessus de la fiche session.
- Les cours affichés sont les 3 plus récents de `listCourses`.
- Suspense : un fallback squelette (salutation 2 lignes, fiche de 180 px, 3 cartes de 72 px) **enveloppe toute la partie dynamique**.

### 8.2 `/login`

**Mobile** (plein écran, `bg-bg`, sans shell)
```
┌───────────────────────────────────┐
│          Sk[e]ma                  │ logotype Bricolage 800 34, trait Stabilo bas sous « e »
│   Tes cours en capsules de 60 s.  │ small muted
│ ┌─┬───────────────────────────────┐│ Card lined (marge rouge)
│ │ │ [ Connexion | Inscription ]   ││ Segmented
│ │ │ Content de te revoir          ││ title (« Crée ton compte »)
│ │ │ [□ G  Continuer avec Google  ]││ seulement si Google est configuré
│ │ │ ───────────── ou ──────────── ││
│ │ │ Prénom          (inscription) ││ apparaît en premier, hauteur + fondu 200 ms
│ │ │ [___________________________] ││ autocomplete="given-name"
│ │ │ E-mail                        ││
│ │ │ [___________________________] ││ type=email autocomplete="username" inputMode=email
│ │ │ Mot de passe                  ││
│ │ │ [_________________________ 👁]││ PasswordField current-/new-password
│ │ │ 10 caractères minimum         ││ hint (inscription uniquement)
│ │ │ [■■ Se connecter            ] ││ lg full, loading « Connexion… »
│ └─┴───────────────────────────────┘│
│      ‹Voir une capsule de démo›    │ → /demo
└───────────────────────────────────┘
```
- **Desktop** : la même fiche, `max-w-[420px]`, centrée verticalement, posée de biais (`rotate-[-0.6deg]`) avec une seconde fiche vide derrière (`rotate-[2deg] opacity-60`). En reduced motion, le décor reste statique.
- Les erreurs globales (identifiants faux, réseau) sont une `Alert danger` au-dessus du bouton. Les erreurs de champ (format d'e-mail, longueur) sont placées sous le champ concerné.
- Pas de lien « Mot de passe oublié » en v1 (la réinitialisation par e-mail n'est pas configurée). À ajouter quand elle le sera.

### 8.3 `/upload` « Importer un cours »

**Mobile**
```
┌───────────────────────────────────┐
│ ‹ Retour                      (L) │
│ Importer un cours                 │ display
│ Skema le découpe en chapitres,    │ body muted
│ puis en capsules de 60 s.         │
│ ┌ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┐ │ Dropzone 200 px
│          [IconFile 32]            │
│    Choisis ton support de cours   │ heading
│  PDF, PowerPoint ou ODP · 300 Mo max │ small muted
│ └ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┘ │
│ ── après sélection : ──           │
│ ┌───────────────────────────────┐ │ FileCard
│ │ [PDF] Biochimie_UE1_CM3.pdf   │ │
│ │       42,8 Mo        ‹Changer›│ │
│ └───────────────────────────────┘ │
│ Titre du cours                    │ Field, prérempli par titleFromFilename
│ [Biochimie UE1 CM3_____________]  │
│ C'est le nom que tu verras dans   │ hint
│ Mes cours.                        │
│ ① Envoi ─── ② Lecture ─── ③ Chapitres │ Stepper (visible dès que l'envoi commence)
│ ━━━━━━━━━━━━━━━━━━━━───────  64 % │ ProgressBar 6 primary (Envoi), indéterminée (Lecture)
│ [■■ Importer le cours           ] │ lg full ; sticky en bas au-dessus de la TabBar sur mobile
└───────────────────────────────────┘
```
- **Desktop** : colonne de 720 px. Le texte de la dropzone devient « Dépose ton fichier ici ou parcours tes dossiers ».
- **Phases du bouton** (pilotées par l'état existant du formulaire) :
  - `idle` → « Importer le cours » (désactivé tant qu'il n'y a pas de fichier valide) ;
  - envoi → « Envoi… 64 % » (Stepper étape 1) ;
  - enregistrement → « Lecture du document… » (Stepper étape 2, barre indéterminée) ;
  - `router.push` vers le cours, qui affiche l'étape 3 (« Chapitres ») via le statut `processing`.
  - **Jamais de « Terminé » avant la réponse du serveur.**
- **Erreurs** : erreur de fichier sous la dropzone (champ). Erreur d'envoi : `Alert danger` au-dessus du bouton, et le bouton devient [■■ Réessayer].

### 8.4 `/courses` « Mes cours » (nouvelle page)

```
Mobile                                      Desktop (grid-cols-2 gap-4, max-w 1040)
┌─────────────────────────────────┐        ┌───────────────────────────────────────────────┐
│ Mes cours                       │        │ Mes cours                [■■ + Importer un cours]│
│ ┌▌───────────────────────────┐  │        │ ┌▌────────────────────┐ ┌▌────────────────────┐ │
│ │▌UE 1 · Biochimie         › │  │        │ │▌UE 1 · Biochimie   › │ │▌UE 2 · Physiologie › │ │
│ │▌84 p. · ajouté le 3 déc.   │  │ mono   │ │▌84 p. · 3 déc.       │ │▌(◌ Lecture…)         │ │
│ │▌━━━━━━━━━──── 12 vues sur 30│ │        │ │▌━━━━━━──  12/30 vues │ │                      │ │
│ │▌(◷ 2 à revoir)             │  │        │ └─────────────────────┘ └─────────────────────┘ │
│ └────────────────────────────┘  │        └───────────────────────────────────────────────┘
│ [■■ + Importer un cours       ] │ en bas de la liste sur mobile
└─────────────────────────────────┘
```
- Aucun cours : l'EmptyState de l'accueil.
- Suspense : 4 squelettes de 96 px.

### 8.5 `/courses/[id]` (CourseView ; polling de 4 s inchangé)

**Mobile**
```
┌───────────────────────────────────┐
│ ‹ Mes cours                   (L) │
│   ╱ UE 1 ╲                        │ onglet trapézoïdal (courseTab)
│ ┌─────────────────────────────────┐│ Card
│ │ UE 1 · Biochimie               ││ display (Bricolage)
│ │ 84 p. · 7 chapitres            ││ mono muted
│ │ ━━━━━━━━━━━━━━━━━━━━────────   ││ ProgressBar 4 success
│ │ 23 capsules prêtes sur 31      ││ small
│ │ [■ ▶ Réviser tout le cours    ]││ si ≥ 1 prête → /feed?course=
│ └─────────────────────────────────┘│
│ ● Mise à jour automatique         │ LiveDot, seulement si busy
│ ┌ ⚒ Détails techniques ─ ─ ─ ─ ▾┐ │ DEV : découpage, pages, lots, case Batch, erreur brute
│ └ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┘ │
│ Chapitres                         │ title
│ ┌─────────────────────────────────┐│ <ol>, chaque chapitre = Card
│ │ CH. 3 · p. 41–58          (⋯)  ││ eyebrow + mono ; menu (si ready)
│ │ Métabolisme énergétique        ││ heading
│ │ (✓ Prêt)  6 notions · 4 schémas││
│ │ [■ ▶ Réviser ce chapitre      ]││ md full
│ │ Capsules (6)                 ▾ ││ <details>, ouvert par défaut si ≤ 4 capsules
│ │  ▷ La chaîne respiratoire  58 s││ ligne 48 px → /episodes/[id]
│ │  ▷ L'ATP synthase       1 min 01││
│ │  ◌ Le cycle de Krebs (Mise en voix…)││ non cliquable
│ │  ⚠ Bilan énergétique   (Échec) ›││ cliquable → fiche capsule
│ │  ▶ Extrait vidéo · Krebs   54 s ││ IconYoutube
│ │ ┊ ⚒ 3 lots · légendes 12 % · … ┊││ DEV inline
│ └─────────────────────────────────┘│
│ ┌─────────────────────────────────┐│
│ │ CH. 4 · p. 59–72               ││
│ │ Bêta-oxydation                 ││
│ │ (◌ Préparation… 3/8)           ││
│ │ ━━━━━━━━━━──────────           ││ ProgressBar 4 success (3/8) ou indéterminée
│ │  ▷ … lignes avec leur statut   ││
│ └─────────────────────────────────┘│
│ ┌ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─┐│ chapitre pending = Card dashed
│   CH. 5 · p. 73–90                │
│   Lipides                         │
│   (○ À générer)                   │
│   [■■ ✦ Générer les capsules    ] │ loading « Lancement… »
│   Ça prend quelques minutes, tu   │ small muted (premier chapitre pending seulement)
│   peux fermer l'app.              │
│ └ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─┘│
│ Chapitre failed : Alert danger dans la carte + [■■ Réessayer]
└───────────────────────────────────┘
```
**Desktop** : `grid-cols-12 gap-8`. Chapitres sur `col-span-8`. Colonne `col-span-4` **sticky `top-8`** : « RÉVISER », progression du cours, [■ Réviser tout le cours], puis une liste compacte « Par chapitre » (chapitres prêts, ligne avec bouton icône ▶ 44 px, `aria-label` « Réviser <chapitre> »). Les capsules d'un chapitre peuvent s'afficher en 2 colonnes.

**États du cours** :
- `processing` : à la place des chapitres, une Card avec Stepper (Envoi ✓, Lecture ●, Chapitres ○), le texte « Je lis ton cours… » et 3 squelettes de chapitre. La liste porte `aria-busy`.
- `failed` : Alert danger avec un texte humain et [■■ Réimporter] → /upload. L'erreur brute va dans DevDetails.

**Actions par chapitre** (bouton principal unique selon le statut) :

| statut | Action principale | Remarque |
|---|---|---|
| `pending` | [■■ Générer les capsules] → `generate(id)` | `batchMode` reste un état local, faux par défaut. La case n'est visible que dans DevDetails. |
| `processing` | aucune | pastille, barre, lignes de capsules |
| `ready` | [■ Réviser ce chapitre] | Régénérer → menu `⋯` « Régénérer les capsules… » → ConfirmDialog → `generate(id, true)`. Le dev a aussi un bouton `sm` « Régénérer (force) » dans DevDetails inline. |
| `failed` | [■■ Réessayer] → `generate(id)` | Alert danger « La préparation a échoué. » |

- **Polling** : une région `aria-live="polite"` en `sr-only` n'annonce que les **transitions** de statut de chapitre (on compare avec le statut précédent dans une ref). La carte qui passe à `ready` reçoit `flash`.
- **Erreur réseau du polling** : un toast danger, une seule fois par série d'échecs.
- Une génération lancée affiche le toast « C'est parti pour <titre>… ».

### 8.6 `/episodes/[id]` « Fiche capsule »

**Mobile, vue utilisatrice**
```
┌───────────────────────────────────┐
│ ‹ Métabolisme énergétique     (L) │ retour au cours
│ CAPSULE · 58 s                    │ eyebrow (mono pour la durée)
│ La chaîne respiratoire            │ display
│     ┌─────────────────┐           │ cadre 9:16, max-w 280, radius 16, bg-player-bg, class="player"
│     │  aperçu existant │           │ karaoké en <Highlight> (remplace bg-yellow-300)
│     │  (restylé)       │           │
│     └─────────────────┘           │
│ ┌───────────────────────────────┐ │ Card
│ │ <audio controls> natif        │ │ logique inchangée, w-full
│ │ Vitesse  [1× | 1,25× | 1,5×]  │ │ Segmented sm (mono)
│ └───────────────────────────────┘ │
│ Quiz                              │ title
│ ┌───────────────────────────────┐ │ quiz-card restylée comme le QuizOverlay, en version claire
│ │ Quel complexe… ?              │ │
│ │ (A) …  (B) …  (C) …  (D) …    │ │
│ └───────────────────────────────┘ │
│ [■ ▶ Réviser ce chapitre        ] │ → /feed?course=…&chapter=…
│ ┌ ⚒ Détails techniques ─ ─ ─ ─ ▾┐ │ DEV : Contrôles phase 2, script annoté, SSML <pre>,
│ └ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┘ │       [□ sm Régénérer la capsule]
└───────────────────────────────────┘
```
- **Desktop** : 2 colonnes. Colonne gauche de 360 px, sticky : aperçu et audio. Colonne droite : titre, quiz, CTA, DevDetails.
- **Capsule `failed`** (vue utilisatrice) : à la place de l'aperçu, une `Alert danger` « Cette capsule n'a pas pu être créée. » avec [■■ Réessayer] (même API que la régénération existante ; loading « Relance en cours… »). Le message brut n'apparaît que dans DevDetails.
- **Capsule `pending`, `scripting` ou `tts`** : Card avec StatusPill, texte « Elle sera prête dans quelques minutes. » et un squelette 9:16.
- **Extrait YouTube** : cadre 9:16 si `isShort`, 16:9 sinon (iframe existant), puis le titre de la vidéo, « <chaîne> · YouTube » (small muted, IconYoutube) et la plage « de 1:12 à 2:06 » en mono. DevDetails contient : candidats, analyses, coûts, [□ sm Relancer la curation].
- La page ne rend jamais les blocs QA sans `isDev`.

### 8.7 `/feed` et `/demo` : écran de lancement (overlay existant de `VerticalFeed`, z-40)

Seuls le JSX et les classes changent. **`onClick={start}` ne change pas et l'audio part dans le même tap.**
```
┌───────────────────────────┐
│ (✕)                       │ IconButton verre 44 → exitHref, aria-label « Quitter »
│                           │
│     ┌───────────────────┐ │ 2 fiches derrière (#232734, rotate 3deg / -4deg)
│     │ SESSION DE        │ │ fiche BLANCHE #FFF, texte #171A23, rotate -1.5deg, variante lined
│     │ RÉVISION          │ │ eyebrow #5A6377
│     │ UE 1 · [Biochimie]│ │ display, <Highlight> sur le dernier mot
│     │ 12 capsules ·     │ │ mono 13 #5A6377
│     │ ≈ 10 min          │ │
│     │ (5 à revoir) (7 nouvelles) │ pastilles claires (primary-soft / surface-2 en valeurs claires)
│     │ dont 2 extraits vidéo│ │ si clips > 0
│     └───────────────────┘ │
│ [■ ▶  Lancer la session ] │ highlight xl, max-w 320, loading « Démarrage… »
│ 🔊 Monte le son            │ IconVolume / IconSwipeUp / IconTap 18, text-small text-player-muted
│ ↑  Glisse vers le haut pour passer │ (desktop : « Molette ou flèches pour passer »)
│ ☝  Touche l'écran pour mettre en pause │
│      ‹Retour aux cours›    │ lien souligné, player-muted
└───────────────────────────┘
```
- Fond `bg-player-bg` avec un halo neutre `radial-gradient(90% 60% at 50% 30%, #1A1D26 0%, #0D0F15 70%)` (le dégradé émeraude est supprimé). La fiche entre avec `rotate -6 → -1.5deg, y 20 → 0` en ressort ; en reduced motion, simple fondu.
- **Desktop** : le même écran, centré.
- **Feed vide** (`items.length === 0`) : même fiche blanche « Rien à réviser pour l'instant » + texte + [■■ Voir mes cours] → exitHref.

### 8.8 En-tête du lecteur (`PlayerHeader`, visuel seulement ; mêmes props)

```
│ (✕)  ● UE 1 · BIOCHIMIE            3/12  (1,25×) │
│      Métabolisme énergétique                     │
│ ▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬▬ (barre de progression existante)
```
- ✕ : `IconClose` 22 px dans une cible ronde de **44 px**, `bg-white/8 backdrop-blur border border-player-line`, `aria-label` « Quitter la session ». Le `stopPropagation` est conservé.
- Cours : pastille intercalaire de 8 px (si `courseId` est connu), puis `text-eyebrow uppercase text-player-muted`. Chapitre en `text-small text-player-muted`, tronqué.
- Compteur : `font-mono text-mono text-player-muted`, « 3/12 », `aria-label` « Capsule 3 sur 12 ».
- Vitesse : chip verre de 44 px de haut (padding pour la cible), `font-mono`, libellé « 1,25× » (signe ×, pas « x »), `aria-label` « Vitesse de lecture : 1,25 fois ».
- Barre de progression existante : piste `bg-white/15`, segments terminés `bg-white`, segment courant `bg-player-highlight` (son mécanisme `transform` est inchangé).
- Badge de pause : rond de 72 px, `bg-black/55 backdrop-blur`, `IconPlay` 28 px.
- Le bouton existant « Toucher pour reprendre / activer le son » devient `buttonClass({variant:"highlight", size:"lg"})` avec le libellé « Touche pour activer le son ».
- **Sous-titres** (`DynamicCaptions`) : `font-display text-caption [font-stretch:92%]`, 2 lignes max. Chaque ligne en `<span>` inline avec `bg-[var(--player-caption-box)] box-decoration-clone px-2 rounded-md`. Mot courant en `<Highlight>` (pas de `scale`), mots passés en `text-player-text`, mots à venir en `text-player-faint`. Garder le bloc hors des 18 % du bas et des 12 % de droite **seulement par padding**, sans toucher au positionnement calculé. `aria-live="off"` est conservé.

### 8.9 QuizOverlay (logique inchangée ; ajouts de props optionnels)

Props ajoutées, optionnelles : `exitHref?: string`, `courseTab?: string`, `count?: number`. Elles sont transmises par `LiveCapsulePlayer` et `YouTubeSegmentPlayer`, qui les ont déjà.
```
┌─────────────────────────────┐
│ (capsule floutée, scrim bg-black/70 backdrop-blur-sm : inchangé) │
│╭───────────────────────────╮│ bg-player-surface, rounded-t-[20px], border-t-4 couleur du cours
││ QUIZ ÉCLAIR               ││ eyebrow text-player-muted
││ Quel complexe pompe des   ││ font-display 19/26 700, tabIndex=-1, focus à l'ouverture
││ protons sans quinone ?    ││
││ ┌───────────────────────┐ ││ radiogroup ; choix ≥ 56 px, radius 10,
││ │ (A) Complexe I        │ ││ border border-player-line bg-white/4 ; lettre dans un cercle 28 px
││ └───────────────────────┘ ││
││ │ (B) Complexe II       │ ││
││ │ (✓) [Complexe IV]     │ ││ bonne : IconCheck + texte en <Highlight variant="ok"> + bord player-ok
││ │ (✕) Complexe III      │ ││ choix faux : IconClose + line-through decoration-player-danger 2px
││ └───────────────────────┘ ││   + bord player-danger ; secousse ±6 px (pas en reduced motion)
││ Bien vu !                 ││ heading, text-player-ok-text (faux : « Presque ! », text-player-text)
││ Le complexe IV transfère… ││ small text-player-text/80 (explication existante)
││ Elle reviendra plus tôt   ││ small player-muted : seulement si faux
││ dans tes révisions.       ││
││ [□ ↺ Revoir][■ Capsule suivante ↓]││ 1:2, xl ; dernière capsule : [■ Terminer la session]
│╰───────────────────────────╯│
└─────────────────────────────┘
```
- Avant la réponse : lien discret « Revoir la capsule avant de répondre » (`text-small text-player-faint`, cible de 44 px) qui appelle `onReplay`.
- Les autres choix passent à 40 % d'opacité après la réponse.
- Un texte `sr-only` `role="status"` annonce « Bonne réponse : Complexe IV » ou « Mauvaise réponse. La bonne réponse était : Complexe IV ».
- **Dernière capsule (`hasNext === false`)** : le bouton principal devient [■ Terminer la session]. Au clic, le contenu de la feuille est remplacé (même feuille, **pas de nouvelle section snap**) par :
```
││ SESSION TERMINÉE          ││ eyebrow
││ Bravo, c'est fait pour    ││ title
││ aujourd'hui.              ││
││ 12 capsules révisées.     ││ body (count, si fourni)
││ [■■ Retour à l'accueil   ]││ Link exitHref (primary, valeurs sombres)
```
  Aucun score agrégé en v1 (il n'y a pas d'état de session global, et on ne l'ajoute pas).

### 8.10 Habillage des extraits YouTube (`YouTubeSegmentPlayer`)

- Même `PlayerHeader`.
- Sous l'iframe, en bas à gauche : `IconYoutube` 16, « Extrait vidéo » (eyebrow) et « <chaîne> » (`text-small text-player-muted`).
- Le bouton existant `bg-accent` (fin d'extrait sans quiz, ligne ~392) devient `buttonClass({variant:"highlight", size:"xl"})` « Capsule suivante », ou « Terminer la session » s'il n'y a pas de capsule suivante. « Revoir » utilise `secondary` en tons sombres.
- L'état `needsTap` affiche « Touche pour lancer la vidéo ».

### 8.11 `/dev` « Détails techniques » (dev seulement, `notFound()` sinon)

```
Détails techniques                                     (display)
┌ ⚒ Budget du mois ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┐  DevDetails defaultOpen
  3,42 € / 10,00 €   ━━━━━━━──────────                 ProgressBar primary → danger si exceeded
┌ ⚒ Quotas TTS ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┐
  neural2   62 % du palier gratuit  ━━━━━━──           warning au-delà de 80 %
┌ ⚒ Liens ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ─ ┐
  Démo · Mes cours · <chaque cours>
```

---

## 9. Textes (FR, tutoiement)

Les espaces fines insécables (U+202F) sont déjà placées avant ; ! ? : % € dans les chaînes ci-dessous. Les guillemets sont « » avec insécables. Dans le code, utiliser le caractère littéral ou ` `.

### Shell et réglages
- Onglets : « Aujourd'hui » · « Mes cours » · « Importer »
- Avatar : `aria-label` « Ouvrir les réglages »
- Réglages : « Apparence » · « Auto » · « Clair » · « Sombre » · « Voir une capsule de démo » · « Détails techniques » (dev) · « Se déconnecter »
- Lien d'évitement : « Aller au contenu »
- Retour : « Retour », « Mes cours », « <titre du chapitre> »

### Accueil
- Eyebrow : « MARDI 15 DÉCEMBRE »
- Salutations : « Salut <Prénom>, **12 capsules** t'attendent. » · « Salut <Prénom>, **1 capsule** t'attend. » · « Salut <Prénom>, tout est à jour. » · « Salut <Prénom>, tes capsules arrivent. » · « Salut <Prénom>, bienvenue. » · sans prénom : « Salut, … »
- Fiche session : « SESSION DU JOUR » · « 5 à revoir · 7 nouvelles » (variantes : « 5 à revoir », « 7 nouvelles ») · « ≈ 12 min » · CTA « Lancer ma révision » · « Les révisions dues passent en premier. »
- Rien de prêt : « Rien à réviser pour l'instant » · « Génère les capsules d'un chapitre pour remplir ta session. » · CTA « Ouvrir UE 1 · Biochimie »
- Tout à jour : « Rien à revoir aujourd'hui » · « Tu peux avancer sur un nouveau chapitre ou souffler un peu. » · CTA « Revoir quand même »
- Vide : « Ton classeur est vide » · « Importe un PDF ou un PowerPoint de cours : Skema le découpe en chapitres, puis en capsules de 60 secondes. » · CTA « Importer mon premier cours »
- Section : « Mes cours » · « Tout voir » · « Importer un cours »
- Carte : « 12 vues sur 30 » · « 2 à revoir » · « Lecture du cours… » · « Lecture impossible » · « Aucune capsule pour l'instant »
- Pause budget : « La fabrique de capsules fait une pause jusqu'au 1ᵉʳ janvier. Tes capsules déjà prêtes restent disponibles. » (date = 1ᵉʳ du mois suivant, `Intl` `month: "long"`)

### Connexion
- « Tes cours en capsules de 60 s. »
- Onglets : « Connexion » · « Inscription »
- Titres : « Content de te revoir » · « Crée ton compte »
- Libellés : « Prénom » · « E-mail » · « Mot de passe » · aide « 10 caractères minimum »
- Boutons : « Se connecter » → « Connexion… » · « Créer mon compte » → « Création… » · « Continuer avec Google » · séparateur « ou »
- Mot de passe : `aria-label` « Afficher le mot de passe » / « Masquer le mot de passe »
- Erreurs : « E-mail ou mot de passe incorrect. » · « Cette adresse e-mail n'a pas l'air valide. » · « Ce mot de passe est trop court : 10 caractères minimum. » · « Un compte existe déjà avec cet e-mail. Connecte-toi plutôt. » · « Connexion impossible pour l'instant. Vérifie ta connexion et réessaie. » · « La connexion avec Google n'a pas abouti. »
- Lien : « Voir une capsule de démo »

### Import
- « Importer un cours » · « Skema le découpe en chapitres, puis en capsules de 60 s. »
- Dropzone : « Choisis ton support de cours » (desktop : « Dépose ton fichier ici ou parcours tes dossiers ») · « PDF, PowerPoint ou ODP · 300 Mo max » · glisser : « Lâche ton fichier ici »
- Fichier : « Changer » · `aria-label` « Changer de fichier »
- Champ : « Titre du cours » · « C'est le nom que tu verras dans Mes cours. »
- Étapes : « Envoi » · « Lecture » · « Chapitres »
- Bouton : « Importer le cours » → « Envoi… 64 % » → « Lecture du document… » · après échec : « Réessayer »
- `aria-valuetext` : « 64 % envoyés »
- Erreurs : « Ce format n'est pas pris en charge. Essaie un PDF, PPTX, PPT ou ODP. » · « Ce fichier est vide. » · « Fichier trop lourd : 300 Mo maximum. Tu peux l'exporter en PDF compressé. » · « L'envoi a été interrompu. Vérifie ta connexion et réessaie. » · « Donne un titre à ton cours. »

### Page cours
- Méta : « 84 p. · 7 chapitres » · « 23 capsules prêtes sur 31 » · section « Chapitres »
- CTA : « Réviser tout le cours » · « Réviser ce chapitre » · desktop : « RÉVISER » · « Par chapitre »
- Analyse : « Je lis ton cours… » · « Je repère les chapitres, ça prend une minute ou deux. »
- Analyse échouée : « Je n'ai pas réussi à lire ce document. Essaie de le réexporter en PDF, puis réimporte-le. » · « Réimporter »
- Chapitre : « CH. 3 · p. 41–58 » · « 6 notions · 4 schémas » · « Capsules (6) »
- Statuts de chapitre : « À générer » · « Préparation… » / « Préparation… 3/8 » · « Prêt » · « Échec »
- Statuts de capsule : « En attente » · « Écriture… » · « Mise en voix… » · « 58 s » · « Échec » · extrait : « Extrait vidéo · 54 s »
- Boutons : « Générer les capsules » → « Lancement… » · « Réessayer » → « Relance… »
- Aide : « Ça prend quelques minutes, tu peux fermer l'app. »
- Échec de chapitre : « La préparation a échoué. Tu peux réessayer. »
- Menu `⋯` : `aria-label` « Plus d'actions pour Métabolisme énergétique » · « Régénérer les capsules… »
- Dialogue : « Régénérer ce chapitre ? » · « Les capsules actuelles seront remplacées par de nouvelles versions. » · « Annuler » · « Régénérer ». Une phrase sur la progression ne s'ajoute que si le comportement de `?force=1` a été vérifié.
- Indicateur : « Mise à jour automatique »
- Toast : « C'est parti pour Bêta-oxydation. Je te préviens ici quand c'est prêt. »
- Annonce sr-only : « Chapitre 3, Métabolisme énergétique : capsules prêtes. » · « Chapitre 3 : la préparation a échoué. »
- Erreur réseau : « Impossible de joindre le serveur. Je réessaie dans quelques secondes. »

### Fiche capsule
- « CAPSULE · 58 s » · « EXTRAIT VIDÉO · 54 s » · « Vitesse » · « Quiz » · « Réviser ce chapitre »
- En préparation : « Elle sera prête dans quelques minutes. »
- Échec : « Cette capsule n'a pas pu être créée. » · « Réessayer » → « Relance en cours… »
- YouTube : « <chaîne> · YouTube » · « de 1:12 à 2:06 »

### Lecteur
- Lancement : « SESSION DE RÉVISION » · « UE 1 · Biochimie » · « 12 capsules · ≈ 10 min » · « 5 à revoir » · « 7 nouvelles » · « dont 2 extraits vidéo » · « Lancer la session » → « Démarrage… »
- Aides : « Monte le son » · « Glisse vers le haut pour passer » (desktop : « Molette ou flèches pour passer ») · « Touche l'écran pour mettre en pause » (desktop : « Clic pour mettre en pause ») · « Retour aux cours »
- Feed vide : « Rien à réviser pour l'instant » · « Génère les capsules d'un chapitre depuis Mes cours, puis reviens ici. » · « Voir mes cours »
- Son bloqué : « Touche pour activer le son » · YouTube : « Touche pour lancer la vidéo »
- aria-labels : « Quitter la session » · « Capsule 3 sur 12 » · « Vitesse de lecture : 1,25 fois » · « Lecture » · « Pause »
- Quiz : « QUIZ ÉCLAIR » · « Revoir la capsule avant de répondre » · « Bien vu ! » · « Presque ! » · « Elle reviendra plus tôt dans tes révisions. » · « Revoir » · « Capsule suivante » · « Terminer la session » · sr-only : « Bonne réponse : Complexe IV » / « Mauvaise réponse. La bonne réponse était : Complexe IV »
- Fin : « SESSION TERMINÉE » · « Bravo, c'est fait pour aujourd'hui. » · « 12 capsules révisées. » · « Retour à l'accueil »

### Détails techniques (dev, ton technique autorisé)
- « Budget du mois : 3,42 € / 10,00 € » · « Plafond atteint : génération suspendue » · « TTS neural2 : 82 % du palier gratuit » · « Mode économique Gemini Batch (−50 %, plus lent) » · « Découpage : signets du PDF » · « 3 lots » · « Légendes coupées : 12 % » · « Régénérer (force) » · « Régénérer la capsule » · « Relancer la curation » · « Contrôles phase 2 »

---

## 10. Mouvement

Framer-motion est déjà présent. La racine utilise `<MotionConfig reducedMotion="user">` dans `src/app/providers.tsx` (client), qui enveloppe aussi `<Toaster>`.

| Élément | Animation | Reduced motion |
|---|---|---|
| Micro (pression, survol) | 90–120 ms | inchangé (pas de déplacement) |
| Standard (pastilles, accordéons, chevron 180°) | 200 ms `cubic-bezier(.2,.8,.2,1)` | fondu de 120 ms |
| Sheets, quiz | ressort stiffness 380, damping 32 (existant) | fondu |
| Tracé Stabilo | `clip-path` 180 ms (90 ms pour le karaoké) | trait affiché d'emblée |
| Entrée des fiches | opacité 0→1, y 6→0, 200 ms, décalage 30 ms, **seulement au premier montage** (`initial={false}` lors des rafraîchissements du polling) | fondu |
| Chapitre → Prêt | fondu croisé de la pastille 160 ms + `flash` success-soft 600 ms | pas de flash, pastille changée |
| Quiz faux | secousse ±6 px (existante) + rature | rature seulement |
| Quiz juste | trait vert 180 ms, délai 120 ms | instantané |
| Fiche de lancement | ressort rotate −6→−1,5 deg, y 20→0. Au tap, glisse vers le haut **en parallèle** de `start()` | fondu |
| Squelettes, barre indéterminée, LiveDot | boucle | figés (barre à 40 %, texte conservé) |

**Interdits** : confettis, sons de récompense, compteurs qui défilent en boucle, `scale` sur le mot du karaoké, toute attente d'animation avant `play()`.

---

## 11. Accessibilité (critères d'acceptation)

- **Contrastes** (AA) : `--text` / `--bg` 16:1 ; `--text-muted` / `--surface` 6:1 en clair et 6,6:1 en sombre ; `--primary` / blanc 8,5:1 ; texte sur `--highlight` 15:1 ; `--success`, `--warning` et `--danger` ≥ 5:1 sur blanc et ≥ 4,5:1 sur leur fond `-soft` ; `--border-strong` ≥ 3:1 (champs, dropzone) ; `--player-muted` ≥ 9:1. `--text-faint` et `--player-faint` sont décoratifs uniquement.
- **Couleur jamais seule** : statut = icône + texte ; quiz = icône + rature ou trait + phrase sr-only ; intercalaires purement décoratifs.
- **Focus** : `:focus-visible` 2 px `--focus` avec offset 2 px partout, `--player-focus` dans `.player`. Jamais d'`outline: none` sans remplacement. **Focus non masqué (2.4.11)** : `scroll-padding-bottom` égal à la hauteur de la TabBar (§2.1) et `scroll-padding-top: 72px` sur les pages avec AppHeader sticky.
- **Cibles** ≥ 44 × 44 (✕ du lecteur, vitesse, onglets, menu `⋯`, œil du mot de passe, lien « Revoir la capsule… »). Choix du quiz ≥ 56 px. Au moins 8 px entre deux cibles.
- **Sémantique** :
  - un seul `h1` par écran ;
  - `<main id="contenu">`, `<nav aria-label>`, lien « Aller au contenu » ;
  - les chapitres sont un `<ol>` ;
  - `<details>` / `<summary>` ou `<button aria-expanded aria-controls>` ;
  - `<dialog>` natif ;
  - `aria-current="page"` ;
  - quiz en `role="radiogroup"`, focus sur la question à l'ouverture, Échap ne ferme pas.
- **Formulaires** : `<label>` visible, autocomplete correct (`username`, `current-password`, `new-password`, `given-name`), `aria-invalid` et `aria-describedby`, erreurs en `role="alert"`, champs en 16 px.
- **Live regions** : upload (progressbar + annonce de fin d'envoi), polling (transitions seulement, dédupliquées), quiz (`role="status"`), toasts (`polite`). Les sous-titres karaoké restent `aria-live="off"` ; le texte intégral est sur la fiche capsule.
- **Zoom** jusqu'à 200 % sans perte : tailles en `rem`, aucune hauteur fixe sur un conteneur de texte (les hauteurs fixes ne concernent que les contrôles).
- `lang="fr"`, typographie française (§3.3), `color-scheme` correct.

---

## 12. Plan de livraison (lots parallélisables)

**Lot 0 (bloquant, une seule personne)** : `globals.css` (tokens), `fonts.ts`, script de thème et viewport, `manifest.ts`, `providers.tsx`, `lib/ui/{fr,course-color}.ts`, `lib/auth/dev.ts` + `env.ts`, puis les composants `ui/*` du §6 et les icônes manquantes. Ensuite, déplacement mécanique dans `(app)` (commit séparé).

**En parallèle, une fois le lot 0 mergé :**
- **A. Shell + accueil + /courses + Réglages** : `components/shell/*`, `(app)/page.tsx`, `(app)/courses/page.tsx`, `account-menu.tsx`, champs `dueSec` / `freshSec` dans `getStudyStats`.
- **B. Login + import** : `login/*`, `(app)/upload/*` (dropzone, stepper, erreurs).
- **C. Page cours** : `course-view.tsx` (statuts, accordéons, menu `⋯` + dialogue, live region, DevDetails, prop `isDev`) et `page.tsx`.
- **D. Fiche capsule + /dev** : `episodes/[id]/*` (vue utilisatrice, DevDetails, état d'échec, YouTube), `(app)/dev/page.tsx`.
- **E. Habillage du lecteur** : overlay de lancement de `VerticalFeed`, `PlayerHeader`, `DynamicCaptions`, `QuizOverlay` (+ « Terminer la session »), `YouTubeSegmentPlayer`, `LiveCapsulePlayer` (classes seulement). **Revue obligatoire** : diff limité aux `className`, au JSX décoratif et aux nouvelles props optionnelles. Test sur iPhone réel à 1×, 1,25× et 1,5×.

**Vérification de fin** (sans `composer check`) : `npm run typecheck`, `npm run lint`, tests ciblés existants. Les `grep` suivants doivent renvoyer 0 résultat : `accent`, `▶|✕|↺|↗|✅|⚠️|✓`, `Chargement…`, `Budget du mois` (hors `/dev`).

## 13. Risques et garde-fous

1. **Jaune envahissant** : liste fermée du §4.2. Le Stabilo passe uniquement par `<Highlight>` ou `buttonClass("highlight")`. On vérifie en revue avec `grep "bg-highlight|stabilo"`.
2. **Dérive skeuomorphe** : lignes bristol uniquement sur le login, les états vides et le lancement ; fiches de biais uniquement au login et au lancement ; pas de police manuscrite.
3. **Lecteur iOS** : `start()` et `play()` restent synchrones dans le tap ; on ne déplace ni `audioRef` ni les `stopPropagation` ; on n'ajoute pas de section snap ; pas de `mix-blend-mode` dans `.player`.
4. **cacheComponents** : tout ce qui lit la session, la base ou `isDev` vit dans `<Suspense>` avec un squelette. Le script de thème reste statique et ne lit aucun cookie.
5. **Barre d'état iOS** : décision `black-translucent` + bande `--statusbar`, à valider sur l'appareil (§5.4).
6. **Chiffres de l'accueil** : ils doivent coïncider avec ce que `/feed` chargera (`FEED_LIMIT`, mêmes moteurs que `getStudyStats`). Dans le doute, on affiche le texte sans chiffre.
7. **Accès dev** : `isDeveloper` reste strictement côté serveur. Si `SKEMA_DEV_EMAILS` est mal renseigné en production, le dev perd l'accès (seul repli : `NODE_ENV=development`). Le Batch reste à `false` pour elle : ses générations coûtent le tarif normal. Option future : une valeur par défaut côté serveur.
8. **Polices** : 3 familles en `display: swap`, `latin-ext` seulement pour le display et le texte, le mono en `preload: false`. Vérifier sur iPhone le rendu de Bricolage 800 à `font-stretch: 92%` dans les sous-titres : si des mots se cassent, revenir à 22 px.