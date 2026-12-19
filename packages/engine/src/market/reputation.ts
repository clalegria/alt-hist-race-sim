/**
 * Reputation (a driver's) and prestige (a team's): what the market judges
 * by, since teams never see true ratings (`docs/design/era-advanced.md` §4).
 *
 * One rule, applied once a season, for the real seasons before a run and,
 * later, the run's own: last year's standing fades, then the season adds to
 * it. A standing has three parts, kept apart so each fades at its own speed
 * and the report can show why someone ranks where they do:
 *
 * - **results**, a running average of what each season was worth (wins,
 *   poles, share of the points), starting from a head start set by skill;
 *   a part-season moves it by its share of the races, so a few starts leave
 *   a newcomer near their head start;
 * - **titles**, added up and fading slowly, so a former champion stays a
 *   scalp long after they slow;
 * - **duels** (drivers only): points against each team-mate, scored the way
 *   chess ratings are, so beating a team-mate with a bigger reputation gains
 *   more and losing to a smaller one costs more.
 *
 * The head start is the one place skill is read: a driver arrives with a
 * reputation from wherever they raced before, so a newcomer starts near
 * `unknown`, higher for a better driver, lower for a worse one, and results
 * take over from there.
 *
 * Plain data in and out, so a world holding standings still serialises. The
 * caller passes each season's figures and how to read a newcomer's skill.
 */

import {
  type DuelConstants,
  MARKET_CONSTANTS,
  type MarketConstants,
  type StandingConstants,
} from "./constants.js";

/** One competitor's figures for one season: a real careers file's, or a run's. */
export interface SeasonFigures {
  readonly titles: number;
  readonly wins: number;
  readonly poles: number;
  readonly starts: number;
  readonly points: number;
}

/** Two team-mates and their points in the races they shared, in `drivers`' order. */
export interface TeammateFigures {
  readonly teamId: string;
  readonly drivers: readonly [string, string];
  readonly races: number;
  readonly points: readonly [number, number];
}

/** One season's figures: everyone who took part. */
export interface ReputationSeason {
  readonly year: number;
  readonly drivers: Readonly<Record<string, SeasonFigures>>;
  /** A team's starts count once per car. */
  readonly teams: Readonly<Record<string, SeasonFigures>>;
  readonly teammates: readonly TeammateFigures[];
}

/** One competitor's standing, by part; `standingOf` adds them up. */
export interface Standing {
  readonly results: number;
  readonly titles: number;
  /** Always 0 for a team. */
  readonly duels: number;
}

/** Everyone's standing after a season, by id. */
export interface Reputations {
  readonly drivers: Readonly<Record<string, Standing>>;
  readonly teams: Readonly<Record<string, Standing>>;
}

/** How good a newcomer is in the year they arrive: a driver's or a car's overall. */
export interface SkillOf {
  readonly driver: (driverId: string, year: number) => number;
  readonly team: (teamId: string, year: number) => number;
}

export const NO_REPUTATIONS: Reputations = { drivers: {}, teams: {} };

/** A standing as one number: what the market ranks by. */
export function standingOf(standing: Standing): number {
  return standing.results + standing.titles + standing.duels;
}

/** A newcomer's standing: the head start their skill gives them, nothing earned yet. */
export function newcomer(skill: number, constants: StandingConstants): Standing {
  return {
    results: constants.unknown + constants.skillWeight * (skill - constants.skillMidpoint),
    titles: 0,
    duels: 0,
  };
}

/**
 * The season's length in races: the most starts anyone made. Careers files
 * carry no calendar, and a full-time driver started every round.
 */
function racesIn(season: ReputationSeason): number {
  let races = 0;
  for (const figures of Object.values(season.drivers)) {
    races = Math.max(races, figures.starts);
  }
  return races;
}

function totalPoints(figures: Readonly<Record<string, SeasonFigures>>): number {
  let total = 0;
  for (const tally of Object.values(figures)) {
    total += tally.points;
  }
  return total;
}

/**
 * A standing moved by one season: titles fade then add, results move towards
 * what the season was worth by the share of it raced. `share` is how much of
 * the season the competitor took part in, 0-1; `perRace` divides wins and
 * poles into rates.
 */
function afterSeason(
  standing: Standing,
  figures: SeasonFigures | undefined,
  share: number,
  perRace: number,
  pointsShare: number,
  constants: StandingConstants,
): Standing {
  const titles =
    standing.titles * constants.titleKeep + (figures?.titles ?? 0) * constants.titleWeight;
  if (figures === undefined || share <= 0 || perRace <= 0) {
    return { ...standing, titles };
  }
  // Rates over what was raced, so a part-season is judged on its own terms
  // and weighted by `share` below.
  const worth =
    constants.seasonFloor +
    constants.winWeight * (figures.wins / perRace) +
    constants.poleWeight * (figures.poles / perRace) +
    constants.pointsWeight * (pointsShare / share);
  const pull = constants.resultsPull * share;
  return { ...standing, titles, results: standing.results + pull * (worth - standing.results) };
}

/**
 * The duels part's change for each driver in a season: every pairing with
 * points to compare moves its two drivers by equal and opposite amounts.
 * Expected shares come from the standings before the season's results.
 */
function duelChanges(
  season: ReputationSeason,
  before: Readonly<Record<string, Standing>>,
  races: number,
  constants: DuelConstants,
): Map<string, number> {
  const changes = new Map<string, number>();
  for (const pairing of season.teammates) {
    const [a, b] = pairing.drivers;
    const [pointsA, pointsB] = pairing.points;
    const standingA = before[a];
    const standingB = before[b];
    // Two scoreless team-mates say nothing about who beat whom.
    if (pointsA + pointsB <= 0 || standingA === undefined || standingB === undefined) {
      continue;
    }
    const gap = standingOf(standingA) - standingOf(standingB);
    const expected = 1 / (1 + 10 ** (-gap / constants.scale));
    const actual = pointsA / (pointsA + pointsB);
    const change = constants.weight * Math.min(1, pairing.races / races) * (actual - expected);
    changes.set(a, (changes.get(a) ?? 0) + change);
    changes.set(b, (changes.get(b) ?? 0) - change);
  }
  return changes;
}

/**
 * Everyone's standing after `season`, from the standings before it. A driver
 * or team seen for the first time arrives as a newcomer, with the skill they
 * had that year. Anyone not in the season fades and earns nothing.
 */
export function seasonReputations(
  before: Reputations,
  season: ReputationSeason,
  skill: SkillOf,
  constants: MarketConstants = MARKET_CONSTANTS,
): Reputations {
  const races = racesIn(season);
  const driverPoints = totalPoints(season.drivers);
  const teamPoints = totalPoints(season.teams);

  // Newcomers join first, so a debutant's first duel is judged from their head start.
  const drivers: Record<string, Standing> = { ...before.drivers };
  for (const id of Object.keys(season.drivers)) {
    drivers[id] ??= newcomer(skill.driver(id, season.year), constants.reputation);
  }
  const teams: Record<string, Standing> = { ...before.teams };
  for (const id of Object.keys(season.teams)) {
    teams[id] ??= newcomer(skill.team(id, season.year), constants.prestige);
  }

  const duels = duelChanges(season, drivers, races, constants.duels);
  for (const [id, standing] of Object.entries(drivers)) {
    const figures = season.drivers[id];
    const share = races > 0 ? (figures?.starts ?? 0) / races : 0;
    const pointsShare = driverPoints > 0 ? (figures?.points ?? 0) / driverPoints : 0;
    const moved = afterSeason(
      standing,
      figures,
      share,
      figures?.starts ?? 0,
      pointsShare,
      constants.reputation,
    );
    drivers[id] = {
      ...moved,
      duels: standing.duels * constants.duels.keep + (duels.get(id) ?? 0),
    };
  }
  for (const [id, standing] of Object.entries(teams)) {
    const figures = season.teams[id];
    // Per car: a full season is a start in every race for at least one car.
    const share = races > 0 ? Math.min(1, (figures?.starts ?? 0) / races) : 0;
    const pointsShare = teamPoints > 0 ? (figures?.points ?? 0) / teamPoints : 0;
    teams[id] = afterSeason(standing, figures, share, races, pointsShare, constants.prestige);
  }
  return { drivers, teams };
}

/**
 * The standings a run starting in `startYear` opens with: every season
 * before it, in year order, from nothing.
 */
export function reputationsBefore(
  startYear: number,
  seasons: readonly ReputationSeason[],
  skill: SkillOf,
  constants: MarketConstants = MARKET_CONSTANTS,
): Reputations {
  return [...seasons]
    .filter((season) => season.year < startYear)
    .sort((a, b) => a.year - b.year)
    .reduce(
      (before, season) => seasonReputations(before, season, skill, constants),
      NO_REPUTATIONS,
    );
}
