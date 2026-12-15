import { Atkinson_Hyperlegible_Next, Bricolage_Grotesque, Spline_Sans_Mono } from "next/font/google";

/** Titres, chiffres clés, accroche et karaoké du lecteur (DESIGN.md §3). */
export const display = Bricolage_Grotesque({
  subsets: ["latin", "latin-ext"],
  axes: ["opsz", "wdth"],
  display: "swap",
  variable: "--nf-display",
});

/** Texte courant et interface : très lisible, chiffres et lettres bien distincts. */
export const body = Atkinson_Hyperlegible_Next({
  subsets: ["latin", "latin-ext"],
  weight: ["400", "500", "700"],
  display: "swap",
  variable: "--nf-body",
});

/** Pages, durées, compteurs, vitesse et panneau « Détails techniques ». */
export const mono = Spline_Sans_Mono({
  subsets: ["latin"],
  weight: ["400", "500"],
  display: "swap",
  variable: "--nf-mono",
  preload: false,
});
