import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { EpisodeScript, annotatedScript, scriptPrompt } from "@/lib/episodes/script";
import { buildStoryboard } from "@/lib/episodes/storyboard";
import { renderKey } from "@/lib/player/timeline";
import { toSsmlUnits } from "@/lib/tts/ssml";
import {
  MICRO_SCENE_PRESETS,
  atomZoomState,
  exponentialDecayState,
  fluxGradientState,
  isMicroScenePreset,
  normalizeMicroSceneSpec,
  particleEmissionState,
  waveTransitionState,
} from "./presets";

const words = (n: number, prefix = "mot") => Array.from({ length: n }, (_, i) => `${prefix}${i}`).join(" ");

function timingsFor(script: EpisodeScript, msPerWord = 400) {
  return toSsmlUnits(annotatedScript(script.scenes)).map((u, i) => ({
    word: u.word,
    startMs: i * msPerWord,
    endMs: (i + 1) * msPerWord,
  }));
}

describe("micro-scènes paramétriques (Piste 4)", () => {
  it("valide les 5 presets fermés et rejette les presets inconnus", () => {
    for (const preset of MICRO_SCENE_PRESETS) {
      assert.equal(isMicroScenePreset(preset), true);
    }
    assert.equal(isMicroScenePreset("unknown_3d_webgl"), false);
    assert.equal(isMicroScenePreset(null), false);
    assert.equal(normalizeMicroSceneSpec({ preset: "unknown_preset" }), undefined);
  });

  it("normalise les paramètres (annotations SSML, bornes stepCount 2..6, thème)", () => {
    const spec = normalizeMicroSceneSpec({
      preset: "atom_zoom",
      theme: "ocean",
      accentLabel: "Noyau [10⁻¹⁴ m|dix puissance moins quatorze mètres]",
      primaryValue: "[99,9 %|quatre-vingt-dix-neuf virgule neuf pour cent] masse",
      secondaryValue: "[10⁻¹⁴ m|dix moins quatorze]",
      stepCount: 99,
    });
    assert.deepEqual(spec, {
      preset: "atom_zoom",
      theme: "ocean",
      accentLabel: "Noyau 10⁻¹⁴ m",
      primaryValue: "99,9 % masse",
      secondaryValue: "10⁻¹⁴ m",
      stepCount: 6,
    });
  });

  it("calcule des états paramétriques monotones et bornés pour chaque preset", () => {
    const a0 = atomZoomState(0);
    const a1 = atomZoomState(1);
    assert.ok(a1.zoomScale > a0.zoomScale);
    assert.ok(a1.nucleusScale > a0.nucleusScale);
    assert.ok(a1.cloudOpacity < a0.cloudOpacity);
    assert.equal(a1.detailAlpha, 1);

    const w0 = waveTransitionState(0, 3);
    const w1 = waveTransitionState(1, 3);
    assert.equal(w0.electronLevel, 2);
    assert.equal(w0.waveVisible, false);
    assert.equal(w1.electronLevel, 0);
    assert.equal(w1.waveVisible, true);
    assert.equal(w1.waveProgress, 1);

    const p0 = particleEmissionState(0.1);
    const p1 = particleEmissionState(1);
    assert.equal(p0.emitted, false);
    assert.equal(p1.emitted, true);
    assert.equal(p1.particleProgress, 1);
    assert.ok(p1.recoilX < 0);

    const d0 = exponentialDecayState(0, 4, 32);
    const dHalf = exponentialDecayState(0.25, 4, 32); // t = T -> 16 restants
    const dEnd = exponentialDecayState(1, 4, 32); // t = 4T -> 2 restants
    assert.equal(d0.remainingCount, 32);
    assert.equal(dHalf.remainingCount, 16);
    assert.equal(dEnd.remainingCount, 2);

    const f0 = fluxGradientState(0);
    const f1 = fluxGradientState(1);
    assert.ok(f1.leftDensity < f0.leftDensity);
    assert.ok(f1.rightDensity > f0.rightDensity);
  });

  it("valide EpisodeScript avec visualType = micro_scene et rejette les specs manquantes/inconnues", () => {
    const base: EpisodeScript = {
      title: "Structure de l'atome",
      hookTitle: "Un atome est presque vide",
      scenes: [
        {
          narration: `Le noyau concentre la masse. ${words(35, "a")}.`,
          visualType: "micro_scene",
          diagramRef: null,
          camera: null,
          calloutLabel: "Noyau",
          highlightText: null,
          comparison: null,
          microScene: {
            preset: "atom_zoom",
            accentLabel: "Noyau dense",
            primaryValue: "99,9 % masse",
            secondaryValue: "10⁻¹⁴ m",
            stepCount: 3,
          },
        },
        {
          narration: `${words(40, "b")}.`,
          visualType: "kinetic_text",
          diagramRef: null,
          camera: null,
          calloutLabel: null,
          highlightText: "Z protons",
          comparison: null,
        },
        {
          narration: `${words(40, "c")}.`,
          visualType: "kinetic_text",
          diagramRef: null,
          camera: null,
          calloutLabel: null,
          highlightText: "A nucléons",
          comparison: null,
        },
        {
          narration: `${words(40, "d")}.`,
          visualType: "kinetic_text",
          diagramRef: null,
          camera: null,
          calloutLabel: null,
          highlightText: "Neutralité",
          comparison: null,
        },
      ],
      quiz: {
        question: "Où se concentre la masse de l'atome ?",
        choices: ["Dans le noyau", "Dans les électrons", "Dans le vide", "Sur la couche externe"],
        correctIndex: 0,
        explanation: "Les nucléons sont ~1836 fois plus lourds que les électrons.",
      },
    };

    assert.equal(EpisodeScript.safeParse(base).success, true);

    const missingSpec = {
      ...base,
      scenes: [{ ...base.scenes[0], microScene: null }, ...base.scenes.slice(1)],
    };
    assert.equal(EpisodeScript.safeParse(missingSpec).success, false);

    const badPreset = {
      ...base,
      scenes: [
        { ...base.scenes[0], microScene: { preset: "not_a_preset" } },
        ...base.scenes.slice(1),
      ],
    };
    assert.equal(EpisodeScript.safeParse(badPreset).success, false);
  });

  it("buildStoryboard conserve une micro_scene valide et bascule un preset inconnu en kinetic_text", () => {
    const script: EpisodeScript = {
      title: "Décroissance radioactive",
      hookTitle: "Combien reste-t-il après 3T ?",
      scenes: [
        {
          narration: `À chaque demi-vie, la moitié se désintègre. ${words(35, "a")}.`,
          visualType: "micro_scene",
          diagramRef: null,
          camera: null,
          calloutLabel: "Demi-vie T",
          highlightText: null,
          comparison: null,
          microScene: {
            preset: "exponential_decay",
            primaryValue: "N(t) = N₀·2⁻ᵗ/ᵀ",
            secondaryValue: "4 demi-vies",
            stepCount: 4,
          },
        },
        {
          narration: `${words(40, "b")}.`,
          visualType: "micro_scene",
          diagramRef: null,
          camera: null,
          calloutLabel: null,
          highlightText: null,
          comparison: null,
          // Simule une donnée non conforme (preset inconnu)
          microScene: { preset: "unknown_preset" as unknown as "atom_zoom", primaryValue: "Repli propre" },
        },
        {
          narration: `${words(40, "c")}.`,
          visualType: "kinetic_text",
          diagramRef: null,
          camera: null,
          calloutLabel: null,
          highlightText: "Loi exponentielle",
          comparison: null,
        },
        {
          narration: `${words(40, "d")}.`,
          visualType: "kinetic_text",
          diagramRef: null,
          camera: null,
          calloutLabel: null,
          highlightText: "Aléatoire",
          comparison: null,
        },
      ],
      quiz: {
        question: "Quelle fraction reste après 2 demi-vies ?",
        choices: ["1/4", "1/2", "1/8", "0"],
        correctIndex: 0,
        explanation: "On divise par 2 à chaque demi-vie.",
      },
    };

    const sb = buildStoryboard({
      script,
      diagrams: new Map(),
      wordTimings: timingsFor(script),
      durationMs: 65_000,
      audioUrl: "https://cdn.example/a.mp3",
      audioMimeType: "audio/mpeg",
      seed: "decay-test",
    });

    assert.equal(sb.scenes[0].visualType, "micro_scene");
    assert.equal(sb.scenes[0].microScene?.preset, "exponential_decay");
    assert.equal(sb.scenes[0].microScene?.stepCount, 4);

    assert.equal(sb.scenes[1].visualType, "kinetic_text");
    assert.equal(sb.scenes[1].microScene, undefined);
    assert.equal(sb.scenes[1].highlightText, "Repli propre");
  });

  it("le prompt mentionne micro_scene et tous les presets", () => {
    const prompt = scriptPrompt({
      discipline: "physique",
      chapterTitle: "Radioactivité",
      conceptTitle: "Demi-vie",
      summary: "Décroissance exponentielle",
      keywords: ["demi-vie"],
      sourcePages: [1],
      sourceText: [{ page: 1, text: "N(t) = N0 exp(-lambda t)." }],
      diagrams: [],
    });
    assert.match(prompt, /micro_scene/);
    for (const preset of MICRO_SCENE_PRESETS) {
      assert.match(prompt, new RegExp(preset));
    }
  });

  it("renderKey avance entre deux mots pendant une micro_scene pour animer le SVG à ~30 i/s", () => {
    const keyA = renderKey(
      {
        scenes: [
          {
            id: "s1",
            startMs: 0,
            endMs: 4000,
            startWord: 0,
            endWord: 1,
            visualType: "micro_scene",
            microScene: { preset: "atom_zoom" },
          },
        ],
        wordTimings: [{ word: "Atome", startMs: 0, endMs: 4000 }],
      },
      100,
    );
    const keyB = renderKey(
      {
        scenes: [
          {
            id: "s1",
            startMs: 0,
            endMs: 4000,
            startWord: 0,
            endWord: 1,
            visualType: "micro_scene",
            microScene: { preset: "atom_zoom" },
          },
        ],
        wordTimings: [{ word: "Atome", startMs: 0, endMs: 4000 }],
      },
      200,
    );
    assert.notEqual(keyA, keyB);
  });
});
