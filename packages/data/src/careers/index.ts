/**
 * The real career figures: one generated `<year>.json` per real season, and
 * the opening balance a run starts from.
 *
 * Nothing before a run's first season has result rows to derive from, so a
 * driver's or team's real record before it is this **balance**, and a total
 * worth showing is the balance plus what the run's own results add. Simulated
 * results are never written back into it.
 *
 * Each file holds one season's figures rather than a running total, so no
 * year repeats the ones before it; the balance before a start year is the sum
 * of every file before it. The files are written by `pnpm careers`
 * (`tools/careers`) from the real record and never edited by hand.
 */

import { type Globber, yearFiles } from "../discover.js";
import type { CareerTally, CareerYear } from "../types.js";

// `import.meta.url` through a variable: see `yearFiles`.
const self = import.meta.url;

// Pure, so a bundle that never reads the figures leaves the files out.
const DISCOVERED: readonly CareerYear[] = /* @__PURE__ */ yearFiles<CareerYear>(self, () =>
  (import.meta as unknown as Globber).glob("./*.json", { eager: true }),
);

/** Every year's real figures, earliest first. */
export const careerYears: readonly CareerYear[] = /* @__PURE__ */ [...DISCOVERED].sort(
  (a, b) => a.year - b.year,
);

/** The first season with a constructors' champion: a team's title counts from it. */
export const FIRST_CONSTRUCTORS_TITLE = 1958;

/** Nothing yet: what a competitor with no real record starts from. */
export const EMPTY_TALLY: CareerTally = {
  titles: 0,
  wins: 0,
  podiums: 0,
  poles: 0,
  starts: 0,
  seasons: 0,
  points: 0,
};

/** Two tallies added field by field: a balance and what a run added to it. */
export function addTallies(a: CareerTally, b: CareerTally): CareerTally {
  return {
    titles: a.titles + b.titles,
    wins: a.wins + b.wins,
    podiums: a.podiums + b.podiums,
    poles: a.poles + b.poles,
    starts: a.starts + b.starts,
    seasons: a.seasons + b.seasons,
    points: a.points + b.points,
  };
}

/** Everyone's real record before a start year, by driver id and by team id. */
export interface CareerBalance {
  readonly drivers: ReadonlyMap<string, CareerTally>;
  readonly teams: ReadonlyMap<string, CareerTally>;
}

function sumInto(totals: Map<string, CareerTally>, year: Readonly<Record<string, CareerTally>>) {
  for (const [id, tally] of Object.entries(year)) {
    totals.set(id, addTallies(totals.get(id) ?? EMPTY_TALLY, tally));
  }
}

/**
 * Everyone's real record from every season before `startYear`. A competitor
 * missing from a map has none: read it as `EMPTY_TALLY`.
 *
 * Defaults to the generated files; the parameter exists for tests.
 */
export function careerBalance(
  startYear: number,
  years: readonly CareerYear[] = careerYears,
): CareerBalance {
  const drivers = new Map<string, CareerTally>();
  const teams = new Map<string, CareerTally>();
  for (const year of years) {
    if (year.year < startYear) {
      sumInto(drivers, year.drivers);
      sumInto(teams, year.teams);
    }
  }
  return { drivers, teams };
}
