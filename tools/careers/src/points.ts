/**
 * A driver's official championship points for a season, from their race
 * results under that season's dropped-score rule.
 *
 * Computed rather than read off the stored standings, which have slips (the
 * dump gives Lauda 70 in 1977, where his results and the record say 72); the
 * generator prints every year the two disagree, and `overrides.ts` lists the
 * few where the standings are the record.
 *
 * The rule is the dump's championship system: `best` results counted (-1 for
 * all), over the whole season or over each half (`split`). 1967-78 (`split`
 * 2, `best` -2) count all but one result of each half, the first half being
 * the larger; 1979-80 (`split` 3) count `best` of each half, the second half
 * the larger.
 */

import type { Race } from "./model.js";

export interface DropRule {
  readonly best: number;
  readonly split: number;
}

/** Each driver's points per race, races in order: a shared drive or a sprint adds to its race. */
export function pointsByRace(races: readonly Race[]): Map<string, number[]> {
  const byDriver = new Map<string, number[]>();
  races.forEach((race, index) => {
    for (const row of [...race.rows, ...race.sprint]) {
      const points = byDriver.get(row.driver) ?? new Array<number>(races.length).fill(0);
      points[index] = (points[index] ?? 0) + row.points;
      byDriver.set(row.driver, points);
    }
  });
  return byDriver;
}

const bestOf = (points: readonly number[], count: number) =>
  [...points]
    .sort((a, b) => b - a)
    .slice(0, Math.max(0, count))
    .reduce((sum, value) => sum + value, 0);

/** One driver's counted total from their points per race. */
export function countedPoints(perRace: readonly number[], rule: DropRule): number {
  if (rule.best === -1) {
    return perRace.reduce((sum, value) => sum + value, 0);
  }
  if (rule.split === 0) {
    return bestOf(perRace, rule.best);
  }
  const half = rule.split === 2 ? Math.ceil(perRace.length / 2) : Math.floor(perRace.length / 2);
  const first = perRace.slice(0, half);
  const second = perRace.slice(half);
  return rule.best === -2
    ? bestOf(first, first.length - 1) + bestOf(second, second.length - 1)
    : bestOf(first, rule.best) + bestOf(second, rule.best);
}
