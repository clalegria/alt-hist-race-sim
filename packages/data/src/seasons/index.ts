/**
 * Every season, one JSON file per year, discovered rather than listed.
 *
 * **Adding a season is one file**: drop `<year>.json` in this folder. There is
 * no registry to update, so there is no way to add a season and forget to
 * announce it — which years the picker offers, which of them are playable and
 * what a world is built from all derive from what is on disk. How Node and the
 * browser each read the folder is `discover.ts`.
 *
 * The cost is that `tsc` no longer checks each season file against
 * `SeasonSeed` — a glob has no per-file type. `validateSeedData()` covers the
 * same ground at runtime, over every season, and its tests fail loudly.
 *
 * The end state is 1950 to 2026 and beyond. Nothing here is sized for two.
 */

import { type Globber, yearFiles } from "../discover.js";
import type { SeasonSeed } from "../types.js";

// `import.meta.url` through a variable: see `yearFiles`.
const self = import.meta.url;

const DISCOVERED: readonly SeasonSeed[] = yearFiles<SeasonSeed>(self, () =>
  (import.meta as unknown as Globber).glob("./*.json", { eager: true }),
);

/** Every season on disk, by year. */
export const seasons: ReadonlyMap<number, SeasonSeed> = new Map(
  [...DISCOVERED].sort((a, b) => a.year - b.year).map((season) => [season.year, season]),
);

/** The years that have seed data, earliest first. */
export const authoredSeasons: readonly number[] = [...seasons.keys()];

/** The earliest season on disk — where a run starts unless told otherwise. */
export const FIRST_AUTHORED_SEASON: number = authoredSeasons[0] ?? 1980;

export function hasSeason(year: number): boolean {
  return seasons.has(year);
}

/**
 * The seed data for a year, or a throw.
 *
 * A throw rather than a fallback: a picker that offered a year with no data by
 * mistake would otherwise look like it worked, quietly running someone else's
 * season under the wrong heading.
 */
export function seasonSeed(year: number): SeasonSeed {
  const seed = seasons.get(year);
  if (seed === undefined) {
    throw new Error(`Season ${year} has no seed data`);
  }
  return seed;
}
