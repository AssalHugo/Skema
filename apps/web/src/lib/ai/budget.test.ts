import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { computeTtsQuotaStatus, isBudgetExceeded, monthStartUtc } from "./budget";
import { geminiCostUsd, geminiPrice } from "./pricing";

describe("garde-fou budgétaire (phase 5)", () => {
  it("calcule le début du mois UTC", () => {
    const d = monthStartUtc(new Date("2026-12-15T18:30:00Z"));
    assert.equal(d.toISOString(), "2026-12-01T00:00:00.000Z");
  });

  it("détecte le dépassement du plafond en EUR", () => {
    assert.equal(isBudgetExceeded({ spentUsd: 10, monthlyBudgetEur: 10, usdToEur: 0.95 }), false);
    assert.equal(isBudgetExceeded({ spentUsd: 10.53, monthlyBudgetEur: 10, usdToEur: 0.95 }), true);
    assert.equal(isBudgetExceeded({ spentUsd: 0, monthlyBudgetEur: 0, usdToEur: 0.95 }), true);
  });

  it("applique −50 % en mode Gemini Batch", () => {
    const tokens = { inputTokens: 1_000_000, outputTokens: 1_000_000, thinkingTokens: 0, toolUsePromptTokens: 0 };
    const standard = geminiCostUsd("gemini-4-hydrogen", tokens);
    const batch = geminiCostUsd("gemini-4-hydrogen", tokens, undefined, { batch: true });
    assert.equal(standard, 9);
    assert.equal(batch, 4.5);
  });

  it("facture gemini-4-helium au tarif de gemini-4-hydrogen", () => {
    assert.deepEqual(geminiPrice("gemini-4-helium"), geminiPrice("gemini-4-hydrogen"));
    assert.deepEqual(geminiPrice("gemini-helium"), { input: 1.5, output: 7.5 });
  });

  it("bascule la promo gemini-3.8-flash au 01/01/2027", () => {
    const before = geminiPrice("gemini-3.8-flash", new Date("2026-12-31T23:59:59Z"));
    const after = geminiPrice("gemini-3.8-flash", new Date("2027-01-01T00:00:00Z"));
    assert.deepEqual(before, { input: 0.75, output: 3.75 });
    assert.deepEqual(after, { input: 1.5, output: 7.5 });
  });

  it("calcule le coût par image des modèles Gemini Image", () => {
    const tokens = { inputTokens: 100, outputTokens: 1290, thinkingTokens: 0, toolUsePromptTokens: 0 };
    const flashCost = geminiCostUsd("gemini-2.5-flash-image", tokens);
    // 100 * 0.30 / 1e6 + 1290 * 30 / 1e6 = 0.00003 + 0.0387 = 0.03873
    assert.ok(Math.abs(flashCost - 0.03873) < 1e-6);

    const flash31Cost = geminiCostUsd("gemini-3.1-flash-image", {
      inputTokens: 100,
      outputTokens: 1120,
      thinkingTokens: 0,
      toolUsePromptTokens: 0,
    });
    // 100 * 0.50 / 1e6 + 1120 * 60 / 1e6 = 0.00005 + 0.0672 = 0.06725
    assert.ok(Math.abs(flash31Cost - 0.06725) < 1e-6);

    const nano3Cost = geminiCostUsd("gemini-nano-banana-3", {
      inputTokens: 100,
      outputTokens: 1120,
      thinkingTokens: 0,
      toolUsePromptTokens: 0,
    });
    // 100 * 1.50 / 1e6 + 1120 * 30 / 1e6 = 0.00015 + 0.0336 = 0.03375
    assert.ok(Math.abs(nano3Cost - 0.03375) < 1e-6);

    const nano3ThinkingCost = geminiCostUsd("gemini-nano-banana-3", {
      inputTokens: 68,
      outputTokens: 2298,
      thinkingTokens: 1178,
      toolUsePromptTokens: 0,
    });
    // 68 * 1.50 / 1e6 + 1120 * 30 / 1e6 + 1178 * 7.50 / 1e6 = 0.042537
    assert.ok(Math.abs(nano3ThinkingCost - 0.042537) < 1e-6);
  });
});

describe("suivi du palier gratuit TTS", () => {
  it("alerte à partir de 80 % du palier gratuit Neural2 (1 M car.)", () => {
    const ok = computeTtsQuotaStatus({ voice: "fr-FR-Neural2-F", usedChars: 799_999, warnRatio: 0.8 });
    assert.equal(ok.family, "neural2");
    assert.equal(ok.warning, false);
    assert.equal(ok.exhausted, false);

    const warn = computeTtsQuotaStatus({ voice: "fr-FR-Neural2-F", usedChars: 800_000, warnRatio: 0.8 });
    assert.equal(warn.warning, true);
    assert.equal(warn.exhausted, false);
    assert.equal(warn.remainingFreeChars, 200_000);

    const full = computeTtsQuotaStatus({ voice: "fr-FR-Neural2-G", usedChars: 1_050_000, warnRatio: 0.8 });
    assert.equal(full.warning, true);
    assert.equal(full.exhausted, true);
    assert.equal(full.remainingFreeChars, 0);
  });

  it("suit séparément le palier WaveNet (4 M car.)", () => {
    const s = computeTtsQuotaStatus({ voice: "fr-FR-Wavenet-F", usedChars: 3_200_000, warnRatio: 0.8 });
    assert.equal(s.family, "wavenet");
    assert.equal(s.freeCharsPerMonth, 4_000_000);
    assert.equal(s.warning, true);
    assert.equal(s.exhausted, false);
  });
});
