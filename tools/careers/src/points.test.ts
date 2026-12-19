import { describe, expect, it } from "vitest";
import type { Race, RaceRow } from "./model.js";
import { countedPoints, pointsByRace } from "./points.js";

const row = (driver: string, points: number, car = "1"): RaceRow => ({
  driver,
  constructor: "c",
  car,
  position: 1,
  classified: true,
  grid: 1,
  points,
  started: true,
});
const race = (rows: RaceRow[], sprint: RaceRow[] = []): Race => ({
  year: 1970,
  round: 1,
  name: "r",
  isIndy: false,
  rows,
  sprint,
  pole: null,
});

describe("pointsByRace", () => {
  it("has one slot per race for every driver", () => {
    const races = [race([row("a", 5)]), race([row("b", 3)]), race([row("a", 2)])];
    const m = pointsByRace(races);
    for (const points of m.values()) {
      expect(points).toHaveLength(races.length);
    }
    expect(m.get("a")).toEqual([5, 0, 2]);
    expect(m.get("b")).toEqual([0, 3, 0]);
  });

  it("sums sprint points and shared-drive rows into their race", () => {
    const races = [race([row("a", 4, "1"), row("a", 2, "2")], [row("a", 1)]), race([row("a", 7)])];
    expect(pointsByRace(races).get("a")).toEqual([7, 7]);
  });

  it("includes a driver who only scored in a sprint", () => {
    expect(pointsByRace([race([], [row("s", 3)])]).get("s")).toEqual([3]);
  });
});

describe("countedPoints", () => {
  const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
  const results = [1, 9, 3, 7, 5, 2];

  it("best -1 counts everything", () => {
    expect(countedPoints(results, { best: -1, split: 0 })).toBe(sum(results));
    expect(countedPoints(results, { best: -1, split: 2 })).toBe(sum(results));
  });

  it("split 0 counts the best n over the season", () => {
    expect(countedPoints(results, { best: 3, split: 0 })).toBe(9 + 7 + 5);
    expect(countedPoints(results, { best: 99, split: 0 })).toBe(sum(results));
  });

  it("split 2 with best -2 drops one result per half, the first half the larger", () => {
    // 5 races: halves of 3 and 2; drop the lowest of each.
    expect(countedPoints([1, 9, 3, 7, 5], { best: -2, split: 2 })).toBe(9 + 3 + 7);
    // 6 races: 3 and 3.
    expect(countedPoints(results, { best: -2, split: 2 })).toBe(9 + 3 + 7 + 5);
  });

  it("split 3 counts the best n of each half, the second half the larger", () => {
    // 5 races: halves of 2 and 3; best 1 of each.
    expect(countedPoints([1, 9, 3, 7, 5], { best: 1, split: 3 })).toBe(9 + 7);
    // best 2 of each: first [1,9] -> 10, second [3,7,5] -> 12.
    expect(countedPoints([1, 9, 3, 7, 5], { best: 2, split: 3 })).toBe(10 + 12);
  });

  it("never counts more than was scored, and drop rules never add points", () => {
    for (const rule of [
      { best: 2, split: 0 },
      { best: -2, split: 2 },
      { best: 2, split: 3 },
    ]) {
      expect(countedPoints(results, rule)).toBeLessThanOrEqual(sum(results));
      expect(countedPoints([], rule)).toBe(0);
    }
  });
});
