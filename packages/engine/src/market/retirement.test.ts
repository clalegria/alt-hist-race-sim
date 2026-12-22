import { describe, expect, it } from "vitest";
import { createRng, createRngFromSource } from "../rng/index.js";
import type { Rng } from "../rng/types.js";
import type { RetirementConstants } from "./constants.js";
import { emptyMarket } from "./market.js";
import {
  comebackOdds,
  giveUps,
  type RetirementCandidate,
  raceOn,
  raceOnOdds,
  retirementAge,
  retirementRng,
  rollRetirementAges,
  seekComebacks,
  settleComebacks,
} from "./retirement.js";
import type { MarketState } from "./types.js";

/** Our own eras, with disjoint ranges so the era picked shows in the age. */
const CONSTANTS: RetirementConstants = {
  eraAge: 30,
  eras: [
    { from: 1950, youngest: 30, oldest: 34 },
    { from: 1980, youngest: 40, oldest: 44 },
    { from: 2000, youngest: 50, oldest: 54 },
  ],
  lateSeasons: 3,
  giveUpFrom: 35,
  giveUpOdds: 0.5,
  raceOn: { odds: 0.8, until: 5, keep: 0.5 },
  comeback: {
    after: 2,
    until: 4,
    under: 42,
    reputationFrom: 50,
    reputationFull: 80,
    odds: 0.5,
    seasons: 3,
  },
};

/** An age well under every era's range, so it never moves a draw. */
const YOUNG = 20;

/** A generator that returns `value` on every draw, counting the draws. */
function counting(value: number): { rng: Rng; draws: () => number } {
  let n = 0;
  const rng = createRngFromSource({
    next: () => {
      n++;
      return value;
    },
    getState: () => [0, 0, 0, 0],
  });
  return { rng, draws: () => n };
}

const eraOf = (birthYear: number) => {
  const season = birthYear + CONSTANTS.eraAge;
  return [...CONSTANTS.eras].reverse().find((e) => e.from <= season) ?? CONSTANTS.eras[0];
};

describe("retirementRng", () => {
  it("reproduces from a seed and differs between seeds", () => {
    expect(retirementRng(5).next()).toBe(retirementRng(5).next());
    expect(retirementRng(5).next()).not.toBe(retirementRng(6).next());
  });
});

describe("retirementAge", () => {
  it("falls within the range of the era of the season he turns eraAge", () => {
    const rng = createRng(1);
    for (let birthYear = 1900; birthYear <= 2040; birthYear++) {
      const era = eraOf(birthYear);
      for (let i = 0; i < 5; i++) {
        const age = retirementAge(rng, birthYear, YOUNG, CONSTANTS);
        expect(age).toBeGreaterThanOrEqual(era?.youngest ?? Number.NaN);
        expect(age).toBeLessThanOrEqual(era?.oldest ?? Number.NaN);
      }
    }
  });

  it("reaches both ends of the range and nothing outside it", () => {
    const rng = createRng(2);
    const seen = new Set<number>();
    for (let i = 0; i < 500; i++) {
      seen.add(retirementAge(rng, 1960, YOUNG, CONSTANTS)); // 1990: the middle era
    }
    const era = CONSTANTS.eras[1];
    expect(Math.min(...seen)).toBe(era?.youngest);
    expect(Math.max(...seen)).toBe(era?.oldest);
  });

  it("reads the first era for a year before it", () => {
    const first = CONSTANTS.eras[0];
    const age = retirementAge(createRng(3), 1800, YOUNG, CONSTANTS);
    expect(age).toBeGreaterThanOrEqual(first?.youngest ?? Number.NaN);
    expect(age).toBeLessThanOrEqual(first?.oldest ?? Number.NaN);
  });

  it("switches era exactly at an era's first season", () => {
    const edge = (CONSTANTS.eras[1]?.from ?? 0) - CONSTANTS.eraAge;
    const before = retirementAge(fixedLow(), edge - 1, YOUNG, CONSTANTS);
    const at = retirementAge(fixedLow(), edge, YOUNG, CONSTANTS);
    expect(before).toBe(CONSTANTS.eras[0]?.youngest);
    expect(at).toBe(CONSTANTS.eras[1]?.youngest);
  });

  /** Every age a driver of the middle era, now `age`, can roll. */
  const agesFrom = (age: number) => {
    const rng = createRng(6);
    const seen = new Set(
      Array.from({ length: 500 }, () => retirementAge(rng, 1960, age, CONSTANTS)),
    );
    return [...seen].sort((a, b) => a - b);
  };

  it("draws from his own age up for a driver already inside the range", () => {
    expect(agesFrom(41)).toEqual([41, 42, 43, 44]);
  });

  it("reaches lateSeasons past his age for a driver at the end of the range or past it", () => {
    expect(agesFrom(43)).toEqual([43, 44, 45, 46]);
    expect(agesFrom(60)).toEqual([60, 61, 62, 63]);
  });
});

function fixedLow(): Rng {
  return counting(0).rng;
}

const candidates: RetirementCandidate[] = [
  { driverId: "c", birthYear: 1955, age: 25 },
  { driverId: "a", birthYear: 1975, age: 28 },
  { driverId: "b", birthYear: 1995, age: 30 },
];

describe("rollRetirementAges", () => {
  it("gives every candidate an age in his era's range, never below his own age", () => {
    const state = rollRetirementAges(emptyMarket(2000), candidates, createRng(1), CONSTANTS);
    for (const c of candidates) {
      const era = eraOf(c.birthYear);
      const rolled = state.retirementAges[c.driverId] as number;
      expect(rolled).toBeGreaterThanOrEqual(Math.max(c.age, era?.youngest ?? 0));
      expect(rolled).toBeLessThanOrEqual(Math.max(c.age + CONSTANTS.lateSeasons, era?.oldest ?? 0));
    }
  });

  it("does not depend on the order candidates are listed in", () => {
    const a = rollRetirementAges(emptyMarket(2000), candidates, createRng(4), CONSTANTS);
    const b = rollRetirementAges(
      emptyMarket(2000),
      [...candidates].reverse(),
      createRng(4),
      CONSTANTS,
    );
    expect(b.retirementAges).toEqual(a.retirementAges);
  });

  it("never re-rolls a driver, and draws nothing for him", () => {
    const first = rollRetirementAges(emptyMarket(2000), candidates, createRng(1), CONSTANTS);
    const { rng, draws } = counting(0.99);
    const again = rollRetirementAges(first, candidates, rng, CONSTANTS);
    expect(again.retirementAges).toEqual(first.retirementAges);
    expect(draws()).toBe(0);
  });

  it("skips retired drivers, and leaves the rest of the state alone", () => {
    const base: MarketState = { ...emptyMarket(2000), retired: { a: 1999 } };
    const { rng, draws } = counting(0.5);
    const state = rollRetirementAges(base, candidates, rng, CONSTANTS);
    expect("a" in state.retirementAges).toBe(false);
    expect(Object.keys(state.retirementAges).sort()).toEqual(["b", "c"]);
    expect(draws()).toBe(2);
    expect(state.retired).toEqual(base.retired);
    expect(state.since).toBe(base.since);
  });

  it("does not change the state it was given", () => {
    const base = emptyMarket(2000);
    rollRetirementAges(base, candidates, createRng(1), CONSTANTS);
    expect(base.retirementAges).toEqual({});
  });
});

function market(lastTeams: Record<string, string>, retired: Record<string, number> = {}) {
  return { ...emptyMarket(1990), lastTeams, retired };
}

const YEAR = 2005;
const inputsOf = (free: Record<string, number>) => ({ year: YEAR, afterRace: 17, free });

describe("giveUps", () => {
  const raced = { old: "ferrari", older: "mclaren", young: "williams", edge: "lotus" };
  const free: Record<string, number> = {
    old: 36,
    older: 41,
    young: CONSTANTS.giveUpFrom - 1,
    edge: CONSTANTS.giveUpFrom,
  };

  it("retires nobody at odds 0, and draws only for the eligible", () => {
    const { rng, draws } = counting(0);
    const state = giveUps(market(raced), inputsOf(free), rng, { ...CONSTANTS, giveUpOdds: 0 });
    expect(Object.keys(state.retired)).toEqual([]);
    expect(state.events).toEqual([]);
    const eligible = Object.values(free).filter((age) => age >= CONSTANTS.giveUpFrom).length;
    expect(draws()).toBe(eligible);
  });

  it("retires exactly the eligible at odds 1, logging each as a give-up", () => {
    const state = giveUps(market(raced), inputsOf(free), createRng(1), {
      ...CONSTANTS,
      giveUpOdds: 1,
    });
    const expected = Object.keys(free).filter((id) => (free[id] as number) >= CONSTANTS.giveUpFrom);
    expect(Object.keys(state.retired).sort()).toEqual(expected.sort());
    for (const id of expected) {
      expect(state.retired[id]).toBe(YEAR);
      expect(state.events).toContainEqual({
        year: YEAR,
        afterRace: 17,
        kind: "retired",
        driverId: id,
        teamId: raced[id as keyof typeof raced],
        lastSeason: YEAR,
        reason: "gaveUp",
      });
    }
    expect(state.events).toHaveLength(expected.length);
  });

  it("never draws for a driver who is too young, never raced, or already retired", () => {
    const { rng, draws } = counting(0);
    const base = market({ youngOne: "x", gone: "y" }, { gone: 2001 });
    const state = giveUps(
      base,
      inputsOf({ youngOne: CONSTANTS.giveUpFrom - 1, neverRaced: 50, gone: 50 }),
      rng,
      CONSTANTS,
    );
    expect(draws()).toBe(0);
    expect(state.retired).toEqual(base.retired);
    expect(state.events).toEqual([]);
  });

  it("draws in id order, whatever order the free drivers come in", () => {
    const seen: number[] = [];
    const draws = [0.9, 0.1]; // first by id fails, second retires (odds 0.5)
    const rng = createRngFromSource({
      next: () => {
        const v = draws[seen.length] ?? 0.9;
        seen.push(v);
        return v;
      },
      getState: () => [0, 0, 0, 0],
    });
    const lastTeams = { b: "t", a: "t" };
    const state = giveUps(market(lastTeams), inputsOf({ b: 40, a: 40 }), rng, CONSTANTS);
    expect(Object.keys(state.retired)).toEqual(["b"]);
  });

  it("keeps earlier events and retirements", () => {
    const base: MarketState = {
      ...market({ old: "t", other: "t" }, { other: 2000 }),
      events: [
        { year: YEAR, afterRace: 3, kind: "signed", driverId: "z", teamId: "t", lastSeason: YEAR },
      ],
    };
    const state = giveUps(base, inputsOf({ old: 40 }), createRng(1), {
      ...CONSTANTS,
      giveUpOdds: 1,
    });
    expect(state.events[0]).toEqual(base.events[0]);
    expect(state.retired.other).toBe(2000);
    expect(state.retired.old).toBe(YEAR);
  });
});

describe("raceOnOdds", () => {
  const { raceOn: R } = CONSTANTS;

  it("is highest for the leader, falling evenly to none at its place and past it", () => {
    expect(raceOnOdds(1, 0, R)).toBeCloseTo(R.odds);
    expect(raceOnOdds((1 + R.until) / 2, 0, R)).toBeCloseTo(R.odds / 2);
    expect(raceOnOdds(R.until, 0, R)).toBe(0);
    expect(raceOnOdds(R.until + 5, 0, R)).toBe(0);
  });

  it("keeps its share for each season he has already gone on", () => {
    expect(raceOnOdds(1, 2, R)).toBeCloseTo(R.odds * R.keep ** 2);
  });
});

describe("raceOn", () => {
  const YEAR = 1990;
  const due: MarketState = { ...emptyMarket(1980), retirementAges: { a: 38, b: 38, c: 40 } };
  const grid = [
    { driverId: "c", age: 38, place: 1 },
    { driverId: "b", age: 38, place: CONSTANTS.raceOn.until },
    { driverId: "a", age: 38, place: 1 },
  ];

  it("raises the age of one due to stop by one season, and records the year", () => {
    const { rng, draws } = counting(0);
    const after = raceOn(due, YEAR, grid, rng, CONSTANTS);
    expect(after.retirementAges).toEqual({ a: 39, b: 38, c: 40 });
    expect(after.racedOn).toEqual({ a: [YEAR] });
    // Neither the one not due yet nor the one with no chance draws.
    expect(draws()).toBe(1);
  });

  it("asks again the next season, at lower odds", () => {
    const first = raceOn(due, YEAR, grid, counting(0).rng, CONSTANTS);
    const again = [{ driverId: "a", age: 39, place: 1 }];
    const full = CONSTANTS.raceOn.odds;
    const between = (full + full * CONSTANTS.raceOn.keep) / 2;
    expect(raceOn(first, YEAR + 1, again, counting(between).rng, CONSTANTS).racedOn).toEqual(
      first.racedOn,
    );
    expect(raceOn(first, YEAR + 1, again, counting(0).rng, CONSTANTS).racedOn).toEqual({
      a: [YEAR, YEAR + 1],
    });
  });

  it("leaves the age alone when the draw is over the odds", () => {
    expect(raceOn(due, YEAR, grid, counting(0.99).rng, CONSTANTS)).toEqual(due);
  });
});

describe("comebackOdds", () => {
  const { comeback: C } = CONSTANTS;
  const star = { age: 35, reputation: C.reputationFull };

  it("is open only in the window of seasons away, and under the age", () => {
    for (let away = 0; away <= C.until + 2; away += 1) {
      const open = away >= C.after && away <= C.until;
      expect(comebackOdds(star, away, C), String(away)).toBe(open ? C.odds : 0);
    }
    expect(comebackOdds({ ...star, age: C.under - 1 }, C.after, C)).toBe(C.odds);
    expect(comebackOdds({ ...star, age: C.under }, C.after, C)).toBe(0);
  });

  it("is for stars: none up to one reputation, rising evenly to the full chance", () => {
    const at = (reputation: number) => comebackOdds({ ...star, reputation }, C.after, C);
    expect(at(C.reputationFrom)).toBe(0);
    expect(at((C.reputationFrom + C.reputationFull) / 2)).toBeCloseTo(C.odds / 2);
    expect(at(C.reputationFull + 10)).toBe(C.odds);
  });
});

describe("comebacks", () => {
  const YEAR = 1990;
  const { comeback: C } = CONSTANTS;
  const last = YEAR + 1 - C.after;
  const gone: MarketState = {
    ...emptyMarket(1980),
    retired: { star: last, idol: last, plain: last },
    retirementAges: { star: 33, idol: 33, plain: 33 },
  };
  const stars = ["star", "idol"].map((driverId) => ({ driverId, age: 36, reputation: 90 }));
  const seek = (state: MarketState, rng = counting(0).rng) =>
    seekComebacks(
      state,
      YEAR,
      [...stars, { driverId: "plain", age: 36, reputation: 20 }],
      rng,
      CONSTANTS,
    );
  const signed = {
    year: YEAR,
    afterRace: 4,
    kind: "signed" as const,
    driverId: "star",
    teamId: "t",
    lastSeason: YEAR + 1,
  };
  const contract = {
    driverId: "star",
    teamId: "t",
    firstSeason: YEAR + 1,
    lastSeason: YEAR + 1,
    signedAt: 90,
  };

  it("puts a star who looks for a drive back among those who can race, for a few seasons", () => {
    const { market, seekers } = seek(gone);
    expect(seekers).toEqual({ looking: ["idol", "star"], idle: [] });
    expect(market.retired).toEqual({ plain: last });
    for (const { driverId, age } of stars) {
      const until = market.retirementAges[driverId] ?? 0;
      expect(until).toBeGreaterThanOrEqual(age);
      expect(until).toBeLessThan(age + C.seasons);
    }
  });

  it("leaves one whose draw is over the odds retired, and draws for nobody with no chance", () => {
    const { rng, draws } = counting(0.99);
    const { market, seekers } = seek(gone, rng);
    expect(market).toEqual(gone);
    expect(seekers).toEqual({ looking: [], idle: ["idol", "star"] });
    expect(draws()).toBe(2);
  });

  it("asks nobody who has come back before", () => {
    expect(seek({ ...gone, comebacks: { star: 1985 } }).seekers.looking).toEqual(["idol"]);
  });

  it("brings back whom a team signed, and retires the rest as they were", () => {
    const { market, seekers } = seek(gone);
    const after = settleComebacks(
      { ...market, contracts: [contract], events: [signed] },
      gone,
      YEAR,
      seekers.looking,
    );
    expect(after.comebacks).toEqual({ star: YEAR + 1 });
    expect(after.retired).toEqual({ idol: last, plain: last });
    expect(after.retirementAges.idol).toBe(gone.retirementAges.idol);
    expect(after.retirementAges.star).toBe(market.retirementAges.star);
    expect(after.events).toEqual([{ ...signed, kind: "unretired" }, signed]);
  });
});
