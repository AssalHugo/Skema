/**
 * Mélange du feed (phase 4) : `ratio` capsules générées, puis un extrait
 * YouTube (2:1 par défaut, `FEED_GENERATED_PER_YOUTUBE`). L'extrait choisi est
 * de préférence celui d'un concept déjà vu dans le feed, pour qu'il vienne
 * approfondir la capsule générée correspondante. Fonction pure, sans ordre propre :
 * chaque liste arrive déjà triée.
 */
export function mixFeed<T extends { conceptId: string }>(generated: T[], youtube: T[], ratio: number): T[] {
  if (ratio <= 0) return [...generated];
  if (!generated.length) return [...youtube];
  const out: T[] = [];
  const pending = [...youtube];
  const shown = new Set<string>();
  let since = 0;
  for (const g of generated) {
    out.push(g);
    shown.add(g.conceptId);
    since++;
    if (since >= ratio && pending.length) {
      const related = pending.findIndex((y) => shown.has(y.conceptId));
      out.push(pending.splice(related >= 0 ? related : 0, 1)[0]);
      since = 0;
    }
  }
  return [...out, ...pending];
}
