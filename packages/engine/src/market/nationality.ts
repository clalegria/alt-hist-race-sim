/**
 * How nationality tilts the market, on both sides: what a team adds to its
 * score of a driver of its own nationality, or of its engine's, and what a
 * driver adds to the prestige of a team of his. Every figure is worth less the
 * more of next season's grid shares the nationality, teams and engines
 * together: a British driver among British teams is nothing special, a Japanese
 * one with a Japanese engine is. And less the later the season, up to a year
 * from which it stays as it is.
 */

import { sameCountry } from "../race/home.js";
import type { NationalityConstants } from "./constants.js";

/** The nationalities on next season's grid, by id: country codes, missing is none. */
export interface GridNationalities {
  readonly drivers: Readonly<Record<string, string>>;
  readonly teams: Readonly<Record<string, string>>;
  /** Each team's engine's. */
  readonly engines: Readonly<Record<string, string>>;
}

/**
 * How much of the grid is of one nationality, 0-1: of its teams and its
 * engines, one a team and counted together, the share that is. An engine
 * counts once for each team it supplies.
 */
export function gridShare(country: string | undefined, grid: readonly string[]): number {
  return grid.length === 0
    ? 0
    : grid.filter((each) => sameCountry(each, country)).length / grid.length;
}

/**
 * What the leans are multiplied by in `year`: `early.times` up to `early.from`,
 * falling in a straight line to 1 at `early.until`, and 1 ever after.
 */
export function nationalityStrength(year: number, { early }: NationalityConstants): number {
  const left = (early.until - year) / (early.until - early.from);
  return 1 + (early.times - 1) * Math.min(1, Math.max(0, left));
}

/** Both sides' leans for next season's grid, whose racing teams are `teamIds`. */
export function nationalityLeans(
  { drivers, teams, engines }: GridNationalities,
  teamIds: readonly string[],
  year: number,
  constants: NationalityConstants,
) {
  const grid = teamIds.flatMap((teamId) =>
    [teams[teamId], engines[teamId]].filter((country) => country !== undefined),
  );
  const strength = nationalityStrength(year, constants);
  const weight = (country: string | undefined) =>
    strength * (1 - constants.crowding * gridShare(country, grid));
  return {
    /** Reputation points a team adds to its score of a driver: for its own nationality, else for its engine's, never both. */
    team: (teamId: string, driverId: string): number => {
      const country = drivers[driverId];
      if (sameCountry(country, teams[teamId])) {
        return constants.team * weight(country);
      }
      return sameCountry(country, engines[teamId]) ? constants.engine * weight(country) : 0;
    },
    /** Prestige points a driver adds to a team of his own nationality; its engine's is nothing to him. */
    driver: (teamId: string, driverId: string): number => {
      const country = drivers[driverId];
      return sameCountry(country, teams[teamId]) ? constants.driver * weight(country) : 0;
    },
  };
}
