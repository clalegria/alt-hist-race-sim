/**
 * `pnpm market <year>`: the market report for a run starting in `year`,
 * written to `tools/market/out/<year>.txt` (gitignored).
 *
 * For now the report is the opening career balance only. Step 2 of the build
 * order in `docs/design/era-advanced.md` adds the seed and the run's seasons.
 */

import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { careerBalance, careerYears, driversById, teamIdentityIn, teamsById } from "@alt-hist/data";
import { balanceReport } from "./report.js";

const first = careerYears[0]?.year;
const last = careerYears.at(-1)?.year;
if (first === undefined || last === undefined) {
  throw new Error("No career figures found: run pnpm careers first");
}

const argument = process.argv[2];
const year = Number(argument);
// Up to the year after the last real season: the opening balance of a run
// that continues from it.
if (argument === undefined || !Number.isInteger(year) || year < first || year > last + 1) {
  console.error(`Usage: pnpm market <year>, a start year from ${first} to ${last + 1}`);
  process.exit(1);
}

const drivers = driversById();
const teams = teamsById();
const report = balanceReport(
  year,
  careerBalance(year),
  (id) => drivers.get(id)?.name,
  (id) => {
    const team = teams.get(id);
    return team === undefined ? undefined : teamIdentityIn(team, year - 1).name;
  },
);

const folder = fileURLToPath(new URL("../out/", import.meta.url));
mkdirSync(folder, { recursive: true });
const file = `${folder}${year}.txt`;
writeFileSync(file, report);
console.log(`Wrote ${file}`);
