/**
 * Lecture validée des variables d'environnement côté serveur.
 * Chaque groupe est validé à la première utilisation, pour qu'une variable
 * manquante (ex. R2) n'empêche pas les autres modules de fonctionner.
 */
import "server-only";
import { z } from "zod";

function lazy<T extends z.ZodType>(schema: T) {
  let cached: z.infer<T> | undefined;
  return (): z.infer<T> => {
    if (cached === undefined) {
      const parsed = schema.safeParse(process.env);
      if (!parsed.success) {
        const names = parsed.error.issues.map((i) => i.path.join(".")).join(", ");
        throw new Error(`Variables d'environnement manquantes ou invalides : ${names}`);
      }
      cached = parsed.data;
    }
    return cached as z.infer<T>;
  };
}

const emptyToUndefined = <T extends z.ZodType>(schema: T) =>
  z.preprocess((v) => (v === "" ? undefined : v), schema);

export const dbEnv = lazy(z.object({ DATABASE_URL: z.url() }));

export const r2Env = lazy(
  z.object({
    R2_ACCOUNT_ID: z.string().min(1),
    R2_ACCESS_KEY_ID: z.string().min(1),
    R2_SECRET_ACCESS_KEY: z.string().min(1),
    R2_BUCKET: z.string().min(1),
    R2_PUBLIC_BASE_URL: z.url(),
    // Facultatif : par défaut https://<R2_ACCOUNT_ID>.r2.cloudflarestorage.com
    R2_ENDPOINT: emptyToUndefined(z.url().optional()),
  }),
);

export const geminiEnv = lazy(
  z.object({
    GEMINI_API_KEY: z.string().min(1),
    GEMINI_MODEL_QUALITY: emptyToUndefined(z.string().min(1).default("gemini-4-hydrogen")),
    GEMINI_MODEL_BULK: emptyToUndefined(z.string().min(1).default("gemini-3.8-flash")),
    GEMINI_MODEL_LITE: emptyToUndefined(z.string().min(1).default("gemini-3.5-flash-lite")),
    GEMINI_MODEL_IMAGE: emptyToUndefined(z.string().min(1).default("gemini-nano-banana-3")),
  }),
);

export const illustrationEnv = lazy(
  z.object({
    AI_ILLUSTRATIONS_ENABLED: emptyToUndefined(
      z.enum(["true", "false"]).default("false").transform((v) => v === "true"),
    ),
    AI_ILLUSTRATIONS_MAX_PER_EPISODE: emptyToUndefined(z.coerce.number().int().min(0).max(5).default(2)),
  }),
);

export const authEnv = lazy(
  z.object({
    BETTER_AUTH_SECRET: z.string().min(32),
    BETTER_AUTH_URL: emptyToUndefined(z.url().optional()),
    GOOGLE_OAUTH_CLIENT_ID: emptyToUndefined(z.string().min(1).optional()),
    GOOGLE_OAUTH_CLIENT_SECRET: emptyToUndefined(z.string().min(1).optional()),
    // E-mails (séparés par des virgules) autorisés à s'inscrire et se connecter.
    ALLOWED_EMAILS: emptyToUndefined(z.string().default("mahelpav@gmail.com,hugo.assal1@gmail.com")),
  }),
);

export const workerEnv = lazy(
  z.object({
    GCP_WORKER_URL: z.url(),
    GCP_WORKER_SECRET: z.string().min(32),
  }),
);

export const ingestEnv = lazy(
  z.object({
    // gemini (défaut, validé en S.2) | mistral (repli si les seuils de S.2 échouent)
    PDF_EXTRACTOR: emptyToUndefined(z.enum(["gemini", "mistral"]).default("gemini")),
    MISTRAL_API_KEY: emptyToUndefined(z.string().min(1).optional()),
    // off (défaut, temps réel) | ingest (Gemini Batch −50 % pour les ingestions non urgentes)
    GEMINI_BATCH_MODE: emptyToUndefined(z.enum(["off", "ingest"]).default("off")),
  }),
);

export const DEFAULT_TTS_VOICE = "fr-FR-Chirp3-HD-Laomedeia";
export const DEFAULT_NEURAL2_VOICE = "fr-FR-Neural2-F";

export const ttsEnv = lazy(
  z.object({
    // Voix par défaut : Chirp 3 HD (expressive, horodatage phrase par phrase côté worker).
    // Une voix Neural2 (fr-FR-Neural2-F, validée en S.3) reste possible : horodatage par <mark>.
    TTS_VOICE: emptyToUndefined(z.string().regex(/^[a-z]{2,3}-[A-Z]{2}-[\w-]+$/).default(DEFAULT_TTS_VOICE)),
    // Débit de parole (1 = naturel). Chirp 3 HD et Neural2 l'acceptent tous deux.
    TTS_SPEAKING_RATE: emptyToUndefined(z.coerce.number().min(0.75).max(1.5).default(1)),
    // Neural2 seulement : une mark par mot affiché (l'interpolation (4) a échoué en S.3).
    TTS_MARK_EVERY: emptyToUndefined(z.coerce.number().int().min(1).max(10).default(1)),
    // Repli utilisé seulement si la synthèse principale échoue ou rate ses seuils.
    // neural2 : ignoré si la voix principale est déjà une Neural2.
    TTS_FALLBACK: emptyToUndefined(z.enum(["none", "neural2", "wavenet", "scribe"]).default("neural2")),
    // Facultatif : voix du repli (défaut : fr-FR-Neural2-F, ou WaveNet de même lettre).
    TTS_FALLBACK_VOICE: emptyToUndefined(z.string().regex(/^[a-z]{2,3}-[A-Z]{2}-[\w-]+$/).optional()),
    TTS_MP3_KBPS: emptyToUndefined(z.coerce.number().int().min(32).max(128).default(64)),
    ELEVENLABS_API_KEY: emptyToUndefined(z.string().min(1).optional()),
  }),
);

export const youtubeEnv = lazy(
  z.object({
    YOUTUBE_API_KEY: z.string().min(1),
    // Garde-fou maison sous le quota du projet (10 000 unités/jour, search.list = 100 unités).
    YOUTUBE_SEARCH_DAILY_MAX: emptyToUndefined(z.coerce.number().int().min(0).max(100).default(20)),
    // Région des contrôles d'intégration et de search.list.
    YOUTUBE_REGION: emptyToUndefined(z.string().regex(/^[A-Z]{2}$/).default("FR")),
    // Réflexion de l'analyse vidéo agentique : medium validé en S.1, low à tester (coût de sortie).
    YOUTUBE_THINKING_LEVEL: emptyToUndefined(z.enum(["low", "medium", "high"]).default("medium")),
    // Vidéos analysées au plus par concept (0,04 à 0,07 $ chacune).
    YOUTUBE_MAX_ANALYSES: emptyToUndefined(z.coerce.number().int().min(1).max(4).default(2)),
    // Pages de 50 vidéos lues par chaîne à chaque rafraîchissement.
    YOUTUBE_CHANNEL_PAGES: emptyToUndefined(z.coerce.number().int().min(1).max(20).default(4)),
  }),
);

export const feedEnv = lazy(
  z.object({
    // Capsules générées par extrait YouTube dans le feed (2 = ratio 2:1, 0 = pas de YouTube).
    FEED_GENERATED_PER_YOUTUBE: emptyToUndefined(z.coerce.number().int().min(0).max(10).default(2)),
  }),
);

export const budgetEnv = lazy(
  z.object({
    // Garde-fou applicatif (phase 5) : les tâches IA/TTS sont suspendues au-delà.
    MONTHLY_BUDGET_EUR: emptyToUndefined(z.coerce.number().min(0).default(10)),
    // Taux de conversion USD → EUR pour comparer ai_usage.cost_usd au plafond en euros.
    USD_TO_EUR: emptyToUndefined(z.coerce.number().positive().default(0.95)),
    // Seuil d'alerte sur le palier gratuit TTS mensuel (défaut : 80 %).
    TTS_FREE_TIER_WARN_RATIO: emptyToUndefined(z.coerce.number().min(0).max(1).default(0.8)),
  }),
);

export const devEnv = lazy(
  z.object({
    // E-mails (séparés par des virgules) qui voient les « Détails techniques » et la vue admin en production.
    SKEMA_DEV_EMAILS: emptyToUndefined(z.string().default("hugo.assal1@gmail.com")),
  }),
);
