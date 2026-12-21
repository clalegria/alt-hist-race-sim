import { describe, expect, it } from "vitest";
import { MARKET_CONSTANTS, type MarketConstants, type StandingConstants } from "./constants.js";
import {
  NO_REPUTATIONS,
  newcomer,
  onScale,
  pairingShare,
  provisionalTitle,
  type ReputationSeason,
  type Reputations,
  reputationsBefore,
  type SeasonFigures,
  type SkillOf,
  type Standing,
  seasonConfidence,
  seasonReadings,
  seasonReputations,
  standingOf,
  type TeammateFigures,
  teamConfidence,
} from "./reputation.js";

// Made-up constants, so the rules are tested and no authored value is.
const STANDING: StandingConstants = {
  unknown: 40,
  skillMidpoint: 70,
  skillWeight: 0.5,
  seasonFloor: 10,
  winWeight: 50,
  poleWeight: 10,
  pointsWeight: 100,
  resultsSoftening: 0,
  resultsPull: 0.5,
  titleWeight: 20,
  titleStep: 0.5,
  titleKeep: 0.9,
  scale: { offset: 10, slope: 0.5, topKnee: 80, bottomKnee: 20 },
};
const C: MarketConstants = {
  contractLengthWeights: [1],
  signing: { orderNoise: 0, renewalBonus: 0, renewalLeanPerPlace: 0, renewalMinLean: 0.5 },
  reservation: {
    steepness: 1,
    driverStart: 0,
    driverEnd: 0,
    teamStart: 0,
    teamEnd: 0,
    patienceSpread: 0,
    retirementShare: 0.5,
    lateRetirementOdds: 0,
  },
  poaching: { topTeams: 3, gap: 15, premium: 5, qualityFrom: 0, qualityFull: 20, odds: 0 },
  newChallenge: { from: 5, odds: 0, perSeason: 0, discount: 10 },
  rookieAge: { eras: [{ from: 1950, age: 25 }], weight: 0, steepness: 2 },
  returns: { reluctance: 0, titleReluctance: 0, keep: 1 },
  nationality: { lean: 0 },
  partnerships: {
    looseShare: 0,
    youngSeasons: 0,
    youth: 0,
    promotion: 0,
    demotion: 0,
    away: 0,
    topTeams: 0,
    rookieLengthWeights: [1],
  },
  rumours: {
    talkOdds: 0,
    talkRange: 10,
    retirementOdds: 0,
    entryOdds: 0,
    earlyShare: 0.4,
  },
  folds: {
    announceShare: 0.75,
    lateOdds: 0,
    rumourOdds: 0,
    falseRumours: [{ from: 1950, perSeason: 0 }],
    falloff: 0.5,
    reluctance: 0,
  },
  reputation: STANDING,
  duels: {
    spread: 40,
    marginSoftening: 0,
    pull: 0.5,
    fullStake: 0.5,
    tierBonus: 0,
    tierDecay: 0.5,
    tierFloorShare: 0.3,
    tierSteepness: 1,
    keep: 0.8,
  },
  // No lift here, so the other rules are tested on their own; "rookies" sets one.
  rookies: { boost: 0, cushion: 0, floorShare: 0.4, secondSeason: 0.5 },
  headToHead: { race: 0.6, qualifying: 0.4, points: 0.25 },
  inSeason: { steepness: 2, sealedTitleShare: 0.5, teamClock: 1 },
  disappointment: {
    expectationScale: 10,
    teammateWeight: 50,
    sackFrom: 10,
    sackFull: 30,
    sackOdds: 0.5,
    renewalPenalty: 1,
    fedUpShare: 0.2,
  },
  prestige: STANDING,
  retirement: MARKET_CONSTANTS.retirement,
  careers: MARKET_CONSTANTS.careers,
};

const SKILL: SkillOf = { driver: () => 70, team: () => 70 };

const figures = (overrides: Partial<SeasonFigures> = {}): SeasonFigures => ({
  titles: 0,
  wins: 0,
  poles: 0,
  starts: 10,
  points: 0,
  ...overrides,
});

const season = (
  drivers: Record<string, SeasonFigures>,
  extra: {
    year?: number;
    teams?: Record<string, SeasonFigures>;
    teammates?: TeammateFigures[];
  } = {},
): ReputationSeason => ({
  year: extra.year ?? 2000,
  drivers,
  teams: extra.teams ?? {},
  teammates: extra.teammates ?? [],
});

const pairing = (a: string, b: string, points: [number, number], races = 10): TeammateFigures => ({
  teamId: "t",
  drivers: [a, b],
  races,
  points,
});

const after = (s: ReputationSeason, before: Reputations = NO_REPUTATIONS) =>
  seasonReputations(before, s, SKILL, C);
const total = (reps: Reputations, id: string) => {
  const standing = reps.drivers[id];
  if (standing === undefined) {
    throw new Error(`${id} has no standing`);
  }
  return standingOf(standing);
};

describe("newcomer", () => {
  it("starts at unknown at the midpoint skill, higher above it, lower below it", () => {
    expect(standingOf(newcomer(STANDING.skillMidpoint, STANDING))).toBe(STANDING.unknown);
    expect(standingOf(newcomer(90, STANDING))).toBeGreaterThan(STANDING.unknown);
    expect(standingOf(newcomer(50, STANDING))).toBeLessThan(STANDING.unknown);
  });

  it("reads a newcomer's skill in the year they first appear", () => {
    const asked: [string, number][] = [];
    const skill: SkillOf = {
      driver: (id, year) => {
        asked.push([id, year]);
        return 70;
      },
      team: () => 70,
    };
    const first = seasonReputations(
      NO_REPUTATIONS,
      season({ a: figures() }, { year: 1990 }),
      skill,
      C,
    );
    seasonReputations(first, season({ a: figures(), b: figures() }, { year: 1991 }), skill, C);
    expect(asked).toEqual([
      ["a", 1990],
      ["b", 1991],
    ]);
  });
});

describe("a season's results", () => {
  it("rank more wins, more poles and more points higher, all else equal", () => {
    for (const better of [{ wins: 3 }, { poles: 3 }, { points: 30 }]) {
      const reps = after(season({ a: figures(better), b: figures(), c: figures({ points: 10 }) }));
      expect(total(reps, "a")).toBeGreaterThan(total(reps, "b"));
    }
  });

  it("judge points as a share of the season's, so a bigger points scale earns nothing extra", () => {
    const small = after(season({ a: figures({ points: 10 }), b: figures({ points: 30 }) }));
    const big = after(season({ a: figures({ points: 100 }), b: figures({ points: 300 }) }));
    expect(total(big, "a")).toBeCloseTo(total(small, "a"), 9);
  });

  it("move a part-season driver less far from their head start than a full-season one", () => {
    const head = standingOf(newcomer(70, STANDING));
    const reps = after(
      season({
        full: figures({ starts: 10, wins: 5, points: 50 }),
        part: figures({ starts: 2, wins: 1, points: 10 }),
        rest: figures({ points: 40 }),
      }),
    );
    expect(total(reps, "part")).toBeGreaterThan(head);
    expect(total(reps, "full") - head).toBeGreaterThan(total(reps, "part") - head);
  });
});

describe("fading", () => {
  const champion = after(
    season({ a: figures({ titles: 1, wins: 6, points: 60 }), b: figures({ points: 40 }) }),
  );

  it("leaves someone absent from a season with their results, and fades their title", () => {
    const later = after(season({ b: figures({ points: 10 }) }, { year: 2001 }), champion);
    expect(later.drivers.a?.results).toBe(champion.drivers.a?.results);
    expect(later.drivers.a?.titles).toBeLessThan(champion.drivers.a?.titles ?? 0);
    expect(later.drivers.a?.titles).toBeGreaterThan(0);
  });

  it("fades a title more slowly than the results of the season that won it", () => {
    let reps = champion;
    for (let year = 2001; year <= 2005; year++) {
      reps = after(season({ a: figures(), b: figures({ points: 10 }) }, { year }), reps);
    }
    const resultsKept =
      ((reps.drivers.a?.results ?? 0) - STANDING.seasonFloor) /
      ((champion.drivers.a?.results ?? 0) - STANDING.seasonFloor);
    const titlesKept = (reps.drivers.a?.titles ?? 0) / (champion.drivers.a?.titles ?? 1);
    expect(titlesKept).toBeGreaterThan(resultsKept);
  });
});

describe("titles", () => {
  it("add less with each one won, and never nothing", () => {
    let reps = NO_REPUTATIONS;
    const gains: number[] = [];
    for (let year = 2000; year < 2004; year++) {
      const before = reps.drivers.a?.titles ?? 0;
      reps = after(season({ a: figures({ titles: 1, points: 10 }), b: figures() }, { year }), reps);
      gains.push((reps.drivers.a?.titles ?? 0) - before * STANDING.titleKeep);
    }
    for (let n = 1; n < gains.length; n++) {
      expect(gains[n]).toBeLessThan(gains[n - 1] ?? 0);
      expect(gains[n]).toBeGreaterThan(0);
    }
    expect(gains[0]).toBeCloseTo(STANDING.titleWeight, 9);
  });

  it("count a title after a long gap as the next one, not the first again", () => {
    const first = after(season({ a: figures({ titles: 1, points: 10 }), b: figures() }));
    let reps = first;
    for (let year = 2001; year <= 2010; year++) {
      reps = after(season({ a: figures(), b: figures({ points: 10 }) }, { year }), reps);
    }
    const before = reps.drivers.a?.titles ?? 0;
    const again = after(
      season({ a: figures({ titles: 1, points: 10 }), b: figures() }, { year: 2011 }),
      reps,
    );
    const gain = (again.drivers.a?.titles ?? 0) - before * STANDING.titleKeep;
    expect(gain).toBeLessThan(first.drivers.a?.titles ?? 0);
  });
});

describe("team-mates", () => {
  const level = after(season({ a: figures(), b: figures(), c: figures() }));
  /** A standing whose team-mate part is `duels`. */
  const withDuels = (duels: number): Standing => ({
    results: 30,
    titles: 0,
    duels,
    titlesWon: 0,
    seasons: 0,
  });

  /** One season of a against b, with c taking `others` points elsewhere. */
  const duel = (
    points: [number, number],
    before: Reputations = level,
    options: { others?: number; races?: number; b?: string } = {},
  ) => {
    const b = options.b ?? "b";
    return after(
      season(
        {
          a: figures({ points: points[0] }),
          [b]: figures({ points: points[1] }),
          c: figures({ points: options.others ?? 0 }),
        },
        { teammates: [pairing("a", b, points, options.races)] },
      ),
      before,
    );
  };
  const change = (reps: Reputations, before: Reputations, id: string) =>
    (reps.drivers[id]?.duels ?? 0) - (before.drivers[id]?.duels ?? 0) * C.duels.keep;

  it("move the two by equal and opposite amounts, and only when points tell them apart", () => {
    const reps = duel([12, 4]);
    expect(change(reps, level, "a")).toBeGreaterThan(0);
    expect(change(reps, level, "a") + change(reps, level, "b")).toBeCloseTo(0, 9);
    expect(change(duel([0, 0]), level, "a")).toBe(0);
    expect(change(duel([5, 5]), level, "a")).toBeCloseTo(0, 9);
  });

  it("raise a winner however far ahead they already were, short of what the margin says", () => {
    const start: Reputations = {
      drivers: { a: withDuels(5), b: withDuels(-5), c: withDuels(0) },
      teams: {},
    };
    expect(change(duel([15, 5], start), start, "a")).toBeGreaterThan(0);
  });

  it("pull two team-mates who tie towards each other", () => {
    const start: Reputations = {
      drivers: { a: withDuels(0), b: withDuels(30), c: withDuels(0) },
      teams: {},
    };
    const reps = duel([10, 10], start);
    const gap = (reps.drivers.b?.duels ?? 0) - (reps.drivers.a?.duels ?? 0);
    expect(gap).toBeLessThan(30 * C.duels.keep);
    expect(gap).toBeGreaterThan(0);
  });

  it("count a wider margin for more than a narrow one", () => {
    expect(change(duel([18, 2]), level, "a")).toBeGreaterThan(change(duel([11, 9]), level, "a"));
  });

  it("count beating a team-mate who beat theirs for more than beating one who lost", () => {
    const start: Reputations = {
      drivers: { a: withDuels(0), strong: withDuels(20), weak: withDuels(-20), c: withDuels(0) },
      teams: {},
    };
    const beat = (b: string) => duel([10, 5], start, { b }).drivers.a?.duels ?? 0;
    expect(beat("strong")).toBeGreaterThan(beat("weak"));
  });

  it("count a duel for the points at stake: 1-0 at the back for less than 30-0", () => {
    const others = 1000;
    const small = change(duel([1, 0], level, { others }), level, "a");
    const large = change(duel([30, 0], level, { others }), level, "a");
    expect(large).toBeGreaterThan(small);
    expect(small).toBeGreaterThan(0);
  });

  it("count a duel the same at any team once the two take enough of the season's points", () => {
    // Both whitewashes, both past `fullStake` of the season's points.
    const midfield = change(duel([60, 0], level, { others: 10 }), level, "a");
    const front = change(duel([60, 0]), level, "a");
    expect(midfield).toBeCloseTo(front, 9);
  });

  it("count a whitewash for less with softening, a close duel almost the same", () => {
    const soft: MarketConstants = { ...C, duels: { ...C.duels, marginSoftening: 0.4 } };
    const gainOf = (points: [number, number], constants: MarketConstants) =>
      seasonReputations(
        level,
        season(
          { a: figures({ points: points[0] }), b: figures({ points: points[1] }), c: figures() },
          { teammates: [pairing("a", "b", points)] },
        ),
        SKILL,
        constants,
      ).drivers.a?.duels ?? 0;
    const whitewash = gainOf([20, 0], soft) / gainOf([20, 0], C);
    const close = gainOf([11, 9], soft) / gainOf([11, 9], C);
    expect(whitewash).toBeLessThan(close);
    expect(close).toBeGreaterThan(0.9);
    expect(gainOf([20, 0], soft)).toBeGreaterThan(gainOf([15, 5], soft));
  });

  it("count a short spell together for less than a full season", () => {
    const spell = (races: number) => change(duel([9, 1], level, { races }), level, "a");
    expect(spell(10)).toBeGreaterThan(spell(3));
    expect(spell(3)).toBeGreaterThan(0);
  });
});

describe("the tier bonus", () => {
  const TIERED: MarketConstants = { ...C, duels: { ...C.duels, tierBonus: 10, pull: 0 } };
  const named = (results: number): Standing => ({
    results,
    titles: 0,
    duels: 0,
    titlesWon: 0,
    seasons: 0,
  });
  // top leads the order, then mid, then low; a is the newcomer-level driver.
  const start: Reputations = {
    drivers: { top: named(90), mid: named(60), low: named(20), a: named(30) },
    teams: {},
  };
  const gain = (rival: string, points: [number, number]) =>
    seasonReputations(
      start,
      season(
        {
          a: figures({ points: points[0] }),
          [rival]: figures({ points: points[1] }),
          ...Object.fromEntries(
            ["top", "mid", "low"].filter((id) => id !== rival).map((id) => [id, figures()]),
          ),
        },
        { teammates: [pairing("a", rival, points)] },
      ),
      SKILL,
      TIERED,
    ).drivers.a?.duels ?? 0;

  it("pays more for matching a team-mate higher in the order", () => {
    expect(gain("top", [10, 10])).toBeGreaterThan(gain("mid", [10, 10]));
    expect(gain("mid", [10, 10])).toBeGreaterThan(gain("low", [10, 10]));
  });

  it("pays more for beating them than matching them, and nothing for being crushed", () => {
    expect(gain("top", [15, 5])).toBeGreaterThan(gain("top", [10, 10]));
    expect(gain("top", [1, 19])).toBe(0);
  });

  it("falls away faster below matching the steeper it is, and pays matching and beating the same", () => {
    const steep: MarketConstants = { ...TIERED, duels: { ...TIERED.duels, tierSteepness: 2 } };
    const steepGain = (points: [number, number]) =>
      seasonReputations(
        start,
        season(
          {
            a: figures({ points: points[0] }),
            top: figures({ points: points[1] }),
            mid: figures(),
            low: figures(),
          },
          { teammates: [pairing("a", "top", points)] },
        ),
        SKILL,
        steep,
      ).drivers.a?.duels ?? 0;
    // 8-12 is 40% of the pair's points: half way from the floor to matching.
    expect(steepGain([8, 12])).toBeLessThan(gain("top", [8, 12]));
    expect(steepGain([8, 12])).toBeGreaterThan(0);
    expect(steepGain([10, 10])).toBeCloseTo(gain("top", [10, 10]), 9);
    expect(steepGain([15, 5])).toBeCloseTo(gain("top", [15, 5]), 9);
  });
});

describe("rookies", () => {
  const LIFTED: MarketConstants = {
    ...C,
    rookies: { boost: 0.5, cushion: 0.5, floorShare: 0.4, secondSeason: 0.5 },
  };
  const veteran = (results: number, seasons: number): Standing => ({
    results,
    titles: 0,
    duels: 0,
    titlesWon: 0,
    seasons,
  });
  /**
   * How far a's standing moves in one season against b, a having raced
   * `seasons` before, from `results`, with or without the lift.
   */
  const moved = (
    points: [number, number],
    options: { seasons?: number; results?: number; lift?: boolean; others?: number } = {},
  ) => {
    const before: Reputations = {
      drivers: {
        a: veteran(options.results ?? 40, options.seasons ?? 0),
        b: veteran(40, 5),
        c: veteran(40, 5),
      },
      teams: {},
    };
    const reps = seasonReputations(
      before,
      season(
        {
          a: figures({ points: points[0] }),
          b: figures({ points: points[1] }),
          c: figures({ points: options.others ?? 0 }),
        },
        { teammates: [pairing("a", "b", points)] },
      ),
      SKILL,
      options.lift === false ? C : LIFTED,
    );
    return total(reps, "a") - standingOf(before.drivers.a as Standing);
  };

  it("count the seasons a driver started in, not ones they sat out", () => {
    const first = after(season({ a: figures(), b: figures({ starts: 0 }) }));
    expect(first.drivers.a?.seasons).toBe(1);
    expect(first.drivers.b?.seasons).toBe(0);
    expect(after(season({ a: figures() }), first).drivers.a?.seasons).toBe(2);
  });

  it("lift a rookie's good season, and soften a bad one, when they hold their own", () => {
    // A strong season raises a; a weak one, from a high standing, lowers them.
    expect(moved([10, 10])).toBeGreaterThan(moved([10, 10], { lift: false }));
    expect(moved([10, 10], { lift: false })).toBeGreaterThan(0);
    const fall = { results: 90, others: 80 };
    expect(moved([5, 5], { ...fall, lift: false })).toBeLessThan(0);
    expect(moved([5, 5], fall)).toBeGreaterThan(moved([5, 5], { ...fall, lift: false }));
    expect(moved([5, 5], fall)).toBeLessThan(0);
  });

  it("lift a second season less than the first, and none after it", () => {
    const plain = moved([10, 10], { lift: false });
    const second = moved([10, 10], { seasons: 1 });
    expect(moved([10, 10], { seasons: 0 })).toBeGreaterThan(second);
    expect(second).toBeGreaterThan(plain);
    expect(moved([10, 10], { seasons: 2 })).toBeCloseTo(plain, 9);
  });

  it("lift nothing for a rookie well beaten by their team-mate, nor more for beating them", () => {
    expect(moved([2, 18])).toBeCloseTo(moved([2, 18], { lift: false }), 9);
    expect(moved([9, 11])).toBeGreaterThan(moved([9, 11], { lift: false }));
    const beat = moved([15, 5]) / moved([15, 5], { lift: false });
    const matched = moved([10, 10]) / moved([10, 10], { lift: false });
    expect(beat).toBeLessThanOrEqual(matched + 1e-9);
  });
});

describe("the 1-100 scale", () => {
  const scale = STANDING.scale;
  const totals = Array.from({ length: 81 }, (_, i) => i * 5 - 100);

  it("is straight between the knees", () => {
    expect(onScale(100, scale)).toBeCloseTo(scale.offset + scale.slope * 100, 9);
  });

  it("rises with the total and stays inside 1-100", () => {
    const read = totals.map((total) => onScale(total, scale));
    for (const [i, value] of read.entries()) {
      expect(value).toBeGreaterThan(1);
      expect(value).toBeLessThan(100);
      if (i > 0) {
        expect(value).toBeGreaterThan(read[i - 1] as number);
      }
    }
  });

  it("gives each raw point above the top knee less than the one before", () => {
    // Totals past the knee: 140 reads 80 before the bend.
    const steps = [160, 180, 200, 220].map(
      (total) => onScale(total + 20, scale) - onScale(total, scale),
    );
    for (const [i, step] of steps.entries()) {
      if (i > 0) {
        expect(step).toBeLessThan(steps[i - 1] as number);
      }
    }
    expect(steps[0]).toBeLessThan(20 * scale.slope);
  });
});

describe("teams", () => {
  it("rank by results and titles, with no team-mate part", () => {
    const reps = after(
      season(
        { a: figures({ points: 30 }), b: figures({ points: 10 }) },
        {
          teams: {
            top: figures({ titles: 1, wins: 6, starts: 20, points: 30 }),
            low: figures({ starts: 20, points: 10 }),
          },
        },
      ),
    );
    expect(standingOf(reps.teams.top ?? newcomer(0, STANDING))).toBeGreaterThan(
      standingOf(reps.teams.low ?? newcomer(100, STANDING)),
    );
    expect(reps.teams.top?.duels).toBe(0);
  });
});

describe("reputationsBefore", () => {
  const history = [
    season({ a: figures({ wins: 5, points: 50 }), b: figures() }, { year: 1990 }),
    season({ a: figures(), b: figures({ wins: 5, points: 50 }) }, { year: 1991 }),
    season({ c: figures({ points: 1 }) }, { year: 1992 }),
  ];

  it("is empty before the first season, and reads only the seasons before the start", () => {
    expect(reputationsBefore(1990, history, SKILL, C)).toEqual(NO_REPUTATIONS);
    expect(Object.keys(reputationsBefore(1992, history, SKILL, C).drivers).sort()).toEqual([
      "a",
      "b",
    ]);
  });

  it("applies the seasons in year order whatever order they are given in", () => {
    expect(reputationsBefore(1993, [...history].reverse(), SKILL, C)).toEqual(
      reputationsBefore(1993, history, SKILL, C),
    );
  });

  it("is plain data", () => {
    const reps = reputationsBefore(1993, history, SKILL, C);
    expect(JSON.parse(JSON.stringify(reps))).toEqual(reps);
  });
});

describe("pairingShare", () => {
  const h2h = (races: [number, number], qualifying: [number, number]) => ({ races, qualifying });

  it("is the points share for a real season's pairing, which has no head-to-head", () => {
    expect(pairingShare(pairing("a", "b", [30, 10]), C.headToHead)).toBeCloseTo(0.75);
    expect(pairingShare(pairing("a", "b", [0, 0]), C.headToHead)).toBeNull();
  });

  it("blends finishing, qualifying and points by their weights", () => {
    const { race, qualifying, points } = C.headToHead;
    const share = pairingShare(
      { ...pairing("a", "b", [10, 30]), headToHead: h2h([8, 2], [5, 5]) },
      C.headToHead,
    );
    const headToHead = (race * 0.8 + qualifying * 0.5) / (race + qualifying);
    expect(share).toBeCloseTo((1 - points) * headToHead + points * 0.25);
  });

  it("reads two scoreless team-mates by their head-to-head alone", () => {
    const share = pairingShare(
      { ...pairing("a", "b", [0, 0]), headToHead: h2h([6, 0], [6, 0]) },
      C.headToHead,
    );
    expect(share).toBe(1);
  });

  it("gives the second driver the rest", () => {
    const one = { ...pairing("a", "b", [12, 4]), headToHead: h2h([3, 5], [7, 1]) };
    const other = {
      ...pairing("b", "a", [4, 12]),
      headToHead: h2h([5, 3], [1, 7]),
    };
    expect(
      (pairingShare(one, C.headToHead) ?? 0) + (pairingShare(other, C.headToHead) ?? 0),
    ).toBeCloseTo(1);
  });
});

describe("head-to-heads in the team-mate part", () => {
  it("lets the driver who finished and qualified ahead gain, level on points", () => {
    const level = pairing("a", "b", [20, 20]);
    const drivers = { a: figures({ points: 20 }), b: figures({ points: 20 }) };
    const plain = after(season(drivers, { teammates: [level] }));
    const ahead = after(
      season(drivers, {
        teammates: [{ ...level, headToHead: { races: [8, 2], qualifying: [9, 1] } }],
      }),
    );
    expect(plain.drivers.a?.duels).toBeCloseTo(plain.drivers.b?.duels ?? Number.NaN);
    expect(ahead.drivers.a?.duels ?? 0).toBeGreaterThan(ahead.drivers.b?.duels ?? 0);
  });
});

describe("seasonConfidence", () => {
  it("runs from 0 before the first race to 1 once every round has run", () => {
    expect(seasonConfidence(0, 16, C.inSeason)).toBe(0);
    expect(seasonConfidence(16, 16, C.inSeason)).toBe(1);
    expect(seasonConfidence(20, 16, C.inSeason)).toBe(1);
  });

  it("rises with every race, slowly early and nearly full late", () => {
    const rounds = 20;
    let last = -1;
    for (let run = 0; run <= rounds; run += 1) {
      const confidence = seasonConfidence(run, rounds, C.inSeason);
      expect(confidence).toBeGreaterThan(last);
      last = confidence;
    }
    expect(seasonConfidence(4, rounds, C.inSeason)).toBeLessThan(4 / rounds);
    expect(seasonConfidence(18, rounds, C.inSeason)).toBeGreaterThan(18 / rounds);
  });

  it("is a straight line at a steepness of 1", () => {
    expect(seasonConfidence(3, 12, { ...C.inSeason, steepness: 1 })).toBeCloseTo(0.25);
  });
});

describe("provisionalTitle", () => {
  const { sealedTitleShare } = C.inSeason;

  it("carries the unsealed share by the confidence, and the rest once sealed", () => {
    expect(provisionalTitle(0.5, false, C.inSeason)).toBeCloseTo((1 - sealedTitleShare) * 0.5);
    expect(provisionalTitle(0.5, true, C.inSeason)).toBeCloseTo(
      (1 - sealedTitleShare) * 0.5 + sealedTitleShare,
    );
    expect(provisionalTitle(1, true, C.inSeason)).toBeCloseTo(1);
  });
});

describe("reputation so far", () => {
  const before = after(
    season(
      { a: figures({ wins: 5, points: 60 }), b: figures({ points: 10 }) },
      {
        teammates: [pairing("a", "b", [60, 10])],
      },
    ),
  );
  const next = season(
    { a: figures({ points: 5 }), b: figures({ wins: 6, points: 70 }) },
    { teammates: [pairing("a", "b", [5, 70])] },
  );
  const at = (confidence: number) => seasonReputations(before, next, SKILL, C, confidence);

  it("is the season's own checkpoint at a confidence of 1", () => {
    expect(at(1)).toEqual(after(next, before));
  });

  it("changes nothing at a confidence of 0", () => {
    for (const id of ["a", "b"]) {
      const was = before.drivers[id];
      const now = at(0).drivers[id];
      expect(now?.results).toBeCloseTo(was?.results ?? Number.NaN);
      expect(now?.duels).toBeCloseTo(was?.duels ?? Number.NaN);
      expect(now?.titles).toBeCloseTo(was?.titles ?? Number.NaN);
    }
  });

  it("moves every part part of the way between", () => {
    for (const part of ["results", "duels"] as const) {
      const start = before.drivers.b?.[part] ?? Number.NaN;
      const end = at(1).drivers.b?.[part] ?? Number.NaN;
      const half = at(0.5).drivers.b?.[part] ?? Number.NaN;
      expect(Math.min(start, end)).toBeLessThan(half);
      expect(half).toBeLessThan(Math.max(start, end));
    }
  });

  it("counts a provisional share of a title as that share of its worth", () => {
    const leading = (titles: number) =>
      seasonReputations(NO_REPUTATIONS, season({ a: figures({ titles }) }), SKILL, C).drivers.a
        ?.titles ?? Number.NaN;
    expect(leading(0.5)).toBeCloseTo(leading(1) / 2);
    expect(leading(0)).toBe(0);
  });
});

describe("seasonReadings", () => {
  it("reads a better season higher, and leaves out anyone without a start", () => {
    const s = season({
      a: figures({ wins: 6, poles: 4, points: 80 }),
      b: figures({ points: 10 }),
      c: figures({ starts: 0 }),
    });
    const readings = seasonReadings(s, after(s), C);
    expect(readings.a ?? 0).toBeGreaterThan(readings.b ?? 0);
    expect(readings.c).toBeUndefined();
  });
});

describe("a run's duels between scoreless team-mates", () => {
  const scoreless = { a: figures(), b: figures(), c: figures({ points: 50 }) };
  const real = pairing("a", "b", [0, 0]);
  const run = {
    ...real,
    headToHead: { races: [7, 1] as [number, number], qualifying: [8, 2] as [number, number] },
  };

  it("move each other's reputation by their head-to-head", () => {
    const moved = after(season(scoreless, { teammates: [run] }));
    expect(moved.drivers.a?.duels ?? 0).toBeGreaterThan(moved.drivers.b?.duels ?? 0);
  });

  it("move nothing in a real season, which says only points", () => {
    const still = after(season(scoreless, { teammates: [real] }));
    expect(still.drivers.a?.duels).toBeCloseTo(still.drivers.b?.duels ?? Number.NaN);
  });

  it("count every weekend both entered, though one never started", () => {
    const qualifyingOnly = {
      ...real,
      races: 0,
      headToHead: { races: [0, 0] as [number, number], qualifying: [6, 0] as [number, number] },
    };
    const moved = after(season(scoreless, { teammates: [qualifyingOnly] }));
    expect(moved.drivers.a?.duels ?? 0).toBeGreaterThan(moved.drivers.b?.duels ?? 0);
  });
});

describe("teamConfidence", () => {
  const rounds = 20;
  const clock = (teamClock: number) => ({ ...C.inSeason, teamClock });

  it("runs from 0 before the first race to 1 once every round has run", () => {
    expect(teamConfidence(0, rounds, clock(2))).toBe(0);
    expect(teamConfidence(rounds, rounds, clock(2))).toBe(1);
  });

  it("is a driver's confidence at a clock of 1", () => {
    for (let run = 0; run <= rounds; run += 1) {
      expect(teamConfidence(run, rounds, clock(1))).toBeCloseTo(
        seasonConfidence(run, rounds, clock(1)),
      );
    }
  });

  it("is a driver's confidence on a clock that many times as fast", () => {
    for (let run = 0; run <= rounds / 2; run += 1) {
      expect(teamConfidence(run, rounds, clock(2))).toBeCloseTo(
        seasonConfidence(run * 2, rounds, clock(2)),
      );
    }
  });

  it("is full once the clock has run every round, before the season has", () => {
    expect(teamConfidence(rounds / 2, rounds, clock(2))).toBe(1);
    expect(teamConfidence(rounds / 2 + 1, rounds, clock(2))).toBe(1);
  });

  it("is never under a driver's, and rises with every race up to full", () => {
    let last = -1;
    for (let run = 0; run <= rounds; run += 1) {
      const team = teamConfidence(run, rounds, clock(1.5));
      expect(team).toBeGreaterThanOrEqual(seasonConfidence(run, rounds, clock(1.5)) - 1e-12);
      expect(team).toBeGreaterThanOrEqual(last);
      last = team;
    }
  });
});

describe("reputation so far: a team's results run ahead of its titles and the drivers", () => {
  const before = after(
    season(
      { a: figures({ wins: 5, points: 60 }) },
      { teams: { top: figures({ titles: 1, wins: 8, starts: 20, points: 90 }) } },
    ),
  );
  const next = season(
    { a: figures({ points: 5 }) },
    { teams: { top: figures({ starts: 20, points: 5 }) } },
  );
  const at = (confidence: number, teamResults?: number) =>
    seasonReputations(before, next, SKILL, C, confidence, teamResults);
  const team = (reps: Reputations) => reps.teams.top ?? newcomer(0, STANDING);

  it("moves the team's results by its own confidence, not the season's", () => {
    expect(team(at(0, 1)).results).toBeCloseTo(team(at(1)).results);
    expect(team(at(0, 0.5)).results).toBeCloseTo(team(at(0.5)).results);
    expect(team(at(0, 0)).results).toBeCloseTo(team(before).results);
    expect(team(at(0, 1)).results).not.toBeCloseTo(team(before).results);
  });

  it("fades its titles by the season's confidence all the same", () => {
    expect(team(at(0, 1)).titles).toBeCloseTo(team(before).titles);
    expect(team(at(0.5, 1)).titles).toBeCloseTo(team(at(0.5)).titles);
    expect(team(at(1, 1)).titles).toBeLessThan(team(at(0, 1)).titles);
  });

  it("leaves a driver's standing to the season's confidence", () => {
    for (const teamResults of [0, 0.3, 1]) {
      expect(at(0.4, teamResults).drivers).toEqual(at(0.4).drivers);
    }
  });

  it("defaults to the season's confidence", () => {
    expect(at(0.4)).toEqual(at(0.4, 0.4));
  });
});
