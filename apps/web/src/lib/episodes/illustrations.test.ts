import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { BudgetExceededError } from "@/lib/ai/budget";
import { cameraPlans, diagramKey } from "@/lib/player/timeline";
import { toSsmlUnits } from "@/lib/tts/ssml";
import { buildIllustrationPrompt, prepareSceneIllustrations } from "./illustrations";
import { EpisodeScript, annotatedScript } from "./script";
import { buildStoryboard } from "./storyboard";

const words = (n: number, prefix = "mot") => Array.from({ length: n }, (_, i) => `${prefix}${i}`).join(" ");

function scriptWithIllustrations(): EpisodeScript {
  return {
    title: "Le noyau atomique",
    hookTitle: "99,9 % de la masse dans un point minuscule",
    scenes: [
      {
        narration: `Imagine un stade entier, et une bille au centre. ${words(35, "a")}.`,
        visualType: "illustration",
        diagramRef: null,
        illustrationPrompt: "A vast dark stadium with a tiny glowing golden marble at the center",
        camera: { fromScale: 1, toScale: 1.3, focusX: 50, focusY: 50 },
        calloutLabel: "Échelle du noyau",
        highlightText: "99,9 % de la masse",
        comparison: null,
      },
      {
        narration: `${words(40, "b")}.`,
        visualType: "illustration",
        diagramRef: null,
        illustrationPrompt: "Protons and neutrons clustered tightly in a glowing atomic nucleus",
        camera: { fromScale: 1.05, toScale: 1.25, focusX: 48, focusY: 52 },
        calloutLabel: null,
        highlightText: "Nucléons",
        comparison: null,
      },
      {
        narration: `${words(40, "c")}.`,
        visualType: "illustration",
        diagramRef: null,
        illustrationPrompt: "Electrons orbiting around a central core in concentric waves",
        camera: null,
        calloutLabel: null,
        highlightText: "Nuage électronique",
        comparison: null,
      },
      {
        narration: `${words(40, "d")}. Retiens l'ordre de grandeur.`,
        visualType: "kinetic_text",
        diagramRef: null,
        camera: null,
        calloutLabel: null,
        highlightText: "10⁻¹⁵ m",
        comparison: null,
      },
    ],
    quiz: {
      question: "Où se concentre la masse de l'atome ?",
      choices: ["Dans le noyau", "Dans les électrons", "Dans le vide", "Uniformément"],
      correctIndex: 0,
      explanation: "Protons et neutrons portent 99,9 % de la masse.",
    },
  };
}

function timings(script: EpisodeScript, msPerWord = 400) {
  return toSsmlUnits(annotatedScript(script.scenes)).map((u, i) => ({
    word: u.word,
    startMs: i * msPerWord,
    endMs: (i + 1) * msPerWord,
  }));
}

describe("illustrations IA (Piste 3)", () => {
  it("valide le schéma EpisodeScript avec visualType = illustration", () => {
    const parsed = EpisodeScript.safeParse(scriptWithIllustrations());
    assert.ok(parsed.success);
  });

  it("impose un style sombre et strictement sans texte dans le prompt", () => {
    const p = buildIllustrationPrompt("An atomic nucleus");
    assert.match(p, /#0f172a/);
    assert.match(p, /STRICTLY NO TEXT/i);
    assert.match(p, /An atomic nucleus/);
  });

  it("génère, upload sur R2 et respecte le plafond par épisode", async () => {
    const script = scriptWithIllustrations();
    let calls = 0;
    const res = await prepareSceneIllustrations(script, {
      courseId: "c1",
      chapterId: "ch1",
      episodeId: "ep1",
      enabled: true,
      maxIllustrations: 2,
      deps: {
        assertBudget: async () => ({}),
        generateImage: async () => {
          calls += 1;
          return {
            buffer: Buffer.from("fake-png"),
            mimeType: "image/png",
            width: 1024,
            height: 1024,
            model: "gemini-2.5-flash-image",
            costUsd: 0.039,
            tokens: { inputTokens: 40, outputTokens: 1290, thinkingTokens: 0, toolUsePromptTokens: 0 },
          };
        },
        upload: async ({ key }) => ({ key, url: `https://assets.example.com/${key}` }),
        onWarn: () => {},
      },
    });

    assert.equal(calls, 2);
    assert.equal(res.metrics.requested, 3);
    assert.equal(res.metrics.generated, 2);
    assert.equal(res.metrics.capSkipped, 1);
    assert.equal(res.metrics.disabledSkipped, 0);
    assert.equal(res.metrics.failed, 0);
    assert.equal(res.metrics.budgetSkipped, 0);
    assert.ok(Math.abs(res.costUsd - 0.078) < 1e-6);
    assert.ok(res.illustrations.has(0));
    assert.ok(res.illustrations.has(1));
    assert.ok(!res.illustrations.has(2));
  });

  it("n'appelle pas l'API quand AI_ILLUSTRATIONS_ENABLED est désactivé", async () => {
    let called = false;
    const res = await prepareSceneIllustrations(scriptWithIllustrations(), {
      courseId: "c1",
      episodeId: "ep1",
      enabled: false,
      maxIllustrations: 2,
      deps: {
        generateImage: async () => {
          called = true;
          throw new Error("should not be called");
        },
      },
    });
    assert.equal(called, false);
    assert.equal(res.illustrations.size, 0);
    assert.equal(res.metrics.disabledSkipped, 3);
  });

  it("bascule gracieusement en repli si le budget est dépassé ou si l'API échoue", async () => {
    const script = scriptWithIllustrations();
    const budgetRes = await prepareSceneIllustrations(script, {
      courseId: "c1",
      episodeId: "ep1",
      enabled: true,
      maxIllustrations: 2,
      deps: {
        assertBudget: async () => {
          throw new BudgetExceededError(10.5, 10);
        },
        onWarn: () => {},
      },
    });
    assert.equal(budgetRes.illustrations.size, 0);
    assert.equal(budgetRes.metrics.budgetSkipped, 2);

    let attempt = 0;
    const failRes = await prepareSceneIllustrations(script, {
      courseId: "c1",
      episodeId: "ep1",
      enabled: true,
      maxIllustrations: 2,
      deps: {
        assertBudget: async () => ({}),
        generateImage: async () => {
          attempt += 1;
          if (attempt === 1) throw new Error("API timeout");
          return {
            buffer: Buffer.from("ok"),
            mimeType: "image/png",
            width: 1024,
            height: 1024,
            model: "gemini-2.5-flash-image",
            costUsd: 0.039,
            tokens: { inputTokens: 40, outputTokens: 1290, thinkingTokens: 0, toolUsePromptTokens: 0 },
          };
        },
        upload: async ({ key }) => ({ key, url: `https://assets.example.com/${key}` }),
        onWarn: () => {},
      },
    });
    assert.equal(failRes.metrics.failed, 1);
    assert.equal(failRes.metrics.generated, 1);
    assert.ok(!failRes.illustrations.has(0));
    assert.ok(failRes.illustrations.has(1));
  });

  it("assemble le storyboard avec caméra et repli vers kinetic_text si l'illustration est absente", () => {
    const script = scriptWithIllustrations();
    const wt = timings(script);
    const illustrations = new Map([
      [0, { id: "illu-s1", url: "https://assets.example.com/illu-s1.png", width: 1024, height: 1024 }],
    ]);
    const sb = buildStoryboard({
      script,
      diagrams: new Map(),
      illustrations,
      wordTimings: wt,
      durationMs: wt.length * 400,
      audioUrl: "https://assets.example.com/a.mp3",
      audioMimeType: "audio/mpeg",
      seed: "ep1",
    });

    assert.equal(sb.scenes[0].visualType, "illustration");
    assert.equal(sb.scenes[0].diagramUrl, "https://assets.example.com/illu-s1.png");
    assert.equal(sb.scenes[0].diagramWidth, 1024);
    assert.deepEqual(sb.scenes[0].cameraMotion, { fromScale: 1, toScale: 1.3, focusX: 50, focusY: 50 });

    // Scène 2 sans illustration générée → repli gracieux vers kinetic_text
    assert.equal(sb.scenes[1].visualType, "kinetic_text");
    assert.equal(sb.scenes[1].highlightText, "Nucléons");
    assert.equal(sb.scenes[1].diagramUrl, undefined);

    // Le moteur caméra du player reconnaît l'illustration au même titre qu'un diagram
    assert.equal(diagramKey(sb.scenes[0]), "https://assets.example.com/illu-s1.png");
    const plans = cameraPlans(sb.scenes);
    assert.ok(plans[0] !== null);
    assert.equal(plans[1], null);
  });
});
