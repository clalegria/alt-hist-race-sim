import { describe, expect, it } from "vitest";
import { withBreakdowns } from "../race/breakdowns.js";
import { RACE_CONSTANTS, type RaceConstants } from "../race/constants.js";
import type { RaceEntrant } from "../race/types.js";
import { PRESEASON_CONSTANTS, type PreseasonConstants } from "./constants.js";
import { preseasonRng, preseasonTest } from "./preseasonTest.js";
import type { PreseasonInputs, PreseasonTest, TestRun } from "./types.js";

/** Synthetic ratings: no test here reads an authored number. */
function entrant(teamId: string, car: number, reliability = 60, pace = 60): RaceEntrant {
  return {
    driverId: `${teamId}-${car}`,
    teamId,
    driver: {
      racing: pace,
      qualifying: pace,
      consistency: 60,
      adaptability: 50,
      composure: 60,
      wetWeather: 60,
    },
    chassis: { racing: pace, qualifying: pace, consistency: 60, reliability },
  };
}

/** Teams of one car up to more than there are days, so a rotation can't cover them all. */
const FIELD = Array.from({ length: PRESEASON_CONSTANTS.days + 2 }, (_, team) =>
  Array.from({ length: 1 + team }, (_, car) => entrant(`team-${team}`, car)),
).flat();

function inputsFor(field: readonly RaceEntrant[]): PreseasonInputs {
  return { field, rounds: 10, prestige: {}, newSignings: [], dips: {} };
}

/** The test of `field` for each of a run of seeds. */
function tests(
  field: readonly RaceEntrant[] = FIELD,
  race: RaceConstants = RACE_CONSTANTS,
  constants: PreseasonConstants = PRESEASON_CONSTANTS,
  count = 60,
): PreseasonTest[] {
  return Array.from({ length: count }, (_, seed) =>
    preseasonTest(inputsFor(field), preseasonRng(seed), race, constants),
  );
}

const runsOf = (all: readonly PreseasonTest[]): TestRun[] =>
  all.flatMap((test) => test.days.flatMap((day) => day.runs));

const averageLaps = (runs: readonly TestRun[]) =>
  runs.reduce((sum, run) => sum + run.laps, 0) / runs.length;

describe("preseasonTest", () => {
  it("is the same test from the same seed", () => {
    const run = () => preseasonTest(inputsFor(FIELD), preseasonRng(7));
    expect(run()).toEqual(run());
    expect(JSON.parse(JSON.stringify(run()))).toEqual(run());
  });

  it("runs a car of every team daily, and every driver at least once", () => {
    const teams = new Set(FIELD.map((car) => car.teamId));
    for (const { days } of tests()) {
      expect(days).toHaveLength(PRESEASON_CONSTANTS.days);
      for (const { runs } of days) {
        expect(new Set(runs.map((run) => run.teamId))).toEqual(teams);
        expect(new Set(runs.map((run) => run.driverId)).size).toBe(runs.length);
      }
      const seen = new Set(days.flatMap((day) => day.runs.map((run) => run.driverId)));
      expect(seen).toEqual(new Set(FIELD.map((car) => car.driverId)));
    }
  });

  it("sometimes runs all a team's cars and sometimes just one", () => {
    const pairs = FIELD.filter((car) => car.teamId === "team-1");
    const counts = tests().map(
      ({ days }) => days[0]?.runs.filter((run) => run.teamId === "team-1").length,
    );
    expect(new Set(counts)).toEqual(new Set([1, pairs.length]));
  });

  it("orders each day by time, those without one last", () => {
    for (const { days } of tests()) {
      for (const { offWeekBest, runs } of days) {
        const gaps = runs.map((run) => run.gap ?? Number.POSITIVE_INFINITY);
        expect(gaps).toEqual([...gaps].sort((a, b) => a - b));
        expect(offWeekBest === null ? null : gaps[0]).toBe(offWeekBest === null ? null : 0);
      }
      const bests = days.flatMap((day) => (day.offWeekBest === null ? [] : [day.offWeekBest]));
      expect(Math.min(...bests)).toBe(0);
    }
  });

  it("gives a time to every car that did a lap, and to no other", () => {
    const runs = runsOf(
      tests(FIELD.map((car) => entrant(car.teamId, Number(car.driverId.at(-1)), 1))),
    );
    expect(runs.some((run) => run.laps === 0)).toBe(true);
    for (const run of runs) {
      expect(run.gap === null).toBe(run.laps === 0);
    }
  });

  it("gives a car that never fails a proper day", () => {
    for (const run of runsOf(tests(FIELD, withBreakdowns("none")))) {
      expect(run.laps).toBeGreaterThanOrEqual(PRESEASON_CONSTANTS.laps.min);
      expect(run.gap).not.toBeNull();
    }
  });

  it("does more laps in a more reliable car, breakdowns aside", () => {
    const field = [entrant("solid", 0, 95), entrant("fragile", 0, 20)];
    const runs = runsOf(tests(field, withBreakdowns("none")));
    const laps = (teamId: string) => averageLaps(runs.filter((run) => run.teamId === teamId));
    expect(laps("solid")).toBeGreaterThan(laps("fragile"));
  });

  it("loses laps to breakdowns", () => {
    expect(averageLaps(runsOf(tests()))).toBeLessThan(
      averageLaps(runsOf(tests(FIELD, withBreakdowns("none")))),
    );
  });
});

describe("the handicap", () => {
  /** Nothing but the handicap separates identical cars. */
  const level: RaceConstants = { ...withBreakdowns("none"), qualifyingGapSecondsPerPoint: 0 };

  it("spreads identical cars, by no more than its most", () => {
    for (const { days } of tests(FIELD, level)) {
      for (const { offWeekBest, runs } of days) {
        const slowest = Math.max(...runs.map((run) => run.gap ?? 0));
        expect(slowest).toBeGreaterThan(0);
        expect((offWeekBest ?? 0) + slowest).toBeLessThanOrEqual(PRESEASON_CONSTANTS.handicapMax);
      }
    }
  });

  it("is the same all week for a whole team when it is all the team's plan", () => {
    const constants = { ...PRESEASON_CONSTANTS, planShare: 1 };
    for (const { days } of tests(FIELD, level, constants)) {
      const times = days.flatMap(({ offWeekBest, runs }) =>
        runs
          .filter((run) => run.teamId === "team-2")
          .map((run) => (offWeekBest ?? 0) + (run.gap ?? 0)),
      );
      for (const time of times) {
        expect(time).toBeCloseTo(times[0] ?? 0, 9);
      }
    }
  });

  it("is beaten by a crawl, which adds to it", () => {
    const failing = { ...RACE_CONSTANTS, qualifyingGapSecondsPerPoint: 0 };
    const { trouble } = PRESEASON_CONSTANTS;
    const constants = {
      ...PRESEASON_CONSTANTS,
      handicapMax: 0,
      trouble: { ...trouble, washoutOdds: 0, crawlOdds: 1 },
    };
    const runs = tests(FIELD, failing, constants).flatMap(({ days }) =>
      days.flatMap(({ offWeekBest, runs }) =>
        runs.map((run) => ({ ...run, time: (offWeekBest ?? 0) + (run.gap ?? 0) })),
      ),
    );
    const crawls = runs.filter((run) => run.laps <= trouble.crawlLaps);
    expect(crawls.length).toBeGreaterThan(0);
    for (const run of crawls) {
      expect(run.laps).toBeGreaterThan(0);
      expect(run.time).toBeGreaterThanOrEqual(trouble.crawlSlower.min);
    }
    for (const run of runs.filter((run) => run.laps > trouble.crawlLaps)) {
      expect(run.time).toBe(0);
    }
  });
});
