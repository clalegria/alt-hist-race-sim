/**
 * `pnpm market <year> [--seed N] [--seasons K] [--retirement random|historical]
 * [--career-events adaptability|authored|none] [--peak-timing real|random]
 * [--every-race]`:
 * the market report for an
 * advanced era starting in `year`, written to `tools/market/out/<year>.txt`
 * (gitignored).
 *
 * The reputation and prestige the market opens with, then each of the run's
 * first K seasons (by default every one to the last authored season): its
 * pre-season test, its championship, round by round, then the
 * market as it left the year, its end included, and last the run's champions
 * and most successful drivers. The run is the app's own: its first year
 * from `createWorld`, every later one from `nextEraWorld`, the step Continue
 * takes, so the report shows the run the app will show. Run settings are
 * historical until they become flags here: *Retirement*, random unless
 * `--retirement historical`; *Driver career events*, by adaptability unless
 * `--career-events` says otherwise; *Peak timing*, real unless
 * `--peak-timing random`. Next season's grid prints at each quarter of the
 * season, or with `--every-race` after every race but the last.
 */

import { mkdirSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import {
  authoredSeasons,
  careerYears,
  type Driver,
  driverRatingsFor,
  driversById,
  seasonSeed,
  teamIdentityIn,
  teamsById,
} from "@alt-hist/data";
import {
  AGEING_CONSTANTS,
  type Careers,
  championshipStandings,
  constructorStandings,
  DEFAULT_RANDOMNESS_LEVEL,
  MARKET_CONSTANTS,
  newcomer,
  scaledStanding,
} from "@alt-hist/engine";
import {
  marketSkill,
  openingReputations,
  reputationSoFar,
  unemployedPool,
  yearMarket,
} from "@alt-hist/web/src/lib/market.js";
import {
  DEFAULT_CAREER_EVENTS,
  DEFAULT_RETIREMENT,
  driverPoolOf,
  HISTORICAL_SETTINGS,
  type RunSettings,
} from "@alt-hist/web/src/lib/run-settings.js";
import { nextEraYear } from "@alt-hist/web/src/lib/seasons.js";
import {
  createWorld,
  ERA_RATING_MODE,
  marketInputsOf,
  nextEraWorld,
  nextGridAt,
  type World,
} from "@alt-hist/web/src/store/season.js";
import {
  type CareerLine,
  type Championship,
  type MarketYear,
  type PeakLine,
  runReport,
  type SoFar,
  standingsReport,
} from "./report.js";
import { standingRows } from "./standings.js";

const first = careerYears[0]?.year;
const last = careerYears.at(-1)?.year;
if (first === undefined || last === undefined) {
  throw new Error("No career figures found: run pnpm careers first");
}

function usage(): never {
  console.error(
    "Usage: pnpm market <year> [--seed N] [--seasons K] [--retirement random|historical] [--career-events adaptability|authored|none] [--peak-timing real|random] [--every-race], a start year with a season and career figures",
  );
  process.exit(1);
}

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    seed: { type: "string", default: "1" },
    seasons: { type: "string" },
    retirement: { type: "string" },
    "career-events": { type: "string" },
    "peak-timing": { type: "string" },
    "every-race": { type: "boolean", default: false },
  },
});
const retirement =
  values.retirement === undefined
    ? DEFAULT_RETIREMENT
    : values.retirement === "historical"
      ? null
      : values.retirement === "random"
        ? "random"
        : usage();
const careerEventsFlag = values["career-events"];
const careerEvents: RunSettings["careerEvents"] =
  careerEventsFlag === undefined
    ? DEFAULT_CAREER_EVENTS
    : careerEventsFlag === "authored"
      ? null
      : careerEventsFlag === "none" || careerEventsFlag === "adaptability"
        ? careerEventsFlag
        : usage();
const peakTimingFlag = values["peak-timing"];
const peakTiming: RunSettings["peakTiming"] =
  peakTimingFlag === undefined || peakTimingFlag === "real"
    ? null
    : peakTimingFlag === "random"
      ? "random"
      : usage();
const year = Number(positionals[0]);
const seed = Number(values.seed);
// Without --seasons the run goes on to the last authored season.
const seasons = values.seasons === undefined ? Number.POSITIVE_INFINITY : Number(values.seasons);
// The balance runs up to the year after the last real season, a run that
// continues from it; the run itself needs the year's season file.
if (
  positionals.length !== 1 ||
  !Number.isInteger(year) ||
  year < first ||
  year > last + 1 ||
  !authoredSeasons.includes(year) ||
  !Number.isInteger(seed) ||
  !(Number.isInteger(seasons) || seasons === Number.POSITIVE_INFINITY) ||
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

/** Races run at each quarter of a season, its end not among them. */
const quartersOf = (rounds: number) => [
  ...new Set([0.25, 0.5, 0.75].map((q) => Math.round(rounds * q)).filter((n) => n > 0)),
];

/** Reputation so far at each quarter of the season and its end: the app's own rule. */
function soFarOf(world: World): SoFar {
  const rounds = world.season.races.length;
  const before = world.reputationsFrom ?? openingReputations(world.year, ERA_RATING_MODE);
  const marks = [...quartersOf(rounds), rounds];
  const constants = MARKET_CONSTANTS.reputation;
  // The run's drivers, its rolled careers on them: what the run's head starts read.
  const pool = driverPoolOf(world.settings, world.market?.careers);
  const skill = marketSkill(ERA_RATING_MODE, pool);
  const at = marks.map((mark) =>
    reputationSoFar(
      world.year,
      { ...world.season, races: world.season.races.slice(0, mark) },
      rounds,
      world.points,
      before,
      ERA_RATING_MODE,
      pool,
    ),
  );
  const scaled = (standings: typeof before, driverId: string) =>
    scaledStanding(
      standings.drivers[driverId] ?? newcomer(skill.driver(driverId, world.year), constants),
      constants,
    );
  return {
    marks,
    rows: world.field.map(({ driverId, teamId }) => ({
      driverId,
      teamId,
      opened: scaled(before, driverId),
      readings: at.map((standings) => scaled(standings, driverId)),
    })),
  };
}

/** The year's championship: each round's winner, pole and standings after it, then the final standings. */
function championshipOf(world: World): Championship {
  const calendar = seasonSeed(world.year).calendar;
  const { races } = world.season;
  return {
    rounds: races.map((race, index) => {
      const winner = race.entries.find((entry) => entry.driverId === race.winnerDriverId);
      return {
        name: calendar[index]?.name ?? `Round ${index + 1}`,
        winner: winner === undefined ? null : { driverId: winner.driverId, teamId: winner.teamId },
        pole: race.poleDriverId,
        standings: championshipStandings(
          { ...world.season, races: races.slice(0, index + 1) },
          world.points,
        ).map((row) => ({ driverId: row.driverId, points: row.points })),
      };
    }),
    drivers: championshipStandings(world.season, world.points),
    teams: constructorStandings(world.season, world.points),
  };
}

/** `careers` as they stood before `year`'s events were rolled: what the rolls read. */
function careersBefore(careers: Careers, year: number): Careers {
  return {
    ...careers,
    events: Object.fromEntries(
      Object.entries(careers.events).map(([driverId, events]) => [
        driverId,
        {
          ...(events.stepDown === undefined || events.stepDown.season === year
            ? {}
            : { stepDown: events.stepDown }),
          offSeasons: events.offSeasons.filter((off) => off.season !== year),
          settling: events.settling.filter((settle) => settle.season !== year),
        },
      ]),
    ),
  };
}

/** What the run's rolled careers did to the year's drivers. */
function careersOf(world: World): CareerLine[] {
  const careers = world.market?.careers;
  if (careers === undefined) {
    return [];
  }
  const read = new Map(
    driverPoolOf(world.settings, careersBefore(careers, world.year)).map((driver) => [
      driver.id,
      driver,
    ]),
  );
  const adaptability = (driver: Driver | undefined) =>
    driver === undefined ? 0 : driverRatingsFor(driver, world.year, ERA_RATING_MODE).adaptability;
  const { offSeasonMaxDrop, stepDownMaxDrop } = AGEING_CONSTANTS;
  return world.field.flatMap(({ driverId, teamId }) => {
    const events = careers.events[driverId];
    if (events === undefined) {
      return [];
    }
    const line = (kind: CareerLine["kind"], drop: number): CareerLine => ({
      driverId,
      teamId,
      kind,
      adaptability: adaptability(read.get(driverId)),
      drop,
    });
    const now = (off: { season: number }) => off.season === world.year;
    return [
      ...events.settling.filter(now).map((s) => line("settling", s.severity * offSeasonMaxDrop)),
      ...events.offSeasons.filter(now).map((o) => line("offSeason", o.severity * offSeasonMaxDrop)),
      ...(events.stepDown !== undefined && now(events.stepDown)
        ? [line("stepDown", events.stepDown.severity * stepDownMaxDrop)]
        : []),
    ];
  });
}

function marketYear(world: World): MarketYear {
  if (world.market === null) {
    throw new Error(`${world.year} has no market: the run is not an advanced era`);
  }
  const year =
    world.reputations === null
      ? null
      : yearMarket(marketInputsOf({ ...world, reputations: world.reputations }));
  const rounds = world.season.races.length;
  const shown = values["every-race"]
    ? Array.from({ length: rounds - 1 }, (_, index) => index + 1)
    : quartersOf(rounds);
  return {
    year: world.year,
    seed: world.seed,
    seats: world.field.map(({ driverId, teamId }) => ({ driverId, teamId })),
    market: world.market,
    unemployed: unemployedPool(world),
    turns: year?.turns ?? null,
    disappointment: year?.disappointment ?? null,
    comebackSeekers: year?.comebackSeekers ?? [],
    soFar: soFarOf(world),
    preseason: world.preseason,
    championship: championshipOf(world),
    careers: careersOf(world),
    nextGrids: shown.flatMap((racesRun) => nextGridAt(world, racesRun) ?? []),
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
  { ...HISTORICAL_SETTINGS, retirement, careerEvents, peakTiming },
  { advanced: true },
);
while (world !== null && years.length < seasons) {
  years.push(marketYear(world));
  const next = nextEraYear(world.year);
  world = next === null || years.length === seasons ? null : nextEraWorld(world, next);
}
if (values.seasons !== undefined && years.length < seasons) {
  console.warn(`The seasons run out after ${years.at(-1)?.year}: ${years.length} reported`);
}

const opening = openingReputations(year, ERA_RATING_MODE);
const firstYear = years[0];
if (firstYear === undefined) {
  throw new Error("The run has no first year");
}
const seatOf = new Map(firstYear.seats.map((s) => [s.driverId, s.teamId]));
const signable = [...firstYear.seats.map((s) => s.driverId), ...firstYear.unemployed];
const gridTeams = [...new Set(firstYear.seats.map((s) => s.teamId))];
const standings = standingsReport(
  year,
  standingRows(year, opening, signable, {
    kind: "drivers",
    constants: MARKET_CONSTANTS.reputation,
    name: (id) => driverName(id) ?? id,
    seat: (id) => {
      const teamId = seatOf.get(id);
      return teamId === undefined ? "" : (teamName(teamId, year) ?? teamId);
    },
  }),
  standingRows(year, opening, gridTeams, {
    kind: "teams",
    constants: MARKET_CONSTANTS.prestige,
    name: (id) => teamName(id, year) ?? id,
    seat: () => "",
  }),
);
// A rookie has no real season before the run, and has not yet raced in it.
const veterans = new Set(
  careerYears
    .filter((career) => career.year < year)
    .flatMap((career) => Object.keys(career.drivers)),
);
// Under random peak timing, whose peaks moved among those who raced in the run.
const rolledPeaks = years.at(-1)?.market.careers.peaks ?? {};
const raced = new Set(years.flatMap((entry) => entry.seats.map((seat) => seat.driverId)));
const peaks: PeakLine[] = [...raced].flatMap((driverId) => {
  const driver = drivers.get(driverId);
  const run = rolledPeaks[driverId];
  return driver === undefined || run === undefined
    ? []
    : [
        {
          driverId,
          authored: { season: driver.peak.season, seasons: driver.peakSeasons },
          run: { season: run.peakSeason, seasons: run.peakSeasons },
        },
      ];
});
const report = runReport(
  [standings],
  years,
  { driver: driverName, team: teamName, born: (id) => drivers.get(id)?.birthYear },
  veterans,
  peaks,
);

const folder = fileURLToPath(new URL("../out/", import.meta.url));
mkdirSync(folder, { recursive: true });
const file = `${folder}${year}.txt`;
writeFileSync(file, report);
console.log(`Wrote ${file}`);
