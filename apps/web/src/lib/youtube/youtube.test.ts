import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { DEMO_YOUTUBE, demoMixedFeed } from "@/app/demo/demo-data";
import { mixFeed } from "@/lib/feed/mix";
import { feedItemDurationMs } from "@/lib/feed/types";
import { isPermanentYoutubeError, segmentFraction, segmentWatchedPct, silentWavDataUri, formatClock } from "@/lib/player/youtube";
import { VideoSegment } from "./segment";
import {
  CACHE_TTL_MS,
  channelEntries,
  checkSegment,
  dailyRefreshKey,
  ilikePatterns,
  isLikelyShort,
  isPlayableEmbed,
  lexicalScore,
  normalizeText,
  parseIsoDuration,
  rankCandidates,
  STRONG_MATCH,
  toCacheRow,
  uploadsPlaylistFor,
  type YoutubeVideoResource,
} from "./parse";

const video = (over: Partial<YoutubeVideoResource> = {}): YoutubeVideoResource => ({
  id: "Ul9W-CvCRYA",
  snippet: {
    channelId: "UC0123456789abcdefghijkl",
    channelTitle: "Cours de biochimie",
    title: "La chaîne respiratoire mitochondriale",
    description: "Complexes I à IV, gradient de protons et ATP synthase.",
    tags: ["biochimie", "phosphorylation oxydative"],
    publishedAt: "2021-03-04T10:00:00Z",
    defaultAudioLanguage: "fr-FR",
    liveBroadcastContent: "none",
  },
  contentDetails: { duration: "PT14M32S" },
  status: { embeddable: true, privacyStatus: "public", uploadStatus: "processed" },
  statistics: { viewCount: "12345" },
  ...over,
});

describe("channels.json", () => {
  it("contient ~20 chaînes valides, FR et EN, sans doublon", () => {
    const entries = channelEntries();
    assert.ok(entries.length >= 18 && entries.length <= 25, `${entries.length} chaînes`);
    assert.ok(entries.some((e) => e.language === "fr") && entries.some((e) => e.language === "en"));
    const keys = entries.map((e) => (e.channelId ?? e.handle ?? e.seedVideoId)!.toLowerCase());
    assert.equal(new Set(keys).size, keys.length);
    // La vidéo validée en S.1 sert de point d'entrée à sa chaîne.
    assert.ok(entries.some((e) => e.seedVideoId === "Ul9W-CvCRYA"));
  });
  it("playlist uploads = UC → UU", () => {
    assert.equal(uploadsPlaylistFor("UC0123456789abcdefghijkl"), "UU0123456789abcdefghijkl");
  });
});

describe("ressources YouTube", () => {
  it("durées ISO 8601", () => {
    assert.equal(parseIsoDuration("PT14M32S"), 872);
    assert.equal(parseIsoDuration("PT1H2M3S"), 3723);
    assert.equal(parseIsoDuration("PT45S"), 45);
    assert.equal(parseIsoDuration("P1DT1S"), 86401);
    assert.equal(parseIsoDuration("P0D"), 0);
    assert.equal(parseIsoDuration("n'importe quoi"), 0);
    assert.equal(parseIsoDuration(undefined), 0);
  });
  it("Shorts : ≤ 60 s, ou ≤ 180 s avec #shorts", () => {
    assert.equal(isLikelyShort(45, {}), true);
    assert.equal(isLikelyShort(150, { title: "ATP en 2 min" }), false);
    assert.equal(isLikelyShort(150, { title: "L'ATP #Shorts" }), true);
    assert.equal(isLikelyShort(150, { tags: ["#short"] }), true);
    assert.equal(isLikelyShort(240, { title: "#shorts" }), false);
    assert.equal(isLikelyShort(0, {}), false);
  });
  it("intégration : publique, intégrable, non bloquée dans la région, pas en direct", () => {
    assert.equal(isPlayableEmbed(video(), "FR"), true);
    assert.equal(isPlayableEmbed(video({ status: { embeddable: false, privacyStatus: "public" } }), "FR"), false);
    assert.equal(isPlayableEmbed(video({ status: { embeddable: true, privacyStatus: "unlisted" } }), "FR"), false);
    assert.equal(isPlayableEmbed(video({ contentDetails: { duration: "PT1M", regionRestriction: { blocked: ["FR"] } } }), "FR"), false);
    assert.equal(isPlayableEmbed(video({ contentDetails: { duration: "PT1M", regionRestriction: { allowed: ["US"] } } }), "FR"), false);
    assert.equal(isPlayableEmbed(video({ snippet: { ...video().snippet, liveBroadcastContent: "live" } }), "FR"), false);
  });
  it("ligne de cache : TTL de 30 jours, langue, Short, tronquée", () => {
    const now = new Date("2026-11-29T12:00:00Z");
    const row = toCacheRow(video({ snippet: { ...video().snippet, description: "x".repeat(5000) } }), {
      region: "FR",
      fallbackLanguage: "en",
      source: "channel",
      now,
    });
    assert.equal(row.durationSec, 872);
    assert.equal(row.language, "fr");
    assert.equal(row.isShort, false);
    assert.equal(row.isEmbeddable, true);
    assert.equal(row.viewCount, 12345);
    assert.equal(row.description!.length, 1000);
    assert.equal(row.expiresAt.getTime() - now.getTime(), CACHE_TTL_MS);
    const noLang = toCacheRow(video({ snippet: { ...video().snippet, defaultAudioLanguage: undefined } }), {
      region: "FR",
      fallbackLanguage: "en",
      source: "search",
      now,
    });
    assert.equal(noLang.language, "en");
  });
});

describe("tri lexical des candidats", () => {
  const terms = ["chaîne respiratoire", "phosphorylation oxydative", "electron transport chain", "respiratory chain"];
  const pool = [
    { videoId: "a", title: "La chaîne respiratoire mitochondriale", description: null, tags: [], language: "fr" },
    { videoId: "b", title: "Electron Transport Chain", description: "Oxidative phosphorylation explained", tags: [], language: "en" },
    { videoId: "c", title: "Le cycle cellulaire", description: "Mitose et méiose", tags: [], language: "fr" },
    { videoId: "d", title: "Biochimie : bilan", description: "On revoit la phosphorylation oxydative", tags: [], language: "fr" },
  ];
  it("insensible aux accents et à la casse", () => {
    assert.equal(normalizeText("Chaîne RESPIRATOIRE, l'ATP !"), "chaine respiratoire l atp");
  });
  it("titre > tags > description, hors-sujet écarté", () => {
    const ranked = rankCandidates(pool, terms, "La chaîne respiratoire", 10);
    assert.deepEqual(ranked.map((r) => r.videoId), ["a", "b", "d"]);
    assert.ok(ranked[0].score >= STRONG_MATCH);
    assert.ok(ranked[1].score >= STRONG_MATCH, "les termes anglais trouvent les vidéos en anglais");
    assert.ok(ranked[2].score < STRONG_MATCH, "une simple mention en description reste un candidat faible");
  });
  it("expression entière seulement (pas de sous-mot)", () => {
    assert.equal(lexicalScore({ title: "Les ATPases", description: null, tags: [], language: "fr" }, ["ATP"], "ATP"), 0);
  });
  it("motifs ILIKE échappés et dédoublonnés", () => {
    assert.deepEqual(ilikePatterns(["ATP", "ATP", "10%_x", "a"]), ["%ATP%", "%10x%"]);
  });
});

describe("segments renvoyés par Gemini", () => {
  const clip = { durationSec: 900, isShort: false };
  it("accepte 25 à 180 s dans la vidéo, resserre au-delà", () => {
    assert.deepEqual(checkSegment({ startSec: 742, endSec: 824 }, clip), { ok: true, startSec: 742, endSec: 824 });
    assert.deepEqual(checkSegment({ startSec: 100, endSec: 400 }, clip), { ok: true, startSec: 100, endSec: 280 });
    assert.deepEqual(checkSegment({ startSec: 880, endSec: 990 }, clip), { ok: false, reason: "extrait trop court (20 s)" });
  });
  it("refuse les bornes incohérentes", () => {
    assert.equal(checkSegment({ startSec: 300, endSec: 200 }, clip).ok, false);
    assert.equal(checkSegment({ startSec: 950, endSec: 990 }, clip).ok, false);
    assert.equal(checkSegment({ startSec: 10, endSec: 20 }, clip).ok, false);
  });
  it("un Short est lu en entier", () => {
    assert.deepEqual(checkSegment({ startSec: 5, endSec: 9 }, { durationSec: 48, isShort: true }), { ok: true, startSec: 0, endSec: 48 });
  });
  it("schéma : found=false sans quiz est valide, quiz à 4 choix exigé sinon", () => {
    assert.ok(VideoSegment.safeParse({ found: false, startSec: 0, endSec: 0, summaryTitle: "", relevanceScore: 0, justification: "", quiz: null }).success);
    const bad = VideoSegment.safeParse({
      found: true, startSec: 1, endSec: 60, summaryTitle: "t", relevanceScore: 0.9, justification: "j",
      quiz: { question: "q", choices: ["a", "b", "c"], correctIndex: 0, explanation: "e" },
    });
    assert.equal(bad.success, false);
  });
  it("clé de rafraîchissement quotidienne (UTC)", () => {
    assert.equal(dailyRefreshKey(new Date("2026-11-29T23:59:00Z")), "youtube-refresh-2026-11-29");
  });
});

describe("feed mélangé 2:1", () => {
  const g = (id: string) => ({ id, conceptId: id });
  const y = (id: string, conceptId: string) => ({ id, conceptId });
  it("un extrait après chaque paire de capsules, de préférence sur un concept déjà vu", () => {
    const out = mixFeed([g("c1"), g("c2"), g("c3"), g("c4")], [y("y4", "c4"), y("y2", "c2")], 2);
    assert.deepEqual(out.map((o) => o.id), ["c1", "c2", "y2", "c3", "c4", "y4"]);
  });
  it("à défaut, le premier extrait en attente ; le reste à la fin", () => {
    const out = mixFeed([g("c1"), g("c2"), g("c3")], [y("y9", "c9"), y("y8", "c8")], 2);
    assert.deepEqual(out.map((o) => o.id), ["c1", "c2", "y9", "c3", "y8"]);
  });
  it("ratio 0 = sans YouTube ; sans capsule générée = extraits seuls", () => {
    assert.deepEqual(mixFeed([g("c1")], [y("y1", "c1")], 0).map((o) => o.id), ["c1"]);
    assert.deepEqual(mixFeed([], [y("y1", "c1")], 2).map((o) => o.id), ["y1"]);
  });
  it("ratio configurable (3:1)", () => {
    const out = mixFeed([g("a"), g("b"), g("c"), g("d")], [y("y", "a"), y("z", "b")], 3);
    assert.deepEqual(out.map((o) => o.id), ["a", "b", "c", "y", "d", "z"]);
  });
  it("démo : l'extrait S.1 arrive en 3e position", () => {
    const items = demoMixedFeed();
    assert.equal(items.length, 8);
    assert.equal(items[2].kind, "youtube");
    assert.equal(feedItemDurationMs(DEMO_YOUTUBE), 82_000);
    assert.equal(DEMO_YOUTUBE.clip.quiz!.choices[DEMO_YOUTUBE.clip.quiz!.correctIndex], "Le complexe II");
  });
});

describe("lecteur YouTube (calculs purs)", () => {
  it("progression du segment bornée", () => {
    assert.equal(segmentFraction(742, 742, 824), 0);
    assert.equal(segmentFraction(783, 742, 824), 0.5);
    assert.equal(segmentFraction(900, 742, 824), 1);
    assert.equal(segmentFraction(10, 742, 824), 0);
    assert.equal(segmentWatchedPct(803.5, 742, 824), 75);
  });
  it("erreurs définitives : 100, 101, 150", () => {
    assert.deepEqual([2, 5, 100, 101, 150, -1].map(isPermanentYoutubeError), [false, false, true, true, true, false]);
  });
  it("horloge et WAV muet", () => {
    assert.equal(formatClock(82), "1:22");
    assert.equal(formatClock(5), "0:05");
    const uri = silentWavDataUri();
    assert.ok(uri.startsWith("data:audio/wav;base64,UklGR"));
    assert.equal(Buffer.from(uri.split(",")[1], "base64").length, 844);
  });
});
