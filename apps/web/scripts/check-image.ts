/**
 * Appel minimal à generateImage() pour valider la clé, le modèle image
 * (par défaut GEMINI_MODEL_IMAGE = gemini-nano-banana-3) et la journalisation
 * dans ai_usage (~0,034 $).
 *
 * pnpm --filter web check:image [model]
 */
import { config } from "dotenv";

config({ path: [".env.local", ".env"] });

async function main() {
  const { generateImage } = await import("../src/lib/ai/gemini");
  const { buildIllustrationPrompt } = await import("../src/lib/episodes/illustrations");
  const model = process.argv[2];
  const res = await generateImage({
    task: "check.image",
    model,
    prompt: buildIllustrationPrompt("A glowing atomic nucleus surrounded by subtle orbital rings"),
    aspectRatio: "1:1",
  });
  console.log(
    res.model,
    `${res.width}x${res.height}`,
    res.mimeType,
    `${res.buffer.length} bytes`,
    `${res.costUsd.toFixed(6)} $`,
    res.tokens,
  );
}

main().catch((err) => {
  console.error("✘", err);
  process.exit(1);
});
