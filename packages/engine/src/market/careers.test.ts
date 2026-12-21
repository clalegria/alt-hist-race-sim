import { describe, expect, it } from "vitest";
import { createRngFromSource } from "../rng/index.js";
import type { Rng } from "../rng/types.js";
import {
  careersRng,
  oddsAt,
  type PeakCandidate,
  rollPeaks,
  rollSeasonEvents,
  type SeasonCandidate,
  stepDownOdds,
} from "./careers.js";
import { type CareerConstants, MARKET_CONSTANTS } from "./constants.js";
import { NO_CAREERS } from "./market.js";

const C: CareerConstants = MARKET_CONSTANTS.careers;

/** A generator that always draws `value`, counting its draws. */
function always(value: number): Rng & { draws: () => number } {
  let draws = 0;
  const rng = createRngFromSource({
    next: () => {
      draws += 1;
      return value;
    },
    getState: () => [],
  });
  return Object.assign(rng, { draws: () => draws });
}

function peakCandidate(driverId: string, over: Partial<PeakCandidate> = {}): PeakCandidate {
  return { driverId, debutSeason: 1980, peakSeason: 1986, peakSeasons: 4, ...over };
}

function seasonCandidate(driverId: string, over: Partial<SeasonCandidate> = {}): SeasonCandidate {
  return { driverId, age: 25, adaptability: 50, newTeam: false, ...over };
}

describe("careersRng", () => {
  it("gives the opening and the year after different dice off one seed", () => {
    expect(careersRng(7, "opening").next()).not.toBe(careersRng(7, "next").next());
    expect(careersRng(7, "next").next()).toBe(careersRng(7, "next").next());
  });
});

describe("oddsAt", () => {
  it("runs straight from its value at 0 to its value at 100, clamped outside", () => {
    const odds = { atZero: 0.2, atHundred: 0.1 };
    expect(oddsAt(odds, 0)).toBeCloseTo(0.2);
    expect(oddsAt(odds, 50)).toBeCloseTo(0.15);
    expect(oddsAt(odds, 100)).toBeCloseTo(0.1);
    expect(oddsAt(odds, 150)).toBeCloseTo(0.1);
    expect(oddsAt(odds, -10)).toBeCloseTo(0.2);
  });
});

describe("rollPeaks", () => {
  it("keeps every roll within the shift and spread, never before the debut or under one season", () => {
    const drivers = Array.from({ length: 200 }, (_, i) =>
      peakCandidate(`d${i}`, { debutSeason: 1984, peakSeason: 1985, peakSeasons: 1 + (i % 3) }),
    );
    const { peaks } = rollPeaks(NO_CAREERS, drivers, careersRng(3, "opening"), C);
    for (const driver of drivers) {
      const peak = peaks[driver.driverId];
      expect(peak).toBeDefined();
      if (peak === undefined) {
        continue;
      }
      expect(peak.peakSeason).toBeGreaterThanOrEqual(driver.debutSeason);
      expect(peak.peakSeason).toBeLessThanOrEqual(driver.peakSeason + C.peakShift);
      expect(peak.peakSeasons).toBeGreaterThanOrEqual(1);
      expect(Math.abs(peak.peakSeasons - driver.peakSeasons)).toBeLessThanOrEqual(C.plateauSpread);
    }
  });

  it("moves peaks both ways across a field", () => {
    const drivers = Array.from({ length: 100 }, (_, i) => peakCandidate(`d${i}`));
    const { peaks } = rollPeaks(NO_CAREERS, drivers, careersRng(5, "opening"), C);
    const shifts = drivers.map((d) => (peaks[d.driverId]?.peakSeason ?? 0) - d.peakSeason);
    expect(Math.min(...shifts)).toBeLessThan(0);
    expect(Math.max(...shifts)).toBeGreaterThan(0);
  });

  it("never re-rolls a driver, and rolls in id order whatever order the list is in", () => {
    const drivers = [peakCandidate("b"), peakCandidate("a"), peakCandidate("c")];
    const once = rollPeaks(NO_CAREERS, drivers, careersRng(9, "opening"), C);
    expect(rollPeaks(once, drivers, careersRng(10, "opening"), C).peaks).toEqual(once.peaks);
    const reversed = rollPeaks(NO_CAREERS, [...drivers].reverse(), careersRng(9, "opening"), C);
    expect(reversed.peaks).toEqual(once.peaks);
  });
});

describe("stepDownOdds", () => {
  it("is nothing before the starting age, then grows with age and falls with adaptability", () => {
    expect(stepDownOdds(C.stepDownFrom - 1, 0, C)).toBe(0);
    expect(stepDownOdds(C.stepDownFrom, 50, C)).toBeGreaterThan(0);
    expect(stepDownOdds(C.stepDownFrom + 4, 50, C)).toBeGreaterThan(
      stepDownOdds(C.stepDownFrom, 50, C),
    );
    expect(stepDownOdds(C.stepDownFrom + 4, 90, C)).toBeLessThan(
      stepDownOdds(C.stepDownFrom + 4, 30, C),
    );
  });

  it("never passes certainty", () => {
    expect(stepDownOdds(C.stepDownFrom + 1000, 0, C)).toBe(1);
  });
});

describe("rollSeasonEvents", () => {
  it("makes five draws a driver, whatever they land on", () => {
    const drivers = [seasonCandidate("a"), seasonCandidate("b", { newTeam: true, age: 40 })];
    for (const value of [0, 0.99]) {
      const rng = always(value);
      rollSeasonEvents(NO_CAREERS, 1990, drivers, rng, C);
      expect(rng.draws()).toBe(5 * drivers.length);
    }
  });

  it("gives every event on a draw under its odds, with severities in their ranges", () => {
    const driver = seasonCandidate("a", {
      age: C.stepDownFrom + 2,
      adaptability: 0,
      newTeam: true,
    });
    const events = rollSeasonEvents(NO_CAREERS, 1990, [driver], always(0), C).events.a;
    expect(events?.offSeasons).toEqual([{ season: 1990, severity: C.offSeasonSeverity.min }]);
    expect(events?.stepDown).toEqual({ season: 1990, severity: C.stepDownSeverity.min });
    expect(events?.settling).toEqual([{ season: 1990, severity: 0 }]);
  });

  it("gives none on a draw over every odds, but a mover still settles in", () => {
    const driver = seasonCandidate("a", {
      age: C.stepDownFrom + 2,
      adaptability: 0,
      newTeam: true,
    });
    const events = rollSeasonEvents(NO_CAREERS, 1990, [driver], always(0.99), C).events.a;
    expect(events?.offSeasons).toEqual([]);
    expect(events?.stepDown).toBeUndefined();
    expect(events?.settling).toHaveLength(1);
    expect(events?.settling[0]?.severity).toBeCloseTo(0.99 * C.settlingMax);
  });

  it("settles a mover in less the more adaptable he is, and a perfect one at once", () => {
    const settle = (adaptability: number) =>
      rollSeasonEvents(
        NO_CAREERS,
        1990,
        [seasonCandidate("a", { adaptability, newTeam: true })],
        always(0.5),
        C,
      ).events.a?.settling[0]?.severity ?? Number.NaN;
    expect(settle(80)).toBeLessThan(settle(40));
    expect(settle(100)).toBe(0);
  });

  it("never settles a driver who stays", () => {
    const events = rollSeasonEvents(NO_CAREERS, 1990, [seasonCandidate("a")], always(0), C);
    expect(events.events.a?.settling).toEqual([]);
  });

  it("keeps a step down once given and adds the seasons' events up", () => {
    const driver = seasonCandidate("a", { age: C.stepDownFrom + 2, adaptability: 0 });
    const first = rollSeasonEvents(NO_CAREERS, 1990, [driver], always(0), C);
    const second = rollSeasonEvents(
      first,
      1991,
      [{ ...driver, age: driver.age + 1 }],
      always(0),
      C,
    );
    expect(second.events.a?.stepDown?.season).toBe(1990);
    expect(second.events.a?.offSeasons.map((off) => off.season)).toEqual([1990, 1991]);
  });

  it("gives off seasons more often to the less adaptable", () => {
    const field = (adaptability: number) =>
      Array.from({ length: 2000 }, (_, i) => seasonCandidate(`d${i}`, { adaptability }));
    const count = (adaptability: number) =>
      Object.values(
        rollSeasonEvents(NO_CAREERS, 1990, field(adaptability), careersRng(11, "next"), C).events,
      ).filter((events) => events.offSeasons.length > 0).length;
    expect(count(20)).toBeGreaterThan(count(90));
  });
});
