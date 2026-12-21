/**
 * Tarifs Gemini (USD par million de tokens, palier standard), vérifiés le
 * 13/11/2026 (`spikes/common.py`). Un modèle inconnu est compté à 0 et signalé.
 */
interface Price {
  input: number;
  output: number;
  /** Tarif des `thinkingTokens` si différent de `output` (ex. modèles image). */
  thinking?: number;
}

export const PROMO_END_3_8_FLASH = Date.UTC(2027, 0, 1);
/** Tarif Gemini Batch (−50 % sur le tarif standard). */
export const GEMINI_BATCH_DISCOUNT = 0.5;

export function geminiPrice(model: string, at: Date = new Date()): Price | undefined {
  switch (model) {
    // 4 Helium succède à 4 Hydrogen au même tarif (moins de tokens de sortie à tâche égale).
    case "gemini-4-helium":
    case "gemini-helium":
    case "gemini-4-hydrogen":
      return { input: 1.5, output: 7.5 };
    case "gemini-3.8-flash":
      // Promo −50 % jusqu'au 31/12/2026 inclus.
      return at.getTime() < PROMO_END_3_8_FLASH
        ? { input: 0.75, output: 3.75 }
        : { input: 1.5, output: 7.5 };
    case "gemini-3.5-flash-lite":
      return { input: 0.3, output: 2.5 };
    case "gemini-nano-banana-3":
      // ~1 120 tokens image par 1K (30 $/1M) + thinking (7,50 $/1M) ≈ 0,034–0,043 $ / image.
      return { input: 1.5, output: 30, thinking: 7.5 };
    case "gemini-2.5-flash-image":
      // ~1 290 tokens de sortie par image 1K ≈ 0,039 $ / image.
      return { input: 0.3, output: 30 };
    case "gemini-3.1-flash-image":
    case "gemini-3.1-flash-image-preview":
      // ~1 120 tokens de sortie par image 1K ≈ 0,067 $ / image.
      return { input: 0.5, output: 60 };
    default:
      return undefined;
  }
}

export interface TokenCounts {
  /** promptTokenCount + toolUsePromptTokenCount (tokens vidéo du mode agentique). */
  inputTokens: number;
  /** candidatesTokenCount + thoughtsTokenCount (la réflexion est facturée en sortie). */
  outputTokens: number;
  thinkingTokens: number;
  toolUsePromptTokens: number;
}

export function geminiCostUsd(
  model: string,
  t: TokenCounts,
  at?: Date,
  opts?: { batch?: boolean },
): number {
  const p = geminiPrice(model, at);
  if (!p) return 0;
  const thinking = p.thinking !== undefined ? Math.min(t.thinkingTokens, t.outputTokens) : 0;
  const candidateOutput = t.outputTokens - thinking;
  const base =
    (t.inputTokens / 1e6) * p.input +
    (candidateOutput / 1e6) * p.output +
    (thinking / 1e6) * (p.thinking ?? p.output);
  return opts?.batch ? base * GEMINI_BATCH_DISCOUNT : base;
}
