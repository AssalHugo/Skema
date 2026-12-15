/**
 * Répétition espacée (SM-2 simplifié, phase 5) :
 *   - bonne réponse au quiz : répétitions 1 → 1 j, 2 → 6 j, n → intervalle × facteur d'aisance ;
 *   - mauvaise réponse : retour à 0 répétition, révision rapprochée à 6 h (0,25 j)
 *     et baisse du facteur d'aisance (plancher 1,3) ;
 *   - capsule terminée sans réponse au quiz : première révision planifiée à 1 j
 *     si aucune échéance n'existe encore.
 */

export interface Sm2State {
  reviewCount: number;
  intervalDays: number;
  easeFactor: number;
  nextReviewAt: Date | null;
}

export const INITIAL_SM2_STATE: Sm2State = {
  reviewCount: 0,
  intervalDays: 0,
  easeFactor: 2.5,
  nextReviewAt: null,
};

const DAY_MS = 86_400_000;
const MIN_EASE_FACTOR = 1.3;
const FAILED_INTERVAL_DAYS = 0.25; // 6 heures : revient dans la journée sans boucler dans la même session

export function nextSm2State(
  prev: Sm2State,
  outcome: { quizCorrect?: boolean; watchedPct?: number },
  now: Date = new Date(),
): Sm2State {
  if (outcome.quizCorrect === true) {
    const reviewCount = prev.reviewCount + 1;
    const intervalDays =
      reviewCount === 1
        ? 1
        : reviewCount === 2
          ? 6
          : Math.max(1, Math.round(prev.intervalDays * prev.easeFactor));
    // Qualité q = 4 (« correct avec réflexion ») → facteur d'aisance stable à 2,5,
    // ou remonte doucement s'il avait baissé (clampé à [1,3 ; 2,5]).
    const easeFactor = Math.max(MIN_EASE_FACTOR, Math.min(2.5, prev.easeFactor + 0.05));
    return {
      reviewCount,
      intervalDays,
      easeFactor: Math.round(easeFactor * 100) / 100,
      nextReviewAt: new Date(now.getTime() + intervalDays * DAY_MS),
    };
  }

  if (outcome.quizCorrect === false) {
    const easeFactor = Math.max(MIN_EASE_FACTOR, prev.easeFactor - 0.2);
    return {
      reviewCount: 0,
      intervalDays: FAILED_INTERVAL_DAYS,
      easeFactor: Math.round(easeFactor * 100) / 100,
      nextReviewAt: new Date(now.getTime() + FAILED_INTERVAL_DAYS * DAY_MS),
    };
  }

  // Progression seule (sans réponse au quiz) : on planifie à +1 j la première fois qu'on termine,
  // sans incrémenter `reviewCount` pour que le premier quiz reste sur l'intervalle initial (1 j).
  if (prev.nextReviewAt === null && (outcome.watchedPct ?? 0) >= 90) {
    return {
      reviewCount: prev.reviewCount,
      intervalDays: Math.max(1, prev.intervalDays),
      easeFactor: prev.easeFactor,
      nextReviewAt: new Date(now.getTime() + DAY_MS),
    };
  }

  return prev;
}
