/**
 * A careers file's text: one competitor per line, ids padded so the figures
 * line up, keys in a fixed order, so a rerun that changes nothing changes no
 * byte and a real correction shows as one line in a diff.
 */

import type { CareerPairing, CareerTally, CareerYear } from "@alt-hist/data";

const FIELDS = ["titles", "wins", "podiums", "poles", "starts", "seasons", "points"] as const;

/** Float noise off a sum of fractional points, without hiding a real fraction. */
const clean = (value: number) => Math.round(value * 1e6) / 1e6;

function block(tallies: Readonly<Record<string, CareerTally>>): string {
  const ids = Object.keys(tallies).sort();
  if (ids.length === 0) {
    return "{}";
  }
  const width = Math.max(...ids.map((id) => id.length));
  const lines = ids.map((id) => {
    const tally = tallies[id] as CareerTally;
    const fields = FIELDS.map((key) => `"${key}": ${clean(tally[key])}`).join(", ");
    return `    ${`"${id}":`.padEnd(width + 3)} { ${fields} }`;
  });
  return `{\n${lines.join(",\n")}\n  }`;
}

/** One pairing a line, in the order given (`tallyYear` sorts them). */
function pairings(teammates: readonly CareerPairing[]): string {
  if (teammates.length === 0) {
    return "[]";
  }
  const lines = teammates.map(
    ({ teamId, drivers, races, points }) =>
      `    { "teamId": ${JSON.stringify(teamId)}, "drivers": [${drivers.map((id) => JSON.stringify(id)).join(", ")}], "races": ${races}, "points": [${points.map(clean).join(", ")}] }`,
  );
  return `[\n${lines.join(",\n")}\n  ]`;
}

export function careerFile(year: CareerYear): string {
  return [
    "{",
    `  "year": ${year.year},`,
    `  "note": ${JSON.stringify(year.note)},`,
    `  "drivers": ${block(year.drivers)},`,
    `  "teams": ${block(year.teams)},`,
    `  "teammates": ${pairings(year.teammates)}`,
    "}",
    "",
  ].join("\n");
}
