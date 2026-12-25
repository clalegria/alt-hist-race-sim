/** The week's best times, on made-up timesheets. */

import type { PreseasonTest } from "@alt-hist/engine";
import { describe, expect, it } from "vitest";
import { weekBests } from "./testing-times.js";

const run = (driverId: string, gap: number | null, laps: number) => ({
  driverId,
  teamId: `team-${driverId}`,
  gap,
  laps,
});
const week = (days: PreseasonTest["days"]): PreseasonTest => ({ days, reports: [] });

describe("weekBests", () => {
  const bests = weekBests(
    week([
      { offWeekBest: 1, runs: [run("a", 0, 50), run("b", 0.5, 40), run("d", null, 0)] },
      { offWeekBest: 0, runs: [run("b", 0, 30), run("c", 3, 20), run("a", 2, 10)] },
      { offWeekBest: null, runs: [run("d", null, 0)] },
    ]),
  );

  it("compares days by how far each day's fastest was off the week's", () => {
    expect(bests.map(({ driverId, gap, day }) => [driverId, gap, day])).toEqual([
      ["b", 0, 2],
      ["a", 1, 1],
      ["c", 3, 2],
      ["d", null, null],
    ]);
  });

  it("lists everyone once, with all the laps he did", () => {
    expect(Object.fromEntries(bests.map(({ driverId, laps }) => [driverId, laps]))).toEqual({
      a: 60,
      b: 70,
      c: 20,
      d: 0,
    });
  });

  it("is empty when nobody ran", () => {
    expect(weekBests(week([]))).toEqual([]);
  });
});
