/**
 * The market report as text. For now it holds only the opening balance: every
 * driver's and team's real record before the start year, as `careerBalance`
 * sums it. Step 2 of the build order adds the run's own seasons after it.
 *
 * Pure: the caller passes the balance and the names, `main.ts` writes the file.
 */

import type { CareerBalance, CareerTally } from "@alt-hist/data";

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
