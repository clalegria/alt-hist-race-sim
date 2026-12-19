/**
 * `pnpm market <year> [--seed N] [--seasons K]`: the market report for an
 * advanced era starting in `year`, written to `tools/market/out/<year>.txt`
 * (gitignored).
 *
 * The opening career balance and the reputation and prestige it gives the
 * market, then each of the run's first K seasons (1 by
 * default) as the market left it. The run is the app's own: its first year
 * from `createWorld`, every later one from `nextEraWorld`, the step Continue
 * takes, so the report shows the run the app will show. Run settings are
 * historical until they become flags here.
 */

import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import {
  authoredSeasons,
  careerBalance,
  careerYears,
  carOverall,
  driverOverall,
  driverRatingsFor,
  driversById,
  engineSpecOf,
  seasonSeed,
  teamIdentityIn,
  teamsById,
} from "@alt-hist/data";
import {
  DEFAULT_RANDOMNESS_LEVEL,
  MARKET_CONSTANTS,
  newcomer,
  type ReputationSeason,
  reputationsBefore,
  type SkillOf,
  type Standing,
  type StandingConstants,
} from "@alt-hist/engine";
import { unemployedPool } from "@alt-hist/web/src/lib/market.js";
import { HISTORICAL_SETTINGS } from "@alt-hist/web/src/lib/run-settings.js";
import { nextEraYear } from "@alt-hist/web/src/lib/seasons.js";
import {
  createWorld,
  ERA_RATING_MODE,
  nextEraWorld,
  type World,
} from "@alt-hist/web/src/store/season.js";
import {
  balanceReport,
  type MarketYear,
  runReport,
  type StandingRow,
  standingsReport,
} from "./report.js";

const first = careerYears[0]?.year;
const last = careerYears.at(-1)?.year;
if (first === undefined || last === undefined) {
  throw new Error("No career figures found: run pnpm careers first");
}

function usage(): never {
  console.error(
    "Usage: pnpm market <year> [--seed N] [--seasons K], a start year with a season and career figures",
  );
  process.exit(1);
}

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { seed: { type: "string", default: "1" }, seasons: { type: "string", default: "1" } },
});
const year = Number(positionals[0]);
const seed = Number(values.seed);
const seasons = Number(values.seasons);
// The balance runs up to the year after the last real season, a run that
// continues from it; the run itself needs the year's season file.
if (
  positionals.length !== 1 ||
  !Number.isInteger(year) ||
  year < first ||
  year > last + 1 ||
  !authoredSeasons.includes(year) ||
  !Number.isInteger(seed) ||
  !Number.isInteger(seasons) ||
  seasons < 1
) {
  usage();
}

const drivers = driversById();
const teams = teamsById();
const teamName = (id: string, inYear: number) => {
  const team = teams.get(id);
  return team === undefined ? undefined : teamIdentityIn(team, inYear).name;
};
const driverName = (id: string) => drivers.get(id)?.name;

function marketYear(world: World): MarketYear {
  if (world.market === null) {
    throw new Error(`${world.year} has no market: the run is not an advanced era`);
  }
  return {
    year: world.year,
    seed: world.seed,
    seats: world.field.map(({ driverId, teamId }) => ({ driverId, teamId })),
    market: world.market,
    unemployed: unemployedPool(world),
  };
}

const years: MarketYear[] = [];
let world: World | null = createWorld(
  seed,
  year,
  ERA_RATING_MODE,
  null,
  null,
  DEFAULT_RANDOMNESS_LEVEL,
  null,
  HISTORICAL_SETTINGS,
  { advanced: true },
);
while (world !== null && years.length < seasons) {
  years.push(marketYear(world));
  const next = nextEraYear(world.year);
  world = next === null || years.length === seasons ? null : nextEraWorld(world, next);
}
if (years.length < seasons) {
  console.warn(`The seasons run out after ${years.at(-1)?.year}: ${years.length} reported`);
}

const balance = balanceReport(year, careerBalance(year), driverName, (id) =>
  teamName(id, year - 1),
);

// A newcomer's skill, as the market reads it once: a driver's aged overall,
// a team's car overall, in the year they arrive.
const skill: SkillOf = {
  driver: (id, inYear) => {
    const driver = drivers.get(id);
    if (driver === undefined) {
      throw new Error(`No driver ${id}`);
    }
    return driverOverall(driverRatingsFor(driver, inYear, ERA_RATING_MODE));
  },
  team: (id, inYear) => {
    const season = seasonSeed(inYear);
    const entry = season.entries.find((candidate) => candidate.teamId === id);
    if (entry === undefined) {
      throw new Error(`${inYear} has figures for ${id} but no entry for it`);
    }
    return carOverall(entry.chassis, engineSpecOf(season, entry.engineId));
  },
};
const history: readonly ReputationSeason[] = careerYears;
const opening = reputationsBefore(year, history, skill);
const arrivals = (kind: "drivers" | "teams") => {
  const first = new Map<string, number>();
  for (const season of careerYears) {
    for (const id of Object.keys(season[kind])) {
      if (!first.has(id) && season.year < year) {
        first.set(id, season.year);
      }
    }
  }
  return first;
};
const standingRows = (
  ids: readonly string[],
  kind: "drivers" | "teams",
  constants: StandingConstants,
  name: (id: string) => string,
  seat: (id: string) => string,
): StandingRow[] => {
  const arrived = arrivals(kind);
  const skillOf = kind === "drivers" ? skill.driver : skill.team;
  return ids.map((id) => {
    const when = arrived.get(id) ?? year;
    const atArrival = skillOf(id, when);
    const head = newcomer(atArrival, constants);
    const standing: Standing = opening[kind][id] ?? newcomer(skillOf(id, year), constants);
    return {
      name: name(id),
      standing,
      arrived: when,
      skill: atArrival,
      headStart: head.results,
      seat: seat(id),
    };
  });
};
const firstYear = years[0];
if (firstYear === undefined) {
  throw new Error("The run has no first year");
}
const seatOf = new Map(firstYear.seats.map((s) => [s.driverId, s.teamId]));
const signable = [...firstYear.seats.map((s) => s.driverId), ...firstYear.unemployed];
const gridTeams = [...new Set(firstYear.seats.map((s) => s.teamId))];
const standings = standingsReport(
  year,
  standingRows(
    signable,
    "drivers",
    MARKET_CONSTANTS.reputation,
    (id) => driverName(id) ?? id,
    (id) => {
      const teamId = seatOf.get(id);
      return teamId === undefined ? "" : (teamName(teamId, year) ?? teamId);
    },
  ),
  standingRows(
    gridTeams,
    "teams",
    MARKET_CONSTANTS.prestige,
    (id) => teamName(id, year) ?? id,
    () => "",
  ),
);
const report = runReport([balance, standings], years, { driver: driverName, team: teamName });

const folder = fileURLToPath(new URL("../out/", import.meta.url));
mkdirSync(folder, { recursive: true });
const file = `${folder}${year}.txt`;
writeFileSync(file, report);
console.log(`Wrote ${file}`);
