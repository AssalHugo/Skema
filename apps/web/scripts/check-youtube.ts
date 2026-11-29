/**
 * Vérifications manuelles du moteur 1 (phase 4).
 *
 *   pnpm --filter web check:youtube channels
 *     Résout chaque entrée de src/lib/youtube/channels.json (1 à 2 unités de quota
 *     chacune, sans écrire en base) et signale celles qui sont introuvables.
 *
 *   pnpm --filter web check:youtube segment [videoId] ["concept"]
 *     Analyse vidéo agentique en réflexion low puis medium (défaut : la vidéo
 *     de S.1 et son concept), pour comparer bornes, latence et coût
 *     (~0,05 à 0,15 $ en tout, journalisé dans ai_usage).
 */
import { config } from "dotenv";

config({ path: [".env.local", ".env"] });

async function channels() {
  const { channelEntries, entryKey } = await import("../src/lib/youtube/parse");
  const { QuotaMeter } = await import("../src/lib/youtube/api");
  const { resolveChannelEntry } = await import("../src/lib/youtube/curator");
  const meter = new QuotaMeter();
  let missing = 0;
  for (const entry of channelEntries()) {
    try {
      const ch = await resolveChannelEntry(entry, meter);
      if (!ch) {
        missing++;
        console.log(`✘ ${entryKey(entry)} : introuvable`);
      } else {
        console.log(`✔ ${entryKey(entry).padEnd(28)} ${entry.language}  ${ch.channelId}  ${ch.title}`);
      }
    } catch (err) {
      missing++;
      console.log(`✘ ${entryKey(entry)} : ${err instanceof Error ? err.message : String(err)}`);
    }
  }
  console.log(`\n${missing} entrée(s) à corriger · ${meter.units} unités de quota`);
}

async function segment(videoId = "Ul9W-CvCRYA", conceptTitle = "Le pompage des protons par les complexes I, III et IV") {
  const { analyzeVideoSegment } = await import("../src/lib/youtube/segment");
  const concept = {
    title: conceptTitle,
    summary: null,
    keywords: [],
    chapterTitle: "Métabolisme énergétique",
    discipline: "biochimie",
  };
  for (const thinking of ["low", "medium"] as const) {
    const res = await analyzeVideoSegment(videoId, concept, { isShort: false, thinking }, { metadata: { check: true } });
    const { found, startSec, endSec, relevanceScore, summaryTitle } = res.data;
    console.log(
      `${thinking.padEnd(6)} found=${found} ${startSec}→${endSec} s (${endSec - startSec} s) pertinence=${relevanceScore} · ` +
        `${(res.latencyMs / 1000).toFixed(1)} s · ${res.costUsd.toFixed(4)} $ · entrée ${res.tokens.inputTokens} · réflexion ${res.tokens.thinkingTokens}\n` +
        `       « ${summaryTitle} » https://www.youtube.com/watch?v=${videoId}&t=${startSec}s`,
    );
  }
}

const [mode, ...args] = process.argv.slice(2);
(mode === "channels" ? channels() : mode === "segment" ? segment(...args) : Promise.reject(new Error("usage : check:youtube channels | segment [videoId] [concept]"))).catch(
  (err) => {
    console.error("✘", err);
    process.exit(1);
  },
);
