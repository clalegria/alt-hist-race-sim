/**
 * The market report as text: the opening balance, every driver's and team's
 * real record before the start year as `careerBalance` sums it, then each
 * year of the run as the market left it: its contracts, who is without a
 * drive, and its events.
 *
 * Pure: the caller passes the balance and the names, `main.ts` writes the file.
 */

import type { CareerBalance, CareerTally } from "@alt-hist/data";
import type { MarketState, Seat } from "@alt-hist/engine";

/** One competitor's line: who, and their record so far. */
export interface Ranked {
  readonly id: string;
  readonly name: string;
  readonly tally: CareerTally;
}

/**
 * The records screen's order: titles, wins, podiums, poles. Then starts,
 * seasons and points, so the long careers without a win still sort, and the
 * id last, so two runs of the report give one list.
 */
const ORDER = ["titles", "wins", "podiums", "poles", "starts", "seasons", "points"] as const;

export function compareTallies(a: Ranked, b: Ranked): number {
  for (const field of ORDER) {
    const difference = b.tally[field] - a.tally[field];
    if (difference !== 0) {
      return difference;
    }
  }
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/** Everyone in a balance map, named and ranked. An unknown id keeps its id as a name. */
export function ranked(
  tallies: ReadonlyMap<string, CareerTally>,
  nameOf: (id: string) => string | undefined,
): Ranked[] {
  return [...tallies]
    .map(([id, tally]) => ({ id, name: nameOf(id) ?? id, tally }))
    .sort(compareTallies);
}

/** Points to two places at most, without trailing zeros: 245, 185.64, 0.14. */
export function formatPoints(points: number): string {
  return String(Math.round(points * 100) / 100);
}

const COLUMNS = ["Titles", "Wins", "Podiums", "Poles", "Starts", "Seasons", "Points"] as const;

function table(title: string, rows: readonly Ranked[]): string[] {
  const cells = rows.map((row, index) => [
    String(index + 1),
    row.name,
    ...ORDER.map((field) =>
      field === "points" ? formatPoints(row.tally[field]) : String(row.tally[field]),
    ),
  ]);
  const header = ["#", title, ...COLUMNS];
  const widths = header.map((cell, column) =>
    Math.max(cell.length, ...cells.map((row) => (row[column] ?? "").length)),
  );
  // Text columns (the name) are left-aligned, figures right-aligned.
  const line = (row: readonly string[]) =>
    row
      .map((cell, column) =>
        column === 1 ? cell.padEnd(widths[column] ?? 0) : cell.padStart(widths[column] ?? 0),
      )
      .join("  ")
      .trimEnd();
  return [`${title}s (${rows.length})`, "", line(header), ...cells.map(line)];
}

/** The whole report for a run starting in `startYear`. */
export function balanceReport(
  startYear: number,
  balance: CareerBalance,
  driverName: (id: string) => string | undefined,
  teamName: (id: string) => string | undefined,
): string {
  const lines = [
    `Opening career balance for a run starting in ${startYear}`,
    "The real record of every season before it; team names as of the year before.",
    "",
    ...table("Driver", ranked(balance.drivers, driverName)),
    "",
    ...table("Team", ranked(balance.teams, teamName)),
  ];
  return `${lines.join("\n")}\n`;
}

/** One year of the run, as the market left it. */
export interface MarketYear {
  readonly year: number;
  readonly seed: number;
  /** The grid as raced: who drove for whom. */
  readonly seats: readonly Seat[];
  readonly market: MarketState;
  /** Who was without a drive, by id (`unemployedPool`). */
  readonly unemployed: readonly string[];
}

/** Names for a year: a driver's, and a team's as it was called that year. */
export interface Names {
  readonly driver: (id: string) => string | undefined;
  readonly team: (id: string, year: number) => string | undefined;
}

/** Left-aligned columns, two spaces apart, trailing space trimmed. */
function columns(rows: readonly (readonly string[])[]): string[] {
  const widths = (rows[0] ?? []).map((_, column) =>
    Math.max(...rows.map((row) => (row[column] ?? "").length)),
  );
  return rows.map((row) =>
    row
      .map((cell, column) => cell.padEnd(widths[column] ?? 0))
      .join("  ")
      .trimEnd(),
  );
}

/** Where in the season an event happened: before the first race, or after one. */
export function whenInSeason(afterRace: number): string {
  return afterRace === 0 ? "Before race 1" : `After race ${afterRace}`;
}

/** Names joined by commas, wrapped at `width`. */
function wrapped(names: readonly string[], width = 96): string[] {
  const lines: string[] = [];
  let line = "";
  for (const [index, name] of names.entries()) {
    const word = index < names.length - 1 ? `${name},` : name;
    if (line !== "" && line.length + 1 + word.length > width) {
      lines.push(line);
      line = word;
    } else {
      line = line === "" ? word : `${line} ${word}`;
    }
  }
  return line === "" ? lines : [...lines, line];
}

/**
 * One year's section: the contracts the market holds, who is without a
 * drive, and the year's events in order. A contract whose driver raced
 * elsewhere, or not at all, says so: until the market chooses the grid,
 * history does, and the two can disagree.
 */
export function marketYearReport(entry: MarketYear, names: Names): string[] {
  const { year, market } = entry;
  const driver = (id: string) => names.driver(id) ?? id;
  const team = (id: string) => names.team(id, year) ?? id;
  const racedFor = new Map(entry.seats.map((seat) => [seat.driverId, seat.teamId]));

  const contracts = [...market.contracts]
    .map((contract) => {
      const raced = racedFor.get(contract.driverId);
      const note =
        contract.firstSeason > year
          ? `from ${contract.firstSeason}`
          : raced === undefined
            ? "not on the grid"
            : raced === contract.teamId
              ? ""
              : `raced for ${team(raced)}`;
      return [driver(contract.driverId), team(contract.teamId), String(contract.lastSeason), note];
    })
    .sort(
      (a, b) => (a[1] ?? "").localeCompare(b[1] ?? "") || (a[0] ?? "").localeCompare(b[0] ?? ""),
    );

  const events = [...market.events]
    .sort((a, b) => a.afterRace - b.afterRace)
    .map((event) => [
      whenInSeason(event.afterRace),
      event.kind === "renewed" ? "Renewed" : "Signed",
      driver(event.driverId),
      team(event.teamId),
      `until ${event.lastSeason}`,
    ]);

  const unemployed = entry.unemployed.map(driver).sort((a, b) => a.localeCompare(b));

  return [
    `${year} (seed ${entry.seed})`,
    "",
    `Contracts (${contracts.length})`,
    ...columns([["Driver", "Team", "Until", ""], ...contracts]),
    "",
    `Without a drive (${unemployed.length})`,
    ...(unemployed.length === 0 ? ["None"] : wrapped(unemployed)),
    "",
    `Events (${events.length})`,
    ...(events.length === 0 ? ["None"] : columns(events)),
  ];
}

/** The whole report: the opening balance, then each year of the run. */
export function runReport(balance: string, years: readonly MarketYear[], names: Names): string {
  const sections = years.map((entry) => marketYearReport(entry, names).join("\n"));
  return `${[balance.trimEnd(), ...sections].join("\n\n\n")}\n`;
}
