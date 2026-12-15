/**
 * Génération d'illustrations IA (Piste 3) : pour les scènes conceptuelles ou
 * d'accroche sans schéma du cours (`visualType === "illustration"`), génère une
 * image 2D éditoriale sombre STRICTEMENT sans texte, l'envoie sur R2 et la
 * prépare pour le moteur caméra existant.
 *
 * Repli gracieux : si le drapeau est désactivé, si le budget est dépassé ou si
 * l'API échoue, la scène est simplement omise et `buildStoryboard` bascule en
 * `kinetic_text` sans jamais faire échouer l'épisode.
 */
import { assertWithinBudget, BudgetExceededError } from "@/lib/ai/budget";
import { generateImage, type GeneratedImageResult } from "@/lib/ai/gemini";
import { illustrationEnv } from "@/lib/env";
import { courseKeys } from "@/lib/ingest/keys";
import { uploadBufferToR2 } from "@/lib/storage/r2";
import type { EpisodeScript } from "./script";
import type { StoryboardDiagram } from "./storyboard";

const STYLE_WRAPPER =
  "Minimalist editorial 2D vector illustration on a deep slate-navy (#0f172a) background, crisp geometric shapes, subtle glowing accents, modern scientific aesthetic. STRICTLY NO TEXT, NO LETTERS, NO NUMBERS, NO LABELS, NO WATERMARKS.";

export function buildIllustrationPrompt(rawPrompt: string): string {
  const clean = rawPrompt.trim();
  return `${STYLE_WRAPPER} Subject: ${clean}`;
}

function extensionForMime(mimeType: string): string {
  if (mimeType === "image/webp") return "webp";
  if (mimeType === "image/jpeg") return "jpg";
  return "png";
}

export interface PrepareIllustrationsDeps {
  assertBudget?: () => Promise<unknown>;
  generateImage?: (opts: {
    prompt: string;
    task: string;
    courseId: string;
    chapterId?: string;
    episodeId: string;
    aspectRatio?: "1:1";
    metadata?: Record<string, unknown>;
  }) => Promise<GeneratedImageResult>;
  upload?: (params: { key: string; body: Buffer; contentType: string }) => Promise<{ key: string; url: string }>;
  onWarn?: (message: string, details?: Record<string, unknown>) => void;
}

export interface PrepareIllustrationsOptions {
  courseId: string;
  chapterId?: string;
  episodeId: string;
  enabled?: boolean;
  maxIllustrations?: number;
  deps?: PrepareIllustrationsDeps;
}

export interface PrepareIllustrationsResult {
  /** Index de scène (0..N-1) → image prête pour le storyboard. */
  illustrations: Map<number, StoryboardDiagram>;
  costUsd: number;
  metrics: {
    requested: number;
    generated: number;
    failed: number;
    budgetSkipped: number;
    disabledSkipped: number;
    capSkipped: number;
  };
}

/**
 * Génère les illustrations demandées par le script, dans la limite du plafond
 * par épisode et du budget mensuel.
 */
export async function prepareSceneIllustrations(
  script: EpisodeScript,
  opts: PrepareIllustrationsOptions,
): Promise<PrepareIllustrationsResult> {
  const env = opts.enabled !== undefined && opts.maxIllustrations !== undefined ? null : illustrationEnv();
  const enabled = opts.enabled ?? env!.AI_ILLUSTRATIONS_ENABLED;
  const maxIllustrations = opts.maxIllustrations ?? env!.AI_ILLUSTRATIONS_MAX_PER_EPISODE;

  const checkBudget = opts.deps?.assertBudget ?? assertWithinBudget;
  const genImage = opts.deps?.generateImage ?? generateImage;
  const upload = opts.deps?.upload ?? uploadBufferToR2;
  const warn = opts.deps?.onWarn ?? ((msg, details) => console.warn(msg, details));

  const targets = script.scenes
    .map((s, index) => ({ scene: s, index }))
    .filter(({ scene }) => scene.visualType === "illustration" && Boolean(scene.illustrationPrompt?.trim()));

  const illustrations = new Map<number, StoryboardDiagram>();
  const metrics = {
    requested: targets.length,
    generated: 0,
    failed: 0,
    budgetSkipped: 0,
    disabledSkipped: 0,
    capSkipped: 0,
  };
  let costUsd = 0;

  if (!targets.length) {
    return { illustrations, costUsd, metrics };
  }
  if (!enabled || maxIllustrations <= 0) {
    metrics.disabledSkipped = targets.length;
    return { illustrations, costUsd, metrics };
  }

  const capped = targets.slice(0, maxIllustrations);
  metrics.capSkipped = targets.length - capped.length;

  try {
    await checkBudget();
  } catch (err) {
    if (err instanceof BudgetExceededError) {
      metrics.budgetSkipped = capped.length;
      warn("[illustrations] budget mensuel dépassé, repli kinetic_text", { count: capped.length });
      return { illustrations, costUsd, metrics };
    }
    throw err;
  }

  await Promise.all(
    capped.map(async ({ scene, index }) => {
      try {
        const prompt = buildIllustrationPrompt(scene.illustrationPrompt!);
        const res = await genImage({
          prompt,
          task: "episode.illustration",
          courseId: opts.courseId,
          chapterId: opts.chapterId,
          episodeId: opts.episodeId,
          aspectRatio: "1:1",
          metadata: { sceneIndex: index },
        });
        costUsd += res.costUsd;

        const ext = extensionForMime(res.mimeType);
        const version = crypto.randomUUID().slice(0, 8);
        const key = courseKeys.episodeIllustration(opts.courseId, opts.episodeId, index, version, ext);
        const uploaded = await upload({ key, body: res.buffer, contentType: res.mimeType });

        illustrations.set(index, {
          id: `illu-s${index + 1}`,
          url: uploaded.url,
          width: res.width,
          height: res.height,
        });
        metrics.generated += 1;
      } catch (err) {
        if (err instanceof BudgetExceededError) {
          metrics.budgetSkipped += 1;
          warn("[illustrations] budget mensuel dépassé pendant la génération, repli kinetic_text", {
            sceneIndex: index,
          });
        } else {
          metrics.failed += 1;
          warn("[illustrations] échec génération/upload, repli kinetic_text", {
            sceneIndex: index,
            error: err instanceof Error ? err.message : String(err),
          });
        }
      }
    }),
  );

  return { illustrations, costUsd, metrics };
}
