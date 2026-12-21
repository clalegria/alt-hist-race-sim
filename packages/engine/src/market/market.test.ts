import { describe, expect, it } from "vitest";
import { createRng, createRngFromSource } from "../rng/index.js";
import type { Rng } from "../rng/types.js";
import { MARKET_CONSTANTS, type MarketConstants } from "./constants.js";
import {
  contractLength,
  contractOf,
  emptyMarket,
  marketRng,
  signGrid,
  unsigned,
} from "./market.js";
import type { Contract, MarketState, Seat } from "./types.js";

/** A generator that returns `value` on every draw. */
function fixed(value: number): Rng {
  return createRngFromSource({ next: () => value, getState: () => [0, 0, 0, 0] });
}

const GRID: readonly Seat[] = [
  { driverId: "senna", teamId: "mclaren" },
  { driverId: "prost", teamId: "mclaren" },
  { driverId: "mansell", teamId: "williams" },
];

/** Everyone's reputation as the year opens, for the contracts `signGrid` records. */
const REPUTATION = (driverId: string) => driverId.length * 10;

describe("marketRng", () => {
  it("is the same stream for the same seed, and not the race stream", () => {
    const a = marketRng(42);
    const b = marketRng(42);
    const draws = [a.next(), a.next(), a.next()];
    expect([b.next(), b.next(), b.next()]).toEqual(draws);
    const race = createRng(42);
    expect([race.next(), race.next(), race.next()]).not.toEqual(draws);
  });
});

describe("contractLength", () => {
  const weights = MARKET_CONSTANTS.contractLengthWeights;
  const lengths = weights.flatMap((weight, index) => (weight > 0 ? [index + 1] : []));

  it("only gives lengths that have a weight", () => {
    const rng = createRng(7);
    for (let i = 0; i < 500; i += 1) {
      expect(lengths).toContain(contractLength(rng));
    }
  });

  it("covers the whole draw range, ends included", () => {
    expect(lengths).toContain(contractLength(fixed(0)));
    expect(lengths).toContain(contractLength(fixed(0.999_999_999)));
  });

  it("never gives a length whose weight is zero", () => {
    const only: MarketConstants = { ...MARKET_CONSTANTS, contractLengthWeights: [0, 1, 0] };
    for (const value of [0, 0.25, 0.5, 0.999_999_999]) {
      expect(contractLength(fixed(value), only)).toBe(2);
    }
  });

  it("refuses weights with nothing to draw", () => {
    expect(() =>
      contractLength(fixed(0.5), { ...MARKET_CONSTANTS, contractLengthWeights: [0, 0] }),
    ).toThrow(RangeError);
  });
});

describe("contractOf and unsigned", () => {
  const contracts: Contract[] = [
    { driverId: "senna", teamId: "mclaren", firstSeason: 1988, lastSeason: 1990, signedAt: 50 },
  ];

  it("finds a contract only in the seasons it covers", () => {
    expect(contractOf(contracts, "senna", 1988)).toBe(contracts[0]);
    expect(contractOf(contracts, "senna", 1990)).toBe(contracts[0]);
    expect(contractOf(contracts, "senna", 1987)).toBeUndefined();
    expect(contractOf(contracts, "senna", 1991)).toBeUndefined();
  });

  it("lists who holds no contract that year, in the order given", () => {
    expect(unsigned(["prost", "senna", "mansell"], contracts, 1989)).toEqual(["prost", "mansell"]);
    expect(unsigned(["prost", "senna"], contracts, 1991)).toEqual(["prost", "senna"]);
  });
});

describe("signGrid", () => {
  it("signs every seated driver once in a run's first year, before the first race", () => {
    const state = signGrid(null, GRID, 1988, REPUTATION, createRng(1));
    expect(state.contracts.map((c) => c.driverId).sort()).toEqual(["mansell", "prost", "senna"]);
    for (const contract of state.contracts) {
      const seat = GRID.find((s) => s.driverId === contract.driverId);
      expect(contract.teamId).toBe(seat?.teamId);
      expect(contract.firstSeason).toBe(1988);
      expect(contract.lastSeason).toBeGreaterThanOrEqual(1988);
      expect(contract.signedAt).toBe(REPUTATION(contract.driverId));
    }
    expect(state.events).toHaveLength(3);
    for (const event of state.events) {
      expect(event).toMatchObject({ year: 1988, afterRace: 0, kind: "signed" });
      expect(event.lastSeason).toBe(contractOf(state.contracts, event.driverId, 1988)?.lastSeason);
    }
  });

  it("does not depend on the order the grid is listed in", () => {
    const a = signGrid(null, GRID, 1988, REPUTATION, createRng(3));
    const b = signGrid(null, [...GRID].reverse(), 1988, REPUTATION, createRng(3));
    expect(b).toEqual(a);
  });

  it("keeps a running contract, even when history moved the driver", () => {
    const previous: MarketState = {
      ...emptyMarket(1988),
      contracts: [
        { driverId: "prost", teamId: "mclaren", firstSeason: 1988, lastSeason: 1990, signedAt: 50 },
      ],
      events: [],
    };
    const moved: Seat[] = [{ driverId: "prost", teamId: "ferrari" }];
    const state = signGrid(previous, moved, 1989, REPUTATION, createRng(1));
    expect(state.contracts).toEqual(previous.contracts);
    expect(state.events).toEqual([]);
  });

  it("drops a contract that has run out, and renews with the same team", () => {
    const previous: MarketState = {
      ...emptyMarket(1988),
      contracts: [
        { driverId: "senna", teamId: "mclaren", firstSeason: 1988, lastSeason: 1988, signedAt: 50 },
      ],
      events: [],
    };
    const state = signGrid(previous, [GRID[0] as Seat], 1989, REPUTATION, createRng(1));
    expect(state.contracts).toHaveLength(1);
    expect(state.contracts[0]?.firstSeason).toBe(1989);
    expect(state.events).toEqual([expect.objectContaining({ kind: "renewed", year: 1989 })]);
  });

  it("calls a contract with another team a signing", () => {
    const previous: MarketState = {
      ...emptyMarket(1988),
      contracts: [
        {
          driverId: "mansell",
          teamId: "ferrari",
          firstSeason: 1989,
          lastSeason: 1990,
          signedAt: 50,
        },
      ],
      events: [],
    };
    const state = signGrid(previous, [GRID[2] as Seat], 1991, REPUTATION, createRng(1));
    expect(state.events).toEqual([
      expect.objectContaining({ kind: "signed", driverId: "mansell", teamId: "williams" }),
    ]);
  });

  it("opens a run at the year it starts in, and carries it on", () => {
    const first = signGrid(null, GRID, 1988, REPUTATION, createRng(1));
    expect(first.since).toBe(1988);
    expect(signGrid(first, GRID, 1990, REPUTATION, createRng(1)).since).toBe(1988);
  });

  it("records the team every seated driver last raced for, keeping those not seated", () => {
    const first = signGrid(null, GRID, 1988, REPUTATION, createRng(1));
    for (const seat of GRID) {
      expect(first.lastTeams[seat.driverId]).toBe(seat.teamId);
    }
    const moved: Seat[] = [{ driverId: "senna", teamId: "ferrari" }];
    const second = signGrid(first, moved, 1989, REPUTATION, createRng(1));
    expect(second.lastTeams.senna).toBe("ferrari");
    expect(second.lastTeams.mansell).toBe("williams");
  });

  it("carries the retirement records on", () => {
    const previous: MarketState = {
      ...emptyMarket(1988),
      retirementAges: { senna: 38 },
      retired: { prost: 1988 },
    };
    const state = signGrid(previous, [], 1989, REPUTATION, createRng(1));
    expect(state.retirementAges).toEqual(previous.retirementAges);
    expect(state.retired).toEqual(previous.retired);
  });

  it("starts each year's events afresh", () => {
    const first = signGrid(null, GRID, 1988, REPUTATION, createRng(1));
    const second = signGrid(first, [], 1989, REPUTATION, createRng(2));
    expect(second.events).toEqual([]);
  });
});

describe("signGrid: stints", () => {
  const seat = (teamId: string, driverId = "senna"): Seat[] => [{ driverId, teamId }];

  it("starts a stint at a driver's first seat, this year to this year", () => {
    const state = signGrid(null, GRID, 1988, REPUTATION, createRng(1));
    for (const { driverId, teamId } of GRID) {
      expect(state.stints[driverId]).toEqual({ teamId, from: 1988, last: 1988 });
    }
  });

  it("runs a stint on while he races for the same team year after year", () => {
    let state = signGrid(null, seat("mclaren"), 1988, REPUTATION, createRng(1));
    for (const year of [1989, 1990, 1991]) {
      state = signGrid(state, seat("mclaren"), year, REPUTATION, createRng(1));
      expect(state.stints.senna).toEqual({ teamId: "mclaren", from: 1988, last: year });
    }
  });

  it("starts a new stint on a change of team", () => {
    const first = signGrid(null, seat("mclaren"), 1988, REPUTATION, createRng(1));
    const moved = signGrid(first, seat("ferrari"), 1989, REPUTATION, createRng(1));
    expect(moved.stints.senna).toEqual({ teamId: "ferrari", from: 1989, last: 1989 });
  });

  it("starts a new stint after a gap season, even back at the same team", () => {
    const first = signGrid(null, seat("mclaren"), 1988, REPUTATION, createRng(1));
    const back = signGrid(first, seat("mclaren"), 1990, REPUTATION, createRng(1));
    expect(back.stints.senna).toEqual({ teamId: "mclaren", from: 1990, last: 1990 });
  });

  it("runs on a stint a run opened with (the real seasons before it)", () => {
    const opening: MarketState = {
      ...emptyMarket(1988),
      stints: { senna: { teamId: "mclaren", from: 1984, last: 1987 } },
    };
    const state = signGrid(opening, seat("mclaren"), 1988, REPUTATION, createRng(1));
    expect(state.stints.senna).toEqual({ teamId: "mclaren", from: 1984, last: 1988 });
  });

  it("keeps the stints of drivers not seated, untouched", () => {
    const first = signGrid(null, GRID, 1988, REPUTATION, createRng(1));
    const next = signGrid(first, seat("ferrari", "prost"), 1989, REPUTATION, createRng(1));
    expect(next.stints.senna).toEqual(first.stints.senna);
    expect(next.stints.mansell).toEqual(first.stints.mansell);
  });
});

describe("signGrid: rumours", () => {
  it("clears the year's rumours, as it does its events", () => {
    const previous: MarketState = {
      ...emptyMarket(1988),
      rumours: [{ kind: "fold", year: 1988, afterRace: 2, teamId: "mclaren" }],
    };
    expect(signGrid(previous, GRID, 1989, REPUTATION, createRng(1)).rumours).toEqual([]);
    expect(signGrid(null, GRID, 1988, REPUTATION, createRng(1)).rumours).toEqual([]);
  });
});
