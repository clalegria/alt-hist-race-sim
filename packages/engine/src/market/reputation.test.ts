import { describe, expect, it } from "vitest";
import type { MarketConstants, StandingConstants } from "./constants.js";
import {
  NO_REPUTATIONS,
  newcomer,
  type ReputationSeason,
  type Reputations,
  reputationsBefore,
  type SeasonFigures,
  type SkillOf,
  seasonReputations,
  standingOf,
  type TeammateFigures,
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
  resultsPull: 0.5,
  titleWeight: 20,
  titleKeep: 0.9,
};
const C: MarketConstants = {
  contractLengthWeights: [1],
  reputation: STANDING,
  duels: { weight: 20, scale: 50, keep: 0.8 },
  prestige: STANDING,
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

describe("team-mates", () => {
  const level = after(season({ a: figures(), b: figures(), c: figures() }));

  it("move the two by equal and opposite amounts, and only when points tell them apart", () => {
    const reps = after(
      season({ a: figures(), b: figures() }, { teammates: [pairing("a", "b", [12, 4])] }),
      level,
    );
    const gainA = (reps.drivers.a?.duels ?? 0) - (level.drivers.a?.duels ?? 0);
    const gainB = (reps.drivers.b?.duels ?? 0) - (level.drivers.b?.duels ?? 0);
    expect(gainA).toBeGreaterThan(0);
    expect(gainA + gainB).toBeCloseTo(0, 9);

    const scoreless = after(
      season({ a: figures(), b: figures() }, { teammates: [pairing("a", "b", [0, 0])] }),
      level,
    );
    expect(scoreless.drivers.a?.duels).toBe(0);
    const even = after(
      season({ a: figures(), b: figures() }, { teammates: [pairing("a", "b", [5, 5])] }),
      level,
    );
    expect(even.drivers.a?.duels).toBeCloseTo(0, 9);
  });

  it("reward beating a team-mate with a bigger reputation more than one with a smaller", () => {
    const start: Reputations = {
      drivers: {
        rookie: { results: 30, titles: 0, duels: 0 },
        champion: { results: 60, titles: 40, duels: 0 },
        backmarker: { results: 15, titles: 0, duels: 0 },
      },
      teams: {},
    };
    const beat = (rival: string) =>
      after(
        season(
          { rookie: figures(), [rival]: figures() },
          { teammates: [pairing("rookie", rival, [10, 5])] },
        ),
        start,
      ).drivers.rookie?.duels ?? 0;
    expect(beat("champion")).toBeGreaterThan(beat("backmarker"));
  });

  it("count a short spell together for less than a full season", () => {
    const duel = (races: number) =>
      after(
        season({ a: figures(), b: figures() }, { teammates: [pairing("a", "b", [9, 1], races)] }),
        level,
      ).drivers.a?.duels ?? 0;
    expect(duel(10)).toBeGreaterThan(duel(3));
    expect(duel(3)).toBeGreaterThan(0);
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
