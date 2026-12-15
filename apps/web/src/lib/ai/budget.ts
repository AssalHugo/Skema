/**
 * Garde-fou budgétaire (phase 5) et suivi du palier gratuit TTS :
 *   - avant chaque tâche IA ou TTS, compare la somme mensuelle de `ai_usage`
 *     (en EUR via `USD_TO_EUR`) à `MONTHLY_BUDGET_EUR` ;
 *   - suit la consommation mensuelle Google Cloud TTS par famille de voix et
 *     signale dès `TTS_FREE_TIER_WARN_RATIO` (80 % par défaut).
 */
import "server-only";
import { and, eq, gte, sql } from "drizzle-orm";
import { getDb, schema } from "@/lib/db";
import { budgetEnv, ttsEnv } from "@/lib/env";
import { ttsPrice, voiceFamily, type VoiceFamily } from "@/lib/tts/pricing";

export class BudgetExceededError extends Error {
  constructor(
    readonly spentEur: number,
    readonly limitEur: number,
  ) {
    super(
      `Budget mensuel dépassé (${spentEur.toFixed(2)} € / ${limitEur.toFixed(2)} €) : tâches IA et TTS suspendues.`,
    );
    this.name = "BudgetExceededError";
  }
}

export function monthStartUtc(now: Date = new Date()): Date {
  return new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1, 0, 0, 0, 0));
}

export function eurFromUsd(usd: number, usdToEur: number): number {
  return usd * usdToEur;
}

export function isBudgetExceeded(params: {
  spentUsd: number;
  monthlyBudgetEur: number;
  usdToEur: number;
}): boolean {
  return eurFromUsd(params.spentUsd, params.usdToEur) >= params.monthlyBudgetEur;
}

export interface MonthlyBudgetStatus {
  monthStart: Date;
  spentUsd: number;
  spentEur: number;
  limitEur: number;
  remainingEur: number;
  ratio: number;
  exceeded: boolean;
}

export async function getMonthlyBudgetStatus(now: Date = new Date()): Promise<MonthlyBudgetStatus> {
  const env = budgetEnv();
  const start = monthStartUtc(now);
  const [row] = await getDb()
    .select({
      usd: sql<number>`coalesce(sum(${schema.aiUsage.costUsd}), 0)::float8`,
    })
    .from(schema.aiUsage)
    .where(gte(schema.aiUsage.createdAt, start));

  const spentUsd = Number(row?.usd ?? 0);
  const spentEur = eurFromUsd(spentUsd, env.USD_TO_EUR);
  const limitEur = env.MONTHLY_BUDGET_EUR;
  const remainingEur = Math.max(0, limitEur - spentEur);
  const ratio = limitEur > 0 ? spentEur / limitEur : spentEur > 0 ? 1 : 0;

  return {
    monthStart: start,
    spentUsd,
    spentEur,
    limitEur,
    remainingEur,
    ratio,
    exceeded: spentEur >= limitEur,
  };
}

/**
 * Lève `BudgetExceededError` si le plafond mensuel `MONTHLY_BUDGET_EUR` est atteint.
 * À appeler avant toute tâche IA ou TTS.
 */
export async function assertWithinBudget(now: Date = new Date()): Promise<MonthlyBudgetStatus> {
  const status = await getMonthlyBudgetStatus(now);
  if (status.exceeded) {
    throw new BudgetExceededError(status.spentEur, status.limitEur);
  }
  return status;
}

// ---------------------------------------------------------------------------
// Suivi du palier gratuit TTS (par famille de voix)
// ---------------------------------------------------------------------------

export interface TtsQuotaStatus {
  family: VoiceFamily;
  usedChars: number;
  freeCharsPerMonth: number;
  remainingFreeChars: number;
  ratio: number;
  warning: boolean;
  exhausted: boolean;
}

export function computeTtsQuotaStatus(params: {
  voice: string;
  usedChars: number;
  warnRatio: number;
}): TtsQuotaStatus {
  const family = voiceFamily(params.voice);
  const { freeCharsPerMonth } = ttsPrice(params.voice);
  const remainingFreeChars = Math.max(0, freeCharsPerMonth - params.usedChars);
  const ratio = freeCharsPerMonth > 0 ? params.usedChars / freeCharsPerMonth : 1;
  return {
    family,
    usedChars: params.usedChars,
    freeCharsPerMonth,
    remainingFreeChars,
    ratio,
    warning: freeCharsPerMonth > 0 && ratio >= params.warnRatio,
    exhausted: freeCharsPerMonth === 0 || params.usedChars >= freeCharsPerMonth,
  };
}

/**
 * Consommation TTS du mois en cours par famille de voix, avec alerte à
 * `TTS_FREE_TIER_WARN_RATIO` (80 % par défaut).
 */
export async function getTtsMonthlyUsage(now: Date = new Date()): Promise<TtsQuotaStatus[]> {
  const bEnv = budgetEnv();
  const tEnv = ttsEnv();
  const start = monthStartUtc(now);
  const rows = await getDb()
    .select({
      family: sql<string>`coalesce(${schema.aiUsage.metadata}->>'family', 'other')`,
      chars: sql<number>`coalesce(sum(${schema.aiUsage.characters}), 0)::int`,
    })
    .from(schema.aiUsage)
    .where(and(eq(schema.aiUsage.provider, "google-tts"), gte(schema.aiUsage.createdAt, start)))
    .groupBy(sql`coalesce(${schema.aiUsage.metadata}->>'family', 'other')`);

  const byFamily = new Map<string, number>(rows.map((r) => [r.family, Number(r.chars ?? 0)]));
  const defaultFamily = voiceFamily(tEnv.TTS_VOICE);
  if (!byFamily.has(defaultFamily)) byFamily.set(defaultFamily, 0);

  const REPRESENTATIVE_VOICE: Record<VoiceFamily, string> = {
    neural2: "fr-FR-Neural2-F",
    wavenet: "fr-FR-Wavenet-F",
    standard: "fr-FR-Standard-F",
    "chirp3-hd": "fr-FR-Chirp3-HD-F",
    other: "other",
  };

  return [...byFamily.entries()].map(([family, usedChars]) => {
    const fam = (family in REPRESENTATIVE_VOICE ? family : "other") as VoiceFamily;
    return computeTtsQuotaStatus({
      voice: REPRESENTATIVE_VOICE[fam],
      usedChars,
      warnRatio: bEnv.TTS_FREE_TIER_WARN_RATIO,
    });
  });
}
