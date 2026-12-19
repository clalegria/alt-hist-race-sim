import { describe, expect, it } from "vitest";
import {
  addTallies,
  type CareerTally,
  type CareerYear,
  careerBalance,
  careerYears,
  drivers,
  EMPTY_TALLY,
  teams,
  validateSeedData,
} from "./index.js";

const FIELDS = Object.keys(EMPTY_TALLY) as (keyof CareerTally)[];

/** Ids that exist in the pools; who they are is not the point. */
const [driverA, driverB] = drivers.map((driver) => driver.id);
const [teamA] = teams.map((team) => team.id);
if (driverA === undefined || driverB === undefined || teamA === undefined) {
  throw new Error("the pools are too small for these fixtures");
}

const tally = (overrides: Partial<CareerTally>): CareerTally => ({ ...EMPTY_TALLY, ...overrides });

const year = (
  y: number,
  driverTallies: Record<string, CareerTally>,
  teamTallies: Record<string, CareerTally> = {},
): CareerYear => ({ year: y, note: "made up", drivers: driverTallies, teams: teamTallies });

const YEARS: readonly CareerYear[] = [
  year(2001, { [driverA]: tally({ wins: 2, starts: 5, seasons: 1, points: 10.5 }) }),
  year(
    2002,
    { [driverA]: tally({ titles: 1, starts: 6, seasons: 1 }), [driverB]: tally({ poles: 1 }) },
    { [teamA]: tally({ titles: 1, wins: 3 }) },
  ),
  year(2003, { [driverB]: tally({ podiums: 4, starts: 7, seasons: 1, points: 0.5 }) }),
];

describe("careerBalance", () => {
  it("is empty before the first year", () => {
    const balance = careerBalance(2001, YEARS);
    expect(balance.drivers.size).toBe(0);
    expect(balance.teams.size).toBe(0);
  });

  it("sums only the years before the start year, field by field", () => {
    const balance = careerBalance(2003, YEARS);
    expect(balance.drivers.get(driverA)).toEqual(
      tally({ titles: 1, wins: 2, starts: 11, seasons: 2, points: 10.5 }),
    );
    expect(balance.drivers.get(driverB)).toEqual(tally({ poles: 1 }));
    expect(balance.teams.get(teamA)).toEqual(tally({ titles: 1, wins: 3 }));
  });

  it("leaves out a competitor who first appears in the start year", () => {
    expect(careerBalance(2002, YEARS).drivers.has(driverB)).toBe(false);
  });
});

describe("addTallies", () => {
  it("adds every field, and the empty tally changes nothing", () => {
    const a = tally({
      titles: 1,
      wins: 2,
      podiums: 3,
      poles: 4,
      starts: 5,
      seasons: 6,
      points: 7.5,
    });
    expect(addTallies(a, EMPTY_TALLY)).toEqual(a);
    expect(addTallies(a, a)).toEqual(
      tally({ titles: 2, wins: 4, podiums: 6, poles: 8, starts: 10, seasons: 12, points: 15 }),
    );
  });
});

describe("the generated career files", () => {
  it("are one per year, in order", () => {
    const years = careerYears.map((y) => y.year);
    expect(new Set(years).size).toBe(years.length);
    expect([...years].sort((a, b) => a - b)).toEqual(years);
  });

  it("grow the balance by exactly each year's figures, and never shrink it", () => {
    for (const current of careerYears) {
      const before = careerBalance(current.year);
      const after = careerBalance(current.year + 1);
      for (const kind of ["drivers", "teams"] as const) {
        const added = new Map(Object.entries(current[kind]));
        for (const id of new Set([...before[kind].keys(), ...after[kind].keys()])) {
          const was = before[kind].get(id) ?? EMPTY_TALLY;
          const is = after[kind].get(id) ?? EMPTY_TALLY;
          const expected = addTallies(was, added.get(id) ?? EMPTY_TALLY);
          for (const field of FIELDS) {
            expect(is[field], `${current.year} ${kind} ${id} ${field}`).toBeCloseTo(
              expected[field],
              6,
            );
            expect(is[field]).toBeGreaterThanOrEqual(was[field]);
          }
        }
      }
    }
  });
});

describe("validating career figures", () => {
  const check = (pool: readonly CareerYear[]) => () => {
    validateSeedData(undefined, undefined, undefined, undefined, pool);
  };

  it("accepts well-formed figures, including fractional points", () => {
    expect(check(YEARS)).not.toThrow();
  });

  it("rejects an id the pools do not know", () => {
    expect(check([year(2001, { "no-such-driver": tally({}) })])).toThrow("unknown driver");
    expect(check([year(2001, {}, { "no-such-team": tally({}) })])).toThrow("unknown team");
  });

  it("rejects a negative figure, and a count that is not whole", () => {
    expect(check([year(2001, { [driverA]: tally({ points: -1 }) })])).toThrow("points");
    expect(check([year(2001, { [driverA]: tally({ wins: 1.5 }) })])).toThrow("whole number");
  });

  it("rejects a missing field, an extra field, and a year listed twice", () => {
    const { poles: _, ...missing } = tally({});
    expect(check([year(2001, { [driverA]: missing as CareerTally })])).toThrow("poles");
    const extra = { ...tally({}), laps: 3 } as CareerTally;
    expect(check([year(2001, { [driverA]: extra })])).toThrow("laps");
    expect(check([year(2001, {}), year(2001, {})])).toThrow("appear twice");
  });
});
