/**
 * The driver market as the app feeds it: what the engine's market reads about
 * a year, gathered from the data and the run, and what its state says about
 * a year, derived on read. The market stores contracts and events only
 * (`docs/design/era-advanced.md` §2).
 */

import {
  authoredSeasons,
  careerYears,
  carOverall,
  type Driver,
  driverOverall,
  driverRatingsFor,
  drivers,
  driversById,
  engineSpecOf,
  enginesById,
  FIRST_CONSTRUCTORS_TITLE,
  hasSeason,
  type LineupDraft,
  type RatingMode,
  ratedAge,
  type SeasonSeed,
  type SigningPool,
  seasonSeed,
  teamIdentityIn,
  teams,
} from "@alt-hist/data";
import {
  carCutRng,
  championshipStandings,
  constructorStandings,
  constructorsTitleClinchedBy,
  contractsAtOpening,
  coversSeason,
  type Disappointment,
  disappointments,
  driversTitleClinchedBy,
  entryRng,
  extraCarRng,
  type FormerTeam,
  foldRng,
  giveUps,
  longShotRng,
  longShots,
  MARKET_CONSTANTS,
  type MarketReading,
  type MarketState,
  type MarketTeam,
  type MarketTick,
  marketRng,
  type NextGrid,
  NO_CAREERS,
  newcomer,
  newTeam,
  nextGridAfter,
  type Partnership,
  type PointsScale,
  pointsForPosition,
  provisionalTitle,
  type RaceEntryResult,
  type ReputationSeason,
  type Reputations,
  type RetirementReason,
  raceOn,
  reputationsBefore,
  retirementRng,
  rollRetirementAges,
  rumourRng,
  type SeasonFigures,
  type SeasonMarket,
  type SeasonResult,
  type Seat,
  type SkillOf,
  type Standing,
  type StandingConstants,
  type Stint,
  sackTalk,
  sackTalkRng,
  scaledStanding,
  seasonCarCuts,
  seasonConfidence,
  seasonEntries,
  seasonExtraCars,
  seasonFolds,
  seasonMarket,
  seasonReadings,
  seasonReputations,
  seasonRumours,
  seekComebacks,
  settleComebacks,
  signGrid,
  standingOf,
  type TeammateFigures,
  teamConfidence,
  unsigned,
} from "@alt-hist/engine";
import type { World } from "../store/season.js";
import { type CareerSettings, withCareers, withNextCareers } from "./careers.js";
import type { RunSettings } from "./run-settings.js";

const byId = driversById();

function driverOf(id: string): Driver {
  const driver = byId.get(id);
  if (driver === undefined) {
    throw new Error(`No driver ${id}`);
  }
  return driver;
}

const indexes = new WeakMap<readonly Driver[], ReadonlyMap<string, Driver>>();

/** `pool` by id, built once per pool. */
function indexOf(pool: readonly Driver[]): ReadonlyMap<string, Driver> {
  const known = indexes.get(pool);
  if (known !== undefined) {
    return known;
  }
  const index = new Map(pool.map((driver) => [driver.id, driver]));
  indexes.set(pool, index);
  return index;
}

/**
 * A newcomer's skill, as the market reads it once: a driver's overall on
 * `mode`, an era's ratings, in the year he arrives as `pool` rates him, never
 * his peak; a team's authored car overall, in the year it arrives. Inside a
 * run `pool` is the run's (`driverPoolOf`, its rolled careers on it); the real
 * seasons before the run read the authored careers, the default.
 */
export function marketSkill(mode: RatingMode, pool: readonly Driver[] = drivers): SkillOf {
  const index = indexOf(pool);
  return {
    driver: (id, inYear) => {
      const driver = index.get(id);
      if (driver === undefined) {
        throw new Error(`No driver ${id}`);
      }
      return driverOverall(driverRatingsFor(driver, inYear, mode));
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
}

const openings = new Map<string, Reputations>();

/** The standings a run starting in `year` opens with, from the real records. Memoised. */
export function openingReputations(year: number, mode: RatingMode): Reputations {
  const key = `${year}:${mode}`;
  const known = openings.get(key);
  if (known !== undefined) {
    return known;
  }
  const opening = reputationsBefore(year, careerYears, marketSkill(mode));
  openings.set(key, opening);
  return opening;
}

/**
 * Which of two team-mates who both started finished ahead, 0 or 1, or null
 * when it says nothing: a driver-error retirement loses to a finisher, a
 * mechanical one is left out, and two retirements are too.
 */
function finishedAhead(a: RaceEntryResult, b: RaceEntryResult): 0 | 1 | null {
  if (a.finishPosition !== null && b.finishPosition !== null) {
    return a.finishPosition < b.finishPosition ? 0 : 1;
  }
  if (a.finishPosition !== null) {
    return b.dnfCause === "driver-error" ? 0 : null;
  }
  if (b.finishPosition !== null) {
    return a.dnfCause === "driver-error" ? 1 : null;
  }
  return null;
}

/**
 * A run's season as the figures reputation reads, in the shape a careers
 * file has (`career-records.md`): a pole is starting first, a team's starts
 * and wins count per car, and the constructors' title counts from 1958.
 * Team-mates pair every two drivers of one team who both entered a race:
 * who qualified ahead at every weekend, a non-qualifier losing, and in the
 * races both started their points and who finished ahead (`finishedAhead`).
 *
 * A season cut short of its `rounds` is one still running: each title goes
 * to its leader as the share `provisionalTitle` gives.
 */
export function reputationSeason(
  year: number,
  season: SeasonResult,
  points: PointsScale,
  rounds = season.races.length,
): ReputationSeason {
  const figures = (
    titles: number,
    row: { wins: number; poles: number; starts: number; points: number },
  ): SeasonFigures => ({
    titles,
    wins: row.wins,
    poles: row.poles,
    starts: row.starts,
    points: row.points,
  });
  const driverRows = championshipStandings(season, points);
  const teamRows = constructorStandings(season, points);
  const constructorsTitle = year >= FIRST_CONSTRUCTORS_TITLE;
  const remaining = Math.max(0, rounds - season.races.length);
  const confidence = seasonConfidence(season.races.length, rounds);
  const title = (sealed: boolean) => (remaining === 0 ? 1 : provisionalTitle(confidence, sealed));
  const driversSealed = driversTitleClinchedBy(driverRows, remaining, points) !== null;
  const teamsSealed = constructorsTitleClinchedBy(teamRows, remaining, points) !== null;

  const pairs = new Map<
    string,
    {
      teamId: string;
      drivers: [string, string];
      races: number;
      points: [number, number];
      headToHead: { races: [number, number]; qualifying: [number, number] };
    }
  >();
  const scoredBy = (entry: RaceEntryResult) =>
    entry.finishPosition === null ? 0 : pointsForPosition(entry.finishPosition, points);
  for (const race of season.races) {
    const entered = new Map<string, RaceEntryResult[]>();
    for (const entry of race.entries) {
      entered.set(entry.teamId, [...(entered.get(entry.teamId) ?? []), entry]);
    }
    for (const [teamId, cars] of entered) {
      const sorted = [...cars].sort((a, b) => (a.driverId < b.driverId ? -1 : 1));
      for (const [i, a] of sorted.entries()) {
        for (const b of sorted.slice(i + 1)) {
          const key = `${teamId}:${a.driverId}:${b.driverId}`;
          const pair = pairs.get(key) ?? {
            teamId,
            drivers: [a.driverId, b.driverId],
            races: 0,
            points: [0, 0],
            headToHead: { races: [0, 0], qualifying: [0, 0] },
          };
          // Every weekend both entered settles qualifying, a non-qualifier losing.
          pair.headToHead.qualifying[a.gridPosition < b.gridPosition ? 0 : 1] += 1;
          if (a.started && b.started) {
            pair.races += 1;
            pair.points[0] += scoredBy(a);
            pair.points[1] += scoredBy(b);
            const ahead = finishedAhead(a, b);
            if (ahead !== null) {
              pair.headToHead.races[ahead] += 1;
            }
          }
          pairs.set(key, pair);
        }
      }
    }
  }
  const teammates: TeammateFigures[] = [...pairs.keys()].sort().flatMap((key) => {
    const pair = pairs.get(key);
    return pair === undefined ? [] : [pair];
  });

  return {
    year,
    drivers: Object.fromEntries(
      driverRows.map((row, place) => [
        row.driverId,
        figures(place === 0 ? title(driversSealed) : 0, row),
      ]),
    ),
    teams: Object.fromEntries(
      teamRows.map((row, place) => [
        row.teamId,
        figures(constructorsTitle && place === 0 ? title(teamsSealed) : 0, row),
      ]),
    ),
    teammates,
  };
}

/**
 * Reputation so far: everyone's standing with `season`'s races counted, a
 * season of `rounds` still running, its change counting by its confidence
 * (`seasonConfidence`, a team's results part by `teamConfidence`). Once every round has run it is the season's own
 * checkpoint, the standings `createWorld` keeps.
 */
export function reputationSoFar(
  year: number,
  season: SeasonResult,
  rounds: number,
  points: PointsScale,
  before: Reputations,
  mode: RatingMode,
  pool: readonly Driver[],
): Reputations {
  return seasonReputations(
    before,
    reputationSeason(year, season, points, rounds),
    marketSkill(mode, pool),
    MARKET_CONSTANTS,
    seasonConfidence(season.races.length, rounds),
    teamConfidence(season.races.length, rounds),
  );
}

/** The last season file: a `finalSeason` there is a driver still racing, not his last. */
const LAST_FILE = Math.max(...authoredSeasons);

/** What decides who can race in a year of an advanced era. */
export interface Eligibility {
  /** *Drivers who can be signed*: only its ages count under the market (`settingsUnderMarket`). */
  readonly pool: SigningPool;
  readonly retirement: RunSettings["retirement"];
  /** The market so far: the run's first year, its retirements and rolled ages. */
  readonly market: MarketState;
}

/**
 * Why `driver` cannot race in `year`, or null when he can: `gone`, retired
 * by the run, not back from it until a later season, or retired in real life before it began; `young`, under the pool's ages;
 * or the reason he retires (`RetirementReason`). Anyone in the pool's ages
 * can race, in real life that year or not, until he retires: under
 * Historical in his real final season, past the oldest age only while his
 * real career runs, one still racing in the last season file having no end yet; under random at his rolled age, whatever the oldest,
 * which only keeps out a driver never rolled one.
 */
function whyOut(
  driver: Driver,
  year: number,
  { pool, retirement, market }: Eligibility,
): RetirementReason | "gone" | "young" | null {
  if (
    driver.id in market.retired ||
    driver.finalSeason < market.since ||
    // Signed out of retirement for a later season.
    (market.comebacks[driver.id] ?? year) > year
  ) {
    return "gone";
  }
  const age = ratedAge(driver, year, "aged");
  if (age < pool.minAge) {
    return "young";
  }
  if (retirement === null) {
    if (year > driver.finalSeason && driver.finalSeason < LAST_FILE) {
      return "career";
    }
    return age > pool.maxAge && driver.debutSeason > year ? "limit" : null;
  }
  const at = market.retirementAges[driver.id];
  if (at !== undefined) {
    return age > at ? "age" : null;
  }
  return age > pool.maxAge ? "limit" : null;
}

/** The drivers who can race in `year`, by id, in the order the data lists them (`whyOut`). */
export function canRace(year: number, eligibility: Eligibility): string[] {
  return drivers
    .filter((driver) => whyOut(driver, year, eligibility) === null)
    .map((driver) => driver.id);
}

/**
 * Who stops after `year`, and why: everyone who cannot race the year after
 * for a reason to retire. The market retires those under contract and those
 * without a drive who have raced in the run.
 */
function retiringAfter(year: number, eligibility: Eligibility): Record<string, RetirementReason> {
  const retiring: Record<string, RetirementReason> = {};
  for (const driver of drivers) {
    const why = whyOut(driver, year + 1, eligibility);
    if (why !== null && why !== "gone" && why !== "young") {
      retiring[driver.id] = why;
    }
  }
  return retiring;
}

/** A world's eligibility: its settings and the market it left. Null outside an advanced era. */
export function eligibilityOf(world: World): Eligibility | null {
  return world.market === null
    ? null
    : {
        pool: world.settings.driverPool,
        retirement: world.settings.retirement,
        market: world.market,
      };
}

/**
 * The drivers without a drive in a world's year, by id, in the order the
 * data lists them: everyone who can race that year holding no contract in
 * force. Empty outside an advanced era, which has no market.
 */
export function unemployedPool(world: World): string[] {
  const eligibility = eligibilityOf(world);
  if (eligibility === null) {
    return [];
  }
  return unsigned(canRace(world.year, eligibility), eligibility.market.contracts, world.year);
}

/** A standing, or a newcomer's for someone not seen yet, on 1-100. */
function scaled(
  standing: Standing | undefined,
  skill: () => number,
  constants: StandingConstants,
): number {
  return scaledStanding(standing ?? newcomer(skill(), constants), constants);
}

/**
 * The grid the market's contracts give `season`: each team's drivers holding a
 * contract with it that year, best-reputed first (`standings`, ties by id).
 * A seat nobody was free to sign is `null`: the team races a car short, or
 * sits the year out with none (`seatedSeason`).
 */
export function contractedLineup(
  season: SeasonSeed,
  market: MarketState,
  standings: Reputations,
): LineupDraft {
  const year = season.year;
  const raw = (driverId: string) => {
    const standing = standings.drivers[driverId];
    return standing === undefined ? Number.NEGATIVE_INFINITY : standingOf(standing);
  };
  const lineup: Record<string, readonly (string | null)[]> = {};
  for (const entry of season.entries) {
    const signed = market.contracts
      .filter((contract) => contract.teamId === entry.teamId && coversSeason(contract, year))
      .map((contract) => contract.driverId)
      .sort((a, b) => raw(b) - raw(a) || (a < b ? -1 : 1));
    if (signed.length > entry.drivers.length) {
      throw new Error(
        `${entry.teamId} holds ${signed.length} contracts for ${year}'s ${entry.drivers.length} cars`,
      );
    }
    lineup[entry.teamId] = entry.drivers.map((_, seat) => signed[seat] ?? null);
  }
  return lineup;
}

/**
 * Each of `seats`' drivers' real seasons in a row at the team he races for in
 * `year`, the run's first, through the year before (the season files): a
 * stint `signGrid` runs on. A driver new to his team has none.
 */
export function openingStints(year: number, seats: readonly Seat[]): Record<string, Stint> {
  const stints: Record<string, Stint> = {};
  for (const { driverId, teamId } of seats) {
    let from = year;
    while (
      hasSeason(from - 1) &&
      seasonSeed(from - 1).entries.some(
        (entry) => entry.teamId === teamId && entry.drivers.includes(driverId),
      )
    ) {
      from -= 1;
    }
    if (from < year) {
      stints[driverId] = { teamId, from, last: year - 1 };
    }
  }
  return stints;
}

const formerTeamsBefore = new Map<number, Record<string, Record<string, FormerTeam>>>();

/**
 * Every team each driver really raced for before `year`, the run's first
 * (the season files), with the titles he won with it (the career records).
 * Memoised.
 */
export function openingFormerTeams(year: number): Record<string, Record<string, FormerTeam>> {
  const known = formerTeamsBefore.get(year);
  if (known !== undefined) {
    return known;
  }
  const titlesIn = new Map(
    careerYears.map((record) => [
      record.year,
      new Set(
        Object.entries(record.drivers)
          .filter(([, tally]) => tally.titles > 0)
          .map(([driverId]) => driverId),
      ),
    ]),
  );
  const former: Record<string, Record<string, FormerTeam>> = {};
  let first = year;
  while (hasSeason(first - 1)) {
    first -= 1;
  }
  for (let season = first; season < year; season += 1) {
    const champions = titlesIn.get(season);
    for (const entry of seasonSeed(season).entries) {
      for (const driverId of entry.drivers) {
        const titles =
          (former[driverId]?.[entry.teamId]?.titles ?? 0) + (champions?.has(driverId) ? 1 : 0);
        former[driverId] = { ...former[driverId], [entry.teamId]: { last: season, titles } };
      }
    }
  }
  formerTeamsBefore.set(year, former);
  return former;
}

/** Owner-drivers held to their own team in `year` (`Team.owners`). */
export function ownerSeats(year: number): Seat[] {
  return teams.flatMap((team) =>
    (team.owners ?? [])
      .filter((owner) => owner.from <= year && year <= owner.to)
      .map((owner) => ({ driverId: owner.driverId, teamId: team.id })),
  );
}

/** The junior partnerships in force in `year` (`Team.juniorOf`). */
export function partnershipsIn(year: number): Partnership[] {
  return teams.flatMap((team) =>
    (team.juniorOf ?? [])
      .filter((span) => span.from <= year && year <= (span.to ?? Number.POSITIVE_INFINITY))
      .map((span) => ({
        seniorId: span.teamId,
        juniorId: team.id,
        kind: span.loose === true ? ("loose" as const) : ("full" as const),
      })),
  );
}

/** Each team's base in `year`, by id: its nationality to the market. */
function teamBasesIn(teamIds: readonly string[], year: number): Record<string, string> {
  return Object.fromEntries(
    teams
      .filter((team) => teamIds.includes(team.id))
      .map((team) => [team.id, teamIdentityIn(team, year).base]),
  );
}

/** The base of each team's engine, by team id: a nationality its team leans toward too. */
function engineBasesOf(
  entries: readonly { readonly teamId: string; readonly engineId: string }[],
): Record<string, string> {
  const engines = enginesById();
  return Object.fromEntries(
    entries.flatMap(({ teamId, engineId }) => {
      const base = engines.get(engineId)?.base;
      return base === undefined ? [] : [[teamId, base]];
    }),
  );
}

/**
 * The season's drivers and their places in the championship when retirements
 * are announced: after the first race at or past `retirementShare`.
 */
function placesAtRetirement(year: number, season: SeasonResult, points: PointsScale) {
  const rounds = season.races.length;
  const run = Math.max(1, Math.ceil(MARKET_CONSTANTS.reservation.retirementShare * rounds));
  const sofar = { ...season, races: season.races.slice(0, run) };
  return championshipStandings(sofar, points).map(({ driverId }, index) => ({
    driverId,
    age: ratedAge(driverOf(driverId), year, "aged"),
    place: index + 1,
  }));
}

/** What the year's market needs that the world it builds cannot tell it. */
export interface YearMarketInputs {
  readonly seed: number;
  readonly year: number;
  readonly mode: RatingMode;
  readonly pool: SigningPool;
  readonly retirement: RunSettings["retirement"];
  /** What the run's careers roll, and the drivers they are rolled on, before any roll. */
  readonly careers: CareerSettings;
  readonly drivers: readonly Driver[];
  /** The grid as raced, and the cars each team entered, one no driver was free for included. */
  readonly seats: readonly Seat[];
  readonly cars: Readonly<Record<string, number>>;
  readonly season: SeasonResult;
  readonly points: PointsScale;
  /** The market the year before left; in a run's first year its opening careers (`openingMarket`). */
  readonly marketFrom: MarketState | null;
  /** The standings the year opened with, and those after it. */
  readonly before: Reputations;
  readonly after: Reputations;
  /** Next season's teams, their car counts and engines. */
  readonly nextTeams: readonly {
    readonly teamId: string;
    readonly seats: number;
    readonly engineId: string;
  }[];
}

/**
 * The year's market: the grid as raced signed into it (`signGrid`, which in
 * any year after the first finds everyone already signed), then
 * the season's market (`seasonMarket`): a reading
 * after each race but the last, from reputation so far, then the end's, with
 * the year's retirements, and the folds and fold talk drawn before it on
 * their own stream (`seasonFolds`), a team folding signing like any other
 * until it says so, as does one cutting a car or adding one (`seasonCarCuts`, `seasonExtraCars`); then those without a drive who give up (`giveUps`);
 * then the new teams' announcements (`seasonEntries`) and the year's other rumours, on their own streams
 * (`seasonRumours`, `longShots`, `sackTalk`), read by nothing in the market; then the careers' rolls for the season it signed
 * (`withNextCareers`).
 * Under random retirement, a driver gets his retirement age the first year he
 * can be signed (`rollRetirementAges`), and one due to stop may race on, the
 * likelier the nearer the front he stood when retirements are announced
 * (`raceOn`), and a retired star may look for a drive again (`seekComebacks`),
 * back only if somebody signs him (`settleComebacks`); both are settled before
 * anything reads who can race. Retirement draws come from their own stream
 * (`retirementRng`). One function for the world and the report, so the
 * report's log of the turns is the turns the world took.
 */
export function yearMarket(inputs: YearMarketInputs): {
  readonly market: MarketState;
  readonly turns: SeasonMarket;
  /** Each driver's disappointment with the season run. */
  readonly disappointment: Readonly<Record<string, Disappointment>>;
  /** The retired stars looking for a drive, by id, signed or not (`seekComebacks`). */
  readonly comebackSeekers: readonly string[];
} {
  const { year, before, after, nextTeams } = inputs;
  // The run's drivers as its careers so far have them.
  const rated = withCareers(inputs.drivers, inputs.marketFrom?.careers ?? NO_CAREERS);
  const skill = marketSkill(inputs.mode, rated);
  const { prestige, reputation } = MARKET_CONSTANTS;
  const opening = (driverId: string) =>
    scaled(before.drivers[driverId], () => skill.driver(driverId, year), reputation);
  const rng = marketRng(inputs.seed);
  const signed = signGrid(inputs.marketFrom, inputs.seats, year, opening, rng);
  const next = year + 1;
  const rounds = inputs.season.races.length;
  const retireRng = retirementRng(inputs.seed);
  const settled =
    inputs.retirement === null
      ? signed
      : raceOn(
          rollRetirementAges(signed, newcomers(), retireRng),
          year,
          placesAtRetirement(year, inputs.season, inputs.points),
          retireRng,
        );
  const { market: rolled, seekers } =
    inputs.retirement === null
      ? { market: settled, seekers: { looking: [], idle: [] } }
      : seekComebacks(
          settled,
          year,
          Object.keys(settled.retired).map((driverId) => ({
            driverId,
            age: ratedAge(driverOf(driverId), next, "aged"),
            reputation: opening(driverId),
          })),
          retireRng,
        );
  const eligibility: Eligibility = {
    pool: inputs.pool,
    retirement: inputs.retirement,
    market: rolled,
  };
  const pool = canRace(next, eligibility);
  /** The grid and everyone who can be signed this year or next, as `rollRetirementAges` reads them. */
  function newcomers() {
    const base: Eligibility = { pool: inputs.pool, retirement: inputs.retirement, market: signed };
    const ids = new Set([
      ...inputs.seats.map((seat) => seat.driverId),
      ...canRace(year, base),
      ...canRace(next, base),
    ]);
    return drivers
      .filter((driver) => ids.has(driver.id))
      .map((driver) => ({
        driverId: driver.id,
        birthYear: driver.birthYear,
        age: ratedAge(driver, year, "aged"),
      }));
  }
  const signedAt = Object.fromEntries(
    signed.contracts
      .filter((contract) => coversSeason(contract, year))
      .map((contract) => [contract.driverId, contract.signedAt]),
  );
  const teamStanding = (standings: Reputations, teamId: string, season: number) =>
    standings.teams[teamId] ?? newTeam(standings.teams, () => skill.team(teamId, season), prestige);
  const openedWith = (teamId: string) => standingOf(teamStanding(before, teamId, year));

  // The season's teams as it opened; any missing next season folds (`seasonFolds`).
  const carsOf = (teamId: string) => inputs.cars[teamId] ?? 0;
  const teamIds = [...new Set(inputs.seats.map(({ teamId }) => teamId))];
  const seasonTeams = teamIds.map((teamId) => ({
    teamId,
    prestige: scaledStanding(teamStanding(before, teamId, year), prestige),
  }));
  const nextIds = nextTeams.map((team) => team.teamId);
  const folds = seasonFolds(
    { year, afterRace: rounds, teams: seasonTeams, nextTeams: nextIds },
    foldRng(inputs.seed),
  );
  const nextSeats = new Map(nextTeams.map((team) => [team.teamId, team.seats]));
  const racingOn = {
    year,
    afterRace: rounds,
    teams: seasonTeams.flatMap((team) => {
      const next = nextSeats.get(team.teamId);
      return next === undefined ? [] : [{ ...team, seats: carsOf(team.teamId), nextSeats: next }];
    }),
  };
  const carCuts = seasonCarCuts(racingOn, carCutRng(inputs.seed));
  const extraCars = seasonExtraCars(racingOn, extraCarRng(inputs.seed));
  const folding = folds.folds.map(({ teamId, afterRace }) => ({
    teamId,
    afterRace,
    seats: carsOf(teamId),
  }));

  /** What the market sees after `racesRun` races: standings so far, and disappointment so far. */
  const readingAt = (racesRun: number) => {
    const sofar =
      racesRun >= rounds
        ? inputs.season
        : { ...inputs.season, races: inputs.season.races.slice(0, racesRun) };
    const season = reputationSeason(year, sofar, inputs.points, rounds);
    const standings =
      racesRun >= rounds
        ? after
        : reputationSoFar(year, sofar, rounds, inputs.points, before, inputs.mode, rated);
    const raced = Object.keys(season.drivers);
    const disappointment = disappointments({
      season,
      opening: Object.fromEntries(raced.map((driverId) => [driverId, opening(driverId)])),
      readings: seasonReadings(season, standings),
      signedAt,
      confidence: seasonConfidence(racesRun, rounds),
    });
    // The prestige order the season opened with, against where it stands.
    const standingOrder = constructorStandings(sofar, inputs.points).map((row) => row.teamId);
    const prestigePlace = new Map(
      [...standingOrder]
        .sort((a, b) => openedWith(b) - openedWith(a) || (a < b ? -1 : 1))
        .map((teamId, index) => [teamId, index + 1]),
    );
    // A team folding is read until the end, the market dropping it once it says so.
    const listed = racesRun >= rounds ? nextTeams : [...nextTeams, ...folding];
    const teams: MarketTeam[] = listed.map(({ teamId, seats }) => {
      const place = standingOrder.indexOf(teamId);
      return {
        teamId,
        seats,
        prestige: scaledStanding(teamStanding(standings, teamId, next), prestige),
        shortfall: place < 0 ? 0 : place + 1 - (prestigePlace.get(teamId) ?? place + 1),
        ...(place < 0 ? {} : { place: place + 1 }),
      };
    });
    const reading: MarketReading = {
      teams,
      drivers: Object.fromEntries(
        pool.map((driverId) => [
          driverId,
          scaled(standings.drivers[driverId], () => skill.driver(driverId, next), reputation),
        ]),
      ),
      disappointment: Object.fromEntries(
        Object.entries(disappointment).map(([driverId, { total }]) => [driverId, total]),
      ),
    };
    return { reading, disappointment };
  };

  // Who has never started a race, real or in the run, and is not on this grid.
  const raced = new Set(inputs.seats.map((seat) => seat.driverId));
  const rookieAges = Object.fromEntries(
    pool
      .filter((driverId) => !raced.has(driverId) && (before.drivers[driverId]?.seasons ?? 0) === 0)
      .map((driverId) => [driverId, ratedAge(driverOf(driverId), next, "aged")]),
  );
  const champion = championshipStandings(inputs.season, inputs.points)[0]?.driverId ?? null;

  const ticks: MarketTick[] = Array.from({ length: Math.max(0, rounds - 1) }, (_, index) => ({
    afterRace: index + 1,
    ...readingAt(index + 1).reading,
  }));
  const end = readingAt(rounds);
  const turns = seasonMarket(
    rolled,
    {
      year,
      afterRace: rounds,
      owners: ownerSeats(next),
      ticks,
      ...end.reading,
      retiring: retiringAfter(year, eligibility),
      rookieAges,
      seasonsRaced: Object.fromEntries(
        pool.map((driverId) => [driverId, after.drivers[driverId]?.seasons ?? 0]),
      ),
      nationalities: Object.fromEntries(
        pool.map((driverId) => [driverId, driverOf(driverId).nationality]),
      ),
      teamBases: teamBasesIn([...nextIds, ...folding.map((fold) => fold.teamId)], next),
      engineBases: engineBasesOf(nextTeams),
      partnerships: partnershipsIn(next),
      champion,
      folds: folding,
      carChanges: [...carCuts.carCuts, ...extraCars.extraCars].map(({ teamId, afterRace }) => ({
        teamId,
        afterRace,
        seats: carsOf(teamId),
      })),
      foldTalk: Object.fromEntries(
        folds.rumours.flatMap((rumour) =>
          rumour.kind === "fold" ? [[rumour.teamId, rumour.afterRace]] : [],
        ),
      ),
    },
    rng,
  );
  const free = unsigned(pool, turns.market.contracts, next);
  const market = giveUps(
    settleComebacks(turns.market, settled, year, seekers.looking),
    {
      year,
      afterRace: rounds,
      free: Object.fromEntries(
        free.map((driverId) => [driverId, ratedAge(driverOf(driverId), next, "aged")]),
      ),
    },
    retireRng,
  );
  const { events } = market;
  const entries = seasonEntries(
    { year, afterRace: rounds, teams: seasonTeams, nextTeams: nextIds, events },
    entryRng(inputs.seed),
  );
  // When each new team was first heard of: nobody is linked with it before.
  const heardOf: Record<string, number> = {};
  for (const { teamId, afterRace } of [...entries.entries, ...entries.rumours].flatMap((word) =>
    "teamId" in word ? [word] : [],
  )) {
    heardOf[teamId] = Math.min(heardOf[teamId] ?? afterRace, afterRace);
  }
  const rumours = seasonRumours(
    turns,
    {
      year,
      afterRace: rounds,
      heardOf,
      drivers: inputs.seats.map(({ driverId }) => {
        const driver = driverOf(driverId);
        return { driverId, birthYear: driver.birthYear, age: ratedAge(driver, year, "aged") };
      }),
      comebacks: seekers,
    },
    rumourRng(inputs.seed),
  );
  const favourites = turns.ticks.flatMap((tick) => tick.favourites);
  const owners = ownerSeats(next);
  const stories = longShots(
    {
      year,
      afterRace: rounds,
      seats: inputs.seats,
      owners,
      prestige: Object.fromEntries(
        [...new Set([...teamIds, ...nextIds])].map((teamId) => [
          teamId,
          scaledStanding(
            teamStanding(before, teamId, teamIds.includes(teamId) ? year : next),
            prestige,
          ),
        ]),
      ),
      open: favourites,
      events,
      heardOf,
      rumours,
    },
    longShotRng(inputs.seed),
  );
  const sackings = sackTalk(
    { year, ticks, seats: inputs.seats, contracts: signed.contracts, events, owners },
    sackTalkRng(inputs.seed),
  );
  return {
    market: withNextCareers(
      {
        ...market,
        rumours: [
          ...rumours,
          ...stories,
          ...sackings,
          ...folds.rumours,
          ...carCuts.rumours,
          ...extraCars.rumours,
          ...entries.rumours,
        ].sort((a, b) => a.afterRace - b.afterRace),
        folds: folds.folds,
        entries: entries.entries,
        carCuts: carCuts.carCuts,
        extraCars: extraCars.extraCars,
        favourites,
      },
      inputs.seed,
      next,
      inputs.careers,
      inputs.drivers,
    ),
    turns,
    disappointment: end.disappointment,
    comebackSeekers: seekers.looking,
  };
}

/** A 1-100 figure as the season opened, and now. */
export interface StandingSince {
  readonly opened: number;
  readonly now: number;
}

/** Everyone's reputation and every team's prestige on this season's grid, by id. */
export interface GridReputations {
  readonly drivers: Readonly<Record<string, StandingSince>>;
  readonly teams: Readonly<Record<string, StandingSince>>;
}

/** Reads any driver's or team's 1-100 figure after `racesRun` races, a newcomer's by his skill in `inYear`. */
function standingsAfter(inputs: YearMarketInputs, racesRun: number) {
  const { year, season, before } = inputs;
  const rounds = season.races.length;
  const rated = withCareers(inputs.drivers, inputs.marketFrom?.careers ?? NO_CAREERS);
  const skill = marketSkill(inputs.mode, rated);
  const sofar =
    racesRun >= rounds
      ? inputs.after
      : reputationSoFar(
          year,
          { ...season, races: season.races.slice(0, racesRun) },
          rounds,
          inputs.points,
          before,
          inputs.mode,
          rated,
        );
  const { prestige, reputation } = MARKET_CONSTANTS;
  const driverIn = (standings: Reputations, driverId: string, inYear: number) =>
    scaled(standings.drivers[driverId], () => skill.driver(driverId, inYear), reputation);
  const teamIn = (standings: Reputations, teamId: string, inYear: number) =>
    scaledStanding(
      standings.teams[teamId] ??
        newTeam(standings.teams, () => skill.team(teamId, inYear), prestige),
      prestige,
    );
  return {
    driver: (id: string, inYear: number): StandingSince => ({
      opened: driverIn(before, id, inYear),
      now: driverIn(sofar, id, inYear),
    }),
    team: (id: string, inYear: number): StandingSince => ({
      opened: teamIn(before, id, inYear),
      now: teamIn(sofar, id, inYear),
    }),
  };
}

/** The season's grid as reputed after `racesRun` of its races; a page reads it through the gate (`reveal.ts`). */
export function gridReputationsOf(inputs: YearMarketInputs, racesRun: number): GridReputations {
  const { year, seats } = inputs;
  const standings = standingsAfter(inputs, racesRun);
  return {
    drivers: Object.fromEntries(
      seats.map(({ driverId }) => [driverId, standings.driver(driverId, year)]),
    ),
    teams: Object.fromEntries(seats.map(({ teamId }) => [teamId, standings.team(teamId, year)])),
  };
}

/** A driver looking for a drive next season. */
export interface AvailableDriver {
  readonly driverId: string;
  /** His reputation so far, 1-100, and his age this season. */
  readonly reputation: number;
  readonly age: number;
  /** The team he still races for, his seat there gone; null for one without a drive now. */
  readonly racingFor: string | null;
}

/** Next season's grid with what the page and the report show beside it. */
export interface NextGridView extends NextGrid {
  /** Reputation of everyone named and prestige of every team, 1-100: as the season opened, and now. */
  readonly reputations: Readonly<Record<string, StandingSince>>;
  readonly prestiges: Readonly<Record<string, StandingSince>>;
  /** Each team's engine next season, and this season's when it changes. */
  readonly engines: Readonly<
    Record<string, { readonly next: string; readonly was: string | null }>
  >;
  /** The last season of the contract each driver racing now opened the season with. */
  readonly contractEnds: Readonly<Record<string, number>>;
  /** Everyone named who has never started a race, real or in the run, this season's included. */
  readonly rookies: readonly string[];
  /** The drivers without a drive, best reputed first: those who have raced, and the junior series. */
  readonly available: {
    readonly raced: readonly AvailableDriver[];
    readonly juniors: readonly AvailableDriver[];
  };
}

/**
 * Next season's grid as it stands after `racesRun` of the year's races
 * (`nextGridAfter`), best team first, or null outside an advanced era. `inputs` are the
 * world's own (`marketInputsOf`), gathered by the store's `nextGridAt`; a page reads it
 * through the gate (`newsAfter`).
 *
 * The drivers without a drive are those who can be signed for next season,
 * or whose retirement nobody knows of yet, and who neither race now nor hold
 * a contract, plus those still racing whose seat has gone.
 */
export function nextGridOf(
  inputs: YearMarketInputs,
  { market, field }: Pick<World, "market" | "field">,
  racesRun: number,
): NextGridView | null {
  const { year, season, before, nextTeams, seats } = inputs;
  if (market === null) {
    return null;
  }
  const next = year + 1;
  const rounds = season.races.length;
  const contracts = contractsAtOpening(year, inputs.marketFrom?.contracts ?? [], market.events);
  const grid = nextGridAfter({
    year,
    rounds,
    racesRun,
    seats,
    cars: inputs.cars,
    contracts,
    market,
    nextTeams,
  });
  const standings = standingsAfter(inputs, racesRun);

  // Who is on the market, as the season opened and the events so far changed it.
  const racing = new Map(seats.map(({ driverId, teamId }) => [driverId, teamId]));
  const seated = new Set(
    grid.teams.flatMap((team) => [
      ...team.seats.flatMap((seat) => (seat.state === "open" ? [] : [seat.driverId])),
      ...team.names.flatMap((name) => (name.kind === "own" ? [name.driverId] : [])),
    ]),
  );
  const known = market.events.filter((event) => event.year === year && event.afterRace <= racesRun);
  const stopped = new Set(known.filter((e) => e.kind === "retired").map((e) => e.driverId));
  const yetToStop = market.events
    .filter((e) => e.year === year && e.kind === "retired" && e.afterRace > racesRun)
    .map((e) => e.driverId);
  const signable = canRace(next, {
    pool: inputs.pool,
    retirement: inputs.retirement,
    // A comeback is only talk until he signs, so whoever opened the year retired stays off the list.
    market: { ...market, retired: inputs.marketFrom?.retired ?? {} },
  });
  const available = [...new Set([...signable, ...yetToStop])]
    .filter((driverId) => !seated.has(driverId) && !stopped.has(driverId))
    .map((driverId) => ({
      driverId,
      reputation: standings.driver(driverId, next).now,
      age: ratedAge(driverOf(driverId), year, "aged"),
      racingFor: racing.get(driverId) ?? null,
    }))
    .sort((a, b) => b.reputation - a.reputation || (a.driverId < b.driverId ? -1 : 1));
  const hasRaced = (driverId: string) =>
    racing.has(driverId) || (before.drivers[driverId]?.seasons ?? 0) > 0;

  const named = new Set([
    ...seated,
    ...grid.teams.flatMap((team) => team.names.map((name) => name.driverId)),
    ...available.map((driver) => driver.driverId),
  ]);
  const enginesNow = new Map(field.map(({ teamId, engineId }) => [teamId, engineId]));
  const shown = [
    ...grid.teams.map((team) => team.teamId),
    ...grid.joining.map((team) => team.teamId),
    ...grid.leaving,
  ];
  const prestiges = Object.fromEntries(
    shown.map((teamId) => {
      const isNew = !seats.some((seat) => seat.teamId === teamId);
      return [teamId, standings.team(teamId, isNew ? next : year)];
    }),
  );
  const standing = (teamId: string) => prestiges[teamId]?.now ?? 0;
  return {
    ...grid,
    teams: [...grid.teams].sort(
      (a, b) => standing(b.teamId) - standing(a.teamId) || (a.teamId < b.teamId ? -1 : 1),
    ),
    reputations: Object.fromEntries(
      [...named].map((driverId) => [
        driverId,
        standings.driver(driverId, racing.has(driverId) ? year : next),
      ]),
    ),
    prestiges,
    // A team that folds keeps this season's until it says so: a gap would give it away.
    engines: Object.fromEntries(
      shown.flatMap((teamId) => {
        const now = enginesNow.get(teamId) ?? null;
        const engineId = nextTeams.find((team) => team.teamId === teamId)?.engineId ?? now;
        return engineId === null
          ? []
          : [[teamId, { next: engineId, was: now === engineId ? null : now }]];
      }),
    ),
    contractEnds: Object.fromEntries(
      contracts
        .filter(({ driverId, teamId }) => racing.get(driverId) === teamId)
        .map(({ driverId, lastSeason }) => [driverId, lastSeason]),
    ),
    rookies: [...named].filter((driverId) => !hasRaced(driverId)),
    available: {
      raced: available.filter(({ driverId }) => hasRaced(driverId)),
      juniors: available.filter(({ driverId }) => !hasRaced(driverId)),
    },
  };
}
