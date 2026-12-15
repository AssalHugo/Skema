/**
 * Adaptateur Gemini (`@google/genai`).
 *
 * - `generateStructured()` : sortie JSON validée par un schéma Zod.
 * - `thinkingLevel` toujours explicite (le défaut de l'API est `HIGH`).
 * - Chaque appel est journalisé dans `ai_usage`, en additionnant
 *   `toolUsePromptTokenCount` (tokens vidéo du mode agentique, constaté en S.1).
 */
import "server-only";
import {
  FileState,
  GoogleGenAI,
  JobState,
  ThinkingLevel,
  createPartFromUri,
  type ContentListUnion,
  type Part,
  type GenerateContentResponseUsageMetadata,
} from "@google/genai";
import { z } from "zod";
import { getDb, schema } from "@/lib/db";
import { geminiEnv } from "@/lib/env";
import { assertWithinBudget } from "./budget";
import { geminiCostUsd, geminiPrice, PROMO_END_3_8_FLASH, type TokenCounts } from "./pricing";

export { ThinkingLevel };

/** Rôle du modèle ; l'identifiant réel vient des variables d'environnement. */
export type ModelTier = "quality" | "bulk" | "lite";

export function resolveModel(tier: ModelTier, at: Date = new Date()): string {
  const env = geminiEnv();
  if (tier === "bulk" && env.GEMINI_MODEL_BULK === "gemini-3.8-flash" && at.getTime() >= PROMO_END_3_8_FLASH) {
    return env.GEMINI_MODEL_QUALITY;
  }
  return {
    quality: env.GEMINI_MODEL_QUALITY,
    bulk: env.GEMINI_MODEL_BULK,
    lite: env.GEMINI_MODEL_LITE,
  }[tier];
}

/** Niveau de réflexion par défaut de chaque rôle (cf. plan, section 0). */
const DEFAULT_THINKING: Record<ModelTier, ThinkingLevel> = {
  quality: ThinkingLevel.MEDIUM,
  bulk: ThinkingLevel.LOW,
  lite: ThinkingLevel.MINIMAL,
};

const clients = new Map<string, GoogleGenAI>();

/**
 * Client par version d'API. Le mode vidéo agentique exige `v1beta` (S.1).
 */
export function getGemini(apiVersion: "v1" | "v1beta" = "v1beta"): GoogleGenAI {
  let c = clients.get(apiVersion);
  if (!c) {
    c = new GoogleGenAI({ apiKey: geminiEnv().GEMINI_API_KEY, apiVersion });
    clients.set(apiVersion, c);
  }
  return c;
}

export function tokenCounts(usage: GenerateContentResponseUsageMetadata | undefined): TokenCounts {
  const toolUse = usage?.toolUsePromptTokenCount ?? 0;
  const thinking = usage?.thoughtsTokenCount ?? 0;
  return {
    inputTokens: (usage?.promptTokenCount ?? 0) + toolUse,
    outputTokens: (usage?.candidatesTokenCount ?? 0) + thinking,
    thinkingTokens: thinking,
    toolUsePromptTokens: toolUse,
  };
}

export interface UsageContext {
  /** Nom de la tâche pour `ai_usage.task`, ex. "ingest.concepts". */
  task: string;
  courseId?: string;
  chapterId?: string;
  episodeId?: string;
  batch?: boolean;
  metadata?: Record<string, unknown>;
}

/** Enregistre une ligne `ai_usage`. Ne fait jamais échouer l'appel métier. */
export async function logGeminiUsage(
  model: string,
  usage: GenerateContentResponseUsageMetadata | undefined,
  ctx: UsageContext,
): Promise<{ costUsd: number; tokens: TokenCounts }> {
  const tokens = tokenCounts(usage);
  const costUsd = geminiCostUsd(model, tokens, undefined, { batch: ctx.batch });
  if (!geminiPrice(model)) {
    console.warn(`[ai_usage] tarif inconnu pour ${model} : coût compté à 0`);
  }
  try {
    await getDb().insert(schema.aiUsage).values({
      task: ctx.task,
      provider: "gemini",
      model,
      ...tokens,
      costUsd,
      courseId: ctx.courseId,
      chapterId: ctx.chapterId,
      episodeId: ctx.episodeId,
      metadata: { ...ctx.metadata, batch: ctx.batch ?? false, totalTokenCount: usage?.totalTokenCount },
    });
  } catch (err) {
    console.error("[ai_usage] échec de journalisation", err);
  }
  return { costUsd, tokens };
}

export interface GenerateStructuredOptions extends UsageContext {
  contents: ContentListUnion;
  tier?: ModelTier;
  /** Remplace le modèle du `tier` (ex. tests A/B). */
  model?: string;
  systemInstruction?: string;
  thinkingLevel?: ThinkingLevel;
  temperature?: number;
  apiVersion?: "v1" | "v1beta";
  /** Nouvel essai si la sortie ne respecte pas le schéma (défaut : 1). */
  retries?: number;
}

export interface StructuredResult<T> {
  data: T;
  model: string;
  costUsd: number;
  tokens: TokenCounts;
}

export class StructuredOutputError extends Error {
  constructor(
    message: string,
    readonly raw: string | undefined,
    cause?: unknown,
  ) {
    super(message, { cause });
    this.name = "StructuredOutputError";
  }
}

/**
 * Convertit un schéma Zod en JSON Schema accepté par Gemini (`responseJsonSchema`).
 * Retire les bornes `minItems`/`maxItems` et les bornes d'entiers `SAFE_INTEGER`
 * qui provoquent une explosion combinatoire d'états côté serveur Gemini (400
 * `too many states for serving`), tout en conservant la validation Zod complète
 * côté serveur via `zodSchema.parse()`.
 */
export function toGeminiJsonSchema(zodSchema: z.ZodType): Record<string, unknown> {
  const raw = z.toJSONSchema(zodSchema, { target: "draft-2020-12" }) as Record<string, unknown>;
  const strip = (node: unknown): unknown => {
    if (Array.isArray(node)) return node.map(strip);
    if (node && typeof node === "object") {
      const out: Record<string, unknown> = {};
      for (const [k, v] of Object.entries(node)) {
        if (k === "minItems" || k === "maxItems") continue;
        if (k === "minimum" && v === Number.MIN_SAFE_INTEGER) continue;
        if (k === "maximum" && v === Number.MAX_SAFE_INTEGER) continue;
        out[k] = strip(v);
      }
      return out;
    }
    return node;
  };
  return strip(raw) as Record<string, unknown>;
}

/**
 * Génère une sortie JSON conforme à `zodSchema`.
 * Le schéma est transmis à Gemini (`responseJsonSchema`) puis revalidé côté
 * serveur : on ne fait jamais confiance au modèle pour respecter le contrat.
 */
export async function generateStructured<S extends z.ZodType>(
  zodSchema: S,
  opts: GenerateStructuredOptions,
): Promise<StructuredResult<z.infer<S>>> {
  await assertWithinBudget();
  const tier = opts.tier ?? "quality";
  const model = opts.model ?? resolveModel(tier);
  const thinkingLevel = opts.thinkingLevel ?? DEFAULT_THINKING[tier];
  const jsonSchema = toGeminiJsonSchema(zodSchema);
  const ai = getGemini(opts.apiVersion);

  let totalCost = 0;
  const totalTokens: TokenCounts = {
    inputTokens: 0,
    outputTokens: 0,
    thinkingTokens: 0,
    toolUsePromptTokens: 0,
  };
  let lastError: unknown;
  let lastRaw: string | undefined;
  const attempts = 1 + Math.max(0, opts.retries ?? 1);

  for (let attempt = 1; attempt <= attempts; attempt++) {
    const response = await ai.models.generateContent({
      model,
      contents: opts.contents,
      config: {
        systemInstruction: opts.systemInstruction,
        temperature: opts.temperature,
        responseMimeType: "application/json",
        responseJsonSchema: jsonSchema,
        thinkingConfig: { thinkingLevel },
      },
    });

    const { costUsd, tokens } = await logGeminiUsage(model, response.usageMetadata, {
      task: opts.task,
      courseId: opts.courseId,
      chapterId: opts.chapterId,
      episodeId: opts.episodeId,
      metadata: { ...opts.metadata, attempt, thinkingLevel },
    });
    totalCost += costUsd;
    totalTokens.inputTokens += tokens.inputTokens;
    totalTokens.outputTokens += tokens.outputTokens;
    totalTokens.thinkingTokens += tokens.thinkingTokens;
    totalTokens.toolUsePromptTokens += tokens.toolUsePromptTokens;
    lastRaw = response.text;

    try {
      const parsed = zodSchema.parse(JSON.parse(lastRaw ?? ""));
      return { data: parsed, model, costUsd: totalCost, tokens: totalTokens };
    } catch (err) {
      lastError = err;
    }
  }

  throw new StructuredOutputError(
    `Sortie Gemini non conforme au schéma après ${attempts} essai(s) (${opts.task}, ${model}, coût ${totalCost.toFixed(4)} $, tokens ${JSON.stringify(totalTokens)})`,
    lastRaw,
    lastError,
  );
}

// ---------------------------------------------------------------------------
// Gemini Batch (−50 % sur les ingestions non urgentes)
// ---------------------------------------------------------------------------

export interface BatchStructuredItem {
  contents: ContentListUnion;
  metadata?: Record<string, unknown>;
}

export interface GenerateStructuredBatchOptions<T = unknown> extends UsageContext {
  displayName: string;
  tier?: ModelTier;
  model?: string;
  systemInstruction?: string;
  thinkingLevel?: ThinkingLevel;
  temperature?: number;
  apiVersion?: "v1" | "v1beta";
  pollIntervalMs?: number;
  timeoutMs?: number;
  /** Permet d'utiliser `wait.for` dans Trigger.dev au lieu d'un `setTimeout`. */
  sleep?: (ms: number) => Promise<void>;
  /** Normalisation de repli si Gemini Batch ignore `responseJsonSchema` (ex. tableau nu). */
  parseFallback?: (raw: string | undefined) => T | null;
  /** Repli sur `generateStructured` temps réel si un élément Batch échoue la validation (défaut : true). */
  fallbackToRealtime?: boolean;
}

export interface BatchStructuredResult<T> {
  model: string;
  jobName: string;
  totalCostUsd: number;
  items: { data: T; costUsd: number; tokens: TokenCounts }[];
}

const TERMINAL_BATCH_STATES = new Set<JobState>([
  JobState.JOB_STATE_SUCCEEDED,
  JobState.JOB_STATE_FAILED,
  JobState.JOB_STATE_CANCELLED,
  JobState.JOB_STATE_EXPIRED,
]);

/**
 * Exécute un lot de requêtes structurées via l'API Gemini Batch (−50 %).
 * Utilisé pour les ingestions non urgentes (`GEMINI_BATCH_MODE=ingest` ou `?batch=1`).
 */
export async function generateStructuredBatch<S extends z.ZodType>(
  zodSchema: S,
  items: BatchStructuredItem[],
  opts: GenerateStructuredBatchOptions<z.infer<S>>,
): Promise<BatchStructuredResult<z.infer<S>>> {
  await assertWithinBudget();
  if (!items.length) {
    return { model: opts.model ?? resolveModel(opts.tier ?? "quality"), jobName: "", totalCostUsd: 0, items: [] };
  }
  const tier = opts.tier ?? "quality";
  const model = opts.model ?? resolveModel(tier);
  const thinkingLevel = opts.thinkingLevel ?? DEFAULT_THINKING[tier];
  const jsonSchema = toGeminiJsonSchema(zodSchema);
  const ai = getGemini(opts.apiVersion);
  const pollMs = opts.pollIntervalMs ?? 30_000;
  const deadline = Date.now() + (opts.timeoutMs ?? 20 * 60_000);
  const sleep = opts.sleep ?? ((ms: number) => new Promise((r) => setTimeout(r, ms)));

  let job = await ai.batches.create({
    model,
    src: items.map((item, idx) => ({
      contents: item.contents,
      metadata: { index: String(idx) },
      config: {
        systemInstruction: opts.systemInstruction,
        temperature: opts.temperature,
        responseMimeType: "application/json",
        responseJsonSchema: jsonSchema,
        thinkingConfig: { thinkingLevel },
      },
    })),
    config: { displayName: opts.displayName },
  });

  if (!job.name) throw new Error("Gemini Batch n'a pas renvoyé de nom de tâche");
  const jobName = job.name;
  while (!job.state || !TERMINAL_BATCH_STATES.has(job.state)) {
    if (Date.now() >= deadline) {
      await ai.batches.cancel({ name: jobName }).catch(() => {});
      throw new Error(`Délai dépassé pour le lot Gemini Batch ${jobName}`);
    }
    await sleep(pollMs);
    job = await ai.batches.get({ name: jobName });
  }

  if (job.state !== JobState.JOB_STATE_SUCCEEDED) {
    throw new Error(`Lot Gemini Batch ${jobName} en échec (${job.state}) : ${job.error?.message ?? "erreur inconnue"}`);
  }

  const responses = job.dest?.inlinedResponses ?? [];
  if (responses.length !== items.length) {
    throw new Error(`Lot Gemini Batch ${jobName} incomplet (${responses.length}/${items.length} réponses)`);
  }

  let totalCostUsd = 0;
  const results: { data: z.infer<S>; costUsd: number; tokens: TokenCounts }[] = [];
  for (let i = 0; i < responses.length; i++) {
    const entry = responses[i];
    if (entry.error) {
      throw new Error(`Requête #${i} du lot ${jobName} en échec : ${entry.error.message ?? entry.error.code}`);
    }
    const resp = entry.response;
    const { costUsd, tokens } = await logGeminiUsage(model, resp?.usageMetadata, {
      task: opts.task,
      courseId: opts.courseId,
      chapterId: opts.chapterId,
      episodeId: opts.episodeId,
      batch: true,
      metadata: { ...opts.metadata, ...items[i].metadata, batchJob: jobName, index: i, thinkingLevel },
    });
    totalCostUsd += costUsd;
    const raw = resp?.text;
    try {
      const data = zodSchema.parse(JSON.parse(raw ?? ""));
      results.push({ data, costUsd, tokens });
    } catch (err) {
      const normalized = opts.parseFallback?.(raw) ?? null;
      if (normalized !== null) {
        console.warn(`[gemini-batch] sortie #${i} normalisée par repli (${opts.task}, ${jobName})`);
        results.push({ data: normalized, costUsd, tokens });
        continue;
      }
      if (opts.fallbackToRealtime !== false) {
        console.warn(
          `[gemini-batch] sortie #${i} non conforme au schéma (${opts.task}, ${jobName}), repli temps réel`,
          { rawPreview: raw?.slice(0, 200), finishReason: resp?.candidates?.[0]?.finishReason },
        );
        const realtime = await generateStructured(zodSchema, {
          task: opts.task,
          contents: items[i].contents,
          tier: opts.tier,
          model: opts.model,
          systemInstruction: opts.systemInstruction,
          thinkingLevel: opts.thinkingLevel,
          temperature: opts.temperature,
          apiVersion: opts.apiVersion,
          courseId: opts.courseId,
          chapterId: opts.chapterId,
          episodeId: opts.episodeId,
          metadata: { ...opts.metadata, ...items[i].metadata, batchFallbackFrom: jobName, index: i },
        });
        totalCostUsd += realtime.costUsd;
        results.push({
          data: realtime.data,
          costUsd: costUsd + realtime.costUsd,
          tokens: {
            inputTokens: tokens.inputTokens + realtime.tokens.inputTokens,
            outputTokens: tokens.outputTokens + realtime.tokens.outputTokens,
            thinkingTokens: tokens.thinkingTokens + realtime.tokens.thinkingTokens,
            toolUsePromptTokens: tokens.toolUsePromptTokens + realtime.tokens.toolUsePromptTokens,
          },
        });
        continue;
      }
      throw new StructuredOutputError(
        `Sortie Gemini Batch #${i} non conforme au schéma (${opts.task}, ${model})`,
        raw,
        err,
      );
    }
  }

  return { model, jobName, totalCostUsd, items: results };
}

// ---------------------------------------------------------------------------
// Files API (lots PDF de l'ingestion ; conservés 48 h par Google)
// ---------------------------------------------------------------------------

export interface GeminiFileRef {
  name: string;
  uri: string;
  mimeType: string;
}

/** Envoie un fichier à la Files API et attend qu'il soit utilisable. */
export async function uploadGeminiFile(
  bytes: Uint8Array,
  mimeType: string,
  displayName: string,
  timeoutMs = 120_000,
): Promise<GeminiFileRef> {
  const ai = getGemini();
  let file = await ai.files.upload({
    file: new Blob([bytes as BlobPart], { type: mimeType }),
    config: { mimeType, displayName },
  });
  const deadline = Date.now() + timeoutMs;
  while (file.state === FileState.PROCESSING) {
    if (Date.now() > deadline) throw new Error(`Fichier Gemini toujours en traitement : ${displayName}`);
    await new Promise((r) => setTimeout(r, 2_000));
    file = await ai.files.get({ name: file.name! });
  }
  if (file.state === FileState.FAILED || !file.uri || !file.name) {
    throw new Error(`Échec du traitement Gemini du fichier ${displayName} : ${file.error?.message ?? file.state}`);
  }
  return { name: file.name, uri: file.uri, mimeType: file.mimeType ?? mimeType };
}

/** Suppression best effort (les fichiers expirent de toute façon après 48 h). */
export async function deleteGeminiFile(name: string): Promise<void> {
  try {
    await getGemini().files.delete({ name });
  } catch (err) {
    console.warn(`[gemini] suppression de ${name} impossible`, err);
  }
}

export function filePart(file: GeminiFileRef): Part {
  return createPartFromUri(file.uri, file.mimeType);
}

export interface GenerateImageOptions extends UsageContext {
  prompt: string;
  model?: string;
  aspectRatio?: "1:1" | "3:4" | "4:3" | "9:16" | "16:9";
  apiVersion?: "v1" | "v1beta";
}

export interface GeneratedImageResult {
  buffer: Buffer;
  mimeType: string;
  width: number;
  height: number;
  model: string;
  costUsd: number;
  tokens: TokenCounts;
}

/** Lit les dimensions PNG/JPEG d'un buffer binaire, avec repli 1024×1024. */
export function parseImageDimensions(buf: Buffer): { width: number; height: number } {
  // PNG : signature 8 octets + IHDR (4 len + "IHDR" + 4 width + 4 height)
  if (buf.length >= 24 && buf.readUInt32BE(0) === 0x89504e47 && buf.toString("ascii", 12, 16) === "IHDR") {
    return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
  }
  // JPEG : marqueurs SOF0..SOF3
  if (buf.length >= 4 && buf[0] === 0xff && buf[1] === 0xd8) {
    let i = 2;
    while (i + 9 < buf.length) {
      if (buf[i] !== 0xff) break;
      const marker = buf[i + 1];
      const len = buf.readUInt16BE(i + 2);
      if (marker >= 0xc0 && marker <= 0xc3) {
        return { height: buf.readUInt16BE(i + 5), width: buf.readUInt16BE(i + 7) };
      }
      if (len < 2) break;
      i += 2 + len;
    }
  }
  return { width: 1024, height: 1024 };
}

/**
 * Génère une illustration statique via Gemini (`responseModalities: ["IMAGE"]`),
 * en respectant le garde-fou budgétaire et la journalisation `ai_usage`.
 */
export async function generateImage(opts: GenerateImageOptions): Promise<GeneratedImageResult> {
  await assertWithinBudget();
  const model = opts.model ?? geminiEnv().GEMINI_MODEL_IMAGE;
  const ai = getGemini(opts.apiVersion);
  const response = await ai.models.generateContent({
    model,
    contents: opts.prompt,
    config: {
      responseModalities: ["IMAGE"],
      imageConfig: { aspectRatio: opts.aspectRatio ?? "1:1" },
    },
  });

  const { costUsd, tokens } = await logGeminiUsage(model, response.usageMetadata, {
    task: opts.task,
    courseId: opts.courseId,
    chapterId: opts.chapterId,
    episodeId: opts.episodeId,
    metadata: { ...opts.metadata, aspectRatio: opts.aspectRatio ?? "1:1" },
  });

  const parts = response.candidates?.[0]?.content?.parts ?? [];
  const imgPart = parts.find((p) => p.inlineData?.data);
  if (!imgPart?.inlineData?.data) {
    throw new Error(`Aucune image renvoyée par ${model} (${opts.task})`);
  }

  const buffer = Buffer.from(imgPart.inlineData.data, "base64");
  const mimeType = imgPart.inlineData.mimeType ?? "image/png";
  const { width, height } = parseImageDimensions(buffer);
  return { buffer, mimeType, width, height, model, costUsd, tokens };
}
