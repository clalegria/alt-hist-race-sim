import { describe, expect, it } from "vitest";
import { createRng, createRngFromSource } from "../rng/index.js";
import type { Rng } from "../rng/types.js";
import {
  type DisappointmentConstants,
  MARKET_CONSTANTS,
  type MarketConstants,
  type SigningConstants,
} from "./constants.js";
import {
  type EndOfSeasonInputs,
  endOfSeason,
  type MarketTeam,
  renewalBonus,
} from "./endOfSeason.js";
import { contractOf } from "./market.js";
import type { Contract, MarketState } from "./types.js";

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
  };
}

const YEAR = 2000;
const NEXT = YEAR + 1;

function team(teamId: string, seats: number, prestige = 50, shortfall = 0): MarketTeam {
  return { teamId, seats, prestige, shortfall };
}

function state(contracts: readonly Contract[] = []): MarketState {
  return { contracts, events: [] };
}

function inputs(
  teams: readonly MarketTeam[],
  drivers: Record<string, number>,
  owners: EndOfSeasonInputs["owners"] = [],
): EndOfSeasonInputs {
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

describe("endOfSeason: retirement", () => {
  it("cuts a retiree's contract into next season to end this year and logs it", () => {
    const { market } = endOfSeason(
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
    const { market } = endOfSeason(
      state([deal("senna", "mclaren", NEXT, NEXT + 1)]),
      inputs([team("mclaren", 1)], { prost: 50 }),
      fixed(0.5),
      config(),
    );
    expect(market.contracts.some((c) => c.driverId === "senna")).toBe(false);
    expect(kinds(market, "senna")).toEqual(["retired"]);
  });

  it("retires a missing driver whose contract just ends", () => {
    const { market } = endOfSeason(
      state([deal("senna", "mclaren", 1998, YEAR)]),
      inputs([team("mclaren", 1)], { prost: 50 }),
      fixed(0.5),
      config(),
    );
    expect(kinds(market, "senna")).toEqual(["retired"]);
  });

  it("does not retire anyone who is still available", () => {
    const { market } = endOfSeason(
      state([deal("senna", "mclaren", 1998, YEAR)]),
      inputs([team("mclaren", 1)], { senna: 50 }),
      fixed(0.5),
      config(),
    );
    expect(kinds(market, "senna")).not.toContain("retired");
  });
});

describe("endOfSeason: owner-drivers", () => {
  const teams = [team("ferrari", 1), team("mclaren", 1)];
  const drivers = { enzo: 10, prost: 90 };
  const owners = [{ driverId: "enzo", teamId: "ferrari" }];

  it("releases an owner from his other team and signs him for one season, as signed", () => {
    const { market } = endOfSeason(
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
    const { market } = endOfSeason(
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
    const { market } = endOfSeason(
      state(),
      inputs(teams, { prost: 90 }, owners),
      fixed(0.5),
      config(),
    );
    expect(market.contracts.some((c) => c.driverId === "enzo")).toBe(false);
  });

  it("ignores an owner whose team is not racing", () => {
    const { market } = endOfSeason(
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

describe("endOfSeason: folding and shrinking", () => {
  it("releases every driver of a team that is not racing next season", () => {
    const { market } = endOfSeason(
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
    const { market, unfilled } = endOfSeason(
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

describe("endOfSeason: pecking order", () => {
  const drivers = { a1: 90, a2: 80, a3: 70, a4: 60 };

  it("lets the higher prestige sign first, and a team fill all its seats before the next", () => {
    const { order, picks } = endOfSeason(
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
    const { order } = endOfSeason(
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

describe("endOfSeason: renewal bonus", () => {
  const contracts = [deal("inc", "ferrari", 1999, YEAR)];
  const drivers = { inc: 50, ext: 55 };
  const teams = [team("ferrari", 1)];

  it("lets a team's own expiring driver beat a better-reputed free one when the bonus is large", () => {
    const { market, picks } = endOfSeason(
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
    const { market, picks } = endOfSeason(
      state(contracts),
      inputs(teams, drivers),
      fixed(0.999_999),
      config({ renewalBonus: 0 }),
    );
    expect(kinds(market, "ext")).toEqual(["signed"]);
    expect(picks[0]).toMatchObject({ driverId: "ext", bonus: 0, passedOver: null });
  });

  it("gives a bonus of 0 to anyone who is not the team's own driver", () => {
    const { picks } = endOfSeason(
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

describe("endOfSeason: forced resolution and contract lengths", () => {
  it("fills every seat while anyone is free", () => {
    const teams = [team("a", 2, 60), team("b", 3, 40)];
    const drivers = { d1: 10, d2: 20, d3: 30, d4: 40, d5: 50, d6: 60, d7: 70 };
    const { market, unfilled, picks } = endOfSeason(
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
    const { market, unfilled } = endOfSeason(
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
    const { market, picks } = endOfSeason(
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
    const { market } = endOfSeason(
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

describe("endOfSeason: contracts already covering next season", () => {
  it("keeps them and signs only the open seats", () => {
    const held = deal("senna", "ferrari", 1999, 2003);
    const { market, picks } = endOfSeason(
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
    const { market } = endOfSeason(
      state([deal("senna", "ferrari", 1999, 2003)]),
      inputs([team("ferrari", 1, 20), team("mclaren", 1, 90)], { senna: 99, prost: 10 }),
      fixed(0.5),
      config(),
    );
    expect(contractOf(market.contracts, "senna", NEXT)?.teamId).toBe("ferrari");
    expect(contractOf(market.contracts, "prost", NEXT)?.teamId).toBe("mclaren");
  });
});

describe("endOfSeason: determinism", () => {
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
    const first = endOfSeason(state(contracts), inputs(teams, drivers, owners), createRng(9), wide);
    const second = endOfSeason(
      state(contracts),
      inputs(teams, drivers, owners),
      createRng(9),
      wide,
    );
    expect(second).toEqual(first);
  });

  it("does not depend on the order teams or drivers are listed in", () => {
    const first = endOfSeason(state(contracts), inputs(teams, drivers, owners), createRng(9), wide);
    const shuffled = endOfSeason(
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

describe("endOfSeason: sackings", () => {
  const teams = [team("ferrari", 1), team("mclaren", 1)];
  const drivers = { flop: 60, spare: 40 };
  const held = [deal("flop", "ferrari", 1999, 2003)];
  const { sackFrom, sackFull } = DISAPPOINTMENT;
  const bad = { flop: sackFull };

  it("sacks a driver under contract whose odds the draw falls under, and logs it", () => {
    const { market, sackings } = endOfSeason(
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
    const { market } = endOfSeason(
      state(held),
      { ...inputs(teams, drivers), disappointment: bad },
      fixed(0),
      config(),
    );
    expect(contractOf(market.contracts, "flop", NEXT)?.teamId).toBe("mclaren");
    expect(contractOf(market.contracts, "spare", NEXT)?.teamId).toBe("ferrari");
  });

  it("keeps him when the draw clears the odds", () => {
    const { sackings, market } = endOfSeason(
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
      endOfSeason(
        state(held),
        { ...inputs(teams, { ...drivers, other: 50 }), disappointment },
        sequence([0.1, 0.7, 0.3, 0.9, 0.2]),
        config({ orderNoise: 5 }),
      );
    expect(run({ flop: sackFrom })).toEqual(run({}));
  });

  it("never sacks an owner-driver from his own team", () => {
    const { sackings } = endOfSeason(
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

describe("endOfSeason: disappointment at renewal", () => {
  const contracts = [deal("inc", "ferrari", 1999, YEAR)];
  const drivers = { inc: 50, ext: 45 };
  const teams = [team("ferrari", 1)];

  it("takes it off the team's own expiring driver, who can lose the seat to a lower-reputed one", () => {
    const run = (disappointment: Record<string, number>) =>
      endOfSeason(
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
    const { picks } = endOfSeason(
      state(contracts),
      { ...inputs(teams, drivers), disappointment: { inc: 2 } },
      fixed(0.5),
      config({ renewalBonus: 0 }),
    );
    expect(picks[0]?.driverId).toBe("inc");
    expect(picks[0]?.penalty).toBeCloseTo(2 * DISAPPOINTMENT.renewalPenalty);
  });

  it("records the reputation each new contract was signed at", () => {
    const { market } = endOfSeason(
      state(contracts),
      inputs(teams, drivers),
      fixed(0.5),
      config({ renewalBonus: 0 }),
    );
    const signed = contractOf(market.contracts, "inc", NEXT);
    expect(signed?.signedAt).toBe(drivers.inc);
  });
});
