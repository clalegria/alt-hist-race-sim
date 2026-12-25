/** Pre-season testing's combined times, read off its days. */

import type { PreseasonTest } from "@alt-hist/engine";

/** A driver's best time of the week. */
export interface WeekBest {
  readonly driverId: string;
  readonly teamId: string;
  /** Seconds behind the week's fastest; null when he set no time on any day. */
  readonly gap: number | null;
  /** The day he set it on, counted from 1; null without a time. */
  readonly day: number | null;
  /** Every lap he did, over all the days. */
  readonly laps: number;
}

/** Everyone who ran, each once: fastest first, then those without a time by id, as a day's sheet is. */
export function weekBests({ days }: PreseasonTest): readonly WeekBest[] {
  const bests = new Map<string, WeekBest>();
  days.forEach(({ offWeekBest, runs }, index) => {
    for (const { driverId, teamId, gap, laps } of runs) {
      const before = bests.get(driverId) ?? { driverId, teamId, gap: null, day: null, laps: 0 };
      const total = { ...before, laps: before.laps + laps };
      const off = gap === null || offWeekBest === null ? null : offWeekBest + gap;
      const better = off !== null && (before.gap === null || off < before.gap);
      bests.set(driverId, better ? { ...total, gap: off, day: index + 1 } : total);
    }
  });
  return [...bests.values()].sort(
    (a, b) =>
      (a.gap ?? Number.MAX_VALUE) - (b.gap ?? Number.MAX_VALUE) ||
      (a.driverId < b.driverId ? -1 : 1),
  );
}
