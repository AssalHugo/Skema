/**
 * Capsules de démonstration du lecteur (phase 3), sans base ni IA : de vrais
 * scripts annotés passés dans `buildStoryboard()` (le même assemblage qu'en
 * production), un schéma de démonstration et un horodatage simulé calé sur un
 * MP3 muet de durée fixe (`public/demo/*.mp3`).
 */
import { buildStoryboard, type PreparedDiagram, type StoryboardDiagram } from "@/lib/episodes/storyboard";
import { toDiagramSpec } from "@/lib/diagrams/spec";
import type { EpisodeScript } from "@/lib/episodes/script";
import { mixFeed } from "@/lib/feed/mix";
import type { FeedItem, GeneratedFeedItem, YoutubeFeedItem } from "@/lib/feed/types";
import type { WordTimestamp } from "@/lib/storyboard/types";
import { toSsmlUnits } from "@/lib/tts/ssml";

const DIAGRAM: StoryboardDiagram = {
  id: "00000000-0000-4000-8000-000000000001",
  url: "/demo/chaine-respiratoire.svg",
  width: 1200,
  height: 800,
};

/** Horodatage plausible (~2,7 mots/s, pauses en fin de phrase), mis à l'échelle de `durationMs`. */
export function simulateTimings(script: EpisodeScript, durationMs: number): WordTimestamp[] {
  const words = script.scenes.flatMap((s) => toSsmlUnits(s.narration).map((u) => u.word));
  const raw: WordTimestamp[] = [];
  let t = 250;
  for (const word of words) {
    const len = Math.min(650, Math.max(170, 110 + 42 * word.replace(/[^\p{L}\p{N}]/gu, "").length));
    raw.push({ word, startMs: t, endMs: t + len });
    t += len + 40 + (/[.!?…]$/.test(word) ? 380 : /[,;:]$/.test(word) ? 170 : 0);
  }
  const k = (durationMs - 600) / t;
  return raw.map((w) => ({ word: w.word, startMs: Math.round(w.startMs * k), endMs: Math.round(w.endMs * k) }));
}

const none = { diagramRef: null, camera: null, calloutLabel: null, highlightText: null, comparison: null };

/** Schémas générés de démonstration (phase 3.5) : structures seules, mise en page côté serveur. */
export const DEMO_GENERATED = [
  {
    ref: "G1",
    template: "cycle" as const,
    theme: "emerald" as const,
    title: "Cycle de Krebs",
    summary: ["2 CO₂", "3 NADH", "1 GTP", "1 FADH₂"],
    nodes: [
      { id: "oaa", label: "Oxaloacétate", badge: "4 C", group: "Entrée" },
      { id: "citrate", label: "Citrate", badge: "6 C", group: "Entrée" },
      { id: "isocitrate", label: "Isocitrate", badge: "6 C", group: "Entrée" },
      { id: "akg", label: "α-cétoglutarate", badge: "5 C", group: "Décarboxylation" },
      { id: "succoa", label: "Succinyl-CoA", badge: "4 C", group: "Décarboxylation" },
      { id: "succinate", label: "Succinate", badge: "4 C", group: "Régénération" },
      { id: "fumarate", label: "Fumarate", badge: "4 C", group: "Régénération" },
      { id: "malate", label: "Malate", badge: "4 C", group: "Régénération" },
    ],
    edges: [
      { from: "oaa", to: "citrate", label: "+ acétyl-CoA" },
      { from: "citrate", to: "isocitrate", label: null, kind: "reversible" as const },
      { from: "isocitrate", to: "akg", label: "−CO₂ · NADH" },
      { from: "akg", to: "succoa", label: "−CO₂ · NADH" },
      { from: "succoa", to: "succinate", label: "+ GTP" },
      { from: "succinate", to: "fumarate", label: "+ FADH₂" },
      { from: "fumarate", to: "malate", label: "+ H₂O", kind: "reversible" as const },
      { from: "malate", to: "oaa", label: "+ NADH" },
    ],
  },
  {
    ref: "G2",
    template: "pathway" as const,
    theme: "rose" as const,
    title: "Cascade MAPK / ERK",
    nodes: [
      { id: "gf", label: "Facteur de croissance", badge: "Ligand", role: "start" as const, group: "Signal" },
      { id: "rtk", label: "Récepteur RTK", badge: "Dimère-P", group: "Membrane" },
      { id: "ras", label: "Ras-GTP", badge: "Switch", group: "Relais" },
      { id: "raf", label: "Raf", badge: "MAPKKK", group: "Cascade" },
      { id: "mek", label: "MEK", badge: "MAPKK", group: "Cascade" },
      { id: "erk", label: "ERK", badge: "MAPK", group: "Cascade" },
      { id: "genes", label: "Prolifération", badge: "Noyau", role: "end" as const, group: "Réponse" },
    ],
    edges: [
      { from: "gf", to: "rtk", label: "Liaison" },
      { from: "rtk", to: "ras", label: "+ GTP", kind: "reversible" as const },
      { from: "ras", to: "raf", label: "Recrutement" },
      { from: "raf", to: "mek", label: "+ P" },
      { from: "mek", to: "erk", label: "+ 2 P" },
      { from: "erk", to: "genes", label: "Translocation" },
      { from: "erk", to: "raf", label: "Rétrocontrôle", kind: "inhibit" as const },
    ],
  },
  {
    ref: "G3",
    template: "stages" as const,
    theme: "violet" as const,
    title: "Étapes de la mitose",
    nodes: [
      { id: "pro", label: "Prophase", sublabel: "Condensation ADN", icon: "prophase" as const, group: "Préparation" },
      { id: "meta", label: "Métaphase", sublabel: "Plaque équatoriale", icon: "metaphase" as const, group: "Alignement" },
      { id: "ana", label: "Anaphase", sublabel: "Séparation chromatides", icon: "anaphase" as const, group: "Séparation" },
      { id: "telo", label: "Télophase", sublabel: "2 noyaux reformés", icon: "telophase" as const, group: "Finalisation" },
      { id: "cyto", label: "Cytocinèse", sublabel: "2 cellules filles 2n", icon: "cytokinesis" as const, role: "end" as const, group: "Finalisation" },
    ],
    edges: [
      { from: "pro", to: "meta", label: "Fuseau" },
      { from: "meta", to: "ana", label: "Point M" },
      { from: "ana", to: "telo", label: "Pôles" },
      { from: "telo", to: "cyto", label: "Actine" },
    ],
  },
  {
    ref: "G4",
    template: "compartments" as const,
    theme: "ocean" as const,
    title: "Localisation de la respiration",
    compartments: [
      { id: "cytosol", label: "Cytosol" },
      { id: "mito", label: "Mitochondrie" },
      { id: "matrix", label: "Matrice", parentId: "mito" },
      { id: "cristae", label: "Crêtes (membrane interne)", parentId: "mito" },
    ],
    nodes: [
      { id: "glu", label: "Glucose", badge: "6 C", role: "start" as const, group: "Cytosol", compartmentId: "cytosol" },
      { id: "glyco", label: "Glycolyse", badge: "+2 ATP", group: "Cytosol", compartmentId: "cytosol" },
      { id: "pyr", label: "Pyruvate", badge: "3 C", group: "Cytosol", compartmentId: "cytosol" },
      { id: "acoa", label: "Acétyl-CoA", badge: "2 C", group: "Matrice", compartmentId: "matrix" },
      { id: "krebs", label: "Cycle de Krebs", badge: "NADH", group: "Matrice", compartmentId: "matrix" },
      { id: "etc", label: "Chaîne respiratoire", badge: "Gradient H⁺", group: "Crêtes", compartmentId: "cristae" },
      { id: "atps", label: "ATP-synthase", badge: "+28 ATP", role: "end" as const, group: "Crêtes", compartmentId: "cristae" },
    ],
    edges: [
      { from: "glu", to: "glyco", label: null },
      { from: "glyco", to: "pyr", label: null },
      { from: "pyr", to: "acoa", label: "Import", kind: "transport" as const },
      { from: "acoa", to: "krebs", label: null },
      { from: "krebs", to: "etc", label: "e⁻" },
      { from: "etc", to: "atps", label: "H⁺" },
    ],
  },
];

export const DEMO_GENERATED_SPECS = DEMO_GENERATED.map((d) => ({ ref: d.ref, spec: toDiagramSpec(d) }));

const CAPSULES: { id: string; chapter: string; durationMs: number; audio: string; script: EpisodeScript }[] = [
  {
    id: "00000000-0000-4000-8000-0000000000a1",
    chapter: "Chapitre 3 · Métabolisme énergétique",
    durationMs: 44_000,
    audio: "/demo/capsule-1.mp3",
    script: {
      title: "La chaîne respiratoire",
      hookTitle: "D'où vient vraiment ton ATP ?",
      scenes: [
        {
          ...none,
          narration:
            "Tu respires pour une seule raison : fabriquer de l'[ATP|a té pé]. Et presque tout se joue dans une membrane de quelques nanomètres.",
          visualType: "kinetic_text",
          highlightText: "90 % de ton ATP",
        },
        {
          ...none,
          narration:
            "Voici la membrane interne de la mitochondrie. Le [NADH|N A D H] y dépose ses électrons sur le complexe [I|un], qui en profite pour pomper des protons vers l'espace intermembranaire.",
          visualType: "diagram",
          diagramRef: "S1",
          camera: { fromScale: 1, toScale: 2.1, focusX: 18, focusY: 48 },
          calloutLabel: "Complexe I",
        },
        {
          ...none,
          narration:
            "Les électrons passent ensuite par l'ubiquinone, le complexe [III|trois], le cytochrome c, puis le complexe [IV|quatre]. À chaque étape, encore des protons pompés.",
          visualType: "diagram",
          diagramRef: "S1",
          camera: { fromScale: 1.2, toScale: 1.9, focusX: 56, focusY: 42 },
          calloutLabel: "Complexes III et IV",
        },
        {
          ...none,
          narration:
            "Au bout de la chaîne, l'oxygène récupère les électrons et forme de l'eau. Sans [O₂|oxygène], tout s'arrête.",
          visualType: "diagram",
          diagramRef: "S1",
          camera: { fromScale: 1.6, toScale: 2.3, focusX: 66, focusY: 84 },
          calloutLabel: "Accepteur final : O₂",
        },
        {
          ...none,
          narration:
            "Résultat : un gradient de protons. Ils redescendent par l'[ATP|a té pé] synthase, une véritable turbine, qui phosphoryle l'[ADP|a dé pé] en [ATP|a té pé].",
          visualType: "diagram",
          diagramRef: "S1",
          camera: { fromScale: 1.1, toScale: 2.2, focusX: 86, focusY: 58 },
          calloutLabel: "ATP synthase",
        },
      ],
      quiz: {
        question: "Quel est l'accepteur final des électrons de la chaîne respiratoire ?",
        choices: ["Le dioxygène", "Le NAD⁺", "L'ubiquinone", "Le cytochrome c"],
        correctIndex: 0,
        explanation: "Le complexe IV transfère les électrons à O₂, qui est réduit en H₂O : sans oxygène, la chaîne se bloque.",
      },
    },
  },
  {
    id: "00000000-0000-4000-8000-0000000000a2",
    chapter: "Chapitre 3 · Métabolisme énergétique",
    durationMs: 28_000,
    audio: "/demo/capsule-2.mp3",
    script: {
      title: "Respiration ou fermentation ?",
      hookTitle: "Pourquoi tes muscles brûlent au sprint",
      scenes: [
        {
          ...none,
          narration: "Quand l'oxygène manque, la cellule change de stratégie en quelques secondes.",
          visualType: "kinetic_text",
          highlightText: "Plan B : fermenter",
        },
        {
          ...none,
          narration:
            "Avec oxygène, la respiration rend environ [32 ATP|trente-deux a té pé] par glucose. Sans oxygène, la fermentation lactique n'en donne que [2|deux], mais immédiatement.",
          visualType: "comparison_card",
          comparison: {
            leftTitle: "Respiration",
            leftItems: ["Avec O₂", "≈ 32 ATP / glucose", "Mitochondrie", "Lente, rentable"],
            rightTitle: "Fermentation",
            rightItems: ["Sans O₂", "2 ATP / glucose", "Cytosol", "Rapide, coûteuse"],
          },
        },
        {
          ...none,
          narration:
            "La différence vient de la chaîne respiratoire : sans accepteur final, le gradient de protons ne se forme plus et la turbine s'arrête.",
          visualType: "diagram",
          diagramRef: "S1",
          camera: { fromScale: 1, toScale: 1.6, focusX: 62, focusY: 50 },
          calloutLabel: "Chaîne à l'arrêt",
        },
        {
          ...none,
          narration: "Retiens le rapport : seize fois plus d'énergie quand l'oxygène est là.",
          visualType: "kinetic_text",
          highlightText: "× 16",
        },
      ],
      quiz: {
        question: "Combien d'ATP la fermentation lactique produit-elle par glucose ?",
        choices: ["2", "4", "32", "38"],
        correctIndex: 0,
        explanation: "Seule la glycolyse produit de l'ATP pendant la fermentation : 2 ATP nets par glucose.",
      },
    },
  },
  {
    id: "00000000-0000-4000-8000-0000000000a3",
    chapter: "Chapitre 3 · Métabolisme énergétique",
    durationMs: 21_000,
    audio: "/demo/capsule-3.mp3",
    script: {
      title: "Le gradient de protons",
      hookTitle: "Une batterie dans chaque mitochondrie",
      scenes: [
        {
          ...none,
          narration: "Imagine un barrage hydraulique, mais à l'échelle moléculaire.",
          visualType: "kinetic_text",
          highlightText: "Force proton-motrice",
        },
        {
          ...none,
          narration:
            "Les complexes [I|un], [III|trois] et [IV|quatre] accumulent les protons au-dessus de la membrane : c'est le réservoir.",
          visualType: "diagram",
          diagramRef: "S1",
          camera: { fromScale: 1, toScale: 1.5, focusX: 50, focusY: 22 },
          calloutLabel: "Réservoir de H⁺",
        },
        {
          ...none,
          narration: "La seule sortie, c'est l'[ATP|a té pé] synthase : le flux de protons fait tourner son rotor.",
          visualType: "diagram",
          diagramRef: "S1",
          camera: { fromScale: 1.3, toScale: 2.4, focusX: 86, focusY: 55 },
          calloutLabel: "Le rotor",
        },
        {
          ...none,
          narration: "Un gradient, une turbine, de l'énergie : voilà la chimiosmose.",
          visualType: "kinetic_text",
          highlightText: "Chimiosmose",
        },
      ],
      quiz: {
        question: "Par où les protons regagnent-ils la matrice ?",
        choices: ["Par l'ATP synthase", "Par le complexe I", "Par diffusion libre", "Par le cytochrome c"],
        correctIndex: 0,
        explanation: "La membrane interne est imperméable aux H⁺ : ils ne redescendent que par le canal F₀ de l'ATP synthase.",
      },
    },
  },
  {
    id: "00000000-0000-4000-8000-0000000000a4",
    chapter: "Chapitre 3 · Métabolisme énergétique",
    durationMs: 28_000,
    audio: "/demo/capsule-2.mp3",
    script: {
      title: "Le cycle de Krebs",
      hookTitle: "Huit étapes, un seul tour",
      generatedDiagrams: [DEMO_GENERATED[0]],
      scenes: [
        {
          ...none,
          narration: "Huit réactions, une seule boucle. Bienvenue dans le cycle de Krebs !",
          visualType: "kinetic_text",
          highlightText: "Cycle de Krebs",
        },
        {
          ...none,
          narration: "L'oxaloacétate capte l'acétyl-CoA et forme le citrate, aussitôt transformé en isocitrate.",
          visualType: "generated_diagram",
          generatedDiagramRef: "G1",
          focusNodeId: null,
          calloutLabel: "Entrée (4 C + 2 C → 6 C)",
        },
        {
          ...none,
          narration: "Viennent deux décarboxylations : l'α-cétoglutarate, puis le succinyl-CoA. Le [CO₂|cé o deux] part ici.",
          visualType: "generated_diagram",
          generatedDiagramRef: "G1",
          focusNodeId: "akg",
          calloutLabel: "2 décarboxylations",
        },
        {
          ...none,
          narration: "Le succinate devient fumarate, puis malate, et l'oxaloacétate est régénéré.",
          visualType: "generated_diagram",
          generatedDiagramRef: "G1",
          focusNodeId: "malate",
          calloutLabel: "Régénération",
        },
        {
          ...none,
          narration: "Retiens : chaque tour libère deux [CO₂|cé o deux] et recharge trois [NADH|ène a dé ache].",
          visualType: "kinetic_text",
          highlightText: "2 CO₂ · 3 NADH",
        },
      ],
      quiz: {
        question: "Quelle molécule est régénérée à la fin de chaque tour du cycle de Krebs ?",
        choices: ["L'oxaloacétate", "Le citrate", "L'acétyl-CoA", "Le pyruvate"],
        correctIndex: 0,
        explanation: "Le malate est oxydé en oxaloacétate, qui peut capter un nouvel acétyl-CoA : la boucle est bouclée.",
      },
    },
  },
  {
    id: "00000000-0000-4000-8000-0000000000a5",
    chapter: "Chapitre 4 · Signalisation cellulaire",
    durationMs: 26_000,
    audio: "/demo/capsule-2.mp3",
    script: {
      title: "La cascade MAPK / ERK",
      hookTitle: "Un signal amplifié en 3 kinases",
      generatedDiagrams: [DEMO_GENERATED[1]],
      scenes: [
        {
          ...none,
          narration: "Un seul signal peut déclencher la division cellulaire. Regardons la cascade.",
          visualType: "kinetic_text",
          highlightText: "Cascade MAPK",
        },
        {
          ...none,
          narration: "Un facteur de croissance active le récepteur RTK, qui bascule Ras-GTP en position marche.",
          visualType: "generated_diagram",
          generatedDiagramRef: "G2",
          focusNodeId: "rtk",
          calloutLabel: "Activation membranaire",
        },
        {
          ...none,
          narration: "Ras-GTP recrute Raf, qui phosphoryle MEK, qui active à son tour ERK.",
          visualType: "generated_diagram",
          generatedDiagramRef: "G2",
          focusNodeId: "mek",
          calloutLabel: "Amplification par kinases",
        },
        {
          ...none,
          narration: "ERK déclenche la prolifération dans le noyau, tout en freinant Raf par rétrocontrôle négatif.",
          visualType: "generated_diagram",
          generatedDiagramRef: "G2",
          focusNodeId: "erk",
          calloutLabel: "Rétrocontrôle ⊣",
        },
      ],
      quiz: {
        question: "Quel rôle joue le lien de ERK vers Raf dans la cascade MAPK ?",
        choices: ["Un rétrocontrôle inhibiteur", "Une activation membranaire", "Une synthèse d'ATP", "Une transcription d'ARN"],
        correctIndex: 0,
        explanation: "ERK phosphoryle Raf sur des sites inhibiteurs pour éviter une prolifération incontrôlée.",
      },
    },
  },
  {
    id: "00000000-0000-4000-8000-0000000000a6",
    chapter: "Chapitre 5 · Division cellulaire",
    durationMs: 24_000,
    audio: "/demo/capsule-3.mp3",
    script: {
      title: "Les étapes de la mitose",
      hookTitle: "Cinq étapes pour deux clones exacts",
      generatedDiagrams: [DEMO_GENERATED[2]],
      scenes: [
        {
          ...none,
          narration: "Deux mètres d'[ADN|a dé ène] à partager sans erreur ! Voici la mitose.",
          visualType: "kinetic_text",
          highlightText: "Mitose · 2n → 2 × 2n",
        },
        {
          ...none,
          narration: "En prophase, la chromatine se condense ; en métaphase, tous les chromosomes s'alignent sur la plaque.",
          visualType: "generated_diagram",
          generatedDiagramRef: "G3",
          focusNodeId: "meta",
          calloutLabel: "Étapes 01 & 02",
        },
        {
          ...none,
          narration: "Après le point M, l'anaphase sépare les chromatides, puis la télophase reforme deux noyaux.",
          visualType: "generated_diagram",
          generatedDiagramRef: "G3",
          focusNodeId: "ana",
          calloutLabel: "Étapes 03 & 04",
        },
        {
          ...none,
          narration: "Enfin, la cytocinèse clive le cytoplasme et libère deux cellules filles identiques.",
          visualType: "generated_diagram",
          generatedDiagramRef: "G3",
          focusNodeId: "cyto",
          calloutLabel: "Étape 05 · Clivage",
        },
      ],
      quiz: {
        question: "À quelle étape les chromosomes sont-ils alignés sur la plaque équatoriale ?",
        choices: ["Métaphase", "Prophase", "Anaphase", "Télophase"],
        correctIndex: 0,
        explanation: "En métaphase, le fuseau mitotique positionne tous les chromosomes sur le plan équatorial avant le point M.",
      },
    },
  },
  {
    id: "00000000-0000-4000-8000-0000000000a7",
    chapter: "Chapitre 3 · Métabolisme énergétique",
    durationMs: 26_000,
    audio: "/demo/capsule-2.mp3",
    script: {
      title: "Où se déroule la respiration ?",
      hookTitle: "Chaque étape a sa propre pièce",
      generatedDiagrams: [DEMO_GENERATED[3]],
      scenes: [
        {
          ...none,
          narration: "La respiration ne se fait pas en vrac ! Chaque étape a son compartiment.",
          visualType: "kinetic_text",
          highlightText: "Cytosol → Mitochondrie",
        },
        {
          ...none,
          narration: "Dans le cytosol, la glycolyse découpe le glucose en pyruvate.",
          visualType: "generated_diagram",
          generatedDiagramRef: "G4",
          focusNodeId: "glyco",
          calloutLabel: "Cytosol",
        },
        {
          ...none,
          narration: "Le pyruvate entre dans la matrice, devient acétyl-CoA et lance le cycle de Krebs.",
          visualType: "generated_diagram",
          generatedDiagramRef: "G4",
          focusNodeId: "krebs",
          calloutLabel: "Matrice mitochondriale",
        },
        {
          ...none,
          narration: "Dans les crêtes, la chaîne respiratoire alimente l'[ATP|a té pé]-synthase qui produit l'essentiel de l'énergie.",
          visualType: "generated_diagram",
          generatedDiagramRef: "G4",
          focusNodeId: "atps",
          calloutLabel: "Membrane interne",
        },
      ],
      quiz: {
        question: "Dans quel compartiment se déroule le cycle de Krebs ?",
        choices: ["La matrice mitochondriale", "Le cytosol", "Le noyau", "Le réticulum endoplasmique"],
        correctIndex: 0,
        explanation: "Le pyruvate est importé dans la matrice mitochondriale où il est oxydé en acétyl-CoA puis pris en charge par le cycle de Krebs.",
      },
    },
  },
];

/**
 * `generated` : schémas générés déjà mis en page (`demo-diagrams.ts`, côté
 * serveur). Sans eux, leurs scènes passent en texte animé, comme en production.
 */
export function demoFeed(generated?: Map<string, PreparedDiagram>): GeneratedFeedItem[] {
  return CAPSULES.map((c) => ({
    kind: "generated" as const,
    episodeId: c.id,
    conceptId: c.id,
    title: c.script.title,
    courseTitle: "UE 1 · Biochimie (démo)",
    chapterTitle: c.chapter,
    progress: null,
    storyboard: buildStoryboard({
      script: c.script,
      diagrams: new Map([["S1", DIAGRAM]]),
      generatedDiagrams: generated,
      wordTimings: simulateTimings(c.script, c.durationMs),
      durationMs: c.durationMs,
      audioUrl: c.audio,
      audioMimeType: "audio/mpeg",
      seed: c.id,
    }),
  }));
}

/**
 * Extrait YouTube de démonstration (moteur 1, phase 4) : le segment validé en
 * S.1 (« La chaîne respiratoire », pompage des protons par les complexes I, III
 * et IV, 742 → 824 s), avec un quiz écrit à la main.
 */
export const DEMO_YOUTUBE: YoutubeFeedItem = {
  kind: "youtube",
  episodeId: "00000000-0000-4000-8000-0000000000b1",
  conceptId: "00000000-0000-4000-8000-0000000000a1",
  title: "Les complexes qui pompent les protons",
  courseTitle: "UE 1 · Biochimie (démo)",
  chapterTitle: "Chapitre 3 · Métabolisme énergétique",
  progress: null,
  clip: {
    videoId: "Ul9W-CvCRYA",
    startSec: 742,
    endSec: 824,
    isShort: false,
    channelTitle: "Bio Logique",
    language: "fr",
    quiz: {
      question: "Quel complexe de la chaîne respiratoire ne pompe PAS de protons ?",
      choices: ["Le complexe I", "Le complexe II", "Le complexe III", "Le complexe IV"],
      correctIndex: 1,
      explanation: "Le complexe II (succinate déshydrogénase) transfère ses électrons à l'ubiquinone sans pomper de protons ; les complexes I, III et IV pompent vers l'espace intermembranaire.",
    },
  },
};

/** Feed de la démo : capsules générées et extrait YouTube, mélangés en 2:1 comme en production. */
export function demoMixedFeed(generated?: Map<string, PreparedDiagram>): FeedItem[] {
  return mixFeed<FeedItem>(demoFeed(generated), [DEMO_YOUTUBE], 2);
}
