import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { isChirpVoice, wavenetVoiceFor } from "./adapter";
import { sttListCostUsd, ttsListCostUsd, ttsMarginalCostUsd, voiceFamily } from "./pricing";

describe("pricing TTS", () => {
  it("reconnaît la famille de voix", () => {
    assert.equal(voiceFamily("fr-FR-Neural2-F"), "neural2");
    assert.equal(voiceFamily("fr-FR-Wavenet-G"), "wavenet");
    assert.equal(voiceFamily("fr-FR-Standard-A"), "standard");
    assert.equal(voiceFamily("fr-FR-Chirp3-HD-Aoede"), "chirp3-hd");
  });

  it("ne facture que la part au-delà du palier gratuit mensuel", () => {
    assert.equal(ttsMarginalCostUsd("fr-FR-Neural2-F", 5_000, 0), 0);
    assert.equal(ttsMarginalCostUsd("fr-FR-Neural2-F", 5_000, 998_000), (3_000 / 1e6) * 16);
    assert.equal(ttsMarginalCostUsd("fr-FR-Neural2-F", 5_000, 2_000_000), ttsListCostUsd("fr-FR-Neural2-F", 5_000));
  });

  it("compte l'alignement Speech-to-Text à la minute", () => {
    assert.equal(sttListCostUsd(0), 0);
    assert.ok(Math.abs(sttListCostUsd(90) - 0.036) < 1e-12);
  });
});

describe("repli WaveNet", () => {
  it("garde la lettre de la voix principale", () => {
    assert.equal(wavenetVoiceFor("fr-FR-Neural2-G"), "fr-FR-Wavenet-G");
    assert.equal(wavenetVoiceFor("voix-inconnue"), "fr-FR-Wavenet-F");
  });
});

describe("voix Chirp 3 HD", () => {
  it("est reconnue (horodatage par alignement côté worker)", () => {
    assert.equal(isChirpVoice("fr-FR-Chirp3-HD-Laomedeia"), true);
    assert.equal(isChirpVoice("fr-FR-Neural2-F"), false);
    assert.equal(wavenetVoiceFor("fr-FR-Chirp3-HD-Laomedeia"), "fr-FR-Wavenet-F");
  });
});
