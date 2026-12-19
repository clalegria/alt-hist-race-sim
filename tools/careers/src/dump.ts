/**
 * Jolpica's CSV database dump into the shared shape (`model.ts`).
 *
 * The dump's own schema: a season has rounds, a round has sessions (`R` the
 * race, `SR` the sprint), a session has one entry per car and driver, and the
 * standings are stored after every session. Pole is the car on grid 1.
 */

import { parseCsv } from "./csv.js";
import {
  FIRST_CONSTRUCTORS_TITLE,
  LAST_INDY_ROUND,
  type Pole,
  type Race,
  type RaceRow,
  type RealDriver,
  type RealSeason,
} from "./model.js";

/** The session-entry status of a car withdrawn, before or after the start. */
const WITHDREW = "30";

/** Details that mean a car never started. */
const NON_STARTS = ["Did not start", "Injured", "Injury"];

/**
 * Whether a car took the start. A lap completed says so; without one, a car
 * that was withdrawn, had no grid slot, or whose detail says it never started
 * did not, while a first-lap crash did.
 */
export function tookStart(laps: number, status: string, grid: number | null, detail: string) {
  return laps > 0 || !(status === WITHDREW || grid === 0 || NON_STARTS.includes(detail));
}

export interface DumpRecord {
  readonly seasons: readonly RealSeason[];
  readonly drivers: readonly RealDriver[];
  readonly constructorNames: ReadonlyMap<string, string>;
  /** Rounds that ran but have no race results in the dump yet: `year:round`. */
  readonly missingRounds: readonly string[];
  /** Years whose stored standings stop before their last round. */
  readonly staleStandings: readonly number[];
}

function num(value: string | undefined): number | null {
  if (value === undefined || value === "") {
    return null;
  }
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function groupBy<T>(rows: readonly T[], key: (row: T) => string): Map<string, T[]> {
  const groups = new Map<string, T[]>();
  for (const row of rows) {
    const k = key(row);
    const group = groups.get(k);
    if (group === undefined) {
      groups.set(k, [row]);
    } else {
      group.push(row);
    }
  }
  return groups;
}

function byId(rows: readonly Record<string, string>[]): Map<string, Record<string, string>> {
  return new Map(rows.map((row) => [row.id ?? "", row]));
}

/** The pole from grid 1, if exactly one driver started there. */
export function gridPole(rows: readonly RaceRow[]): Pole | null {
  const front = rows.filter((row) => row.grid === 1);
  const drivers = new Set(front.map((row) => row.driver));
  const first = front[0];
  return drivers.size === 1 && first !== undefined
    ? { driver: first.driver, constructor: first.constructor }
    : null;
}

/** The final standings row of each competitor in each year: the latest round, then session. */
function finalStandings(rows: readonly Record<string, string>[], key: string) {
  const latest = new Map<string, Record<string, string>>();
  const order = (row: Record<string, string>) =>
    (num(row.round_number) ?? 0) * 100 + (num(row.session_number) ?? 0);
  for (const row of rows) {
    const k = `${row.year}:${row[key]}`;
    const held = latest.get(k);
    if (held === undefined || order(row) > order(held)) {
      latest.set(k, row);
    }
  }
  return { latest: [...latest.values()], order };
}

export function readDump(tables: (name: string) => string): DumpRecord {
  const table = (name: string) => parseCsv(tables(name));
  const seasonRows = table("season");
  const systems = new Map(table("championshipsystem").map((row) => [row.id ?? "", row]));
  const ruleOf = new Map(
    seasonRows.map((row) => {
      const system = systems.get(row.championship_system_id ?? "");
      return [
        Number(row.year),
        {
          best: Number(system?.driver_best_results ?? -1),
          split: Number(system?.driver_season_split ?? 0),
        },
      ];
    }),
  );
  const yearOf = new Map(seasonRows.map((row) => [row.id ?? "", Number(row.year)]));
  const rounds = table("round");
  const sessions = table("session");
  const entries = groupBy(table("sessionentry"), (row) => row.session_id ?? "");
  const roundEntries = byId(table("roundentry"));
  const teamDrivers = byId(table("teamdriver"));
  const driverRows = table("driver");
  const teamRows = table("team");
  const driverRef = new Map(driverRows.map((row) => [row.id ?? "", row.reference ?? ""]));
  const teamRef = new Map(teamRows.map((row) => [row.id ?? "", row.reference ?? ""]));
  const sessionsByRound = groupBy(sessions, (row) => row.round_id ?? "");

  const rowsOf = (sessionId: string | undefined): RaceRow[] =>
    (sessionId === undefined ? [] : (entries.get(sessionId) ?? [])).map((entry) => {
      const roundEntry = roundEntries.get(entry.round_entry_id ?? "");
      const teamDriver = teamDrivers.get(roundEntry?.team_driver_id ?? "");
      if (roundEntry === undefined || teamDriver === undefined) {
        throw new Error(`Session entry ${entry.id} has no car or driver`);
      }
      return {
        driver: driverRef.get(teamDriver.driver_id ?? "") ?? "",
        constructor: teamRef.get(teamDriver.team_id ?? "") ?? "",
        car: roundEntry.car_number ?? "",
        position: num(entry.position),
        classified: entry.is_classified === "t",
        grid: num(entry.grid),
        points: num(entry.points) ?? 0,
        started: tookStart(
          num(entry.laps_completed) ?? 0,
          entry.status ?? "",
          num(entry.grid),
          entry.detail ?? "",
        ),
      };
    });

  const missingRounds: string[] = [];
  const racesByYear = new Map<number, Race[]>();
  const lastRound = new Map<number, number>();
  for (const round of rounds) {
    if (round.is_cancelled === "t") {
      continue;
    }
    const year = yearOf.get(round.season_id ?? "") ?? 0;
    const number = Number(round.number);
    const own = sessionsByRound.get(round.id ?? "") ?? [];
    const rows = rowsOf(own.find((session) => session.type === "R")?.id);
    lastRound.set(year, Math.max(lastRound.get(year) ?? 0, number));
    if (!rows.some((row) => row.position !== null)) {
      missingRounds.push(`${year}:${number}`);
      continue;
    }
    const name = round.name ?? "";
    const race: Race = {
      year,
      round: number,
      name,
      isIndy: year <= LAST_INDY_ROUND && name.includes("Indianapolis"),
      rows,
      sprint: rowsOf(own.find((session) => session.type === "SR")?.id),
      pole: gridPole(rows),
    };
    racesByYear.set(year, [...(racesByYear.get(year) ?? []), race]);
  }

  const driverFinal = finalStandings(table("driverchampionship"), "driver_id");
  const teamFinal = finalStandings(table("teamchampionship"), "team_id");
  const staleStandings: number[] = [];
  const seasons: RealSeason[] = [];
  for (const [year, races] of [...racesByYear].sort(([a], [b]) => a - b)) {
    const standings = driverFinal.latest.filter((row) => Number(row.year) === year);
    const standingsRound = Math.max(...standings.map((row) => num(row.round_number) ?? 0));
    if (standingsRound < (lastRound.get(year) ?? 0)) {
      staleStandings.push(year);
    }
    const standingsPoints = new Map<string, number>();
    let driverChampion = "";
    for (const row of standings) {
      const ref = driverRef.get(row.driver_id ?? "") ?? "";
      standingsPoints.set(ref, num(row.points) ?? 0);
      if (row.position === "1") {
        driverChampion = ref;
      }
    }
    const teamChampion = teamFinal.latest.find(
      (row) => Number(row.year) === year && row.position === "1",
    );
    seasons.push({
      year,
      races: races.sort((a, b) => a.round - b.round),
      standingsPoints,
      dropRule: ruleOf.get(year) ?? { best: -1, split: 0 },
      driverChampion,
      constructorChampion:
        year >= FIRST_CONSTRUCTORS_TITLE && teamChampion !== undefined
          ? (teamRef.get(teamChampion.team_id ?? "") ?? null)
          : null,
    });
  }

  return {
    seasons,
    drivers: driverRows.map((row) => ({
      ref: row.reference ?? "",
      forename: row.forename ?? "",
      surname: row.surname ?? "",
      dateOfBirth: row.date_of_birth ?? "",
    })),
    constructorNames: new Map(teamRows.map((row) => [row.reference ?? "", row.name ?? ""])),
    missingRounds,
    staleStandings,
  };
}
