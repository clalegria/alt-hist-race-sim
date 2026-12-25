/** Both championships as they stood after a round, for the pages beside a race. */

import {
  type ConstructorStanding,
  championshipStandings,
  constructorStandings,
  constructorsTitleClinchedBy,
  type DriverStanding,
  driversTitleClinchedBy,
  type PointsScale,
  type SeasonResult,
} from "@alt-hist/engine";
import type { SeasonSoFar } from "./reveal.js";
import { positionsOf } from "./standings.js";

/** One championship's table after a round. */
export interface TableAfter<S> {
  readonly standings: readonly S[];
  /** Everyone's place a round earlier, 1-based; undefined after the first, which has no before. */
  readonly previous: ReadonlyMap<string, number> | undefined;
  /** Whoever can no longer be caught, and whether this round made it so. */
  readonly champion: S | null;
  readonly isNew: boolean;
}

/** Both tables after `races` of the season's rounds, which the reader has seen. */
export function championshipsAfter(
  season: SeasonSoFar,
  races: number,
  points: PointsScale,
): { drivers: TableAfter<DriverStanding>; constructors: TableAfter<ConstructorStanding> } {
  // A shorter list of results is simply an earlier table.
  const now: SeasonResult = { races: season.races.slice(0, races) };
  const before: SeasonResult | null = races <= 1 ? null : { races: now.races.slice(0, -1) };
  // The season's length, not the races revealed: whether anyone can still be
  // caught needs every round to come.
  const left = season.rounds - now.races.length;
  function table<S extends DriverStanding | ConstructorStanding>(
    standingsOf: (season: SeasonResult, points: PointsScale) => readonly S[],
    clinchedBy: (standings: readonly S[], left: number, points: PointsScale) => S | null,
  ): TableAfter<S> {
    const standings = standingsOf(now, points);
    const earlier = before === null ? null : standingsOf(before, points);
    const champion = clinchedBy(standings, left, points);
    return {
      standings,
      previous: earlier === null ? undefined : positionsOf(earlier),
      champion,
      isNew:
        champion !== null && (earlier === null || clinchedBy(earlier, left + 1, points) === null),
    };
  }
  return {
    drivers: table(championshipStandings, driversTitleClinchedBy),
    constructors: table(constructorStandings, constructorsTitleClinchedBy),
  };
}
