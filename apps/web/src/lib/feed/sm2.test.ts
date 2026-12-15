import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { INITIAL_SM2_STATE, nextSm2State } from "./sm2";

describe("répétition espacée SM-2 (phase 5)", () => {
  const t0 = new Date("2026-12-15T10:00:00Z");

  it("enchaîne 1 j → 6 j → intervalle × facteur d'aisance sur bonnes réponses", () => {
    const s1 = nextSm2State(INITIAL_SM2_STATE, { quizCorrect: true }, t0);
    assert.equal(s1.reviewCount, 1);
    assert.equal(s1.intervalDays, 1);
    assert.equal(s1.nextReviewAt?.toISOString(), "2026-12-16T10:00:00.000Z");

    const s2 = nextSm2State(s1, { quizCorrect: true }, t0);
    assert.equal(s2.reviewCount, 2);
    assert.equal(s2.intervalDays, 6);
    assert.equal(s2.nextReviewAt?.toISOString(), "2026-12-21T10:00:00.000Z");

    const s3 = nextSm2State(s2, { quizCorrect: true }, t0);
    assert.equal(s3.reviewCount, 3);
    assert.equal(s3.intervalDays, 15);
    assert.equal(s3.nextReviewAt?.toISOString(), "2026-12-30T10:00:00.000Z");
  });

  it("réinitialise les répétitions et rapproche la révision en cas d'échec", () => {
    const prev = { reviewCount: 3, intervalDays: 15, easeFactor: 2.5, nextReviewAt: t0 };
    const failed = nextSm2State(prev, { quizCorrect: false }, t0);
    assert.equal(failed.reviewCount, 0);
    assert.equal(failed.intervalDays, 0.25);
    assert.equal(failed.easeFactor, 2.3);
    assert.equal(failed.nextReviewAt?.toISOString(), "2026-12-15T16:00:00.000Z");
  });

  it("planche le facteur d'aisance à 1,3", () => {
    let s = { ...INITIAL_SM2_STATE, easeFactor: 1.4 };
    s = nextSm2State(s, { quizCorrect: false }, t0);
    assert.equal(s.easeFactor, 1.3);
    s = nextSm2State(s, { quizCorrect: false }, t0);
    assert.equal(s.easeFactor, 1.3);
  });

  it("planifie +1 j quand une capsule est terminée sans quiz, sans écraser une échéance existante ni fausser le 1er quiz", () => {
    const first = nextSm2State(INITIAL_SM2_STATE, { watchedPct: 95 }, t0);
    assert.equal(first.reviewCount, 0);
    assert.equal(first.intervalDays, 1);
    assert.equal(first.nextReviewAt?.toISOString(), "2026-12-16T10:00:00.000Z");

    const later = new Date("2026-12-16T08:00:00Z");
    const unchanged = nextSm2State(first, { watchedPct: 100 }, later);
    assert.deepEqual(unchanged, first);

    const afterFirstQuiz = nextSm2State(first, { quizCorrect: true }, t0);
    assert.equal(afterFirstQuiz.reviewCount, 1);
    assert.equal(afterFirstQuiz.intervalDays, 1);
  });
});
