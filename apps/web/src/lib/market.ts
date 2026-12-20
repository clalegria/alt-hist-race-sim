/**
 * The driver market as the app feeds it: what the engine's market reads about
 * a year, gathered from the data and the run, and what its state says about
 * a year, derived on read. The market stores contracts and events only
 * (`docs/design/era-advanced.md` §2).
 */

import {
  careerYears,
  carOverall,
  driverOverall,
  driverRatingsFor,
  drivers,
  driversById,
  engineSpecOf,
  FIRST_CONSTRUCTORS_TITLE,
  matchesFilters,
  type RatingMode,
  type SeasonLineup,
  type SeasonSeed,
  type SigningPool,
  seasonSeed,
  signingFilters,
  teams,
} from "@alt-hist/data";
import {
  championshipStandings,
  constructorStandings,
  constructorsTitleClinchedBy,
  coversSeason,
  type Disappointment,
  disappointments,
  driversTitleClinchedBy,
  type EndOfSeason,
  endOfSeason,
  MARKET_CONSTANTS,
  type MarketState,
  type MarketTeam,
  marketRng,
  newcomer,
  type PointsScale,
  pointsForPosition,
  provisionalTitle,
  type RaceEntryResult,
  type ReputationSeason,
  type Reputations,
  reputationsBefore,
  type SeasonFigures,
  type SeasonResult,
  type Seat,
  type SkillOf,
  type Standing,
  type StandingConstants,
  scaledStanding,
  seasonConfidence,
  seasonReadings,
  seasonReputations,
  signGrid,
  standingOf,
  type TeammateFigures,
  unsigned,
} from "@alt-hist/engine";
import type { World } from "../store/season.js";

const byId = driversById();

/**
 * A newcomer's skill, as the market reads it once: a driver's overall on
 * `mode`, an era's ratings; a team's authored car overall, in the year they
 * arrive.
 */
export function marketSkill(mode: RatingMode): SkillOf {
  return {
    driver: (id, inYear) => {
      const driver = byId.get(id);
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
 * (`seasonConfidence`). Once every round has run it is the season's own
 * checkpoint, the standings `createWorld` keeps.
 */
export function reputationSoFar(
  year: number,
  season: SeasonResult,
  rounds: number,
  points: PointsScale,
  before: Reputations,
  mode: RatingMode,
): Reputations {
  return seasonReputations(
    before,
    reputationSeason(year, season, points, rounds),
    marketSkill(mode),
    MARKET_CONSTANTS,
    seasonConfidence(season.races.length, rounds),
  );
}

/**
 * The drivers who can race in `year`, by id, in the order the data lists
 * them: everyone in the run's signing pool (*Drivers who can be signed*, on
 * their real age that year). A driver past the end of their real career, or
 * outside the pool's ages, cannot: under contract, they retire.
 */
export function canRace(year: number, pool: SigningPool): string[] {
  const filters = signingFilters(pool);
  return drivers
    .filter((driver) => matchesFilters(driver, year, filters, "aged"))
    .map((driver) => driver.id);
}

/**
 * The drivers without a drive in a world's year, by id, in the order the
 * data lists them: everyone who can race that year holding no contract in
 * force. Empty outside an advanced era, which has no market.
 */
export function unemployedPool(world: World): string[] {
  if (world.market === null) {
    return [];
  }
  return unsigned(
    canRace(world.year, world.settings.driverPool),
    world.market.contracts,
    world.year,
  );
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
 * Null when any team's contracts do not fill its seats exactly, which the
 * market's forced resolution only leaves when nobody was free to sign: the
 * year then races the grid it was entered with.
 */
export function contractedLineup(
  season: SeasonSeed,
  market: MarketState,
  standings: Reputations,
): SeasonLineup | null {
  const year = season.year;
  const raw = (driverId: string) => {
    const standing = standings.drivers[driverId];
    return standing === undefined ? Number.NEGATIVE_INFINITY : standingOf(standing);
  };
  const lineup: Record<string, readonly string[]> = {};
  for (const entry of season.entries) {
    const signed = market.contracts
      .filter((contract) => contract.teamId === entry.teamId && coversSeason(contract, year))
      .map((contract) => contract.driverId)
      .sort((a, b) => raw(b) - raw(a) || (a < b ? -1 : 1));
    if (signed.length !== entry.drivers.length) {
      return null;
    }
    lineup[entry.teamId] = signed;
  }
  return lineup;
}

/** Owner-drivers held to their own team in `year` (`Team.owners`). */
export function ownerSeats(year: number): Seat[] {
  return teams.flatMap((team) =>
    (team.owners ?? [])
      .filter((owner) => owner.from <= year && year <= owner.to)
      .map((owner) => ({ driverId: owner.driverId, teamId: team.id })),
  );
}

/** What the year's market needs that the world it builds cannot tell it. */
export interface YearMarketInputs {
  readonly seed: number;
  readonly year: number;
  readonly mode: RatingMode;
  readonly pool: SigningPool;
  /** The grid as raced. */
  readonly seats: readonly Seat[];
  readonly season: SeasonResult;
  readonly points: PointsScale;
  /** The market the year before left, null in a run's first year. */
  readonly marketFrom: MarketState | null;
  /** The standings the year opened with, and those after it. */
  readonly before: Reputations;
  readonly after: Reputations;
  /** Next season's teams and their car counts, or null when there is no next season. */
  readonly nextTeams: readonly { readonly teamId: string; readonly seats: number }[] | null;
}

/**
 * The year's market: the grid as raced signed into it (`signGrid`, which in
 * any year after the first finds everyone already signed), then, when the
 * run has a next season, its end of season (`endOfSeason`). One function for
 * the world and the report, so the report's log of the turns is the turns
 * the world took.
 */
export function yearMarket(inputs: YearMarketInputs): {
  readonly market: MarketState;
  readonly end: EndOfSeason | null;
  /** Each driver's disappointment with the season run, null with no end of season. */
  readonly disappointment: Readonly<Record<string, Disappointment>> | null;
} {
  const { year, before, after, nextTeams } = inputs;
  const skill = marketSkill(inputs.mode);
  const { prestige, reputation } = MARKET_CONSTANTS;
  const opening = (driverId: string) =>
    scaled(before.drivers[driverId], () => skill.driver(driverId, year), reputation);
  const rng = marketRng(inputs.seed);
  const signed = signGrid(inputs.marketFrom, inputs.seats, year, opening, rng);
  if (nextTeams === null) {
    return { market: signed, end: null, disappointment: null };
  }
  const next = year + 1;

  const season = reputationSeason(year, inputs.season, inputs.points);
  const raced = Object.keys(season.drivers);
  const disappointment = disappointments({
    season,
    opening: Object.fromEntries(raced.map((driverId) => [driverId, opening(driverId)])),
    readings: seasonReadings(season, after),
    signedAt: Object.fromEntries(
      signed.contracts
        .filter((contract) => coversSeason(contract, year))
        .map((contract) => [contract.driverId, contract.signedAt]),
    ),
    confidence: 1,
  });

  // The prestige order the season opened with, against where it finished.
  const finishedOrder = constructorStandings(inputs.season, inputs.points).map((row) => row.teamId);
  const openedWith = (teamId: string) =>
    standingOf(before.teams[teamId] ?? newcomer(skill.team(teamId, year), prestige));
  const prestigePlace = new Map(
    [...finishedOrder]
      .sort((a, b) => openedWith(b) - openedWith(a) || (a < b ? -1 : 1))
      .map((teamId, index) => [teamId, index + 1]),
  );
  const teamsNext: MarketTeam[] = nextTeams.map(({ teamId, seats }) => {
    const finished = finishedOrder.indexOf(teamId);
    return {
      teamId,
      seats,
      prestige: scaled(after.teams[teamId], () => skill.team(teamId, next), prestige),
      shortfall: finished < 0 ? 0 : finished + 1 - (prestigePlace.get(teamId) ?? finished + 1),
    };
  });
  const driversNext = Object.fromEntries(
    canRace(next, inputs.pool).map((driverId) => [
      driverId,
      scaled(after.drivers[driverId], () => skill.driver(driverId, next), reputation),
    ]),
  );
  const end = endOfSeason(
    signed,
    {
      year,
      afterRace: inputs.season.races.length,
      teams: teamsNext,
      drivers: driversNext,
      owners: ownerSeats(next),
      disappointment: Object.fromEntries(
        Object.entries(disappointment).map(([driverId, { total }]) => [driverId, total]),
      ),
    },
    rng,
  );
  return { market: end.market, end, disappointment };
}
