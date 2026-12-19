/**
 * `pnpm reputations`: the opening reputation and prestige for every season,
 * one after another, written to `tools/market/out/reputations.txt`
 * (gitignored). Each year is what `pnpm market <year>` opens with, for the
 * drivers and teams on that year's real grid, without the career balance or
 * the run. The year after the last season file comes last, on that season's
 * grid, once its career figures are in.
 */

import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  authoredSeasons,
  careerYears,
  driversById,
  seasonSeed,
  teamIdentityIn,
  teamsById,
} from "@alt-hist/data";
import {
  MARKET_CONSTANTS,
  NO_REPUTATIONS,
  type Reputations,
  seasonReputations,
} from "@alt-hist/engine";
import { reputationsReport, type StandingsYear } from "./report.js";
import { skill, standingRows } from "./standings.js";

const drivers = driversById();
const teams = teamsById();
const teamName = (id: string, inYear: number) => {
  const team = teams.get(id);
  return team === undefined ? id : teamIdentityIn(team, inYear).name;
};

// One pass through the real seasons: each year's opening standings are the
// ones after every season before it, the same fold `reputationsBefore` runs.
const history = [...careerYears].sort((a, b) => a.year - b.year);
let standings: Reputations = NO_REPUTATIONS;
let applied = 0;
const seasons = [...authoredSeasons].sort((a, b) => a - b);
// The year after the last real season too, when it has career figures but no
// season file yet: its grid is the last season's.
const lastSeason = seasons.at(-1);
const lastCareerYear = history.at(-1)?.year;
const beyond =
  lastSeason !== undefined && lastCareerYear !== undefined && lastCareerYear >= lastSeason
    ? [lastCareerYear + 1]
    : [];
const years: StandingsYear[] = [];
for (const year of [...seasons, ...beyond]) {
  for (
    let next = history[applied];
    next !== undefined && next.year < year;
    next = history[applied]
  ) {
    standings = seasonReputations(standings, next, skill);
    applied += 1;
  }
  const gridYear = seasons.includes(year) ? year : (lastSeason ?? year);
  const season = seasonSeed(gridYear);
  const seatOf = new Map<string, string>();
  for (const entry of season.entries) {
    for (const driverId of entry.drivers) {
      seatOf.set(driverId, entry.teamId);
    }
  }
  const gridTeams = [...new Set(season.entries.map((entry) => entry.teamId))];
  years.push({
    year,
    drivers: standingRows(year, standings, [...seatOf.keys()], {
      kind: "drivers",
      constants: MARKET_CONSTANTS.reputation,
      name: (id) => drivers.get(id)?.name ?? id,
      seat: (id) => {
        const teamId = seatOf.get(id);
        return teamId === undefined ? "" : teamName(teamId, gridYear);
      },
    }),
    teams: standingRows(year, standings, gridTeams, {
      kind: "teams",
      constants: MARKET_CONSTANTS.prestige,
      name: (id) => teamName(id, gridYear),
      seat: () => "",
    }),
  });
}

const folder = fileURLToPath(new URL("../out/", import.meta.url));
mkdirSync(folder, { recursive: true });
const file = `${folder}reputations.txt`;
writeFileSync(file, reputationsReport(years));
console.log(`Wrote ${file}`);
