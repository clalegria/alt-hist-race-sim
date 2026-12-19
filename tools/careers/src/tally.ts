/**
 * One real season into each pool driver's and team's figures.
 *
 * Drivers: counted per race, so both drivers of a shared car are credited
 * with its result, and a driver who drove two cars in one race started it
 * once and finished it once, at the better place. Points are the official
 * championship total, worked out by the caller (`points.ts`).
 * Teams: counted per car, the unit of the sim's `constructorStandings`, and
 * poles per race; points are the sum of what their cars scored, sprints
 * included, before any driver's dropped scores.
 * Team-mates: every pair of pool drivers who started a race for one team, each
 * in a car the other did not drive (co-drivers of one car are not rivals),
 * with each one's race and sprint points in those races. The Indy 500 is
 * left out: its entrants were not the season's teams.
 */

import type { CareerPairing, CareerTally } from "@alt-hist/data";
import type { Attribution, Car, TeamResolver } from "./attribute.js";
import type { Race, RaceRow, RealSeason } from "./model.js";

type Mutable<T> = { -readonly [K in keyof T]: T[K] };
type Tally = Mutable<CareerTally>;

const empty = (): Tally => ({
  titles: 0,
  wins: 0,
  podiums: 0,
  poles: 0,
  starts: 0,
  seasons: 1,
  points: 0,
});

/** A row the season credited to a driver but to no team. */
export interface Unattributed {
  readonly race: Race;
  readonly row: RaceRow;
}

export interface YearTally {
  readonly drivers: ReadonlyMap<string, CareerTally>;
  readonly teams: ReadonlyMap<string, CareerTally>;
  /** By team, then drivers, so a rerun writes them in one order. */
  readonly teammates: readonly CareerPairing[];
  readonly unattributed: readonly Unattributed[];
  /** Every attribution decided by something other than a listed driver, for review. */
  readonly attributions: readonly { race: Race; row: RaceRow; attribution: Attribution }[];
  /** Real drivers with figures but no pool driver: ref to their figures. */
  readonly dropped: ReadonlyMap<string, { tally: CareerTally; indyOnly: boolean }>;
}

const isWin = (row: RaceRow) => row.classified && row.position === 1;
const isPodium = (row: RaceRow) => row.classified && row.position !== null && row.position <= 3;

export function tallyYear(
  season: RealSeason,
  driverOf: (ref: string) => string | undefined,
  teams: TeamResolver,
  driverPoints: ReadonlyMap<string, number>,
): YearTally {
  const drivers = new Map<string, Tally>();
  const dropped = new Map<string, { tally: Tally; indyOnly: boolean }>();
  const teamTallies = new Map<string, Tally>();
  const unattributed: Unattributed[] = [];
  const attributions: { race: Race; row: RaceRow; attribution: Attribution }[] = [];
  const pairings = new Map<
    string,
    { teamId: string; drivers: [string, string]; races: number; points: [number, number] }
  >();

  const driverTally = (ref: string, race: Race): Tally => {
    const id = driverOf(ref);
    if (id !== undefined) {
      const tally = drivers.get(id) ?? empty();
      drivers.set(id, tally);
      return tally;
    }
    const entry = dropped.get(ref) ?? { tally: empty(), indyOnly: true };
    entry.indyOnly &&= race.isIndy;
    dropped.set(ref, entry);
    return entry.tally;
  };
  const teamTally = (teamId: string): Tally => {
    const tally = teamTallies.get(teamId) ?? empty();
    teamTallies.set(teamId, tally);
    return tally;
  };
  const carOf = (row: RaceRow): Car => ({
    driverId: driverOf(row.driver) ?? null,
    constructor: row.constructor,
  });

  for (const race of season.races) {
    // A shared car is one car for its team: counted once per constructor and number.
    const started = new Map<string, Set<string>>();
    const won = new Map<string, Set<string>>();
    const podium = new Map<string, Set<string>>();
    const mark = (into: Map<string, Set<string>>, teamId: string, row: RaceRow) => {
      const cars = into.get(teamId) ?? new Set<string>();
      cars.add(`${row.constructor}#${row.car}`);
      into.set(teamId, cars);
    };

    // Who started for which team, in which cars, scoring what: the race's team-mates.
    const lineups = new Map<string, Map<string, { cars: Set<string>; points: number }>>();
    const drove = (teamId: string, driverId: string) => {
      const lineup =
        lineups.get(teamId) ?? new Map<string, { cars: Set<string>; points: number }>();
      lineups.set(teamId, lineup);
      const seat = lineup.get(driverId) ?? { cars: new Set<string>(), points: 0 };
      lineup.set(driverId, seat);
      return seat;
    };

    const byDriver = new Map<string, RaceRow[]>();
    for (const row of race.rows) {
      byDriver.set(row.driver, [...(byDriver.get(row.driver) ?? []), row]);
    }
    for (const [ref, rows] of byDriver) {
      const driver = driverTally(ref, race);
      driver.starts += rows.some((row) => row.started) ? 1 : 0;
      driver.wins += rows.some(isWin) ? 1 : 0;
      driver.podiums += rows.some(isPodium) ? 1 : 0;
    }

    for (const row of race.rows) {
      const attribution = teams.car(carOf(row));
      if (attribution.via !== "listed") {
        attributions.push({ race, row, attribution });
      }
      if (attribution.teamId === null) {
        unattributed.push({ race, row });
        continue;
      }
      const team = teamTally(attribution.teamId);
      team.points += row.points;
      if (row.started) {
        mark(started, attribution.teamId, row);
        const driverId = driverOf(row.driver);
        if (driverId !== undefined && !race.isIndy) {
          const seat = drove(attribution.teamId, driverId);
          seat.cars.add(`${row.constructor}#${row.car}`);
          seat.points += row.points;
        }
      }
      if (isWin(row)) {
        mark(won, attribution.teamId, row);
      }
      if (isPodium(row)) {
        mark(podium, attribution.teamId, row);
      }
    }
    for (const row of race.sprint) {
      const teamId = teams.car(carOf(row)).teamId;
      if (teamId !== null) {
        teamTally(teamId).points += row.points;
        const seat = lineups.get(teamId)?.get(driverOf(row.driver) ?? "");
        if (seat !== undefined) {
          seat.points += row.points;
        }
      }
    }
    for (const [teamId, lineup] of lineups) {
      const ids = [...lineup.keys()].sort();
      for (const [i, a] of ids.entries()) {
        for (const b of ids.slice(i + 1)) {
          const seatA = lineup.get(a);
          const seatB = lineup.get(b);
          if (seatA === undefined || seatB === undefined) {
            continue;
          }
          const ownCar = (mine: Set<string>, theirs: Set<string>) =>
            [...mine].some((car) => !theirs.has(car));
          if (!ownCar(seatA.cars, seatB.cars) || !ownCar(seatB.cars, seatA.cars)) {
            continue;
          }
          const key = `${teamId}:${a}:${b}`;
          const pairing = pairings.get(key) ?? {
            teamId,
            drivers: [a, b],
            races: 0,
            points: [0, 0],
          };
          pairing.races += 1;
          pairing.points[0] += seatA.points;
          pairing.points[1] += seatB.points;
          pairings.set(key, pairing);
        }
      }
    }
    for (const [teamId, cars] of started) {
      teamTally(teamId).starts += cars.size;
    }
    for (const [teamId, cars] of won) {
      teamTally(teamId).wins += cars.size;
    }
    for (const [teamId, cars] of podium) {
      teamTally(teamId).podiums += cars.size;
    }
    if (race.pole !== null) {
      driverTally(race.pole.driver, race).poles += 1;
      const teamId = teams.car({
        driverId: driverOf(race.pole.driver) ?? null,
        constructor: race.pole.constructor,
      }).teamId;
      if (teamId !== null) {
        teamTally(teamId).poles += 1;
      }
    }
  }

  for (const [ref, points] of driverPoints) {
    const id = driverOf(ref);
    const tally = id === undefined ? dropped.get(ref)?.tally : drivers.get(id);
    if (tally !== undefined) {
      tally.points += points;
    }
  }
  const champion = driverOf(season.driverChampion);
  const championTally =
    champion === undefined ? dropped.get(season.driverChampion)?.tally : drivers.get(champion);
  if (championTally !== undefined) {
    championTally.titles += 1;
  }
  if (season.constructorChampion !== null) {
    const teamId = teams.works(season.constructorChampion);
    if (teamId === null) {
      throw new Error(
        `${season.year}: no team for the constructors' champion ${season.constructorChampion}; add a title override`,
      );
    }
    teamTally(teamId).titles += 1;
  }

  const notable = [...dropped].filter(
    ([, { tally }]) => tally.titles + tally.wins + tally.podiums + tally.poles > 0,
  );
  return {
    drivers,
    teams: teamTallies,
    teammates: [...pairings.keys()].sort().map((key) => pairings.get(key) as CareerPairing),
    unattributed,
    attributions,
    dropped: new Map(notable),
  };
}
