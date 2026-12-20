import { describe, expect, it } from "vitest";
import {
  type DisappointmentConstants,
  MARKET_CONSTANTS,
  type MarketConstants,
} from "./constants.js";
import {
  type DisappointmentInputs,
  disappointments,
  expectedShare,
  sackOdds,
} from "./disappointment.js";
import type { ReputationSeason, SeasonFigures, TeammateFigures } from "./reputation.js";

// Made-up values, so the rules are tested and no authored one is.
const D: DisappointmentConstants = {
  expectationScale: 10,
  teammateWeight: 40,
  sackFrom: 10,
  sackFull: 30,
  sackOdds: 0.6,
  renewalPenalty: 1,
  fedUpShare: 0.2,
};
const C: MarketConstants = {
  ...MARKET_CONSTANTS,
  headToHead: { race: 1, qualifying: 0, points: 0 },
  disappointment: D,
};

const figures: SeasonFigures = { titles: 0, wins: 0, poles: 0, starts: 10, points: 0 };

/** Two team-mates, ten weekends together, `a` winning `won` of the finishing duels. */
function duel(won: number): TeammateFigures {
  return {
    teamId: "t",
    drivers: ["a", "b"],
    races: 10,
    points: [0, 0],
    headToHead: { races: [won, 10 - won], qualifying: [5, 5] },
  };
}

function inputs(overrides: Partial<DisappointmentInputs> = {}): DisappointmentInputs {
  const season: ReputationSeason = {
    year: 2000,
    drivers: { a: figures, b: figures, solo: figures },
    teams: {},
    teammates: [duel(5)],
  };
  return {
    season,
    opening: { a: 50, b: 50, solo: 50 },
    readings: {},
    signedAt: {},
    confidence: 1,
    ...overrides,
  };
}

const withDuel = (won: number, overrides: Partial<DisappointmentInputs> = {}) => {
  const base = inputs(overrides);
  return { ...base, season: { ...base.season, teammates: [duel(won)] } };
};

describe("expectedShare", () => {
  it("is even for equal reputations and favours the better-reputed", () => {
    expect(expectedShare(60, 60, D)).toBeCloseTo(0.5);
    expect(expectedShare(70, 50, D)).toBeGreaterThan(0.5);
    expect(expectedShare(70, 50, D) + expectedShare(50, 70, D)).toBeCloseTo(1);
  });
});

describe("disappointments: the team-mate part", () => {
  it("is nothing for a duel that went as the reputations said", () => {
    const result = disappointments(withDuel(5), C);
    expect(result.a?.teammate).toBeCloseTo(0);
    expect(result.b?.teammate).toBeCloseTo(0);
  });

  it("counts losing to an equal as a let-down, the same as the winner's credit", () => {
    const result = disappointments(withDuel(2), C);
    expect(result.a?.teammate ?? 0).toBeGreaterThan(0);
    expect(result.b?.teammate ?? 0).toBeCloseTo(-(result.a?.teammate ?? 0));
  });

  it("forgives losing to a far better-reputed team-mate", () => {
    const equal = disappointments(withDuel(2), C).a?.teammate ?? 0;
    const outclassed =
      disappointments(withDuel(2, { opening: { a: 40, b: 80, solo: 50 } }), C).a?.teammate ?? 0;
    expect(outclassed).toBeLessThan(equal);
  });

  it("is nothing for a driver without a team-mate", () => {
    expect(disappointments(withDuel(0), C).solo?.teammate).toBe(0);
  });
});

describe("disappointments: the hire part and the total", () => {
  it("is the reputation signed at over what the season reads as", () => {
    const result = disappointments(inputs({ signedAt: { a: 70 }, readings: { a: 45 } }), C);
    expect(result.a?.hire).toBeCloseTo(25);
    expect(disappointments(inputs({ signedAt: { a: 70 } }), C).a?.hire).toBe(0);
  });

  it("adds both parts and counts them by the season's confidence", () => {
    const full = withDuel(1, { signedAt: { a: 70 }, readings: { a: 50 } });
    const whole = disappointments(full, C).a;
    const half = disappointments({ ...full, confidence: 0.5 }, C).a;
    expect(whole?.total).toBeCloseTo((whole?.teammate ?? 0) + (whole?.hire ?? 0));
    expect(half?.total).toBeCloseTo((whole?.total ?? 0) / 2);
  });
});

describe("sackOdds", () => {
  it("is none up to where sackings start, then rises in a straight line to its most", () => {
    expect(sackOdds(D.sackFrom, D)).toBe(0);
    expect(sackOdds(-5, D)).toBe(0);
    expect(sackOdds((D.sackFrom + D.sackFull) / 2, D)).toBeCloseTo(D.sackOdds / 2);
    expect(sackOdds(D.sackFull, D)).toBeCloseTo(D.sackOdds);
    expect(sackOdds(D.sackFull * 3, D)).toBeCloseTo(D.sackOdds);
  });
});
