import { describe, expect, it } from "vitest";
import { createRng, createRngFromSource } from "../rng/index.js";
import type { Rng } from "../rng/types.js";
import { MARKET_CONSTANTS, type MarketConstants, type RumourConstants } from "./constants.js";
import { emptyMarket } from "./market.js";
import {
  type LongShotInputs,
  longShotRng,
  longShots,
  type RumourInputs,
  retirementTalkOdds,
  rumourOutcome,
  rumourRng,
  type SackTalkInputs,
  sackTalk,
  sackTalkOdds,
  sackTalkRng,
  seasonRumours,
} from "./rumours.js";
import type { TickLog } from "./seasonMarket.js";
import type { MarketEvent, Rumour } from "./types.js";

/** A generator that returns `value` on every draw. */
function fixed(value: number): Rng {
  return createRngFromSource({ next: () => value, getState: () => [0, 0, 0, 0] });
}

/** Our own values throughout: every chance off, retirement eras of our own. */
const OFF: RumourConstants = {
  talkOdds: 0,
  talkRange: 10,
  retirementOdds: { atYoungest: 0, atOldest: 0 },
  comebackOdds: { looking: 0, idle: 0 },
  entryOdds: 0,
  earlyShare: 0.4,
  sackTalk: { from: 10, full: 30, odds: 0 },
  longShots: { perSeason: 0, gapFrom: 10, gapTo: 40, until: 0.5 },
};

function config(rumours: Partial<RumourConstants> = {}): MarketConstants {
  return {
    ...MARKET_CONSTANTS,
    rumours: { ...OFF, ...rumours },
    retirement: {
      eraAge: 30,
      eras: [
        { from: 1900, youngest: 40, oldest: 45 },
        { from: 2000, youngest: 30, oldest: 35 },
      ],
      lateSeasons: 0,
      giveUpFrom: 99,
      giveUpOdds: 0,
      raceOn: { odds: 0, until: 1, keep: 1 },
      comeback: {
        after: 2,
        until: 4,
        under: 42,
        reputationFrom: 50,
        reputationFull: 80,
        odds: 0.5,
        seasons: 3,
      },
    },
  };
}

const YEAR = 1990;
const ROUNDS = 10;

function inputs(over: Partial<RumourInputs> = {}): RumourInputs {
  return {
    year: YEAR,
    afterRace: ROUNDS,
    drivers: [],
    ...over,
  };
}

function tick(
  afterRace: number,
  refusals: readonly { driverId: string; teamId: string }[] = [],
  approaches: readonly { driverId: string; teamId: string; odds?: number }[] = [],
): TickLog {
  return {
    afterRace,
    teamPremium: 0,
    driverPremium: 0,
    unsigned: 0,
    soundings: [],
    favourites: [],
    refusals: refusals.map((r) => ({ ...r, prestige: 0, bar: 0 })),
    approaches: approaches.map((a) => ({ odds: 1, ...a })),
  };
}

/** A season's turns: its ticks, and the year's market events. */
const turnsOf = (ticks: readonly TickLog[], events: readonly MarketEvent[] = []) => ({
  ticks,
  market: { ...emptyMarket(YEAR), events },
});

const run = (
  ticks: readonly TickLog[],
  over: Partial<RumourInputs>,
  rng: Rng,
  constants: MarketConstants,
  events: readonly MarketEvent[] = [],
) => seasonRumours(turnsOf(ticks, events), inputs(over), rng, constants);

describe("rumourRng", () => {
  it("is the same stream for the same seed, and not the race stream", () => {
    const a = rumourRng(42);
    const b = rumourRng(42);
    const draws = [a.next(), a.next(), a.next()];
    expect([b.next(), b.next(), b.next()]).toEqual(draws);
    const race = createRng(42);
    expect([race.next(), race.next(), race.next()]).not.toEqual(draws);
  });
});

describe("seasonRumours: talk", () => {
  const ticks = [
    tick(2, [{ driverId: "ace", teamId: "big" }]),
    tick(
      4,
      [{ driverId: "ace", teamId: "big" }],
      [
        { driverId: "ace", teamId: "big" },
        { driverId: "ace", teamId: "mid" },
      ],
    ),
    tick(6, [{ driverId: "fair", teamId: "mid" }]),
  ];

  it("makes one rumour at most per driver and team, stamped at the first tick that logged it", () => {
    const rumours = run(ticks, {}, fixed(0.5), config({ talkOdds: 1 }));
    expect(rumours).toEqual([
      { kind: "move", year: YEAR, afterRace: 2, driverId: "ace", teamId: "big" },
      { kind: "move", year: YEAR, afterRace: 4, driverId: "ace", teamId: "mid" },
      { kind: "move", year: YEAR, afterRace: 6, driverId: "fair", teamId: "mid" },
    ]);
  });

  it("draws once a pair, so the odds are applied to each pair and no more", () => {
    let draws = 0;
    const counting = createRngFromSource({
      next: () => {
        draws += 1;
        return 0.5;
      },
      getState: () => [0, 0, 0, 0],
    });
    run(ticks, {}, counting, config({ talkOdds: 1 }));
    expect(draws).toBe(3);
  });

  it("lets a draw at or past the odds keep the talk quiet", () => {
    const quiet = run(ticks, {}, fixed(0.5), config({ talkOdds: 0.5 }));
    expect(quiet).toEqual([]);
    const loud = run(ticks, {}, fixed(0.4999), config({ talkOdds: 0.5 }));
    expect(loud).toHaveLength(3);
  });

  it("makes no rumour at all with every chance at 0, whatever the draw", () => {
    const everything = inputs({
      drivers: [{ driverId: "old", birthYear: 1950, age: 90 }],
    });
    for (const value of [0, 0.5, 0.999]) {
      expect(seasonRumours(turnsOf(ticks), everything, fixed(value), config())).toEqual([]);
    }
  });
});

describe("seasonRumours: retirement", () => {
  // Under our eras, born 1960 reads the first (youngest 40), born 1980 the second (30).
  const drivers = [
    { driverId: "d", birthYear: 1980, age: 39 },
    { driverId: "a", birthYear: 1960, age: 40 },
    { driverId: "b", birthYear: 1960, age: 39 },
    { driverId: "e", birthYear: 1980, age: 29 },
    { driverId: "c", birthYear: 1980, age: 30 },
  ];

  it("rumours only drivers at or past their own era's youngest age", () => {
    const rumours = run(
      [],
      { drivers },
      fixed(0.5),
      config({ retirementOdds: { atYoungest: 1, atOldest: 1 } }),
    );
    const ids = rumours.map((rumour) => ("driverId" in rumour ? rumour.driverId : "")).sort();
    expect(ids).toEqual(["a", "c", "d"]);
    expect(rumours.every((rumour) => rumour.kind === "retire")).toBe(true);
  });

  it("draws in id order whatever the order listed, one draw a candidate", () => {
    const draws: number[] = [];
    const values = [0.9, 0.1, 0.5, 0.9];
    const rng = createRngFromSource({
      next: () => values[draws.push(0) - 1] ?? 0.9,
      getState: () => [0, 0, 0, 0],
    });
    const rumours = run(
      [],
      { drivers },
      rng,
      config({ retirementOdds: { atYoungest: 0.5, atOldest: 0.5 } }),
    );
    // Candidates in id order: a, c, d. Only the second draw clears the odds, and the rumour takes a draw for its stamp.
    expect(draws).toHaveLength(4);
    expect(rumours.map((rumour) => ("driverId" in rumour ? rumour.driverId : ""))).toEqual(["c"]);
  });

  it("rumours no one with 0 odds", () => {
    expect(
      run([], { drivers }, fixed(0), config({ retirementOdds: { atYoungest: 0, atOldest: 0 } })),
    ).toEqual([]);
  });
});

describe("retirementTalkOdds", () => {
  const era = { from: 1950, youngest: 30, oldest: 40 };
  const odds = { atYoungest: 0.2, atOldest: 0.6 };

  it("is none under the era's youngest age, then rises evenly to its oldest and stays there", () => {
    expect(retirementTalkOdds(29, era, odds)).toBe(0);
    expect(retirementTalkOdds(30, era, odds)).toBeCloseTo(0.2);
    expect(retirementTalkOdds(35, era, odds)).toBeCloseTo(0.4);
    expect(retirementTalkOdds(40, era, odds)).toBeCloseTo(0.6);
    expect(retirementTalkOdds(45, era, odds)).toBeCloseTo(0.6);
  });
});

describe("seasonRumours: comebacks", () => {
  const comebacks = { looking: ["star"], idle: ["champ"] };
  const talk = { comebackOdds: { looking: 0.8, idle: 0.2 } };
  const signed = (afterRace: number): MarketEvent[] => [
    {
      year: YEAR,
      afterRace,
      kind: "signed",
      driverId: "star",
      teamId: "big",
      lastSeason: YEAR + 1,
    },
  ];
  const named = (rumours: readonly Rumour[]) =>
    rumours.map((rumour) => [rumour.kind, "driverId" in rumour ? rumour.driverId : ""]);

  it("talks of a star looking for a drive at one chance, one who could at another", () => {
    expect(named(run([], { comebacks }, fixed(0.1), config(talk)))).toEqual([
      ["comeback", "champ"],
      ["comeback", "star"],
    ]);
    expect(named(run([], { comebacks }, fixed(0.5), config(talk)))).toEqual([["comeback", "star"]]);
    expect(run([], { comebacks }, fixed(0.9), config(talk))).toEqual([]);
  });

  it("says nothing of one already signed by the time the talk would surface", () => {
    const { earlyShare } = config().rumours;
    const last = Math.floor(earlyShare * ROUNDS);
    for (const draw of [0, 0.4, 0.79]) {
      const early = run([], { comebacks }, fixed(draw), config(talk), signed(1));
      expect(named(early)).not.toContainEqual(["comeback", "star"]);
      const late = run([], { comebacks }, fixed(draw), config(talk), signed(last + 1));
      expect(named(late)).toContainEqual(["comeback", "star"]);
    }
  });
});

describe("seasonRumours: when they surface", () => {
  const busy = {
    drivers: [
      { driverId: "x", birthYear: 1950, age: 50 },
      { driverId: "y", birthYear: 1950, age: 50 },
    ],
  };
  const all = { retirementOdds: { atYoungest: 1, atOldest: 1 }, talkOdds: 1 };

  it("stamps retirement rumours within 1 and the early share, never the last race", () => {
    for (const earlyShare of [0.2, 0.4, 1]) {
      for (const rounds of [2, 5, 10, 24]) {
        const last = Math.min(Math.floor(earlyShare * rounds), rounds - 1);
        for (let seed = 1; seed <= 30; seed += 1) {
          const rumours = run(
            [],
            { ...busy, afterRace: rounds },
            createRng(seed),
            config({ ...all, earlyShare }),
          );
          expect(rumours.length).toBeGreaterThan(0);
          for (const rumour of rumours) {
            expect(rumour.afterRace).toBeGreaterThanOrEqual(last < 1 ? 0 : 1);
            expect(rumour.afterRace).toBeLessThanOrEqual(Math.max(last, 0));
            expect(rumour.afterRace).toBeLessThan(rounds);
          }
        }
      }
    }
  });

  it("stamps 0, before the first race, when the early share holds no whole race", () => {
    const rumours = run(
      [],
      { ...busy, afterRace: 3 },
      fixed(0.5),
      config({ ...all, earlyShare: 0.2 }),
    );
    expect(rumours.length).toBeGreaterThan(0);
    expect(rumours.every((rumour) => rumour.afterRace === 0)).toBe(true);
    const single = run(
      [],
      { ...busy, afterRace: 1 },
      fixed(0.5),
      config({ ...all, earlyShare: 1 }),
    );
    expect(single.every((rumour) => rumour.afterRace === 0)).toBe(true);
  });

  it("reaches both ends of the early range", () => {
    const rounds = 10;
    const last = Math.min(Math.floor(OFF.earlyShare * rounds), rounds - 1);
    const at = (value: number) =>
      run([], { ...busy, afterRace: rounds }, fixed(value), config(all))
        .filter((rumour) => rumour.kind !== "move")
        .map((rumour) => rumour.afterRace);
    expect(new Set(at(0))).toEqual(new Set([1]));
    expect(new Set(at(0.999_999_999))).toEqual(new Set([last]));
  });

  it("lists rumours in the order they surface, talk at its tick among the early ones", () => {
    const ticks = [
      tick(1, [{ driverId: "x", teamId: "a" }]),
      tick(9, [{ driverId: "y", teamId: "b" }]),
    ];
    for (let seed = 1; seed <= 20; seed += 1) {
      const rumours = run(ticks, { ...busy, afterRace: 12 }, createRng(seed), config(all));
      const stamps = rumours.map((rumour) => rumour.afterRace);
      expect(stamps).toEqual([...stamps].sort((a, b) => a - b));
      expect(rumours.filter((rumour) => rumour.kind === "move").map((r) => r.afterRace)).toEqual([
        1, 9,
      ]);
    }
  });

  it("carries the year on every rumour", () => {
    const rumours = run([], busy, fixed(0.5), config(all));
    expect(rumours.every((rumour) => rumour.year === YEAR)).toBe(true);
  });
});

describe("rumourOutcome", () => {
  const event = (
    kind: MarketEvent["kind"],
    driverId: string,
    teamId: string,
    afterRace: number,
    year = YEAR,
  ): MarketEvent => ({ year, afterRace, kind, driverId, teamId, lastSeason: year + 1 });
  const move = (afterRace: number): Rumour => ({
    kind: "move",
    year: YEAR,
    afterRace,
    driverId: "ace",
    teamId: "big",
  });
  const outcome = (rumour: Rumour, events: readonly MarketEvent[], nextTeams: string[] = []) =>
    rumourOutcome(rumour, events, ROUNDS, nextTeams);

  describe("a move", () => {
    it("comes true when he signs with the team, at that signing's stamp", () => {
      expect(outcome(move(3), [event("signed", "ace", "big", 6)])).toEqual({
        cameTrue: true,
        afterRace: 6,
      });
    });

    it("counts a renewal, and a signing at the very stamp of the rumour", () => {
      expect(outcome(move(3), [event("renewed", "ace", "big", 3)])).toEqual({
        cameTrue: true,
        afterRace: 3,
      });
    });

    it("ignores a signing before the rumour, fizzling at the season's end", () => {
      expect(outcome(move(5), [event("signed", "ace", "big", 4)])).toEqual({
        cameTrue: false,
        afterRace: ROUNDS,
      });
    });

    it("fizzles at his first signing elsewhere from then on", () => {
      expect(
        outcome(move(3), [
          event("signed", "ace", "mid", 8),
          event("signed", "ace", "small", 5),
          event("signed", "ace", "small", 2),
        ]),
      ).toEqual({ cameTrue: false, afterRace: 5 });
    });

    it("fizzles at his renewal with another team, or at his retirement, whichever comes first", () => {
      expect(outcome(move(3), [event("renewed", "ace", "mid", 4)])).toEqual({
        cameTrue: false,
        afterRace: 4,
      });
      expect(
        outcome(move(3), [event("retired", "ace", "mid", 6), event("signed", "ace", "x", 9)]),
      ).toEqual({ cameTrue: false, afterRace: 6 });
    });

    it("fizzles at the season's end when nothing happens to him", () => {
      expect(outcome(move(3), [])).toEqual({ cameTrue: false, afterRace: ROUNDS });
    });

    it("is not ended by a release or sacking, only by a signing or a retirement", () => {
      expect(
        outcome(move(3), [event("released", "ace", "mid", 4), event("sacked", "ace", "mid", 5)]),
      ).toEqual({ cameTrue: false, afterRace: ROUNDS });
    });

    it("reads only his own events of its own year", () => {
      expect(
        outcome(move(3), [
          event("signed", "prost", "big", 5),
          event("signed", "ace", "big", 5, YEAR - 1),
          event("signed", "ace", "big", 5, YEAR + 1),
        ]),
      ).toEqual({ cameTrue: false, afterRace: ROUNDS });
    });

    it("does not depend on the order the events are listed in", () => {
      const events = [event("signed", "ace", "big", 8), event("signed", "ace", "mid", 4)];
      expect(outcome(move(3), events)).toEqual(outcome(move(3), [...events].reverse()));
    });
  });

  describe("a comeback", () => {
    const rumour: Rumour = { kind: "comeback", year: YEAR, afterRace: 2, driverId: "star" };
    const back = (kind: "unretired" | "retired"): MarketEvent => ({
      year: YEAR,
      afterRace: 6,
      kind,
      driverId: "star",
      teamId: "big",
      lastSeason: YEAR + 1,
    });

    it("comes true when he signs out of retirement, else fizzles at the season's end", () => {
      expect(rumourOutcome(rumour, [back("unretired")], ROUNDS, [])).toEqual({
        cameTrue: true,
        afterRace: 6,
      });
      for (const events of [[], [back("retired")]]) {
        expect(rumourOutcome(rumour, events, ROUNDS, [])).toEqual({
          cameTrue: false,
          afterRace: ROUNDS,
        });
      }
    });
  });

  describe("a retirement", () => {
    const retire = (afterRace: number): Rumour => ({
      kind: "retire",
      year: YEAR,
      afterRace,
      driverId: "ace",
    });

    it("comes true at the retirement's stamp", () => {
      expect(outcome(retire(2), [event("retired", "ace", "big", 6)])).toEqual({
        cameTrue: true,
        afterRace: 6,
      });
      expect(outcome(retire(2), [event("retired", "ace", "big", ROUNDS)])).toEqual({
        cameTrue: true,
        afterRace: ROUNDS,
      });
    });

    it("fizzles at the season's end when he does not retire, or retired before the rumour", () => {
      expect(outcome(retire(2), [event("signed", "ace", "big", 6)])).toEqual({
        cameTrue: false,
        afterRace: ROUNDS,
      });
      expect(outcome(retire(5), [event("retired", "ace", "big", 4)])).toEqual({
        cameTrue: false,
        afterRace: ROUNDS,
      });
    });
  });

  describe("a fold or an entry", () => {
    const fold: Rumour = { kind: "fold", year: YEAR, afterRace: 2, teamId: "low" };
    const enter: Rumour = { kind: "enter", year: YEAR, afterRace: 2, teamId: "new" };

    it("settles at the season's end, a fold true iff the team is gone next season", () => {
      expect(outcome(fold, [], ["top"])).toEqual({ cameTrue: true, afterRace: ROUNDS });
      expect(outcome(fold, [], ["top", "low"])).toEqual({ cameTrue: false, afterRace: ROUNDS });
    });

    it("settles an entry true iff the team races next season", () => {
      expect(outcome(enter, [], ["top", "new"])).toEqual({ cameTrue: true, afterRace: ROUNDS });
      expect(outcome(enter, [], ["top"])).toEqual({ cameTrue: false, afterRace: ROUNDS });
    });

    it("never reads events", () => {
      const noise = [event("retired", "low", "low", 3), event("signed", "x", "new", 3)];
      expect(outcome(fold, noise, ["top"]).cameTrue).toBe(true);
      expect(outcome(enter, noise, ["top"]).cameTrue).toBe(false);
    });

    describe("with the year's folds", () => {
      const folds = [{ year: YEAR, afterRace: 4, teamId: "low" }];
      const withFolds = (rumour: Rumour, nextTeams: string[], list = folds) =>
        rumourOutcome(rumour, [], ROUNDS, nextTeams, list);

      it("comes true at the race the team announced after, not the season's end", () => {
        expect(withFolds(fold, ["top"])).toEqual({ cameTrue: true, afterRace: 4 });
      });

      it("fizzles at the season's end for a team that does not fold", () => {
        const talk: Rumour = { kind: "fold", year: YEAR, afterRace: 2, teamId: "top" };
        expect(withFolds(talk, ["top"])).toEqual({ cameTrue: false, afterRace: ROUNDS });
      });

      it("matches a fold on the year as well as the team", () => {
        const other = [{ year: YEAR - 1, afterRace: 4, teamId: "low" }];
        expect(withFolds(fold, ["top"], other)).toEqual({ cameTrue: true, afterRace: ROUNDS });
        expect(withFolds(fold, ["top", "low"], other)).toEqual({
          cameTrue: false,
          afterRace: ROUNDS,
        });
      });
    });
  });
});

describe("seasonRumours: talk that is already news", () => {
  const signing = (
    kind: MarketEvent["kind"],
    driverId: string,
    teamId: string,
    afterRace: number,
    year = YEAR,
  ): MarketEvent => ({ year, afterRace, kind, driverId, teamId, lastSeason: year + 1 });
  const talkOnly = (): MarketConstants => {
    const base = config();
    return { ...base, rumours: { ...base.rumours, talkOdds: 1 } };
  };

  it("drops talk about a driver who signs anywhere at the same tick, drawing nothing for it", () => {
    for (const kind of ["signed", "renewed"] as const) {
      for (const team of ["t1", "t2"]) {
        let draws = 0;
        const rng = createRngFromSource({
          next: () => {
            draws += 1;
            return 0;
          },
          getState: () => [0, 0, 0, 0],
        });
        const rumours = run([tick(3, [{ driverId: "a", teamId: "t1" }])], {}, rng, talkOnly(), [
          signing(kind, "a", team, 3),
        ]);
        expect(rumours).toEqual([]);
        expect(draws).toBe(0);
      }
    }
  });

  it("keeps talk when his signing comes at another tick, or in another year", () => {
    for (const event of [
      signing("signed", "a", "t2", 4),
      signing("signed", "a", "t2", 3, YEAR - 1),
    ]) {
      const rumours = run([tick(3, [{ driverId: "a", teamId: "t1" }])], {}, fixed(0), talkOnly(), [
        event,
      ]);
      expect(rumours).toHaveLength(1);
    }
  });

  it("lets the same pair surface at a later tick once the first was dropped", () => {
    const rumours = run(
      [tick(3, [{ driverId: "a", teamId: "t1" }]), tick(5, [], [{ driverId: "a", teamId: "t1" }])],
      {},
      fixed(0),
      talkOnly(),
      [signing("signed", "a", "t2", 3)],
    );
    expect(rumours.map((r) => r.afterRace)).toEqual([5]);
  });
});

describe("seasonRumours: talk follows how close the deal came", () => {
  const RANGE = 10;
  const ODDS = 0.8;
  const BUYOUT = 0.5;
  const constants = (): MarketConstants => {
    const base = config({ talkOdds: ODDS, talkRange: RANGE });
    return { ...base, poaching: { ...base.poaching, odds: BUYOUT } };
  };
  const refused = (short: number): TickLog => ({
    ...tick(3),
    refusals: [{ driverId: "ace", teamId: "big", prestige: 50, bar: 50 + short }],
  });
  const approached = (odds: number): TickLog => ({
    ...tick(3),
    approaches: [{ driverId: "ace", teamId: "big", odds }],
  });
  const counted = () => {
    let draws = 0;
    const rng = createRngFromSource({
      next: () => {
        draws += 1;
        return 0.5;
      },
      getState: () => [0, 0, 0, 0],
    });
    return { rng, draws: () => draws };
  };
  const talked = (ticks: TickLog[], draw: number) =>
    run(ticks, {}, fixed(draw), constants()).length;

  it("talks at the full chance for an offer turned down by no margin", () => {
    expect(talked([refused(0)], ODDS - 0.01)).toBe(1);
    expect(talked([refused(0)], ODDS + 0.01)).toBe(0);
  });

  it("talks at the full chance of a team sounding a driver out, once a pair", () => {
    const sounded = (afterRace: number): TickLog => ({
      ...tick(afterRace),
      soundings: [{ driverId: "ace", teamId: "big" }],
    });
    expect(run([sounded(3), sounded(5)], {}, fixed(ODDS - 0.01), constants())).toEqual([
      { kind: "move", year: YEAR, afterRace: 3, driverId: "ace", teamId: "big" },
    ]);
    expect(talked([sounded(3)], ODDS + 0.01)).toBe(0);
  });

  it("talks less the further short of his bar the offer fell, in proportion to the range", () => {
    const chance = (short: number) => ODDS * (1 - short / RANGE);
    for (const short of [2, 5, 8]) {
      expect(talked([refused(short)], chance(short) - 0.01)).toBe(1);
      expect(talked([refused(short)], chance(short) + 0.01)).toBe(0);
    }
  });

  it("never talks when the offer fell the whole range short or more, drawing nothing", () => {
    for (const short of [RANGE, RANGE * 3]) {
      const { rng, draws } = counted();
      expect(run([refused(short)], {}, rng, constants())).toEqual([]);
      expect(draws()).toBe(0);
      expect(talked([refused(short)], 0)).toBe(0);
    }
  });

  it("talks about an approach in proportion to its buy-out odds over the best", () => {
    const chance = (odds: number) => ODDS * (odds / BUYOUT);
    for (const odds of [BUYOUT / 4, BUYOUT / 2]) {
      expect(talked([approached(odds)], chance(odds) - 0.01)).toBe(1);
      expect(talked([approached(odds)], chance(odds) + 0.01)).toBe(0);
    }
  });

  it("talks at no more than the full chance, whatever the odds", () => {
    expect(talked([approached(BUYOUT)], ODDS - 0.01)).toBe(1);
    expect(talked([approached(BUYOUT * 5)], ODDS + 0.01)).toBe(0);
  });

  it("draws nothing and says nothing for an approach with no chance, or with buy-outs off", () => {
    const { rng, draws } = counted();
    expect(run([approached(0)], {}, rng, constants())).toEqual([]);
    const off = { ...constants(), poaching: { ...constants().poaching, odds: 0 } };
    expect(run([approached(0.4)], {}, rng, off)).toEqual([]);
    expect(draws()).toBe(0);
    expect(run([approached(0.4)], {}, fixed(0), off)).toEqual([]);
  });

  it("talks about a nearer deal at least as often as a further one, for every draw", () => {
    for (let draw = 0; draw < 1; draw += 0.05) {
      expect(talked([refused(2)], draw)).toBeGreaterThanOrEqual(talked([refused(6)], draw));
      expect(talked([approached(0.4)], draw)).toBeGreaterThanOrEqual(
        talked([approached(0.1)], draw),
      );
    }
  });
});

describe("seasonRumours: a new team nobody has heard of", () => {
  const always = config({ talkOdds: 1 });
  const offer = { driverId: "ace", teamId: "new" };
  const ticks = [tick(2, [offer]), tick(5, [offer])];

  it("links nobody with it before it was heard of, drawing nothing, and does from then on", () => {
    for (const [heard, expected] of [
      [1, [2]],
      [2, [2]],
      [3, [5]],
      [6, []],
    ] as const) {
      let draws = 0;
      const rng = createRngFromSource({
        next: () => {
          draws += 1;
          return 0;
        },
        getState: () => [0, 0, 0, 0],
      });
      const rumours = run(ticks, { heardOf: { new: heard } }, rng, always);
      expect(rumours.map((rumour) => rumour.afterRace)).toEqual(expected);
      expect(draws).toBe(expected.length);
    }
  });
});

describe("sackTalk", () => {
  const ODDS = { from: 10, full: 30, odds: 0.8 };
  const constants = config({ sackTalk: ODDS });
  const held = (driverId: string, lastSeason = YEAR + 1) => ({
    driverId,
    teamId: "big",
    firstSeason: YEAR,
    lastSeason,
    signedAt: 50,
  });
  /** One driver held into next season, his disappointment after each race in turn. */
  const his = (worsening: readonly number[], over: Partial<SackTalkInputs> = {}) => ({
    year: YEAR,
    ticks: worsening.map((points, index) => ({
      afterRace: index + 1,
      disappointment: { ace: points },
    })),
    seats: [{ driverId: "ace", teamId: "big" }],
    contracts: [held("ace")],
    events: [],
    owners: [],
    ...over,
  });

  it("is likelier the more disappointing he is, from nothing to the full odds", () => {
    expect(sackTalkOdds(ODDS.from, ODDS)).toBe(0);
    expect(sackTalkOdds((ODDS.from + ODDS.full) / 2, ODDS)).toBeCloseTo(ODDS.odds / 2);
    expect(sackTalkOdds(ODDS.full, ODDS)).toBeCloseTo(ODDS.odds);
    expect(sackTalkOdds(ODDS.full * 3, ODDS)).toBeCloseTo(ODDS.odds);
  });

  it("surfaces once, at the first race bad enough for his one draw", () => {
    expect(sackTalk(his([0, 20, 30, 40]), fixed(0.5), constants)).toEqual([
      { kind: "sack", year: YEAR, afterRace: 3, driverId: "ace", teamId: "big" },
    ]);
  });

  it("says nothing of a good season, however the draw falls, or past the odds", () => {
    expect(sackTalk(his([0, 5, 10]), fixed(0), constants)).toEqual([]);
    expect(sackTalk(his([40, 40]), fixed(0.9), constants)).toEqual([]);
  });

  it("names only a driver held into next season, and never an owner", () => {
    const bad = [40, 40];
    const none = [
      { contracts: [held("ace", YEAR)] },
      { contracts: [] },
      { contracts: [{ ...held("ace"), teamId: "other" }] },
      { owners: [{ driverId: "ace", teamId: "big" }] },
    ];
    for (const over of none) {
      expect(sackTalk(his(bad, over), fixed(0), constants)).toEqual([]);
    }
  });

  it("is not talk once his contract is cut, that race included", () => {
    const sacked = (afterRace: number) =>
      sackTalk(
        his([0, 40, 40], {
          events: [
            {
              year: YEAR,
              afterRace,
              kind: "sacked",
              driverId: "ace",
              teamId: "big",
              lastSeason: YEAR,
            },
          ],
        }),
        fixed(0),
        constants,
      );
    expect(sacked(2)).toEqual([]);
    expect(sacked(3)).toHaveLength(1);
  });

  it("draws nothing with the odds at 0, and has a stream of its own", () => {
    const never = createRngFromSource({
      next: () => {
        throw new Error("drew");
      },
      getState: () => [0, 0, 0, 0],
    });
    expect(sackTalk(his([90]), never, config())).toEqual([]);
    expect(sackTalkRng(3).next()).not.toBe(rumourRng(3).next());
    expect(sackTalkRng(3).next()).not.toBe(longShotRng(3).next());
  });
});

describe("longShots", () => {
  const LONG = { perSeason: 2, gapFrom: 20, gapTo: 50, until: 0.5 };
  const constants = config({ longShots: LONG });
  const prestige = { top: 90, mid: 60, low: 45, tail: 10 };
  const seats = Object.keys(prestige).map((teamId) => ({ driverId: `d-${teamId}`, teamId }));
  const base: LongShotInputs = {
    year: YEAR,
    afterRace: ROUNDS,
    seats,
    owners: [],
    prestige,
    open: Array.from({ length: ROUNDS }, (_, index) =>
      ["top", "low"].map((teamId) => ({ afterRace: index + 1, teamId })),
    ).flat(),
    events: [],
    rumours: [],
  };
  const SEEDS = Array.from({ length: 80 }, (_, index) => index + 1);
  /** Every story of every seed, as the moves they are. */
  const told = (over: Partial<LongShotInputs> = {}) =>
    SEEDS.flatMap((seed) => longShots({ ...base, ...over }, createRng(seed), constants)).flatMap(
      (rumour) => (rumour.kind === "move" ? [rumour] : []),
    );

  it("links a driver with an open team a long way from his own, marked, early enough", () => {
    const stories = told();
    expect(stories.length).toBeGreaterThan(0);
    const standing: Record<string, number> = prestige;
    for (const { driverId, teamId, afterRace, longShot } of stories) {
      expect(longShot).toBe(true);
      expect(["top", "low"]).toContain(teamId);
      const own = seats.find((seat) => seat.driverId === driverId)?.teamId ?? "";
      const gap = Math.abs((standing[own] ?? 0) - (standing[teamId] ?? 0));
      expect(gap).toBeGreaterThanOrEqual(LONG.gapFrom);
      expect(gap).toBeLessThanOrEqual(LONG.gapTo);
      expect(afterRace).toBeGreaterThanOrEqual(1);
      expect(afterRace).toBeLessThanOrEqual(LONG.until * ROUNDS);
    }
  });

  it("tells at most its number a season, no driver twice", () => {
    for (const seed of SEEDS) {
      const ids = longShots(base, createRng(seed), constants).map((r) =>
        "driverId" in r ? r.driverId : "",
      );
      expect(ids.length).toBeLessThanOrEqual(LONG.perSeason);
      expect(new Set(ids).size).toBe(ids.length);
    }
  });

  it("leaves out an owner, a driver with news of his own, a pair already linked and an unheard team", () => {
    expect(told().some((r) => r.driverId === "d-mid" && r.teamId === "top")).toBe(true);
    const owner = told({ owners: [{ driverId: "d-mid", teamId: "mid" }] });
    expect(owner.some((r) => r.driverId === "d-mid")).toBe(false);
    const news = told({
      events: [
        {
          year: YEAR,
          afterRace: 1,
          kind: "renewed",
          driverId: "d-mid",
          teamId: "mid",
          lastSeason: YEAR + 1,
        },
      ],
    });
    expect(news.some((r) => r.driverId === "d-mid")).toBe(false);
    const linked = told({
      rumours: [{ kind: "move", year: YEAR, afterRace: 1, driverId: "d-mid", teamId: "top" }],
    });
    expect(linked.some((r) => r.driverId === "d-mid" && r.teamId === "top")).toBe(false);
    const heard = 4;
    const unheard = told({ heardOf: { top: heard } }).filter((r) => r.teamId === "top");
    expect(unheard.length).toBeGreaterThan(0);
    expect(unheard.every((r) => r.afterRace >= heard)).toBe(true);
  });

  it("tells none at 0 a season, or with no seat open", () => {
    expect(longShots(base, fixed(0), config())).toEqual([]);
    expect(told({ open: [] })).toEqual([]);
  });
});

describe("rumourOutcome: sackings and announcements", () => {
  const sack: Rumour = { kind: "sack", year: YEAR, afterRace: 3, driverId: "ace", teamId: "big" };
  const event = (kind: MarketEvent["kind"], afterRace: number, teamId = "big"): MarketEvent => ({
    year: YEAR,
    afterRace,
    kind,
    driverId: "ace",
    teamId,
    lastSeason: YEAR,
  });

  it("settles talk of a sacking when he leaves the team: true only sacked or paid off", () => {
    for (const [kind, cameTrue] of [
      ["sacked", true],
      ["paidOff", true],
      ["poached", false],
      ["retired", false],
      ["released", false],
    ] as const) {
      expect(rumourOutcome(sack, [event(kind, 6)], ROUNDS, ["big"])).toEqual({
        cameTrue,
        afterRace: 6,
      });
    }
    expect(rumourOutcome(sack, [], ROUNDS, ["big"])).toEqual({
      cameTrue: false,
      afterRace: ROUNDS,
    });
  });

  it("settles a new team and a car cut when the team says so, matched on kind, team and year", () => {
    const enter: Rumour = { kind: "enter", year: YEAR, afterRace: 2, teamId: "new" };
    const carCut: Rumour = { kind: "carCut", year: YEAR, afterRace: 2, teamId: "low" };
    const announced = {
      entries: [{ year: YEAR, afterRace: 5, teamId: "new" }],
      carCuts: [{ year: YEAR, afterRace: 7, teamId: "low", seats: 1 }],
    };
    const outcome = (rumour: Rumour) =>
      rumourOutcome(rumour, [], ROUNDS, ["new", "low", "big"], [], announced);
    expect(outcome(enter)).toEqual({ cameTrue: true, afterRace: 5 });
    expect(outcome(carCut)).toEqual({ cameTrue: true, afterRace: 7 });
    const fizzled = { cameTrue: false, afterRace: ROUNDS };
    // An extra car is another kind of news: a cut settles no talk of one.
    expect(outcome({ ...carCut, kind: "extraCar" })).toEqual(fizzled);
    expect(outcome({ ...carCut, teamId: "big" })).toEqual(fizzled);
    expect(outcome({ ...carCut, year: YEAR - 1 })).toEqual(fizzled);
  });
});
