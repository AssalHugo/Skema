/**
 * Moteur 1 (phase 4) — appels Gemini :
 *   1. `conceptSearchTerms()` (LITE) : termes FR + EN du concept et requête de secours ;
 *   2. `pickCandidates()` (LITE) : tri des meilleurs candidats sur titre + description ;
 *   3. `analyzeVideoSegment()` (QUALITY, vidéo agentique) : segment autonome,
 *      titre, pertinence et quiz. Contraintes validées en S.1 : API `v1beta`,
 *      `fileData.mimeType: "video/*"`, `found=false` quand le concept est absent.
 */
import "server-only";
import { MediaProcessing } from "@google/genai";
import { z } from "zod";
import { generateStructured, ThinkingLevel, type UsageContext as GeminiUsageContext } from "@/lib/ai/gemini";

/** Contexte de journalisation ; la tâche (`ai_usage.task`) est fixée par chaque appel. */
type UsageContext = Omit<GeminiUsageContext, "task">;
import { youtubeEnv } from "@/lib/env";
import { SEGMENT } from "./parse";

export interface ConceptForCuration {
  title: string;
  summary: string | null;
  keywords: string[];
  chapterTitle: string;
  discipline: string;
}

function conceptBlock(c: ConceptForCuration): string {
  return [
    `Discipline : ${c.discipline}`,
    `Chapitre : ${c.chapterTitle}`,
    `Concept : « ${c.title} »`,
    c.summary ? `Résumé : ${c.summary}` : null,
    c.keywords.length ? `Mots-clés : ${c.keywords.join(", ")}` : null,
  ]
    .filter(Boolean)
    .join("\n");
}

// ---------------------------------------------------------------------------
// 1. Termes de recherche
// ---------------------------------------------------------------------------

export const SearchTerms = z.object({
  fr: z.array(z.string().min(2).max(60)).min(1).max(8).describe("Expressions françaises qu'un titre de vidéo sur ce concept contiendrait"),
  en: z.array(z.string().min(2).max(60)).min(1).max(8).describe("Mêmes expressions en anglais (terminologie scientifique usuelle)"),
  searchQuery: z.string().min(3).max(80).describe("Requête YouTube en français, 3 à 6 mots, sans guillemets"),
});
export type SearchTerms = z.infer<typeof SearchTerms>;

export async function conceptSearchTerms(concept: ConceptForCuration, ctx: UsageContext) {
  return generateStructured(SearchTerms, {
    ...ctx,
    task: "youtube.terms",
    tier: "lite",
    contents: `${conceptBlock(concept)}

Donne les expressions courtes (1 à 4 mots) par lesquelles une vidéo éducative désignerait ce concept, du plus spécifique au plus général, en français et en anglais, puis une requête YouTube en français.`,
  });
}

// ---------------------------------------------------------------------------
// 2. Tri des candidats
// ---------------------------------------------------------------------------

export interface CandidateSummary {
  videoId: string;
  title: string;
  channelTitle: string | null;
  description: string | null;
  durationSec: number;
  language: string;
  isShort: boolean;
}

export const CandidatePick = z.object({
  videoIds: z.array(z.string()).max(4).describe("Identifiants des vidéos les plus susceptibles de contenir une explication du concept, de la meilleure à la moins bonne ; [] si aucune"),
});

export async function pickCandidates(concept: ConceptForCuration, candidates: CandidateSummary[], max: number, ctx: UsageContext) {
  const list = candidates
    .map(
      (c) =>
        `- ${c.videoId} | ${c.language.toUpperCase()} | ${Math.round(c.durationSec / 60)} min${c.isShort ? " (Short)" : ""} | ${c.channelTitle ?? "?"} | ${c.title}\n  ${(c.description ?? "").replace(/\s+/g, " ").slice(0, 220)}`,
    )
    .join("\n");
  const res = await generateStructured(CandidatePick, {
    ...ctx,
    task: "youtube.pick",
    tier: "lite",
    contents: `${conceptBlock(concept)}

Vidéos candidates (id | langue | durée | chaîne | titre, puis début de description) :
${list}

Choisis au plus ${max} vidéos qui expliquent très probablement CE concept (pas seulement le chapitre ou la discipline) à un niveau licence. Préfère le français à niveau égal. Écarte les vidéos hors sujet, de vulgarisation trop vague ou de révision du bac si le concept est plus pointu.`,
  });
  const known = new Set(candidates.map((c) => c.videoId));
  return { ...res, data: { videoIds: [...new Set(res.data.videoIds.filter((id) => known.has(id)))].slice(0, max) } };
}

// ---------------------------------------------------------------------------
// 3. Analyse vidéo agentique
// ---------------------------------------------------------------------------

export const VideoSegment = z.object({
  found: z.boolean().describe("true seulement si la vidéo explique réellement ce concept"),
  startSec: z.number().int().min(0).describe("Début du segment, en secondes depuis le début de la vidéo (0 si found=false)"),
  endSec: z.number().int().min(0).describe("Fin du segment, en secondes (0 si found=false)"),
  summaryTitle: z.string().max(80).describe("Titre accrocheur en français, 60 caractères max"),
  relevanceScore: z.number().min(0).max(1).describe("0 à 1 : à quel point le segment explique ce concept précis"),
  justification: z.string().max(400).describe("Ce que le segment explique, 1 à 2 phrases"),
  quiz: z
    .object({
      question: z.string().max(300),
      choices: z.array(z.string().max(200)).length(4).describe("4 choix : 1 correct, 3 distracteurs plausibles de même longueur"),
      correctIndex: z.number().int().min(0).max(3),
      explanation: z.string().max(400).describe("Pourquoi c'est la bonne réponse, d'après le segment, 1 à 2 phrases"),
    })
    .nullable()
    .describe("Quiz en français sur ce que dit le segment ; null si found=false"),
});
export type VideoSegment = z.infer<typeof VideoSegment>;

const THINKING: Record<"low" | "medium" | "high", ThinkingLevel> = {
  low: ThinkingLevel.LOW,
  medium: ThinkingLevel.MEDIUM,
  high: ThinkingLevel.HIGH,
};

export function segmentPrompt(concept: ConceptForCuration, isShort: boolean): string {
  const target = isShort
    ? "Cette vidéo est un Short : elle sera montrée en entier (startSec = 0, endSec = durée)."
    : `Trouve UN segment autonome de ${SEGMENT.targetMinSec} à ${SEGMENT.targetMaxSec} secondes qui explique ce concept de façon compréhensible sans le reste de la vidéo : il commence au début d'une phrase et finit à la fin d'une explication, sans renvoi à « ce qu'on a vu avant ».`;
  return `Tu es un assistant pédagogique pour des étudiants de licence.
${conceptBlock(concept)}

${target}
Si la vidéo n'explique pas ce concept précis (seulement le chapitre, un concept voisin ou une simple mention), renvoie found=false, startSec=endSec=0 et quiz=null : ne force jamais un résultat.
Sinon, écris un quiz à 4 choix en français dont la réponse se trouve dans le segment.`;
}

export async function analyzeVideoSegment(
  videoId: string,
  concept: ConceptForCuration,
  opts: { isShort: boolean; thinking?: "low" | "medium" | "high" },
  ctx: UsageContext,
) {
  const thinking = opts.thinking ?? youtubeEnv().YOUTUBE_THINKING_LEVEL;
  const started = Date.now();
  const res = await generateStructured(VideoSegment, {
    ...ctx,
    task: "youtube.segment",
    tier: "quality",
    // Le mode agentique n'existe qu'en v1beta (erreur 400 en v1, S.1).
    apiVersion: "v1beta",
    thinkingLevel: THINKING[thinking],
    metadata: { ...ctx.metadata, videoId, thinking },
    contents: [
      {
        role: "user",
        parts: [
          {
            // mimeType obligatoire dès que mediaProcessing est renseigné (S.1).
            fileData: { fileUri: `https://www.youtube.com/watch?v=${videoId}`, mimeType: "video/*" },
            mediaProcessing: MediaProcessing.AGENTIC,
          },
          { text: segmentPrompt(concept, opts.isShort) },
        ],
      },
    ],
  });
  return { ...res, latencyMs: Date.now() - started, thinking };
}
