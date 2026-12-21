import { describe, expect, it } from "vitest";
import { createRng, createRngFromSource } from "../rng/index.js";
import type { Rng } from "../rng/types.js";
import {
  type DisappointmentConstants,
  MARKET_CONSTANTS,
  type MarketConstants,
  type PartnershipConstants,
  type ReservationConstants,
  type SigningConstants,
} from "./constants.js";
import { contractOf, emptyMarket } from "./market.js";
import {
  buyoutOdds,
  juniorLengthWeights,
  type MarketTeam,
  type Partnership,
  partnershipShare,
  patienceOf,
  premium,
  renewalBonus,
  returnReluctance,
  rookieAgeOf,
  rookiePenalty,
  type SeasonMarketInputs,
  seasonMarket,
} from "./seasonMarket.js";
import type { Contract, MarketState, RetirementReason } from "./types.js";

/** A generator that returns `value` on every draw. */
function fixed(value: number): Rng {
  return createRngFromSource({ next: () => value, getState: () => [0, 0, 0, 0] });
}

/** A generator that returns `values` in turn, then `rest`. */
function sequence(values: readonly number[], rest = 0.5): Rng {
  let index = 0;
  return createRngFromSource({
    next: () => values[index++] ?? rest,
    getState: () => [0, 0, 0, 0],
  });
}

/** Our own signing values: no test leans on the authored ones. */
const SIGNING: SigningConstants = {
  orderNoise: 0,
  renewalBonus: 10,
  renewalLeanPerPlace: 0.25,
  renewalMinLean: 0.5,
};

/** Our own disappointment values, likewise. */
const DISAPPOINTMENT: DisappointmentConstants = {
  expectationScale: 10,
  teammateWeight: 40,
  sackFrom: 10,
  sackFull: 30,
  sackOdds: 0.6,
  renewalPenalty: 1,
  fedUpShare: 1,
};

function config(
  signing: Partial<SigningConstants> = {},
  weights: readonly number[] = [1, 1, 1],
): MarketConstants {
  return {
    ...MARKET_CONSTANTS,
    contractLengthWeights: weights,
    signing: { ...SIGNING, ...signing },
    disappointment: DISAPPOINTMENT,
    // Poaching, new challenges and late retirements off unless a test turns them on.
    reservation: { ...MARKET_CONSTANTS.reservation, lateRetirementOdds: 0 },
    poaching: { ...MARKET_CONSTANTS.poaching, odds: 0 },
    newChallenge: { ...MARKET_CONSTANTS.newChallenge, odds: 0, perSeason: 0 },
  };
}

const YEAR = 2000;
const NEXT = YEAR + 1;

function team(teamId: string, seats: number, prestige = 50, shortfall = 0): MarketTeam {
  return { teamId, seats, prestige, shortfall };
}

function state(contracts: readonly Contract[] = []): MarketState {
  return { ...emptyMarket(1988), contracts };
}

function inputs(
  teams: readonly MarketTeam[],
  drivers: Record<string, number>,
  owners: SeasonMarketInputs["owners"] = [],
): SeasonMarketInputs {
  return { year: YEAR, afterRace: 7, teams, drivers, owners };
}

const deal = (
  driverId: string,
  teamId: string,
  firstSeason: number,
  lastSeason: number,
): Contract => ({ driverId, teamId, firstSeason, lastSeason, signedAt: 50 });

function kinds(market: MarketState, driverId: string): string[] {
  return market.events.filter((e) => e.driverId === driverId).map((e) => e.kind);
}

describe("seasonMarket: retirement", () => {
  it("cuts a retiree's contract into next season to end this year and logs it", () => {
    const { market } = seasonMarket(
      state([deal("senna", "mclaren", 1999, 2003)]),
      inputs([team("mclaren", 1)], { prost: 50 }),
      fixed(0.5),
      config(),
    );
    const cut = market.contracts.find((c) => c.driverId === "senna");
    expect(cut?.lastSeason).toBe(YEAR);
    expect(contractOf(market.contracts, "senna", NEXT)).toBeUndefined();
    const event = market.events.find((e) => e.kind === "retired");
    expect(event).toMatchObject({
      driverId: "senna",
      teamId: "mclaren",
      year: YEAR,
      afterRace: 7,
      lastSeason: YEAR,
    });
  });

  it("removes a retiree's contract that starts next year", () => {
    const { market } = seasonMarket(
      state([deal("senna", "mclaren", NEXT, NEXT + 1)]),
      inputs([team("mclaren", 1)], { prost: 50 }),
      fixed(0.5),
      config(),
    );
    expect(market.contracts.some((c) => c.driverId === "senna")).toBe(false);
    expect(kinds(market, "senna")).toEqual(["retired"]);
  });

  it("retires a missing driver whose contract just ends", () => {
    const { market } = seasonMarket(
      state([deal("senna", "mclaren", 1998, YEAR)]),
      inputs([team("mclaren", 1)], { prost: 50 }),
      fixed(0.5),
      config(),
    );
    expect(kinds(market, "senna")).toEqual(["retired"]);
  });

  it("does not retire anyone who is still available", () => {
    const { market } = seasonMarket(
      state([deal("senna", "mclaren", 1998, YEAR)]),
      inputs([team("mclaren", 1)], { senna: 50 }),
      fixed(0.5),
      config(),
    );
    expect(kinds(market, "senna")).not.toContain("retired");
  });
});

describe("seasonMarket: retirement of drivers without a drive", () => {
  const withRetiring = (
    base: MarketState,
    retiring: Record<string, RetirementReason>,
    drivers: Record<string, number> = { prost: 50 },
  ) =>
    seasonMarket(base, { ...inputs([team("mclaren", 1)], drivers), retiring }, fixed(0.5), config())
      .market;

  it("retires a free driver in retiring who has raced, with the reason and his last team", () => {
    const base = { ...state(), lastTeams: { senna: "ferrari" } };
    const market = withRetiring(base, { senna: "age" });
    expect(market.events).toContainEqual({
      year: YEAR,
      afterRace: 7,
      kind: "retired",
      driverId: "senna",
      teamId: "ferrari",
      lastSeason: YEAR,
      reason: "age",
    });
    expect(market.retired.senna).toBe(YEAR);
  });

  it("ignores one in retiring who never raced in the run", () => {
    const market = withRetiring(state(), { senna: "age" });
    expect(kinds(market, "senna")).toEqual([]);
    expect("senna" in market.retired).toBe(false);
  });

  it("gives a contracted driver missing from drivers and retiring the reason limit", () => {
    const market = withRetiring(state([deal("senna", "mclaren", 1998, 2003)]), {});
    const event = market.events.find((e) => e.kind === "retired");
    expect(event?.reason).toBe("limit");
    expect(market.retired.senna).toBe(YEAR);
  });

  it("takes the reason from retiring for a contracted driver", () => {
    const market = withRetiring(state([deal("senna", "mclaren", 1998, 2003)]), { senna: "career" });
    expect(market.events.find((e) => e.kind === "retired")?.reason).toBe("career");
  });

  it("skips a driver already retired", () => {
    const base = {
      ...state([deal("senna", "mclaren", 1998, 2003)]),
      lastTeams: { senna: "mclaren" },
      retired: { senna: 1999 },
    };
    const market = withRetiring(base, { senna: "age" });
    expect(kinds(market, "senna")).toEqual([]);
    expect(market.retired.senna).toBe(1999);
  });

  it("skips a driver in retiring who is still in drivers", () => {
    const base = { ...state(), lastTeams: { prost: "mclaren" } };
    const market = withRetiring(base, { prost: "age" });
    expect(kinds(market, "prost")).not.toContain("retired");
    expect("prost" in market.retired).toBe(false);
  });
});

describe("seasonMarket: owner-drivers", () => {
  const teams = [team("ferrari", 1), team("mclaren", 1)];
  const drivers = { enzo: 10, prost: 90 };
  const owners = [{ driverId: "enzo", teamId: "ferrari" }];

  it("releases an owner from his other team and signs him for one season, as signed", () => {
    const { market } = seasonMarket(
      state([deal("enzo", "mclaren", 1999, 2003)]),
      inputs(teams, drivers, owners),
      fixed(0.5),
      config(),
    );
    expect(market.contracts.find((c) => c.teamId === "mclaren" && c.driverId === "enzo")).toEqual(
      deal("enzo", "mclaren", 1999, YEAR),
    );
    expect(market.contracts).toContainEqual({
      ...deal("enzo", "ferrari", NEXT, NEXT),
      signedAt: drivers.enzo,
    });
    expect(market.events).toContainEqual({
      year: YEAR,
      afterRace: 7,
      kind: "released",
      driverId: "enzo",
      teamId: "mclaren",
      lastSeason: YEAR,
    });
    expect(kinds(market, "enzo")).toEqual(["released", "signed"]);
  });

  it("renews an owner whose contract this year was with his own team", () => {
    const { market } = seasonMarket(
      state([deal("enzo", "ferrari", 1999, YEAR)]),
      inputs(teams, drivers, owners),
      fixed(0.5),
      config(),
    );
    expect(market.contracts).toContainEqual({
      ...deal("enzo", "ferrari", NEXT, NEXT),
      signedAt: drivers.enzo,
    });
    expect(kinds(market, "enzo")).toEqual(["renewed"]);
  });

  it("ignores an owner who is not in the drivers", () => {
    const { market } = seasonMarket(
      state(),
      inputs(teams, { prost: 90 }, owners),
      fixed(0.5),
      config(),
    );
    expect(market.contracts.some((c) => c.driverId === "enzo")).toBe(false);
  });

  it("ignores an owner whose team is not racing", () => {
    const { market } = seasonMarket(
      state(),
      inputs([team("mclaren", 1)], drivers, owners),
      fixed(0.5),
      config(),
    );
    expect(market.contracts.some((c) => c.driverId === "enzo" && c.teamId === "ferrari")).toBe(
      false,
    );
  });
});

describe("seasonMarket: folding and shrinking", () => {
  it("releases every driver of a team that is not racing next season", () => {
    const { market } = seasonMarket(
      state([deal("senna", "lotus", 1999, 2003), deal("prost", "lotus", NEXT, NEXT + 1)]),
      inputs([team("ferrari", 2)], { senna: 50, prost: 60 }),
      fixed(0.5),
      config(),
    );
    for (const driverId of ["senna", "prost"]) {
      expect(kinds(market, driverId)[0]).toBe("released");
      expect(contractOf(market.contracts, driverId, NEXT)?.teamId).not.toBe("lotus");
    }
    expect(
      market.events.filter((e) => e.kind === "released").every((e) => e.teamId === "lotus"),
    ).toBe(true);
  });

  it("keeps the owner first, then the best reputed, when a team has too many contracts", () => {
    const contracts = ["owner", "high", "mid", "low"].map((id) => deal(id, "ferrari", 1999, 2003));
    const { market, unfilled } = seasonMarket(
      state(contracts),
      inputs([team("ferrari", 2)], { owner: 5, high: 90, mid: 60, low: 20 }, [
        { driverId: "owner", teamId: "ferrari" },
      ]),
      fixed(0.5),
      config(),
    );
    expect(contractOf(market.contracts, "owner", NEXT)?.teamId).toBe("ferrari");
    expect(contractOf(market.contracts, "high", NEXT)?.teamId).toBe("ferrari");
    expect(contractOf(market.contracts, "mid", NEXT)).toBeUndefined();
    expect(contractOf(market.contracts, "low", NEXT)).toBeUndefined();
    expect(kinds(market, "mid")).toEqual(["released"]);
    expect(kinds(market, "low")).toEqual(["released"]);
    expect(unfilled).toBe(0);
  });
});

describe("seasonMarket: pecking order", () => {
  const drivers = { a1: 90, a2: 80, a3: 70, a4: 60 };

  it("lets the higher prestige sign first, and a team fill all its seats before the next", () => {
    const { order, picks } = seasonMarket(
      state(),
      inputs([team("low", 2, 30), team("high", 2, 80)], drivers),
      fixed(0.5),
      config({ orderNoise: 0 }),
    );
    expect(order.map((turn) => turn.teamId)).toEqual(["high", "low"]);
    expect(picks.map((p) => p.teamId)).toEqual(["high", "high", "low", "low"]);
    const reps = picks.map((p) => p.reputation);
    expect(reps).toEqual([...reps].sort((a, b) => b - a));
    expect(picks[0]?.driverId).toBe("a1");
  });

  it("can put a lower-prestige team first when the noise is large enough", () => {
    // Draws go in team id order: "a" gets the lowest nudge, "b" the highest.
    const { order } = seasonMarket(
      state(),
      inputs([team("a", 1, 50), team("b", 1, 49)], { x: 10, y: 20 }),
      sequence([0, 1]),
      config({ orderNoise: 5 }),
    );
    expect(order[0]?.teamId).toBe("b");
    expect(order[0]?.nudge).toBeGreaterThan(0);
    expect(order[1]?.nudge).toBeLessThan(0);
  });
});

describe("seasonMarket: renewal bonus", () => {
  const contracts = [deal("inc", "ferrari", 1999, YEAR)];
  const drivers = { inc: 50, ext: 55 };
  const teams = [team("ferrari", 1)];

  it("lets a team's own expiring driver beat a better-reputed free one when the bonus is large", () => {
    const { market, picks } = seasonMarket(
      state(contracts),
      inputs(teams, drivers),
      fixed(0.999_999),
      config({ renewalBonus: 10 }),
    );
    expect(kinds(market, "inc")).toEqual(["renewed"]);
    expect(picks).toHaveLength(1);
    expect(picks[0]?.driverId).toBe("inc");
    expect(picks[0]?.bonus).toBeGreaterThan(0);
    expect(picks[0]?.passedOver).toBe("ext");
  });

  it("signs the better-reputed driver when there is no bonus to overcome the gap", () => {
    const { market, picks } = seasonMarket(
      state(contracts),
      inputs(teams, drivers),
      fixed(0.999_999),
      config({ renewalBonus: 0 }),
    );
    expect(kinds(market, "ext")).toEqual(["signed"]);
    expect(picks[0]).toMatchObject({ driverId: "ext", bonus: 0, passedOver: null });
  });

  it("gives a bonus of 0 to anyone who is not the team's own driver", () => {
    const { picks } = seasonMarket(
      state([deal("inc", "mclaren", 1999, YEAR)]),
      inputs([team("ferrari", 1), team("mclaren", 0)], drivers),
      fixed(0.999_999),
      config({ renewalBonus: 10 }),
    );
    expect(picks.every((p) => p.bonus === 0)).toBe(true);
  });
});

describe("renewalBonus", () => {
  const signing = { ...SIGNING };

  it("is the bonus times the draw to the lean", () => {
    // No shortfall: the lean is 1, so the bonus scales with the draw alone.
    expect(renewalBonus(0.25, 0, signing)).toBeCloseTo(signing.renewalBonus * 0.25);
    expect(renewalBonus(1, 0, signing)).toBeCloseTo(signing.renewalBonus);
    expect(renewalBonus(0, 0, signing)).toBe(0);
  });

  it("gives a smaller bonus for the same draw the further a team fell short", () => {
    const bonuses = [-2, 0, 2, 5].map((shortfall) => renewalBonus(0.5, shortfall, signing));
    for (let i = 1; i < bonuses.length; i += 1) {
      expect(bonuses[i]).toBeLessThan(bonuses[i - 1] ?? 0);
    }
  });

  it("never lets the lean drop below its minimum", () => {
    const far = renewalBonus(0.5, -1000, signing);
    expect(far).toBeCloseTo(signing.renewalBonus * 0.5 ** signing.renewalMinLean);
    expect(renewalBonus(0.5, -2000, signing)).toBe(far);
  });
});

describe("seasonMarket: forced resolution and contract lengths", () => {
  it("fills every seat while anyone is free", () => {
    const teams = [team("a", 2, 60), team("b", 3, 40)];
    const drivers = { d1: 10, d2: 20, d3: 30, d4: 40, d5: 50, d6: 60, d7: 70 };
    const { market, unfilled, picks } = seasonMarket(
      state(),
      inputs(teams, drivers),
      createRng(11),
      config(),
    );
    const seats = teams.reduce((sum, t) => sum + t.seats, 0);
    expect(unfilled).toBe(0);
    expect(picks).toHaveLength(seats);
    for (const t of teams) {
      const held = market.contracts.filter((c) => c.teamId === t.teamId && c.firstSeason <= NEXT);
      expect(held).toHaveLength(t.seats);
    }
  });

  it("counts the seats left over when fewer drivers are free than seats", () => {
    const teams = [team("a", 2, 60), team("b", 2, 40)];
    const drivers = { d1: 10, d2: 20, d3: 30 };
    const { market, unfilled } = seasonMarket(
      state(),
      inputs(teams, drivers),
      createRng(11),
      config(),
    );
    const seats = teams.reduce((sum, t) => sum + t.seats, 0);
    const driverCount = Object.keys(drivers).length;
    expect(unfilled).toBe(seats - driverCount);
    expect(market.contracts.filter((c) => c.firstSeason === NEXT)).toHaveLength(driverCount);
  });

  it("gives every signing a length the weights allow", () => {
    const weights = [1, 1, 1];
    const { market, picks } = seasonMarket(
      state(),
      inputs([team("a", 8)], Object.fromEntries(Array.from({ length: 8 }, (_, i) => [`d${i}`, i]))),
      createRng(5),
      config({}, weights),
    );
    expect(picks.length).toBeGreaterThan(0);
    for (const c of market.contracts) {
      const length = c.lastSeason - c.firstSeason + 1;
      expect(length).toBeGreaterThanOrEqual(1);
      expect(length).toBeLessThanOrEqual(weights.length);
    }
  });

  it("runs every signing for the one length the weights give", () => {
    const { market } = seasonMarket(
      state(),
      inputs([team("a", 3)], { d1: 10, d2: 20, d3: 30 }),
      createRng(5),
      config({}, [0, 1]),
    );
    expect(market.contracts.length).toBeGreaterThan(0);
    for (const c of market.contracts) {
      expect(c.lastSeason - c.firstSeason + 1).toBe(2);
    }
  });
});

describe("seasonMarket: contracts already covering next season", () => {
  it("keeps them and signs only the open seats", () => {
    const held = deal("senna", "ferrari", 1999, 2003);
    const { market, picks } = seasonMarket(
      state([held]),
      inputs([team("ferrari", 2, 80)], { senna: 10, prost: 90, mansell: 50 }),
      fixed(0.5),
      config(),
    );
    expect(market.contracts).toContainEqual(held);
    expect(picks).toHaveLength(1);
    expect(picks[0]?.driverId).toBe("prost");
    expect(
      market.contracts.filter((c) => c.teamId === "ferrari" && c.lastSeason >= NEXT),
    ).toHaveLength(2);
    expect(contractOf(market.contracts, "mansell", NEXT)).toBeUndefined();
  });

  it("does not hand a signed driver to a second team", () => {
    const { market } = seasonMarket(
      state([deal("senna", "ferrari", 1999, 2003)]),
      inputs([team("ferrari", 1, 20), team("mclaren", 1, 90)], { senna: 99, prost: 10 }),
      fixed(0.5),
      config(),
    );
    expect(contractOf(market.contracts, "senna", NEXT)?.teamId).toBe("ferrari");
    expect(contractOf(market.contracts, "prost", NEXT)?.teamId).toBe("mclaren");
  });
});

describe("seasonMarket: determinism", () => {
  const contracts = [
    deal("d1", "a", 1999, YEAR),
    deal("d2", "b", 1999, YEAR),
    deal("d3", "c", 1999, NEXT + 1),
    deal("d9", "gone", 1999, 2003),
  ];
  const teams = [team("a", 2, 70, 1), team("b", 2, 60, -1), team("c", 2, 50, 0)];
  const drivers = { d1: 40, d2: 55, d3: 60, d4: 45, d5: 70, d6: 35 };
  const owners = [{ driverId: "d6", teamId: "c" }];
  const wide = config({ orderNoise: 20 });

  it("gives the same result for the same inputs and seed", () => {
    const first = seasonMarket(
      state(contracts),
      inputs(teams, drivers, owners),
      createRng(9),
      wide,
    );
    const second = seasonMarket(
      state(contracts),
      inputs(teams, drivers, owners),
      createRng(9),
      wide,
    );
    expect(second).toEqual(first);
  });

  it("does not depend on the order teams or drivers are listed in", () => {
    const first = seasonMarket(
      state(contracts),
      inputs(teams, drivers, owners),
      createRng(9),
      wide,
    );
    const shuffled = seasonMarket(
      state(contracts),
      inputs(
        [...teams].reverse(),
        Object.fromEntries(Object.entries(drivers).reverse()),
        [...owners].reverse(),
      ),
      createRng(9),
      wide,
    );
    expect(shuffled).toEqual(first);
  });
});

describe("seasonMarket: sacking only for someone better, unless fed up", () => {
  const teams = [team("ferrari", 1, 80), team("minardi", 1, 30)];
  const held = [deal("flop", "ferrari", 1999, 2003)];
  const bad = { flop: DISAPPOINTMENT.sackFull };
  const fedUp = (share: number): MarketConstants => ({
    ...config(),
    disappointment: { ...DISAPPOINTMENT, fedUpShare: share },
  });
  /** The odds the team sacked at, or null if it kept him; every draw just under `draw`. */
  const sackedAt = (drivers: Record<string, number>, share: number, draw = 0) =>
    seasonMarket(
      state(held),
      { ...inputs(teams, drivers), disappointment: bad },
      fixed(draw),
      fedUp(share),
    ).sackings[0] ?? null;

  it("sacks at the full odds when the ranking gives the team a better-reputed driver", () => {
    const sacking = sackedAt({ flop: 60, star: 70, back: 20 }, 0);
    expect(sacking).toMatchObject({
      replacement: "star",
      fedUp: false,
      odds: DISAPPOINTMENT.sackOdds,
    });
  });

  it("sacks only fed up, at a share of the odds, when nobody better is free", () => {
    expect(sackedAt({ flop: 60, worse: 50, back: 20 }, 0)).toBeNull();
    const sacking = sackedAt({ flop: 60, worse: 50, back: 20 }, 0.5);
    expect(sacking).toMatchObject({ replacement: "worse", fedUp: true });
    expect(sacking?.odds).toBeCloseTo(DISAPPOINTMENT.sackOdds * 0.5);
  });

  it("reads the replacement from the seat's rank, not the best driver free", () => {
    // A better team with a seat open ranks first: the star is its, not Ferrari's.
    const sacking = seasonMarket(
      state(held),
      {
        ...inputs([...teams, team("williams", 1, 90)], { flop: 60, star: 70, worse: 50 }),
        disappointment: bad,
      },
      fixed(0),
      fedUp(0.5),
    ).sackings[0];
    expect(sacking).toMatchObject({ replacement: "worse", fedUp: true });
  });

  it("draws nothing when fed-up sackings are off and nobody better is free", () => {
    const run = (disappointment: Record<string, number>) =>
      seasonMarket(
        state(held),
        { ...inputs(teams, { flop: 60, worse: 50, back: 20 }), disappointment },
        sequence([0.1, 0.7, 0.3, 0.9, 0.2]),
        fedUp(0),
      ).market;
    expect(run(bad)).toEqual(run({}));
  });
});

describe("seasonMarket: sackings", () => {
  const teams = [team("ferrari", 1), team("mclaren", 1)];
  const drivers = { flop: 60, spare: 40 };
  const held = [deal("flop", "ferrari", 1999, 2003)];
  const { sackFrom, sackFull } = DISAPPOINTMENT;
  const bad = { flop: sackFull };

  it("sacks a driver under contract whose odds the draw falls under, and logs it", () => {
    const { market, sackings } = seasonMarket(
      state(held),
      { ...inputs(teams, drivers), disappointment: bad },
      fixed(0),
      config(),
    );
    expect(sackings).toEqual([
      expect.objectContaining({ teamId: "ferrari", driverId: "flop", disappointment: sackFull }),
    ]);
    expect(market.events).toContainEqual(
      expect.objectContaining({
        kind: "sacked",
        driverId: "flop",
        teamId: "ferrari",
        lastSeason: YEAR,
      }),
    );
    expect(contractOf(market.contracts, "flop", YEAR)?.lastSeason).toBe(YEAR);
  });

  it("never signs him back at the team that sacked him, though another team may", () => {
    const { market } = seasonMarket(
      state(held),
      { ...inputs(teams, drivers), disappointment: bad },
      fixed(0),
      config(),
    );
    expect(contractOf(market.contracts, "flop", NEXT)?.teamId).toBe("mclaren");
    expect(contractOf(market.contracts, "spare", NEXT)?.teamId).toBe("ferrari");
  });

  it("keeps him when the draw clears the odds", () => {
    const { sackings, market } = seasonMarket(
      state(held),
      { ...inputs(teams, drivers), disappointment: bad },
      fixed(0.999_999),
      config(),
    );
    expect(sackings).toEqual([]);
    expect(contractOf(market.contracts, "flop", NEXT)?.teamId).toBe("ferrari");
  });

  it("draws nothing for a mild disappointment, so the other draws do not move", () => {
    const run = (disappointment: Record<string, number>) =>
      seasonMarket(
        state(held),
        { ...inputs(teams, { ...drivers, other: 50 }), disappointment },
        sequence([0.1, 0.7, 0.3, 0.9, 0.2]),
        config({ orderNoise: 5 }),
      );
    expect(run({ flop: sackFrom })).toEqual(run({}));
  });

  it("never sacks an owner-driver from his own team", () => {
    const { sackings } = seasonMarket(
      state([deal("enzo", "ferrari", 1999, YEAR)]),
      {
        ...inputs(teams, { enzo: 10, spare: 40 }, [{ driverId: "enzo", teamId: "ferrari" }]),
        disappointment: { enzo: sackFull * 2 },
      },
      fixed(0),
      config(),
    );
    expect(sackings).toEqual([]);
  });
});

describe("seasonMarket: disappointment at renewal", () => {
  const contracts = [deal("inc", "ferrari", 1999, YEAR)];
  const drivers = { inc: 50, ext: 45 };
  const teams = [team("ferrari", 1)];

  it("takes it off the team's own expiring driver, who can lose the seat to a lower-reputed one", () => {
    const run = (disappointment: Record<string, number>) =>
      seasonMarket(
        state(contracts),
        { ...inputs(teams, drivers), disappointment },
        fixed(0.5),
        config({ renewalBonus: 0 }),
      );
    expect(run({}).picks[0]).toMatchObject({ driverId: "inc", penalty: 0 });
    const { picks } = run({ inc: 10 });
    expect(picks[0]?.driverId).toBe("ext");
  });

  it("records the penalty a renewal still carried", () => {
    const { picks } = seasonMarket(
      state(contracts),
      { ...inputs(teams, drivers), disappointment: { inc: 2 } },
      fixed(0.5),
      config({ renewalBonus: 0 }),
    );
    expect(picks[0]?.driverId).toBe("inc");
    expect(picks[0]?.penalty).toBeCloseTo(2 * DISAPPOINTMENT.renewalPenalty);
  });

  it("records the reputation each new contract was signed at", () => {
    const { market } = seasonMarket(
      state(contracts),
      inputs(teams, drivers),
      fixed(0.5),
      config({ renewalBonus: 0 }),
    );
    const signed = contractOf(market.contracts, "inc", NEXT);
    expect(signed?.signedAt).toBe(drivers.inc);
  });
});

/** Our own reservation values: bars at exactly what each side expects. */
const RESERVATION: ReservationConstants = {
  steepness: 2,
  driverStart: 0,
  driverEnd: 0,
  teamStart: 0,
  teamEnd: 0,
  patienceSpread: 0.5,
  retirementShare: 0.5,
  lateRetirementOdds: 0,
};

function withBars(
  reservation: Partial<ReservationConstants> = {},
  signing: Partial<SigningConstants> = {},
): MarketConstants {
  return { ...config(signing), reservation: { ...RESERVATION, ...reservation } };
}

/** The season's inputs with a tick after every race but the last, each seeing the end's figures. */
function ticking(base: SeasonMarketInputs): SeasonMarketInputs {
  const ticks = Array.from({ length: base.afterRace - 1 }, (_, index) => ({
    afterRace: index + 1,
    teams: base.teams,
    drivers: base.drivers,
    ...(base.disappointment === undefined ? {} : { disappointment: base.disappointment }),
  }));
  return { ...base, ticks };
}

describe("premium and patience", () => {
  it("falls from its start to its end, never turning back", () => {
    const shares = Array.from({ length: 11 }, (_, index) => index / 10);
    const values = shares.map((share) => premium(share, 8, -4, RESERVATION));
    expect(values[0]).toBe(8);
    expect(values.at(-1)).toBe(-4);
    for (let index = 1; index < values.length; index += 1) {
      expect(values[index]).toBeLessThanOrEqual(values[index - 1] ?? 0);
    }
    // The S-curve is symmetric: half-way is half-way.
    expect(premium(0.5, 8, -4, RESERVATION)).toBeCloseTo(2);
  });

  it("holds high early and drops late, more so the steeper it is", () => {
    const gentle = premium(0.2, 10, 0, { ...RESERVATION, steepness: 1 });
    const steep = premium(0.2, 10, 0, { ...RESERVATION, steepness: 3 });
    expect(steep).toBeGreaterThan(gentle);
  });

  it("runs a driver's clock between 1 - spread and 1 + spread", () => {
    expect(patienceOf(0, RESERVATION)).toBeCloseTo(1 - RESERVATION.patienceSpread);
    expect(patienceOf(0.5, RESERVATION)).toBe(1);
    expect(patienceOf(1, RESERVATION)).toBeCloseTo(1 + RESERVATION.patienceSpread);
  });
});

describe("seasonMarket: during the season", () => {
  const teams = [team("big", 1, 80), team("mid", 1, 60), team("small", 1, 40)];
  const drivers = { ace: 90, good: 70, fair: 50, slow: 30 };

  it("signs nobody while both sides ask more than anyone can give", () => {
    const { picks, ticks } = seasonMarket(
      state(),
      ticking(inputs(teams, drivers)),
      fixed(0.5),
      withBars({ driverStart: 50, driverEnd: 50, teamStart: 50, teamEnd: 50 }),
    );
    expect(ticks.length).toBe(6);
    expect(picks.every((pick) => pick.afterRace === 7)).toBe(true);
    expect(picks.length).toBe(teams.length);
  });

  it("signs by rank at the first tick when each side asks exactly what it expects", () => {
    const { picks, market } = seasonMarket(
      state(),
      ticking(inputs(teams, drivers)),
      fixed(0.5),
      withBars(),
    );
    expect(picks.map((pick) => [pick.afterRace, pick.teamId, pick.driverId])).toEqual([
      [1, "big", "ace"],
      [1, "mid", "good"],
      [1, "small", "fair"],
    ]);
    const stamps = market.events.filter((e) => e.kind === "signed").map((e) => e.afterRace);
    expect(stamps).toEqual([1, 1, 1]);
  });

  it("only signs where the team rates the driver at its bar and the seat clears his", () => {
    const { picks } = seasonMarket(
      state([deal("good", "mid", 1999, YEAR)]),
      ticking(inputs(teams, drivers)),
      fixed(0.3),
      withBars({ driverStart: 6, driverEnd: -6, teamStart: 6, teamEnd: -6 }),
    );
    const during = picks.filter((pick) => pick.afterRace < 7);
    expect(during.length).toBeGreaterThan(0);
    for (const pick of during) {
      expect(pick.reputation + pick.bonus - pick.penalty).toBeGreaterThanOrEqual(
        pick.teamBar ?? Number.NEGATIVE_INFINITY,
      );
      expect(pick.prestige).toBeGreaterThanOrEqual(pick.driverBar ?? Number.NEGATIVE_INFINITY);
    }
  });

  it("lets a driver hold out for the seat he expects, turning a lesser one down", () => {
    // The nudges, drawn in team id order, send small first.
    const { picks, ticks } = seasonMarket(
      state(),
      ticking(inputs([team("big", 1, 80), team("small", 1, 40)], { ace: 90, slow: 30 })),
      sequence([0, 1]),
      withBars({}, { orderNoise: 50 }),
    );
    expect(ticks[0]?.refusals).toEqual([
      { driverId: "ace", teamId: "small", prestige: 40, bar: 80 },
    ]);
    expect(picks.map((pick) => [pick.afterRace, pick.teamId, pick.driverId])).toEqual([
      [1, "small", "slow"],
      [1, "big", "ace"],
    ]);
  });

  it("signs an impatient driver earlier than a patient one", () => {
    const at = (draw: number) =>
      seasonMarket(
        state(),
        ticking({ ...inputs([team("only", 1, 50)], { solo: 50 }), afterRace: 10 }),
        fixed(draw),
        withBars({ driverStart: 10, driverEnd: -10, teamStart: -100, teamEnd: -100 }),
      ).picks[0]?.afterRace ?? 0;
    expect(at(0.999)).toBeLessThan(at(0));
  });

  it("announces a retirement at the first tick past its share of the season, and fills the seat", () => {
    const { market, picks } = seasonMarket(
      state([deal("old", "big", 1999, NEXT)]),
      ticking({ ...inputs([team("big", 1, 80)], { young: 60 }), afterRace: 10 }),
      fixed(0.5),
      withBars({ retirementShare: 0.45 }),
    );
    const retired = market.events.find((e) => e.kind === "retired");
    expect(retired?.afterRace).toBe(5);
    expect(contractOf(market.contracts, "old", NEXT)).toBeUndefined();
    expect(picks[0]).toMatchObject({ afterRace: 5, teamId: "big", driverId: "young" });
  });

  it("holds an owner's seat from the first tick, so nobody else is signed to it", () => {
    const { market, picks } = seasonMarket(
      state(),
      ticking(
        inputs([team("own", 1, 70)], { owner: 20, star: 90 }, [
          { driverId: "owner", teamId: "own" },
        ]),
      ),
      fixed(0.5),
      withBars(),
    );
    expect(picks).toEqual([]);
    expect(contractOf(market.contracts, "owner", NEXT)?.teamId).toBe("own");
    expect(market.events.find((e) => e.driverId === "owner")?.afterRace).toBe(1);
  });

  it("still sacks only after the last race", () => {
    const { market } = seasonMarket(
      state([deal("flop", "big", 1999, NEXT + 1)]),
      ticking({
        ...inputs([team("big", 1, 80)], { flop: 50, spare: 40 }),
        disappointment: { flop: DISAPPOINTMENT.sackFull * 2 },
      }),
      fixed(0),
      withBars(),
    );
    const sacked = market.events.find((e) => e.kind === "sacked");
    expect(sacked?.afterRace).toBe(7);
  });

  it("does not depend on the order the teams and drivers are listed in", () => {
    const run = (reversed: boolean) => {
      const listed = reversed ? [...teams].reverse() : teams;
      const pool = Object.fromEntries(
        reversed ? Object.entries(drivers).reverse() : Object.entries(drivers),
      );
      return seasonMarket(
        state([deal("good", "mid", 1999, YEAR)]),
        ticking(inputs(listed, pool)),
        createRng(11),
        withBars({ driverStart: 5, driverEnd: -5, teamStart: 5, teamEnd: -5 }, { orderNoise: 5 }),
      );
    };
    expect(run(true).market).toEqual(run(false).market);
  });

  it("runs only the end when given no ticks", () => {
    const base = inputs(teams, drivers);
    const run = (withTicks: SeasonMarketInputs) =>
      seasonMarket(state(), withTicks, createRng(3), withBars()).market;
    expect(run({ ...base, ticks: [] })).toEqual(run(base));
    expect(run(base).events.every((e) => e.afterRace === 7)).toBe(true);
  });
});

/** A generator that returns 0.5 and counts its draws. */
function counting(): { rng: Rng; draws: () => number } {
  let draws = 0;
  const rng = createRngFromSource({
    next: () => {
      draws += 1;
      return 0.5;
    },
    getState: () => [0, 0, 0, 0],
  });
  return { rng, draws: () => draws };
}

/**
 * Our own poaching values, on: bars at what each side expects, the odds at 1
 * unless given, whatever his lead over the free drivers.
 */
function poaching(
  over: Partial<MarketConstants["poaching"]> = {},
  reservation: Partial<ReservationConstants> = {},
): MarketConstants {
  return {
    ...withBars(reservation),
    poaching: {
      topTeams: 1,
      gap: 15,
      premium: 0,
      qualityFrom: -100,
      qualityFull: -100,
      odds: 1,
      ...over,
    },
  };
}

const poached = (market: MarketState) => market.events.filter((e) => e.kind === "poached");

describe("seasonMarket: poaching", () => {
  const GAP = 15;
  const big = team("big", 1, 80);
  const small = team("small", 1, 80 - GAP - 10);
  // A driver the small team holds for next season, better than anyone free.
  const held = [deal("star", "small", 1999, NEXT + 1)];
  const pool = { star: 90, slow: 30 };

  it("lets a top team buy a driver out of a clearly smaller team, logging poached then signed", () => {
    const { market, picks } = seasonMarket(
      state(held),
      ticking(inputs([big, small], pool)),
      fixed(0.5),
      poaching({ gap: GAP }),
    );
    expect(poached(market)).toEqual([
      {
        year: YEAR,
        afterRace: 1,
        kind: "poached",
        driverId: "star",
        teamId: "small",
        lastSeason: YEAR,
      },
    ]);
    expect(kinds(market, "star")).toEqual(["poached", "signed"]);
    expect(contractOf(market.contracts, "star", NEXT)?.teamId).toBe("big");
    expect(picks[0]).toMatchObject({ driverId: "star", teamId: "big", poachedFrom: "small" });
    expect(picks.filter((pick) => pick.poachedFrom !== null)).toHaveLength(1);
  });

  it("opens the small team's seat, which the cascade fills", () => {
    const { market, picks } = seasonMarket(
      state(held),
      ticking(inputs([big, small], pool)),
      fixed(0.5),
      poaching({ gap: GAP }),
    );
    expect(contractOf(market.contracts, "slow", NEXT)?.teamId).toBe("small");
    expect(picks.find((pick) => pick.driverId === "slow")).toMatchObject({
      teamId: "small",
      poachedFrom: null,
    });
    expect(picks.findIndex((pick) => pick.driverId === "slow")).toBeGreaterThan(
      picks.findIndex((pick) => pick.driverId === "star"),
    );
  });

  it("buys nobody when his contract cannot be bought out, and logs an approach instead", () => {
    const { market, ticks, picks } = seasonMarket(
      state(held),
      ticking(inputs([big, small], pool)),
      fixed(0.5),
      poaching({ gap: GAP, odds: 0.1 }),
    );
    expect(poached(market)).toEqual([]);
    expect(picks.every((pick) => pick.poachedFrom === null)).toBe(true);
    expect(contractOf(market.contracts, "star", NEXT)?.teamId).toBe("small");
    expect(ticks[0]?.approaches).toEqual([{ driverId: "star", teamId: "big", odds: 0.1 }]);
    for (const tick of ticks) {
      const keys = tick.approaches.map((a) => `${a.driverId}|${a.teamId}`);
      expect(new Set(keys).size).toBe(keys.length);
    }
  });

  it("buys nobody with odds at 0 either, the top team still approaching", () => {
    const { market, ticks } = seasonMarket(
      state(held),
      ticking(inputs([big, small], pool)),
      fixed(0.5),
      poaching({ gap: GAP, odds: 0 }),
    );
    expect(poached(market)).toEqual([]);
    expect(ticks[0]?.approaches).toEqual([{ driverId: "star", teamId: "big", odds: 0 }]);
  });

  it("falls back to a free driver when the first choice cannot be bought", () => {
    const { picks } = seasonMarket(
      state(held),
      ticking(inputs([big, small], { star: 90, slow: 30, mid: 60 })),
      fixed(0.5),
      poaching({ gap: GAP, odds: 0.1 }),
    );
    const bigPick = picks.find((pick) => pick.teamId === "big");
    expect(bigPick).toBeDefined();
    expect(bigPick?.driverId).not.toBe("star");
  });

  it("is only ever done by one of the top teams", () => {
    // With one top team only "big" may, and it has no seat; with two, "mid" may.
    const settled = [deal("vet", "big", 1999, NEXT + 1), ...held];
    const field = [big, team("mid", 1, small.prestige + GAP), small];
    const run = (topTeams: number) =>
      seasonMarket(
        state(settled),
        ticking(inputs(field, { ...pool, vet: 50, free: 40 })),
        fixed(0.5),
        poaching({ gap: GAP, topTeams }),
      );
    const narrow = run(1);
    expect(poached(narrow.market)).toEqual([]);
    expect(narrow.ticks.every((tick) => tick.approaches.length === 0)).toBe(true);
    const wider = run(2);
    expect(poached(wider.market)).toHaveLength(1);
    expect(wider.picks.find((pick) => pick.poachedFrom !== null)).toMatchObject({
      teamId: "mid",
      poachedFrom: "small",
    });
  });

  it("never buys a driver out of another top team", () => {
    const rival = team("rival", 1, 70);
    const { market, ticks } = seasonMarket(
      state([deal("star", "rival", 1999, NEXT + 1)]),
      ticking(inputs([big, rival, small], pool)),
      fixed(0.5),
      poaching({ gap: 1, topTeams: 2 }),
    );
    expect(poached(market)).toEqual([]);
    expect(contractOf(market.contracts, "star", NEXT)?.teamId).toBe("rival");
    expect(ticks.every((tick) => tick.approaches.length === 0)).toBe(true);
  });

  it("needs the poacher to stand at least the gap above the driver's team", () => {
    const at = (prestige: number) =>
      seasonMarket(
        state(held),
        ticking(inputs([big, team("small", 1, prestige)], pool)),
        fixed(0.5),
        poaching({ gap: GAP }),
      );
    // Exactly the gap: allowed. A point closer: not, and not even an approach.
    expect(poached(at(big.prestige - GAP).market)).toHaveLength(1);
    const close = at(big.prestige - GAP + 1);
    expect(poached(close.market)).toEqual([]);
    expect(close.ticks.every((tick) => tick.approaches.length === 0)).toBe(true);
  });

  it("asks the premium on top of its bar before it will approach a driver at all", () => {
    const run = (premium: number) =>
      seasonMarket(
        state(held),
        ticking(inputs([big, small], pool)),
        fixed(0.5),
        poaching({ gap: GAP, premium }),
      );
    // His reputation clears the bar (the best free driver's) plus a modest premium only.
    expect(poached(run(pool.star - pool.slow).market)).toHaveLength(1);
    const dear = run(pool.star - pool.slow + 1);
    expect(poached(dear.market)).toEqual([]);
    expect(dear.ticks.every((tick) => tick.approaches.length === 0)).toBe(true);
  });

  it("never buys an owner-driver out of his own team", () => {
    const { market, ticks } = seasonMarket(
      state(),
      ticking(inputs([big, small], pool, [{ driverId: "star", teamId: "small" }])),
      fixed(0.5),
      poaching({ gap: GAP }),
    );
    expect(contractOf(market.contracts, "star", NEXT)?.teamId).toBe("small");
    expect(poached(market)).toEqual([]);
    expect(ticks.every((tick) => tick.approaches.length === 0)).toBe(true);
  });

  it("draws one buy-out chance per driver in the pool, none at 0 odds", () => {
    const count = (odds: number) => {
      const { rng, draws } = counting();
      seasonMarket(state(held), inputs([big, small], pool), rng, poaching({ gap: GAP, odds }));
      return draws();
    };
    expect(count(0.5) - count(0)).toBe(Object.keys(pool).length);
  });
});

describe("seasonMarket: a new challenge", () => {
  const big = team("big", 1, 80);
  // His usual bar for the big seat is its prestige; the discount lets him take less.
  const NEW_CHALLENGE = { from: 5, odds: 1, perSeason: 0, discount: 10 };
  const small = team("small", 1, big.prestige - NEW_CHALLENGE.discount);
  const pool = { vet: 90, other: 30 };
  const expiring = [deal("vet", "big", 1995, YEAR)];
  const firstYear = YEAR - NEW_CHALLENGE.from + 1;
  const stints = { vet: { teamId: "big", from: firstYear, last: YEAR } };
  const longAtBig: MarketState = { ...state(expiring), stints };

  function wanting(challenge: Partial<typeof NEW_CHALLENGE> = {}): MarketConstants {
    return { ...withBars(), newChallenge: { ...NEW_CHALLENGE, ...challenge } };
  }

  it("never lets his own team sign him, though it would renew him otherwise", () => {
    const without = seasonMarket(
      longAtBig,
      ticking(inputs([big, small], pool)),
      fixed(0.5),
      wanting({ odds: 0 }),
    );
    expect(contractOf(without.market.contracts, "vet", NEXT)?.teamId).toBe("big");
    expect(without.newChallenges).toEqual([]);

    const wants = seasonMarket(
      longAtBig,
      ticking(inputs([big, small], pool)),
      fixed(0.5),
      wanting(),
    );
    expect(wants.newChallenges).toEqual(["vet"]);
    expect(contractOf(wants.market.contracts, "vet", NEXT)?.teamId).toBe("small");
    const atBig = wants.market.events.filter((e) => e.driverId === "vet" && e.teamId === "big");
    expect(atBig).toEqual([]);
  });

  it("drops his bar by the discount, so he takes a seat under his usual bar", () => {
    const { picks } = seasonMarket(
      longAtBig,
      ticking(inputs([big, small], pool)),
      fixed(0.5),
      wanting(),
    );
    const pick = picks.find((each) => each.driverId === "vet");
    expect(pick?.teamId).toBe("small");
    expect(pick?.prestige).toBe(big.prestige - NEW_CHALLENGE.discount);
    expect(pick?.driverBar).toBe(big.prestige - NEW_CHALLENGE.discount);
    // The same seat, a point lower, is refused with the discount lost: no seat suits him.
    const lower = team("small", 1, big.prestige - NEW_CHALLENGE.discount - 1);
    const none = seasonMarket(
      longAtBig,
      ticking(inputs([big, lower], pool)),
      fixed(0.5),
      wanting(),
    );
    expect(none.picks.find((each) => each.driverId === "vet" && each.afterRace < 7)).toBe(
      undefined,
    );
  });

  it("never signs him at his own team in the end's forced fill either", () => {
    const run = (odds: number) =>
      seasonMarket(longAtBig, inputs([big, small], pool), fixed(0.5), wanting({ odds }));
    expect(contractOf(run(0).market.contracts, "vet", NEXT)?.teamId).toBe("big");
    const wants = run(1);
    expect(contractOf(wants.market.contracts, "vet", NEXT)?.teamId).toBe("small");
    expect(contractOf(wants.market.contracts, "other", NEXT)?.teamId).toBe("big");
  });

  it("leaves the seat empty when only the driver who wants out of it is free", () => {
    const { market, unfilled } = seasonMarket(
      longAtBig,
      inputs([big], { vet: 90 }),
      fixed(0.5),
      wanting(),
    );
    expect(contractOf(market.contracts, "vet", NEXT)).toBeUndefined();
    expect(unfilled).toBe(1);
  });

  it("needs a stint of enough seasons at the team he races for, running up to this season", () => {
    const wantsAt = (stint: { teamId: string; from: number; last: number } | undefined) =>
      seasonMarket(
        { ...state(expiring), stints: stint === undefined ? {} : { vet: stint } },
        inputs([big, small], pool),
        fixed(0.5),
        wanting(),
      ).newChallenges;
    expect(wantsAt({ teamId: "big", from: firstYear, last: YEAR })).toEqual(["vet"]);
    expect(wantsAt({ teamId: "big", from: firstYear + 1, last: YEAR })).toEqual([]);
    expect(wantsAt({ teamId: "small", from: firstYear, last: YEAR })).toEqual([]);
    expect(wantsAt({ teamId: "big", from: firstYear, last: YEAR - 1 })).toEqual([]);
    expect(wantsAt(undefined)).toEqual([]);
  });

  it("only wants one when his contract is up, never while he holds one for next season", () => {
    const { newChallenges } = seasonMarket(
      { ...state([deal("vet", "big", 1995, NEXT + 1)]), stints },
      inputs([big, small], pool),
      fixed(0.5),
      wanting(),
    );
    expect(newChallenges).toEqual([]);
  });

  it("rises with each season past the first it counts from, capped at certain", () => {
    const tenure = 12;
    const long: MarketState = {
      ...state(expiring),
      stints: { vet: { teamId: "big", from: YEAR - tenure + 1, last: YEAR } },
    };
    const run = (draw: number, perSeason: number, odds: number) =>
      seasonMarket(long, inputs([big, small], pool), fixed(draw), wanting({ odds, perSeason }))
        .newChallenges;
    // Odds at 12 seasons: 0.1 + 7 * 0.05 = 0.45, from 5.
    expect(run(0.4, 0.05, 0.1)).toEqual(["vet"]);
    expect(run(0.4, 0, 0.1)).toEqual([]);
    expect(run(0.999, 1, 0.5)).toEqual(["vet"]);
  });

  it("draws one chance a driver who can want it, none at 0 odds", () => {
    const count = (odds: number) => {
      const { rng, draws } = counting();
      seasonMarket(longAtBig, inputs([big, small], pool), rng, wanting({ odds }));
      return draws();
    };
    expect(count(1) - count(0)).toBe(1);
  });
});

describe("seasonMarket: a held-back retirement", () => {
  const big = team("big", 1, 80);
  const retiring = [deal("old", "big", 1999, NEXT)];
  const run = (lateRetirementOdds: number, ticks = true) => {
    const base = { ...inputs([big], { young: 60 }), afterRace: 10 };
    return seasonMarket(
      state(retiring),
      ticks ? ticking(base) : base,
      fixed(0.5),
      withBars({ retirementShare: 0.45, lateRetirementOdds }),
    );
  };

  it("announces it after the last race instead of at the retirement tick", () => {
    const quiet = run(0);
    expect(quiet.market.events.find((e) => e.kind === "retired")?.afterRace).toBe(5);
    expect(quiet.lateRetirements).toEqual([]);

    const held = run(1);
    const retired = held.market.events.find((e) => e.kind === "retired");
    expect(retired).toMatchObject({ driverId: "old", afterRace: 10, lastSeason: YEAR });
    expect(held.market.retired.old).toBe(YEAR);
    expect(contractOf(held.market.contracts, "old", NEXT)).toBeUndefined();
    expect(held.lateRetirements).toEqual(["old"]);
  });

  it("keeps his seat taken through the ticks, so it opens only for the end's forced fill", () => {
    const quiet = run(0);
    expect(quiet.picks[0]).toMatchObject({ afterRace: 5, driverId: "young" });
    const held = run(1);
    expect(held.picks).toHaveLength(1);
    expect(held.picks[0]).toMatchObject({ afterRace: 10, driverId: "young", teamBar: null });
    expect(held.ticks.every((tick) => tick.unsigned === 1)).toBe(true);
  });

  it("is announced after the last race even when no tick runs", () => {
    const { market } = run(1, false);
    expect(market.events.find((e) => e.kind === "retired")?.afterRace).toBe(10);
    expect(contractOf(market.contracts, "young", NEXT)?.teamId).toBe("big");
  });

  it("is never held back for a driver without a contract, who retires at the tick", () => {
    const { market, lateRetirements } = seasonMarket(
      { ...state(), lastTeams: { gone: "big" } },
      {
        ...ticking({ ...inputs([big], { young: 60 }), afterRace: 10 }),
        retiring: { gone: "age" },
      },
      fixed(0.5),
      withBars({ retirementShare: 0.45, lateRetirementOdds: 1 }),
    );
    expect(market.events.find((e) => e.driverId === "gone")?.afterRace).toBe(5);
    expect(lateRetirements).toEqual([]);
  });

  it("draws one chance a leaving contracted driver, none at 0 odds", () => {
    const count = (odds: number) => {
      const { rng, draws } = counting();
      seasonMarket(
        state(retiring),
        inputs([big], { young: 60 }),
        rng,
        withBars({ lateRetirementOdds: odds }),
      );
      return draws();
    };
    expect(count(0.9) - count(0)).toBe(1);
  });
});

describe("seasonMarket: the team's bar never passes the best driver it could sign", () => {
  const teams = [team("big", 1, 80), team("mid", 1, 60)];
  const drivers = { ace: 90, good: 70, fair: 50 };
  const PREMIUM = 40;

  it("lets the top seat sign the best free driver at the first tick, whatever premium it asks", () => {
    const { picks } = seasonMarket(
      state(),
      ticking(inputs(teams, drivers)),
      fixed(0.5),
      withBars({ teamStart: PREMIUM, teamEnd: PREMIUM }),
    );
    expect(picks[0]).toMatchObject({ afterRace: 1, teamId: "big", driverId: "ace" });
    expect(picks.every((pick) => pick.afterRace === 1)).toBe(true);
  });

  it("holds every bar at or under the score of the driver signed", () => {
    const { picks } = seasonMarket(
      state(),
      ticking(inputs(teams, drivers)),
      fixed(0.5),
      withBars({ teamStart: PREMIUM, teamEnd: PREMIUM }),
    );
    for (const pick of picks) {
      expect(pick.teamBar ?? Number.NEGATIVE_INFINITY).toBeLessThanOrEqual(
        pick.reputation + pick.bonus - pick.penalty - pick.youth,
      );
    }
  });
});

describe("buyoutOdds", () => {
  const P = { topTeams: 1, gap: 15, premium: 0, qualityFrom: 5, qualityFull: 25, odds: 0.6 };

  it("is 0 up to the lower gap and the full odds from the upper one", () => {
    expect(buyoutOdds(-10, P)).toBe(0);
    expect(buyoutOdds(P.qualityFrom, P)).toBe(0);
    expect(buyoutOdds(P.qualityFull, P)).toBeCloseTo(P.odds);
    expect(buyoutOdds(P.qualityFull + 50, P)).toBeCloseTo(P.odds);
  });

  it("rises in a straight line between, never turning back", () => {
    const mid = (P.qualityFrom + P.qualityFull) / 2;
    expect(buyoutOdds(mid, P)).toBeCloseTo(P.odds / 2);
    let last = 0;
    for (let gap = P.qualityFrom; gap <= P.qualityFull; gap += 1) {
      const odds = buyoutOdds(gap, P);
      expect(odds).toBeGreaterThanOrEqual(last);
      last = odds;
    }
  });

  it("gives the full odds past a lower gap when the two gaps meet", () => {
    const step = { ...P, qualityFrom: 10, qualityFull: 10 };
    expect(buyoutOdds(10, step)).toBe(0);
    expect(buyoutOdds(11, step)).toBe(P.odds);
  });
});

describe("seasonMarket: a buy-out's odds follow his lead over the free drivers", () => {
  const big = team("big", 1, 80);
  const small = team("small", 1, 50);
  const held = [deal("star", "small", 1999, NEXT + 1)];
  const curve = { gap: 15, qualityFrom: 0, qualityFull: 40, odds: 0.8 };
  const run = (free: Record<string, number>, draw: number) =>
    seasonMarket(
      state(held),
      ticking(inputs([big, small], { star: 90, ...free })),
      fixed(draw),
      poaching(curve),
    );
  const lead = (free: Record<string, number>) => 90 - Math.max(...Object.values(free));

  it("logs the approach with the odds of his lead when the draw is over them", () => {
    const free = { best: 70 };
    const { ticks, market } = run(free, 0.999);
    expect(poached(market)).toEqual([]);
    expect(ticks[0]?.approaches).toEqual([
      { driverId: "star", teamId: "big", odds: buyoutOdds(lead(free), poaching(curve).poaching) },
    ]);
  });

  it("buys him out on a draw under his odds, and not on one over them", () => {
    const free = { best: 70 };
    const odds = buyoutOdds(lead(free), poaching(curve).poaching);
    expect(odds).toBeGreaterThan(0);
    expect(odds).toBeLessThan(curve.odds);
    expect(poached(run(free, odds / 2).market)).toHaveLength(1);
    expect(poached(run(free, (odds + 1) / 2).market)).toEqual([]);
  });

  it("makes a driver further ahead of the best free driver likelier to be bought", () => {
    const near = run({ best: 80 }, 0.999).ticks[0]?.approaches[0]?.odds ?? Number.NaN;
    const far = run({ best: 40 }, 0.999).ticks[0]?.approaches[0]?.odds ?? Number.NaN;
    expect(far).toBeGreaterThan(near);
  });

  it("buys nobody whose lead is within the lower gap, whatever the draw", () => {
    const { market, ticks } = seasonMarket(
      state(held),
      ticking(inputs([big, small], { star: 90, best: 85 })),
      fixed(0),
      poaching({ ...curve, qualityFrom: 10 }),
    );
    expect(poached(market)).toEqual([]);
    expect(ticks[0]?.approaches[0]?.odds).toBe(0);
  });
});

/** Our own rookie-age values: one era 1900 on at 22, the penalty 3 a year under, squared off. */
const ROOKIE_AGE = { eras: [{ from: 1900, age: 22 }], weight: 3, steepness: 1 };

describe("rookieAgeOf and rookiePenalty", () => {
  const eras = {
    eras: [
      { from: 1950, age: 25 },
      { from: 1980, age: 22 },
      { from: 2000, age: 20 },
    ],
    weight: 2,
    steepness: 2,
  };

  it("reads the latest era that began by the year, the first for a year before it", () => {
    expect(rookieAgeOf(1900, eras)).toBe(25);
    expect(rookieAgeOf(1950, eras)).toBe(25);
    expect(rookieAgeOf(1979, eras)).toBe(25);
    expect(rookieAgeOf(1980, eras)).toBe(22);
    expect(rookieAgeOf(2030, eras)).toBe(20);
  });

  it("is 0 at or over the era's age", () => {
    expect(rookiePenalty(22, 1990, eras)).toBe(0);
    expect(rookiePenalty(30, 1990, eras)).toBe(0);
  });

  it("is the weight times the years under, to the steepness, rising with each year", () => {
    expect(rookiePenalty(20, 1990, eras)).toBeCloseTo(eras.weight * 2 ** eras.steepness);
    let last = 0;
    for (let age = 22; age >= 14; age -= 1) {
      const penalty = rookiePenalty(age, 1990, eras);
      expect(penalty).toBeGreaterThanOrEqual(last);
      last = penalty;
    }
    // A steepness over 1 makes a prodigy cost more than twice a year under.
    expect(rookiePenalty(18, 1990, eras)).toBeGreaterThan(2 * rookiePenalty(20, 1990, eras));
  });

  it("follows the era of the signing year", () => {
    expect(rookiePenalty(22, 1990, eras)).toBe(0);
    expect(rookiePenalty(25, 1970, eras)).toBe(0);
    expect(rookiePenalty(22, 1970, eras)).toBeGreaterThan(0);
    expect(rookiePenalty(19, 2010, eras)).toBeGreaterThan(0);
  });
});

describe("seasonMarket: a rookie young for his era", () => {
  const constants = { ...withBars(), rookieAge: ROOKIE_AGE };
  const drivers = { kid: 70, vet: 60 };
  const KID_AGE = 15;
  const penalty = rookiePenalty(KID_AGE, NEXT, ROOKIE_AGE);

  it("is worth less to a team by the penalty, here enough to pass over him for the veteran", () => {
    expect(penalty).toBeGreaterThan(drivers.kid - drivers.vet);
    const { picks } = seasonMarket(
      state(),
      { ...inputs([team("solo", 1)], drivers), rookieAges: { kid: KID_AGE } },
      fixed(0.5),
      constants,
    );
    expect(picks[0]).toMatchObject({ driverId: "vet", youth: 0 });
    const without = seasonMarket(
      state(),
      inputs([team("solo", 1)], drivers),
      fixed(0.5),
      constants,
    );
    expect(without.picks[0]?.driverId).toBe("kid");
  });

  it("records the penalty on his pick, and none on anyone else's", () => {
    const { picks } = seasonMarket(
      state(),
      { ...inputs([team("pair", 2)], drivers), rookieAges: { kid: KID_AGE } },
      fixed(0.5),
      constants,
    );
    expect(picks.find((pick) => pick.driverId === "kid")?.youth).toBeCloseTo(penalty);
    expect(picks.find((pick) => pick.driverId === "vet")?.youth).toBe(0);
  });

  it("costs nothing at his era's age, nor a driver missing from rookieAges", () => {
    const { picks } = seasonMarket(
      state(),
      {
        ...inputs([team("pair", 2)], drivers),
        rookieAges: { kid: rookieAgeOf(NEXT, ROOKIE_AGE) },
      },
      fixed(0.5),
      constants,
    );
    expect(picks.every((pick) => pick.youth === 0)).toBe(true);
  });

  it("is not signed at a tick whose bar was set on his reputation", () => {
    const run = (rookieAges: Record<string, number>) =>
      seasonMarket(
        state(),
        ticking({ ...inputs([team("solo", 1)], drivers), rookieAges }),
        fixed(0.5),
        constants,
      );
    expect(run({}).picks[0]).toMatchObject({ afterRace: 1, driverId: "kid" });
    expect(run({ kid: KID_AGE }).picks[0]?.afterRace).toBeGreaterThan(1);
  });
});

describe("returnReluctance", () => {
  const R = { reluctance: 4, titleReluctance: 6, keep: 0.5 };

  it("is 0 for a team he never raced for", () => {
    expect(returnReluctance(undefined, NEXT, R)).toBe(0);
  });

  it("is the reluctance in full after one season away, and more for a title", () => {
    expect(returnReluctance({ last: NEXT - 2, titles: 0 }, NEXT, R)).toBeCloseTo(R.reluctance);
    expect(returnReluctance({ last: NEXT - 2, titles: 3 }, NEXT, R)).toBeCloseTo(
      R.reluctance + R.titleReluctance,
    );
  });

  it("keeps its share for each further season away", () => {
    const at = (away: number) => returnReluctance({ last: NEXT - 2 - away, titles: 1 }, NEXT, R);
    for (let away = 1; away < 5; away += 1) {
      expect(at(away)).toBeCloseTo(at(0) * R.keep ** away);
    }
  });

  it("never exceeds the full amount for a team he left more recently", () => {
    expect(returnReluctance({ last: NEXT - 1, titles: 0 }, NEXT, R)).toBeCloseTo(R.reluctance);
  });
});

describe("seasonMarket: returning to a former team", () => {
  const RETURNS = { reluctance: 4, titleReluctance: 6, keep: 0.5 };
  const constants = { ...withBars(), returns: RETURNS };
  const teams = [team("big", 1, 80), team("mid", 1, 60)];
  const pool = { ace: 90, slow: 30 };
  const aceAtMid = [deal("ace", "mid", 1999, YEAR)];
  const withFormer = (formerTeams: MarketState["formerTeams"], held = aceAtMid): MarketState => ({
    ...state(held),
    formerTeams,
  });
  const run = (formerTeams: MarketState["formerTeams"]) =>
    seasonMarket(withFormer(formerTeams), ticking(inputs(teams, pool)), fixed(0.5), constants);

  it("signs him at once with no former team, his bar the seat's prestige", () => {
    const { picks } = run({});
    expect(picks[0]).toMatchObject({ driverId: "ace", teamId: "big", driverBar: 80 });
  });

  it("raises his bar for a former team, so a seat short of it is turned down", () => {
    const former = { ace: { big: { last: YEAR - 1, titles: 0 } } };
    const { ticks } = run(former);
    const bar = 80 + returnReluctance(former.ace.big, NEXT, RETURNS);
    expect(bar).toBeGreaterThan(80);
    expect(ticks[0]?.refusals).toContainEqual({
      driverId: "ace",
      teamId: "big",
      prestige: 80,
      bar,
    });
  });

  it("asks more for a team he won a title with, and less the longer he is away", () => {
    const barFor = (last: number, titles: number) =>
      run({ ace: { big: { last, titles } } }).ticks[0]?.refusals.find(
        (refusal) => refusal.driverId === "ace" && refusal.teamId === "big",
      )?.bar ?? Number.NaN;
    expect(barFor(YEAR - 1, 1)).toBeGreaterThan(barFor(YEAR - 1, 0));
    expect(barFor(YEAR - 6, 0)).toBeLessThan(barFor(YEAR - 1, 0));
  });

  it("asks nothing of his own team, renewing as before", () => {
    const former = { ace: { big: { last: YEAR - 1, titles: 2 } } };
    const { picks } = seasonMarket(
      withFormer(former, [deal("ace", "big", 1999, YEAR)]),
      ticking(inputs(teams, pool)),
      fixed(0.5),
      constants,
    );
    expect(picks[0]).toMatchObject({ driverId: "ace", teamId: "big", driverBar: 80 });
  });
});

describe("seasonMarket: the season's grid joins the former teams", () => {
  const teams = [team("big", 1, 80), team("mid", 1, 60)];
  const racing = [deal("ace", "big", 1999, YEAR + 2), deal("good", "mid", 1999, YEAR + 2)];
  const run = (base: MarketState, champion?: string | null) =>
    seasonMarket(
      base,
      { ...inputs(teams, { ace: 90, good: 70 }), ...(champion === undefined ? {} : { champion }) },
      fixed(0.5),
      withBars(),
    ).market.formerTeams;

  it("records each driver's team this season, the champion's title counted", () => {
    const former = run(state(racing), "ace");
    expect(former.ace?.big).toEqual({ last: YEAR, titles: 1 });
    expect(former.good?.mid).toEqual({ last: YEAR, titles: 0 });
  });

  it("adds to what was there, keeping other teams and earlier titles", () => {
    const base: MarketState = {
      ...state(racing),
      formerTeams: {
        ace: { big: { last: YEAR - 3, titles: 2 }, old: { last: 1990, titles: 1 } },
      },
    };
    const former = run(base, "ace");
    expect(former.ace?.big).toEqual({ last: YEAR, titles: 3 });
    expect(former.ace?.old).toEqual({ last: 1990, titles: 1 });
    expect(run(base, "good").ace?.big).toEqual({ last: YEAR, titles: 2 });
  });

  it("counts no title with no champion given, or a champion who did not race", () => {
    for (const champion of [undefined, null, "nobody"]) {
      const former = run(state(racing), champion);
      expect(former.ace?.big?.titles).toBe(0);
      expect(former.nobody).toBeUndefined();
    }
  });

  it("includes a driver who retires after the season, and leaves the input state alone", () => {
    const base = state([deal("old", "big", 1999, YEAR), ...racing.slice(1)]);
    const before = JSON.stringify(base);
    const former = run(base, "old");
    expect(former.old?.big).toEqual({ last: YEAR, titles: 1 });
    expect(JSON.stringify(base)).toBe(before);
  });

  it("does not record a driver who only signs for next season", () => {
    const former = run(state(racing));
    expect(Object.keys(former).sort()).toEqual(["ace", "good"]);
  });
});

describe("seasonMarket: a team folding", () => {
  const lotus = team("lotus", 2, 60);
  const racingOn = [team("big", 1, 80)];
  const fold = (afterRace: number) => [{ teamId: "lotus", seats: lotus.seats, afterRace }];
  /** The season's ticks, each reading the folding team too: its prestige comes off them. */
  const folding = (base: SeasonMarketInputs): SeasonMarketInputs => {
    const ticked = ticking(base);
    return {
      ...ticked,
      ticks: (ticked.ticks ?? []).map((tick) => ({ ...tick, teams: [...tick.teams, lotus] })),
    };
  };
  const pool = { ace: 90, good: 70, fair: 50 };

  it("signs for next season like any team until it announces, then releases them at that tick", () => {
    const announced = 4;
    const { market, picks } = seasonMarket(
      state(),
      folding({ ...inputs(racingOn, pool), folds: fold(announced) }),
      fixed(0.5),
      withBars(),
    );
    const early = picks.filter((pick) => pick.teamId === "lotus");
    expect(early.length).toBeGreaterThan(0);
    expect(early.every((pick) => pick.afterRace < announced)).toBe(true);
    for (const pick of early) {
      expect(market.events).toContainEqual(
        expect.objectContaining({
          kind: "released",
          driverId: pick.driverId,
          teamId: "lotus",
          afterRace: announced,
          lastSeason: YEAR,
        }),
      );
    }
    expect(market.contracts.some((c) => c.teamId === "lotus" && c.lastSeason >= NEXT)).toBe(false);
  });

  it("cuts contracts carried in as well as ones signed this season, all at the announcement", () => {
    const announced = 3;
    const { market, picks } = seasonMarket(
      state([deal("carried", "lotus", 1999, 2003)]),
      folding({ ...inputs(racingOn, { ...pool, carried: 40 }), folds: fold(announced) }),
      fixed(0.5),
      withBars(),
    );
    const signedHere = picks.filter((pick) => pick.teamId === "lotus").map((pick) => pick.driverId);
    expect(signedHere.length).toBeGreaterThan(0);
    const released = market.events.filter((e) => e.kind === "released" && e.teamId === "lotus");
    expect(released.map((e) => e.driverId).sort()).toEqual(["carried", ...signedHere].sort());
    expect(released.every((e) => e.afterRace === announced)).toBe(true);
    // The carried contract now ends with this season.
    expect(market.contracts.find((c) => c.driverId === "carried")?.lastSeason).toBe(YEAR);
  });

  it("signs nobody after it announces", () => {
    for (const announced of [1, 2, 5]) {
      const { market, picks } = seasonMarket(
        state(),
        folding({ ...inputs(racingOn, pool), folds: fold(announced) }),
        fixed(0.5),
        withBars(),
      );
      expect(
        picks.filter((pick) => pick.teamId === "lotus" && pick.afterRace >= announced),
      ).toEqual([]);
      expect(
        market.events.filter(
          (e) => e.teamId === "lotus" && e.kind === "signed" && e.afterRace >= announced,
        ),
      ).toEqual([]);
      expect(market.contracts.some((c) => c.teamId === "lotus" && c.lastSeason >= NEXT)).toBe(
        false,
      );
    }
  });

  it("announcing at the first race leaves it signing nobody at all", () => {
    const { picks } = seasonMarket(
      state(),
      folding({ ...inputs(racingOn, pool), folds: fold(1) }),
      fixed(0.5),
      withBars(),
    );
    expect(picks.some((pick) => pick.teamId === "lotus")).toBe(false);
  });

  it("signs nobody it released at the tick it released him, only from the next", () => {
    const roomy = [team("big", 4, 80)];
    for (const announced of [1, 2, 4, 6]) {
      const { market } = seasonMarket(
        state([deal("carried", "lotus", 1999, 2003)]),
        folding({ ...inputs(roomy, { ...pool, carried: 95 }), folds: fold(announced) }),
        fixed(0.5),
        withBars(),
      );
      const released = market.events.filter((e) => e.kind === "released");
      expect(released.length).toBeGreaterThan(0);
      for (const { driverId, afterRace } of released) {
        const signedThen = market.events.some(
          (e) =>
            e.driverId === driverId &&
            (e.kind === "signed" || e.kind === "renewed") &&
            e.afterRace === afterRace,
        );
        expect(signedThen).toBe(false);
      }
      const signed = market.events.find((e) => e.kind === "signed" && e.driverId === "carried");
      expect(signed?.afterRace).toBeGreaterThan(announced);
    }
  });

  describe("announced after the last race", () => {
    const carried = state([deal("carried", "lotus", 1999, 2003)]);
    const base = { ...inputs(racingOn, { carried: 40 }), folds: fold(7) };

    for (const [name, make] of [
      ["with ticks", folding],
      ["with the end alone", (b: SeasonMarketInputs) => b],
    ] as const) {
      it(`releases at the end before the forced fill, freeing its drivers for it (${name})`, () => {
        const { market } = seasonMarket(carried, make(base), fixed(0.5), withBars());
        const released = market.events.findIndex(
          (e) => e.kind === "released" && e.driverId === "carried",
        );
        const filled = market.events.findIndex(
          (e) => e.kind === "signed" && e.driverId === "carried",
        );
        expect(released).toBeGreaterThanOrEqual(0);
        expect(filled).toBeGreaterThan(released);
        expect(market.events[released]).toMatchObject({
          teamId: "lotus",
          afterRace: base.afterRace,
        });
        expect(contractOf(market.contracts, "carried", NEXT)?.teamId).toBe("big");
      });
    }

    it("keeps him out of the season's signings, as he is under contract until then", () => {
      const { picks } = seasonMarket(carried, folding(base), fixed(0.5), withBars());
      expect(picks.every((pick) => pick.afterRace === base.afterRace)).toBe(true);
    });
  });

  it("still releases a team missing from the teams at the end, with no folds given", () => {
    for (const make of [folding, (b: SeasonMarketInputs) => b]) {
      const { market } = seasonMarket(
        state([deal("carried", "lotus", 1999, 2003)]),
        make(inputs(racingOn, { carried: 40 })),
        fixed(0.5),
        withBars(),
      );
      const released = market.events.filter((e) => e.kind === "released" && e.teamId === "lotus");
      expect(released).toHaveLength(1);
      expect(released[0]).toMatchObject({ driverId: "carried", afterRace: 7 });
    }
  });
});

describe("seasonMarket: talk of a fold", () => {
  const RELUCTANCE = 7;
  const constants: MarketConstants = {
    ...withBars(),
    folds: { ...MARKET_CONSTANTS.folds, reluctance: RELUCTANCE },
  };
  const teams = [team("big", 1, 80), team("mid", 1, 60)];
  const pool = { ace: 90, slow: 30 };
  const run = (foldTalk?: Record<string, number>) =>
    seasonMarket(
      state(),
      ticking({ ...inputs(teams, pool), ...(foldTalk === undefined ? {} : { foldTalk }) }),
      fixed(0.5),
      constants,
    );
  const aceAtBig = (picks: ReturnType<typeof run>["picks"]) =>
    picks.find((pick) => pick.driverId === "ace" && pick.teamId === "big");

  it("signs a driver the seat clears without talk, and refuses him with it", () => {
    expect(aceAtBig(run().picks)?.afterRace).toBe(1);
    const talked = run({ big: 1 });
    expect(talked.ticks[0]?.refusals).toContainEqual({
      driverId: "ace",
      teamId: "big",
      prestige: 80,
      bar: 80 + RELUCTANCE,
    });
    expect(aceAtBig(talked.picks)?.afterRace).toBeGreaterThan(1);
  });

  it("keeps the bar raised in every tick after the talk's", () => {
    const { ticks } = run({ big: 1 });
    for (const tick of ticks) {
      expect(tick.refusals).toContainEqual({
        driverId: "ace",
        teamId: "big",
        prestige: 80,
        bar: 80 + RELUCTANCE,
      });
    }
  });

  it("leaves the bar alone before the talk's tick", () => {
    const { ticks, picks } = run({ big: 2 });
    expect(aceAtBig(picks)?.afterRace).toBe(1);
    expect(ticks[0]?.refusals.some((r) => r.teamId === "big")).toBe(false);
  });

  it("raises it only for the team talked of", () => {
    const { ticks, picks } = run({ mid: 1 });
    expect(aceAtBig(picks)?.afterRace).toBe(1);
    expect(ticks[0]?.refusals.some((r) => r.teamId === "big")).toBe(false);
  });
});

/** Our own partnership values. */
const LEANS: PartnershipConstants = {
  looseShare: 0.5,
  youngSeasons: 2,
  youth: 4,
  promotion: 6,
  demotion: 3,
  away: 5,
  topTeams: 1,
  rookieLengthWeights: [0, 0, 1],
};

/** Our own values with the leans on: `lean` for nationality, `over` on `LEANS`. */
function leaning(
  lean = 0,
  over: Partial<PartnershipConstants> = {},
  base: MarketConstants = config({}, [1]),
): MarketConstants {
  return { ...base, nationality: { lean }, partnerships: { ...LEANS, ...over } };
}

const full = (seniorId: string, juniorId: string): Partnership => ({
  seniorId,
  juniorId,
  kind: "full",
});
const loose = (seniorId: string, juniorId: string): Partnership => ({
  seniorId,
  juniorId,
  kind: "loose",
});

/** Whom `teamId` signed for next season. */
const signedBy = (market: MarketState, teamId: string) =>
  market.contracts
    .filter((c) => c.teamId === teamId && c.firstSeason === NEXT)
    .map((c) => c.driverId)
    .sort();

describe("partnershipShare and juniorLengthWeights", () => {
  it("gives a full partnership every lean and a loose one its share", () => {
    expect(partnershipShare("full", LEANS)).toBe(1);
    expect(partnershipShare("loose", LEANS)).toBe(LEANS.looseShare);
  });

  it("blends the junior's rookie lengths into the usual ones by the share", () => {
    expect(juniorLengthWeights(1, [1, 1, 1], LEANS)).toEqual([0, 0, 1]);
    expect(juniorLengthWeights(0, [2, 2], LEANS)).toEqual([0.5, 0.5, 0]);
    expect(juniorLengthWeights(0.5, [1, 1], LEANS)).toEqual([0.25, 0.25, 0.5]);
  });
});

describe("seasonMarket: the nationality lean", () => {
  const pool = { ita: 50, brit: 52 };
  const nationals = (lean: number, bases: Record<string, string> | undefined) =>
    seasonMarket(
      state(),
      {
        ...inputs([team("fer", 1)], pool),
        nationalities: { ita: "IT", brit: "GB" },
        ...(bases === undefined ? {} : { teamBases: bases }),
      },
      fixed(0.5),
      leaning(lean),
    );

  it("lets a driver of the team's nationality beat a slightly better-reputed one", () => {
    const { market, picks } = nationals(3, { fer: "IT" });
    expect(signedBy(market, "fer")).toEqual(["ita"]);
    expect(picks[0]).toMatchObject({ driverId: "ita", home: 3, partnership: 0 });
  });

  it("leans nowhere with the lean at 0, or with no base for the team", () => {
    expect(signedBy(nationals(0, { fer: "IT" }).market, "fer")).toEqual(["brit"]);
    expect(signedBy(nationals(3, undefined).market, "fer")).toEqual(["brit"]);
    expect(nationals(3, undefined).picks[0]?.home).toBe(0);
  });

  it("leans a renewal the same way: its own driver of its nationality", () => {
    const renewal = (lean: number) =>
      seasonMarket(
        state([deal("ita", "fer", 1999, YEAR)]),
        {
          ...inputs([team("fer", 1)], { ita: 40, brit: 52 }),
          nationalities: { ita: "IT", brit: "GB" },
          teamBases: { fer: "IT" },
        },
        // A renewal draw of 0.5 gives part of the renewal bonus, short of the gap.
        fixed(0.5),
        leaning(lean),
      );
    expect(signedBy(renewal(0).market, "fer")).toEqual(["brit"]);
    expect(signedBy(renewal(20).market, "fer")).toEqual(["ita"]);
  });
});

describe("seasonMarket: a junior team", () => {
  const vetted = { vet: 6 };

  it("leans toward a driver in his first seasons, a loose junior by its share", () => {
    const pick = (partnership: Partnership, raced: number) =>
      signedBy(
        seasonMarket(
          state(),
          {
            ...inputs([team("tr", 1)], { kid: 50, vet: 53 }),
            seasonsRaced: { ...vetted, kid: raced },
            partnerships: [partnership],
          },
          fixed(0.5),
          leaning(),
        ).market,
        "tr",
      );
    expect(pick(full("rb", "tr"), 0)).toEqual(["kid"]);
    expect(pick(full("rb", "tr"), 1)).toEqual(["kid"]);
    expect(pick(full("rb", "tr"), 2)).toEqual(["vet"]);
    expect(pick(loose("rb", "tr"), 0)).toEqual(["vet"]);
    expect(pick(full("tr", "other"), 0)).toEqual(["vet"]);
  });

  it("waives the rookie-age penalty in full, a loose junior its share of it", () => {
    const rookieAge = { eras: [{ from: 1950, age: 25 }], weight: 1, steepness: 2 };
    const run = (partnerships: readonly Partnership[]) =>
      seasonMarket(
        state(),
        {
          ...inputs([team("tr", 1)], { kid: 50, vet: 53 }),
          seasonsRaced: vetted,
          rookieAges: { kid: 16 },
          partnerships,
        },
        fixed(0.5),
        { ...leaning(), rookieAge },
      );
    const signedFull = run([full("rb", "tr")]);
    expect(signedBy(signedFull.market, "tr")).toEqual(["kid"]);
    expect(signedFull.picks[0]).toMatchObject({ youth: 0, partnership: LEANS.youth });
    expect(signedBy(run([]).market, "tr")).toEqual(["vet"]);
    expect(signedBy(run([loose("rb", "tr")]).market, "tr")).toEqual(["vet"]);
  });

  it("signs a rookie on its own lengths, anyone else on the usual ones", () => {
    const { market } = seasonMarket(
      state(),
      {
        ...inputs([team("tr", 2)], { kid: 50, vet: 53 }),
        seasonsRaced: vetted,
        partnerships: [full("rb", "tr")],
      },
      fixed(0.5),
      leaning(),
    );
    expect(contractOf(market.contracts, "kid", NEXT)?.lastSeason).toBe(NEXT + 2);
    expect(contractOf(market.contracts, "vet", NEXT)?.lastSeason).toBe(NEXT);
  });

  it("takes back a driver its full senior let go, never a loose one's", () => {
    const run = (partnership: Partnership) =>
      signedBy(
        seasonMarket(
          state([deal("dropped", "rb", 1999, YEAR)]),
          {
            ...inputs([team("tr", 1)], { dropped: 50, other: 52 }),
            seasonsRaced: { dropped: 5, other: 5 },
            partnerships: [partnership],
          },
          fixed(0.5),
          leaning(),
        ).market,
        "tr",
      );
    expect(run(full("rb", "tr"))).toEqual(["dropped"]);
    expect(run(loose("rb", "tr"))).toEqual(["other"]);
  });
});

describe("seasonMarket: a junior team's senior and the other top teams", () => {
  // The kid raced for the junior this season; his contract is up.
  const kidAtJunior = [deal("kid", "tr", 1999, YEAR)];
  const raced = { kid: 5, vet: 5 };

  it("leans the senior toward the junior's driver, a loose one by its share", () => {
    const run = (partnership: Partnership) =>
      seasonMarket(
        state(kidAtJunior),
        {
          ...inputs([team("rb", 1, 80)], { kid: 50, vet: 54 }),
          seasonsRaced: raced,
          partnerships: [partnership],
        },
        fixed(0.5),
        leaning(),
      );
    const signedFull = run(full("rb", "tr"));
    expect(signedBy(signedFull.market, "rb")).toEqual(["kid"]);
    expect(signedFull.picks[0]?.partnership).toBe(LEANS.promotion);
    expect(signedBy(run(loose("rb", "tr")).market, "rb")).toEqual(["vet"]);
  });

  it("leans another top team away from the junior's driver, and no team outside the top", () => {
    const run = (prestige: number, partnerships: readonly Partnership[]) =>
      seasonMarket(
        state(kidAtJunior),
        {
          ...inputs([team("big", 1, prestige), team("mid", 0, 60)], { kid: 50, vet: 48 }),
          seasonsRaced: raced,
          partnerships,
        },
        fixed(0.5),
        leaning(),
      );
    expect(signedBy(run(90, [full("rb", "tr")]).market, "big")).toEqual(["vet"]);
    expect(signedBy(run(90, []).market, "big")).toEqual(["kid"]);
    // Below "mid" in prestige, "big" is outside the top team.
    expect(signedBy(run(50, [full("rb", "tr")]).market, "big")).toEqual(["kid"]);
  });
});

describe("seasonMarket: a call-up from a full junior", () => {
  // The kid races for the junior this season and is held by it next season too.
  const held = [deal("kid", "tr", 1999, NEXT + 1)];
  const run = (partnerships: readonly Partnership[], ticks = true) => {
    const base: SeasonMarketInputs = {
      ...inputs([team("rb", 1, 80), team("tr", 1, 50)], { kid: 90, slow: 30 }),
      seasonsRaced: { kid: 5, slow: 5 },
      partnerships,
    };
    return seasonMarket(
      state(held),
      ticks ? ticking(base) : base,
      fixed(0.5),
      leaning(0, {}, withBars()),
    );
  };

  it("lets the senior sign him out of his contract during the season, for next season", () => {
    const { market, picks } = run([full("rb", "tr")]);
    expect(kinds(market, "kid")).toEqual(["promoted", "signed"]);
    expect(market.events.find((e) => e.kind === "promoted")).toMatchObject({
      afterRace: 1,
      driverId: "kid",
      teamId: "tr",
      lastSeason: YEAR,
    });
    expect(contractOf(market.contracts, "kid", YEAR)?.teamId).toBe("tr");
    expect(contractOf(market.contracts, "kid", NEXT)?.teamId).toBe("rb");
    expect(picks.find((pick) => pick.driverId === "kid")).toMatchObject({
      teamId: "rb",
      promotedFrom: "tr",
      poachedFrom: null,
    });
    // His seat at the junior is signed by the cascade.
    expect(signedBy(market, "tr")).toEqual(["slow"]);
  });

  it("calls nobody up from a loose junior, nor at the end's fill", () => {
    for (const result of [run([loose("rb", "tr")]), run([full("rb", "tr")], false)]) {
      expect(kinds(result.market, "kid")).toEqual([]);
      expect(contractOf(result.market.contracts, "kid", NEXT)?.teamId).toBe("tr");
      expect(result.picks.every((pick) => pick.promotedFrom === null)).toBe(true);
    }
  });
});
