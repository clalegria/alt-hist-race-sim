import { describe, expect, it } from "vitest";
import { createRng, createRngFromSource } from "../rng/index.js";
import type { Rng } from "../rng/types.js";
import {
  type AnnouncementConstants,
  type FoldConstants,
  MARKET_CONSTANTS,
  type MarketConstants,
} from "./constants.js";
import {
  carCutRng,
  extraCarRng,
  type FoldInputs,
  falseFoldRumours,
  foldRng,
  seasonCarCuts,
  seasonExtraCars,
  seasonFolds,
} from "./folds.js";
import type { Rumour } from "./types.js";

/** A generator that returns `value` on every draw, counting the draws. */
function counting(value: number): { rng: Rng; draws: () => number } {
  let count = 0;
  const rng = createRngFromSource({
    next: () => {
      count += 1;
      return value;
    },
    getState: () => [0, 0, 0, 0],
  });
  return { rng, draws: () => count };
}

/** Our own values: every chance off until a test turns it on. */
const OFF: FoldConstants = {
  announceShare: 0.5,
  lateOdds: 0,
  rumourOdds: 0,
  falseRumours: [{ from: 1900, perSeason: 0 }],
  falloff: 0.5,
  reluctance: 5,
};

function config(over: Partial<FoldConstants> = {}): MarketConstants {
  return { ...MARKET_CONSTANTS, folds: { ...OFF, ...over } };
}

const YEAR = 1990;
const ROUNDS = 20;
const SEEDS = Array.from({ length: 60 }, (_, index) => index + 1);

function inputs(
  teams: Record<string, number>,
  nextTeams: readonly string[],
  over: Partial<FoldInputs> = {},
): FoldInputs {
  return {
    year: YEAR,
    afterRace: ROUNDS,
    teams: Object.entries(teams).map(([teamId, prestige]) => ({ teamId, prestige })),
    nextTeams,
    ...over,
  };
}

/** The team a rumour is about (a fold rumour always names one). */
const teamOf = (rumour: Rumour) => ("teamId" in rumour ? rumour.teamId : "");

const TEAMS = { a: 10, b: 20, c: 30, d: 40 };
const ALL = Object.keys(TEAMS);

describe("seasonFolds: who folds", () => {
  it("folds exactly the teams missing next season, in id order", () => {
    const { folds } = seasonFolds(inputs(TEAMS, ["b", "d"]), createRng(3), config());
    expect(folds.map((fold) => fold.teamId)).toEqual(["a", "c"]);
    expect(folds.every((fold) => fold.year === YEAR)).toBe(true);
  });

  it("folds nobody, drawing nothing, when every team races on", () => {
    const { rng, draws } = counting(0.5);
    expect(seasonFolds(inputs(TEAMS, ALL), rng, config())).toEqual({ folds: [], rumours: [] });
    expect(draws()).toBe(0);
  });

  it("ignores a next-season team that is not racing this season", () => {
    const { folds } = seasonFolds(inputs(TEAMS, [...ALL, "new"]), createRng(1), config());
    expect(folds).toEqual([]);
  });
});

describe("seasonFolds: the announcement", () => {
  const lastOf = (share: number, rounds = ROUNDS) =>
    Math.min(Math.floor(share * rounds), rounds - 1);
  const foldsAt = (seed: number, over: Partial<FoldConstants>) =>
    seasonFolds(inputs(TEAMS, ["d"]), createRng(seed), config(over)).folds;

  it("falls in the window from the first race to the announce share", () => {
    for (const share of [0.25, 0.5, 1]) {
      for (const seed of SEEDS) {
        for (const fold of foldsAt(seed, { announceShare: share })) {
          expect(fold.afterRace).toBeGreaterThanOrEqual(1);
          expect(fold.afterRace).toBeLessThanOrEqual(lastOf(share));
        }
      }
    }
  });

  it("is never on the last race by the window alone", () => {
    for (const seed of SEEDS) {
      expect(foldsAt(seed, { announceShare: 1 }).every((fold) => fold.afterRace < ROUNDS)).toBe(
        true,
      );
    }
  });

  it("reaches every race of the window across seeds", () => {
    const seen = new Set(
      SEEDS.flatMap((seed) => foldsAt(seed, { announceShare: 0.2 })).map((f) => f.afterRace),
    );
    expect([...seen].sort((x, y) => x - y)).toEqual(
      Array.from({ length: lastOf(0.2) }, (_, index) => index + 1),
    );
  });

  it("is after the last race when it keeps quiet", () => {
    for (const seed of SEEDS) {
      const folds = foldsAt(seed, { lateOdds: 1 });
      expect(folds.length).toBeGreaterThan(0);
      expect(folds.every((fold) => fold.afterRace === ROUNDS)).toBe(true);
    }
  });

  it("is late at a draw under lateOdds and in the window at or over it", () => {
    const run = (draw: number) =>
      seasonFolds(inputs(TEAMS, ["d"]), counting(draw).rng, config({ lateOdds: 0.5 })).folds;
    expect(run(0.4).every((fold) => fold.afterRace === ROUNDS)).toBe(true);
    expect(run(0.6).every((fold) => fold.afterRace < ROUNDS)).toBe(true);
  });

  it("is always late when the window is empty", () => {
    const cases: [number, Partial<FoldConstants>][] = [
      [1, {}],
      [ROUNDS, { announceShare: 0 }],
      [3, { announceShare: 0.2 }],
    ];
    for (const [rounds, over] of cases) {
      for (const seed of SEEDS) {
        const { folds } = seasonFolds(
          inputs(TEAMS, ["d"], { afterRace: rounds }),
          createRng(seed),
          config(over),
        );
        expect(folds.length).toBeGreaterThan(0);
        expect(folds.every((fold) => fold.afterRace === rounds)).toBe(true);
      }
    }
  });

  it("draws the quiet chance only when lateOdds is above 0", () => {
    const off = counting(0.9);
    const on = counting(0.9);
    seasonFolds(inputs(TEAMS, ["d"]), off.rng, config({ lateOdds: 0 }));
    seasonFolds(inputs(TEAMS, ["d"]), on.rng, config({ lateOdds: 0.5 }));
    // Three teams fold: lateOdds adds one draw each.
    expect(on.draws() - off.draws()).toBe(TEAMS_FOLDING);
  });
});

/** Teams folding when only "d" races on. */
const TEAMS_FOLDING = ALL.length - 1;

describe("seasonFolds: the true rumour", () => {
  const folding = (seed: number, over: Partial<FoldConstants>) =>
    seasonFolds(inputs(TEAMS, ["d"]), createRng(seed), config({ rumourOdds: 1, ...over }));

  it("names every folding team at rumourOdds 1, and only them with no false talk", () => {
    for (const seed of SEEDS) {
      const { folds, rumours } = folding(seed, {});
      expect(rumours.map((r) => teamOf(r)).sort()).toEqual(folds.map((f) => f.teamId));
      expect(rumours.every((r) => r.kind === "fold" && r.year === YEAR)).toBe(true);
    }
  });

  it("comes strictly before the announcement", () => {
    for (const seed of SEEDS) {
      for (const over of [{ lateOdds: 0.5 }, { announceShare: 0.5 }]) {
        const { folds, rumours } = folding(seed, over);
        for (const rumour of rumours) {
          const announced = folds.find((fold) => fold.teamId === teamOf(rumour))?.afterRace ?? 0;
          expect(rumour.afterRace).toBeLessThan(Math.max(announced, 1));
          expect(rumour.afterRace).toBeGreaterThanOrEqual(0);
        }
      }
    }
  });

  it("is at race 0 when the team announces after the first race", () => {
    // A window of one race: every announcement is after race 1.
    const { folds, rumours } = folding(5, { announceShare: 0.06 });
    expect(folds.every((fold) => fold.afterRace === 1)).toBe(true);
    expect(rumours).toHaveLength(folds.length);
    expect(rumours.every((rumour) => rumour.afterRace === 0)).toBe(true);
  });

  it("is never drawn at rumourOdds 0, and costs no draw", () => {
    for (const seed of SEEDS) {
      expect(folding(seed, { rumourOdds: 0 }).rumours).toEqual([]);
    }
    const off = counting(0.9);
    const on = counting(0.9);
    seasonFolds(inputs(TEAMS, ["d"]), off.rng, config({ rumourOdds: 0 }));
    seasonFolds(inputs(TEAMS, ["d"]), on.rng, config({ rumourOdds: 0.5 }));
    expect(on.draws() - off.draws()).toBe(TEAMS_FOLDING);
  });
});

describe("seasonFolds: false talk", () => {
  const everyTeam = (over: Partial<FoldConstants>, seed: number) =>
    seasonFolds(inputs(TEAMS, ALL), createRng(seed), config(over)).rumours;
  const SURE = [{ from: 1900, perSeason: 1000 }];

  it("is never drawn at perSeason 0, and costs no draw", () => {
    const { rng, draws } = counting(0);
    expect(seasonFolds(inputs(TEAMS, ALL), rng, config()).rumours).toEqual([]);
    expect(draws()).toBe(0);
  });

  it("names every team racing on at a chance of 1, never one folding", () => {
    const racing = ["b", "d"];
    for (const seed of SEEDS) {
      const { folds, rumours } = seasonFolds(
        inputs(TEAMS, racing),
        createRng(seed),
        config({ falseRumours: SURE, falloff: 1 }),
      );
      expect(folds.map((f) => f.teamId)).toEqual(["a", "c"]);
      expect(rumours.map((r) => teamOf(r)).sort()).toEqual(racing);
    }
  });

  it("with a falloff of 0 names only the least prestigious team, however they are listed", () => {
    const teams = { top: 90, low: 10, mid: 50 };
    for (const seed of SEEDS) {
      const { rumours } = seasonFolds(
        inputs(teams, ["top", "low", "mid"]),
        createRng(seed),
        config({ falseRumours: SURE, falloff: 0 }),
      );
      expect(rumours.map((r) => teamOf(r))).toEqual(["low"]);
    }
  });

  it("draws nothing for a team whose chance is 0", () => {
    const { rng, draws } = counting(0.9);
    seasonFolds(
      inputs(TEAMS, ALL),
      rng,
      config({ falseRumours: [{ from: 1900, perSeason: 0.5 }], falloff: 0 }),
    );
    // Only the least prestigious has a chance, and 0.9 does not meet it.
    expect(draws()).toBe(1);
  });

  it("names teams from the least prestigious up, fewer as the draw rises", () => {
    let previous = Number.POSITIVE_INFINITY;
    for (const draw of [0, 0.05, 0.1, 0.2, 0.3, 0.5, 0.7, 0.9, 0.999]) {
      const { rumours } = seasonFolds(
        inputs(TEAMS, ALL),
        counting(draw).rng,
        config({ falseRumours: [{ from: 1900, perSeason: 1.5 }] }),
      );
      const named = rumours.map((r) => teamOf(r)).sort();
      expect(named).toEqual(ALL.slice(0, named.length));
      expect(named.length).toBeLessThanOrEqual(previous);
      previous = named.length;
    }
  });

  it("falls off up the order: the least prestigious is named more often than the most", () => {
    const count = (teamId: string) =>
      SEEDS.filter((seed) =>
        everyTeam({ falseRumours: [{ from: 1900, perSeason: 1 }] }, seed).some(
          (r) => teamOf(r) === teamId,
        ),
      ).length;
    expect(count("a")).toBeGreaterThan(count("d"));
  });

  it("is capped at a chance of 1: at most one rumour a team", () => {
    for (const seed of SEEDS) {
      const rumours = everyTeam({ falseRumours: SURE, falloff: 1 }, seed);
      expect(rumours.map((r) => teamOf(r)).sort()).toEqual(ALL);
    }
  });

  it("is timed in the announcement window, or at 0 when there is none", () => {
    const last = Math.min(Math.floor(OFF.announceShare * ROUNDS), ROUNDS - 1);
    const sure = config({ falseRumours: SURE, falloff: 1 });
    for (const seed of SEEDS) {
      const { rumours } = seasonFolds(inputs(TEAMS, ALL), createRng(seed), sure);
      expect(rumours).toHaveLength(ALL.length);
      for (const rumour of rumours) {
        expect(rumour.afterRace).toBeGreaterThanOrEqual(1);
        expect(rumour.afterRace).toBeLessThanOrEqual(last);
      }
      const none = seasonFolds(inputs(TEAMS, ALL, { afterRace: 1 }), createRng(seed), sure).rumours;
      expect(none).toHaveLength(ALL.length);
      expect(none.every((rumour) => rumour.afterRace === 0)).toBe(true);
    }
  });

  it("reads the era of the year", () => {
    const eras = [
      { from: 1900, perSeason: 0 },
      { from: 1980, perSeason: 1000 },
    ];
    const at = (year: number) =>
      seasonFolds(
        inputs(TEAMS, ALL, { year }),
        createRng(1),
        config({ falseRumours: eras, falloff: 1 }),
      ).rumours.length;
    expect(at(1979)).toBe(0);
    expect(at(1980)).toBe(ALL.length);
  });
});

describe("falseFoldRumours", () => {
  const eras = [
    { from: 1950, perSeason: 3 },
    { from: 1970, perSeason: 2 },
    { from: 1990, perSeason: 0.5 },
  ];
  const odds: FoldConstants = { ...OFF, falseRumours: eras };

  it("reads the era a year falls in, from its first season on", () => {
    expect(falseFoldRumours(1950, odds)).toBe(3);
    expect(falseFoldRumours(1969, odds)).toBe(3);
    expect(falseFoldRumours(1970, odds)).toBe(2);
    expect(falseFoldRumours(1989, odds)).toBe(2);
    expect(falseFoldRumours(1990, odds)).toBe(0.5);
    expect(falseFoldRumours(2100, odds)).toBe(0.5);
  });

  it("reads the first era for a year before it", () => {
    expect(falseFoldRumours(1900, odds)).toBe(3);
  });

  it("is 0 with no eras", () => {
    expect(falseFoldRumours(1990, { ...odds, falseRumours: [] })).toBe(0);
  });
});

describe("seasonFolds: order and determinism", () => {
  const busy = config({
    lateOdds: 0.3,
    rumourOdds: 0.7,
    falseRumours: [{ from: 1900, perSeason: 2 }],
  });

  it("returns rumours in the order they surface", () => {
    for (const seed of SEEDS) {
      const { rumours } = seasonFolds(inputs(TEAMS, ["c"]), createRng(seed), busy);
      const stamps = rumours.map((rumour) => rumour.afterRace);
      expect(stamps).toEqual([...stamps].sort((x, y) => x - y));
    }
  });

  it("is the same for the same seed", () => {
    const run = () => seasonFolds(inputs(TEAMS, ["c"]), createRng(7), busy);
    expect(run()).toEqual(run());
  });

  it("does not depend on the order the teams are given in", () => {
    const entries = Object.entries(TEAMS);
    for (const seed of SEEDS) {
      const forward = seasonFolds(inputs(TEAMS, ["c", "d"]), createRng(seed), busy);
      const backward = seasonFolds(
        inputs(Object.fromEntries([...entries].reverse()), ["d", "c"]),
        createRng(seed),
        busy,
      );
      expect(backward).toEqual(forward);
    }
  });

  it("has a stream of its own, per seed", () => {
    expect(foldRng(5).next()).toBe(foldRng(5).next());
    expect(foldRng(5).next()).not.toBe(foldRng(6).next());
    expect(foldRng(5).next()).not.toBe(createRng(5).next());
  });
});

describe("seasonCarCuts", () => {
  const cutConfig = (over: Partial<AnnouncementConstants> = {}): MarketConstants => {
    const { reluctance: _, ...off } = OFF;
    return { ...MARKET_CONSTANTS, carCuts: { ...off, ...over } };
  };
  const runs = (teamId: string, seats: number, nextSeats: number, prestige = 50) => ({
    teamId,
    seats,
    nextSeats,
    prestige,
  });
  const cars = [runs("cuts", 3, 1), runs("same", 2, 2), runs("grows", 1, 2), runs("lone", 1, 1)];
  const given = { year: YEAR, afterRace: ROUNDS, teams: cars };

  it("announces exactly the teams with fewer cars next season, within it, with next year's count", () => {
    for (const seed of SEEDS) {
      const { carCuts } = seasonCarCuts(given, createRng(seed), cutConfig({ lateOdds: 0.5 }));
      expect(carCuts).toHaveLength(1);
      expect(carCuts[0]).toMatchObject({ year: YEAR, teamId: "cuts", seats: 1 });
      expect(carCuts[0]?.afterRace).toBeGreaterThanOrEqual(1);
      expect(carCuts[0]?.afterRace).toBeLessThanOrEqual(ROUNDS);
    }
  });

  it("talks of a real one before it is announced", () => {
    for (const seed of SEEDS) {
      const { carCuts, rumours } = seasonCarCuts(
        given,
        createRng(seed),
        cutConfig({ rumourOdds: 1 }),
      );
      expect(rumours.map((rumour) => [rumour.kind, teamOf(rumour)])).toEqual([["carCut", "cuts"]]);
      expect(rumours[0]?.afterRace).toBeLessThan(carCuts[0]?.afterRace ?? 0);
    }
  });

  it("talks falsely only of teams with a car to spare", () => {
    const { rumours } = seasonCarCuts(
      given,
      counting(0).rng,
      cutConfig({ falseRumours: [{ from: 1900, perSeason: 9 }], falloff: 1 }),
    );
    expect(rumours.map(teamOf)).toEqual(["same"]);
  });

  it("draws nothing in an era without any, and has a stream of its own", () => {
    const { rng, draws } = counting(0);
    const steady = { ...given, teams: cars.slice(1) };
    expect(seasonCarCuts(steady, rng, cutConfig())).toEqual({ carCuts: [], rumours: [] });
    expect(draws()).toBe(0);
    expect(carCutRng(3).next()).not.toBe(foldRng(3).next());
  });
});

describe("seasonExtraCars", () => {
  const extraConfig = (over: Partial<AnnouncementConstants> = {}): MarketConstants => {
    const { reluctance: _, ...off } = OFF;
    return { ...MARKET_CONSTANTS, extraCars: { ...off, ...over } };
  };
  const runs = (teamId: string, seats: number, nextSeats: number) => ({
    teamId,
    seats,
    nextSeats,
    prestige: 50,
  });
  const cars = [runs("cuts", 2, 1), runs("full", 2, 2), runs("grows", 1, 2), runs("lone", 1, 1)];
  const given = { year: YEAR, afterRace: ROUNDS, teams: cars };

  it("announces exactly the teams with more cars next season, talked of before", () => {
    for (const seed of SEEDS) {
      const { extraCars, rumours } = seasonExtraCars(
        given,
        createRng(seed),
        extraConfig({ lateOdds: 0.5, rumourOdds: 1 }),
      );
      expect(extraCars).toHaveLength(1);
      expect(extraCars[0]).toMatchObject({ year: YEAR, teamId: "grows", seats: 2 });
      const said = extraCars[0]?.afterRace ?? 0;
      expect(said).toBeGreaterThanOrEqual(1);
      expect(said).toBeLessThanOrEqual(ROUNDS);
      expect(rumours.map((rumour) => [rumour.kind, teamOf(rumour)])).toEqual([
        ["extraCar", "grows"],
      ]);
      expect(rumours[0]?.afterRace).toBeLessThan(said);
    }
  });

  it("talks falsely only of teams keeping fewer cars than the biggest run", () => {
    const { rumours } = seasonExtraCars(
      given,
      counting(0).rng,
      extraConfig({ falseRumours: [{ from: 1900, perSeason: 9 }], falloff: 1 }),
    );
    expect(rumours.map(teamOf)).toEqual(["lone"]);
  });

  it("draws nothing in an era without any, and has a stream of its own", () => {
    const { rng, draws } = counting(0);
    const steady = { ...given, teams: cars.filter((team) => team.teamId !== "grows") };
    expect(seasonExtraCars(steady, rng, extraConfig())).toEqual({ extraCars: [], rumours: [] });
    expect(draws()).toBe(0);
    expect(extraCarRng(3).next()).not.toBe(carCutRng(3).next());
  });
});
