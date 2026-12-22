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
 * - **titles**, added up and fading slowly, so a former champion keeps their
 *   standing long after they slow; each title adds less than the one before;
 * - **duels** (drivers only): each team-mate beaten, as a chained
 *   comparison: a season moves the two towards standing apart by what their
 *   margin says, so beating a team-mate who beat theirs counts for more. A
 *   real season's margin is the points'; a run's adds who finished and
 *   qualified ahead (`pairingShare`). A loser is excused the part of it that
 *   the winner's better standing overall already explains (`excuse`). It
 *   fades too, but a losing one waits for a driver out of the season, whose
 *   reputation then never rises.
 *
 * A rookie, in their first or second season, who holds their own against
 * their team-mate gains more from a good season and loses less from a bad
 * one: their results and duels move further up, or less far down.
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
  type HeadToHeadConstants,
  type InSeasonConstants,
  MARKET_CONSTANTS,
  type MarketConstants,
  type RookieConstants,
  type ScaleConstants,
  type StandingConstants,
} from "./constants.js";

/** One competitor's figures for one season: a real careers file's, or a run's. */
export interface SeasonFigures {
  /** Whole titles, or for a season still running the share of one its leader carries. */
  readonly titles: number;
  readonly wins: number;
  readonly poles: number;
  readonly starts: number;
  readonly points: number;
}

/**
 * Duels each of two team-mates won, in `drivers`' order: finishing ahead
 * in the races both started (a driver-error retirement loses, a mechanical
 * one is left out) and qualifying ahead at every weekend both entered, a
 * non-qualifier losing. A run's seasons have them; the real ones do not.
 */
export interface HeadToHead {
  readonly races: readonly [number, number];
  readonly qualifying: readonly [number, number];
}

/** Two team-mates and their points in the races they shared, in `drivers`' order. */
export interface TeammateFigures {
  readonly teamId: string;
  readonly drivers: readonly [string, string];
  readonly races: number;
  readonly points: readonly [number, number];
  readonly headToHead?: HeadToHead;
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
  /**
   * Titles won so far, which sets what the next one adds. Not a part:
   * `standingOf` leaves it out.
   */
  readonly titlesWon: number;
  /** Seasons with at least one start so far, which says who is a rookie. Not a part either. */
  readonly seasons: number;
  /** Seasons in a row a team has been away up to now; left out while it races, and for a driver. */
  readonly away?: number;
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

/** A standing's raw total: its parts added up, what the market ranks by. */
export function standingOf(standing: Standing): number {
  return standing.results + standing.titles + standing.duels;
}

/**
 * A raw total on the 1-100 scale: straight between the knees, and past
 * either one an exponential approach to 100 or 1, which meets the straight
 * part at the same slope. Rises with the total, so it ranks the same.
 */
export function onScale(total: number, scale: ScaleConstants): number {
  const straight = scale.offset + scale.slope * total;
  if (straight > scale.topKnee) {
    const room = 100 - scale.topKnee;
    return scale.topKnee + room * (1 - Math.exp(-(straight - scale.topKnee) / room));
  }
  if (straight < scale.bottomKnee) {
    const room = scale.bottomKnee - 1;
    return 1 + room * Math.exp((straight - scale.bottomKnee) / room);
  }
  return straight;
}

/** A reputation or prestige as the market and the report read it, 1-100. */
export function scaledStanding(standing: Standing, constants: StandingConstants): number {
  return onScale(standingOf(standing), constants.scale);
}

/** A newcomer's standing: the head start their skill gives them, nothing earned yet. */
export function newcomer(skill: number, constants: StandingConstants): Standing {
  return {
    results: constants.unknown + constants.skillWeight * (skill - constants.skillMidpoint),
    titles: 0,
    duels: 0,
    titlesWon: 0,
    seasons: 0,
  };
}

/**
 * A new team's standing: what a season without a result is worth, so it joins
 * level with the weakest backmarkers however good its car. Only the first grid
 * of all, with no team standing before it, starts from its cars' skill, as
 * nothing else tells those teams apart.
 */
export function newTeam(
  before: Reputations["teams"],
  skill: () => number,
  constants: StandingConstants,
): Standing {
  return Object.keys(before).length === 0
    ? newcomer(skill(), constants)
    : { results: constants.seasonFloor, titles: 0, duels: 0, titlesWon: 0, seasons: 0 };
}

/**
 * A team's standing after one more season away: an equal step from what it
 * left with towards a new team's, there after `forgottenAfter` seasons.
 */
function afterAway(standing: Standing, confidence: number, constants: MarketConstants): Standing {
  const away = (standing.away ?? 0) + 1;
  const step = confidence / Math.max(1, constants.teamStanding.forgottenAfter - away + 1);
  return {
    ...standing,
    results: standing.results + step * (constants.prestige.seasonFloor - standing.results),
    titles: standing.titles * (1 - step),
    away,
  };
}

/**
 * What winning `won` titles adds to a standing that has `before` already:
 * the first adds `titleWeight`, each one after it `titleStep` of the last.
 */
function titlesWorth(before: number, won: number, constants: StandingConstants): number {
  let worth = 0;
  let n = before;
  for (; n + 1 <= before + won; n++) {
    worth += constants.titleWeight * constants.titleStep ** n;
  }
  // A provisional share of the next title, for a season still running.
  return worth + (before + won - n) * constants.titleWeight * constants.titleStep ** n;
}

/**
 * How much of a season's change counts once `racesRun` of its `rounds` are
 * run, 0-1: an S-curve, small early and nearly full late, exactly 1 at the end.
 */
export function seasonConfidence(
  racesRun: number,
  rounds: number,
  constants: InSeasonConstants = MARKET_CONSTANTS.inSeason,
): number {
  if (rounds <= 0 || racesRun >= rounds) {
    return 1;
  }
  const p = Math.max(0, racesRun) / rounds;
  const k = constants.steepness;
  return p ** k / (p ** k + (1 - p) ** k);
}

/**
 * How much of a season's change counts towards a team's results part once
 * `racesRun` of its `rounds` are run: a driver's confidence on a clock
 * `teamClock` times as fast, so this season shows sooner in prestige.
 */
export function teamConfidence(
  racesRun: number,
  rounds: number,
  constants: InSeasonConstants = MARKET_CONSTANTS.inSeason,
): number {
  return seasonConfidence(Math.min(rounds, racesRun * constants.teamClock), rounds, constants);
}

/**
 * The share of a title a championship leader carries mid-season: the
 * unsealed part by the confidence, and the sealed part once nobody can catch
 * them. A whole title once the season has run.
 */
export function provisionalTitle(
  confidence: number,
  sealed: boolean,
  constants: InSeasonConstants = MARKET_CONSTANTS.inSeason,
): number {
  const share = constants.sealedTitleShare;
  return (1 - share) * confidence + (sealed ? share : 0);
}

/** A share of a whole, or null when the two counts are both 0. */
function shareOf(mine: number, theirs: number): number | null {
  return mine + theirs > 0 ? mine / (mine + theirs) : null;
}

/** A weighted average of the parts that exist, or null when none does. */
function blend(parts: readonly (readonly [number | null, number])[]): number | null {
  let total = 0;
  let weights = 0;
  for (const [value, weight] of parts) {
    if (value !== null && weight > 0) {
      total += value * weight;
      weights += weight;
    }
  }
  return weights > 0 ? total / weights : null;
}

/**
 * How many race weekends two team-mates spent together: every one both
 * entered when the pairing has head-to-heads (each settled a qualifying
 * duel), else the races both started.
 */
export function weekendsTogether(pairing: TeammateFigures): number {
  const duels = pairing.headToHead;
  return duels === undefined ? pairing.races : duels.qualifying[0] + duels.qualifying[1];
}

/**
 * How much a pairing's duel counts, 0-1. A real season's says only points,
 * so it counts by their share of the season's (full at `fullStake`), and
 * 1-0 at the back says almost nothing. A run's head-to-heads say who beat
 * whom however few points they took, so theirs counts in full.
 */
function stakeOf(pairing: TeammateFigures, seasonPoints: number, fullStake: number): number {
  if (pairing.headToHead !== undefined) {
    return 1;
  }
  const shared = pairing.points[0] + pairing.points[1];
  return seasonPoints > 0 ? Math.min(1, shared / seasonPoints / fullStake) : 0;
}

/**
 * The first driver's share of a pairing, 0-1, or null when nothing says
 * who beat whom: the head-to-head (finishing, then qualifying, by their
 * weights) blended with the points share. A real season's pairing has
 * points only, and its share is theirs.
 */
export function pairingShare(
  pairing: TeammateFigures,
  constants: HeadToHeadConstants = MARKET_CONSTANTS.headToHead,
): number | null {
  const points = shareOf(...pairing.points);
  const duels = pairing.headToHead;
  if (duels === undefined) {
    return points;
  }
  const headToHead = blend([
    [shareOf(...duels.races), constants.race],
    [shareOf(...duels.qualifying), constants.qualifying],
  ]);
  return blend([
    [headToHead, 1 - constants.points],
    [points, constants.points],
  ]);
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
 * What a season earned above the floor, with diminishing returns: close to
 * `earned` for a small season, growing ever more slowly past `softening`, so
 * a dominant season is worth more than a good one but not by as much. A
 * softening of 0 leaves it as earned.
 */
function softened(earned: number, softening: number): number {
  return softening > 0 ? softening * Math.log1p(earned / softening) : earned;
}

/**
 * What a season was worth on its own, the results part's target: wins,
 * poles and points as rates over what was raced, so a part-season is judged
 * on its own terms.
 */
function seasonWorth(
  figures: SeasonFigures,
  share: number,
  perRace: number,
  pointsShare: number,
  constants: StandingConstants,
): number {
  const earned =
    constants.winWeight * (figures.wins / perRace) +
    constants.poleWeight * (figures.poles / perRace) +
    constants.pointsWeight * (pointsShare / share);
  return constants.seasonFloor + softened(earned, constants.resultsSoftening);
}

/**
 * A part's year-on-year keep, for a season `confidence` of the way counted:
 * the whole fade at 1, none at 0.
 */
function faded(keep: number, confidence: number): number {
  return confidence >= 1 ? keep : 1 - confidence * (1 - keep);
}

/**
 * The duels part a season on, before its own duels: it fades by `keep`,
 * except that a driver out of the season (`raced` false) keeps a losing one
 * whole, for `recovered` to lift.
 */
function duelsKept(duels: number, raced: boolean, keep: number, confidence: number): number {
  return !raced && duels < 0 ? duels : duels * faded(keep, confidence);
}

/**
 * A driver's standing after a season away, a bad name forgiven bit by bit:
 * below what a newcomer of his `skill` now would start at, he makes up
 * `recovery` of the gap, first off the duels he lost, then on his results.
 * Never past that start, and one already at it or above gains nothing.
 */
function recovered(
  standing: Standing,
  skill: () => number,
  confidence: number,
  constants: MarketConstants,
): Standing {
  const gap = standingOf(newcomer(skill(), constants.reputation)) - standingOf(standing);
  if (gap <= 0) {
    return standing;
  }
  const back = gap * constants.idle.recovery * confidence;
  const duels = Math.min(back, Math.max(0, -standing.duels));
  return {
    ...standing,
    duels: standing.duels + duels,
    results: standing.results + back - duels,
  };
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
  confidence: number,
  constants: StandingConstants,
  resultsConfidence = confidence,
): Standing {
  const won = figures?.titles ?? 0;
  const titles =
    standing.titles * faded(constants.titleKeep, confidence) +
    titlesWorth(standing.titlesWon, won, constants);
  const titlesWon = standing.titlesWon + won;
  if (figures === undefined || share <= 0 || perRace <= 0) {
    return { ...standing, titles, titlesWon };
  }
  const seasons = standing.seasons + (figures.starts > 0 ? 1 : 0);
  const worth = seasonWorth(figures, share, perRace, pointsShare, constants);
  const pull = constants.resultsPull * share * resultsConfidence;
  return {
    ...standing,
    titles,
    titlesWon,
    seasons,
    results: standing.results + pull * (worth - standing.results),
  };
}

/**
 * Each driver's place in the order, 1 for the highest reputation, among
 * `ids`: the season's drivers, ranked on the standings before it.
 */
function ranksAmong(
  ids: readonly string[],
  standings: Readonly<Record<string, Standing>>,
): Map<string, number> {
  const total = (id: string) => {
    const standing = standings[id];
    return standing === undefined ? 0 : standingOf(standing);
  };
  const order = [...ids].sort((x, y) => total(y) - total(x) || (x < y ? -1 : x > y ? 1 : 0));
  return new Map(order.map((id, index) => [id, index + 1]));
}

/** How much a team-mate's place in the order is worth: 1 for the top, `tierDecay` less a place. */
function tierOf(rank: number | undefined, constants: DuelConstants): number {
  return rank === undefined ? 0 : constants.tierDecay ** (rank - 1);
}

/**
 * How much of the tier bonus a share of the pair's points earns: none at or
 * below `tierFloorShare`, rising ever faster (`tierSteepness`) to all of it
 * for matching the team-mate, then more in a straight line for beating them,
 * so a whitewash earns 1 / (1 - 2 × tierFloorShare) times as much.
 */
function credit(share: number, constants: DuelConstants): number {
  const towards = Math.max(
    0,
    (share - constants.tierFloorShare) / (0.5 - constants.tierFloorShare),
  );
  return towards < 1 ? towards ** constants.tierSteepness : towards;
}

/**
 * A margin (-1 to 1) with its far end counted for less: `marginSoftening`
 * of it comes off at a whitewash, nothing at a dead heat, so a few points to
 * none, the usual whitewash, says less than its margin alone.
 */
function softenedMargin(margin: number, constants: DuelConstants): number {
  return margin * (1 - constants.marginSoftening * Math.abs(margin));
}

/**
 * The duels part's change for each driver in a season: a chained comparison.
 * A pairing says the winner stands `spread` × margin above the loser (the
 * margin is the points gap over the points the two took between them), so
 * each moves towards the other's part plus or minus that, by `pull` scaled
 * by the share of the season they spent together and by its stake (their
 * points as a share of the season's, full at `fullStake`). The two move by
 * equal and opposite amounts, so a good result counts the same at any team,
 * but for the loser, whose loss shrinks by `excuse` of how much higher the
 * winner stands overall, the season's results and titles counted
 * (`seasoned`), down to nothing: losing to a much better driver is no news.
 *
 * On top, a tier bonus: matching or beating a team-mate high in the order of
 * reputations before the season earns `tierBonus`, scaled by their place
 * (`tierOf`), by how well the driver did (`credit`), and like the duel by
 * time together and stake.
 */
function duelChanges(
  season: ReputationSeason,
  before: Readonly<Record<string, Standing>>,
  seasoned: Readonly<Record<string, Standing>>,
  ranks: ReadonlyMap<string, number>,
  races: number,
  seasonPoints: number,
  constants: DuelConstants,
  headToHead: HeadToHeadConstants,
): Map<string, number> {
  const changes = new Map<string, number>();
  // How much higher `by` stands than `id`, the season's results and titles counted.
  const outclassed = (id: string, by: string) => {
    const better = seasoned[by];
    const worse = seasoned[id];
    return better === undefined || worse === undefined
      ? 0
      : Math.max(0, standingOf(better) - standingOf(worse));
  };
  const excused = (shortfall: number, id: string, by: string) =>
    shortfall >= 0 ? shortfall : Math.min(0, shortfall + constants.excuse * outclassed(id, by));
  const add = (id: string, change: number) => changes.set(id, (changes.get(id) ?? 0) + change);
  for (const pairing of season.teammates) {
    const [a, b] = pairing.drivers;
    const pairShare = pairingShare(pairing, headToHead);
    const stake = stakeOf(pairing, seasonPoints, constants.fullStake);
    if (pairShare === null || stake <= 0 || races <= 0) {
      continue;
    }
    const standingA = before[a];
    const standingB = before[b];
    if (standingA === undefined || standingB === undefined) {
      continue;
    }
    const margin = softenedMargin(2 * pairShare - 1, constants);
    const together = Math.min(1, weekendsTogether(pairing) / races);
    const weight = constants.pull * together * stake;
    // How far A sits, after the year's fade, from where the duel says A
    // stands relative to B.
    const shortfall =
      (standingB.duels - standingA.duels) * constants.keep + constants.spread * margin;
    add(a, (weight * excused(shortfall, a, b)) / 2);
    add(b, (weight * excused(-shortfall, b, a)) / 2);

    // Matching or beating a team-mate near the top of the order is news the
    // chain alone, which only reads team-mate parts, misses.
    // The same softened margin as a share, so a whitewash pays no more here either.
    const share = 0.5 + margin / 2;
    add(
      a,
      constants.tierBonus *
        together *
        stake *
        tierOf(ranks.get(b), constants) *
        credit(share, constants),
    );
    add(
      b,
      constants.tierBonus *
        together *
        stake *
        tierOf(ranks.get(a), constants) *
        credit(1 - share, constants),
    );
  }
  return changes;
}

/**
 * How much of the rookie lift each driver earns this season, 0-1: drivers in
 * their first season (full) or second (`secondSeason` of it), by their share
 * of their duels (`pairingShare`) over every pairing they had (none at or
 * below `floorShare`, all of it for matching), and by the stake, as for a
 * duel (`stakeOf`). A real season's pairings are weighed by their points, a
 * run's by their weekends together. A rookie whose duels say nothing (a
 * real season's scoreless team-mate) earns none.
 */
function rookieLifts(
  season: ReputationSeason,
  before: Readonly<Record<string, Standing>>,
  seasonPoints: number,
  fullStake: number,
  constants: RookieConstants,
  headToHead: HeadToHeadConstants,
): Map<string, number> {
  // Each driver's pairings: their weights, their shares weighted by them,
  // the points shared, and whether any has head-to-heads.
  interface Tally {
    weight: number;
    share: number;
    points: number;
    headToHead: boolean;
  }
  const tallies = new Map<string, Tally>();
  const tally = (id: string, pairing: TeammateFigures, weight: number, share: number) => {
    const sum = tallies.get(id) ?? { weight: 0, share: 0, points: 0, headToHead: false };
    tallies.set(id, {
      weight: sum.weight + weight,
      share: sum.share + weight * share,
      points: sum.points + pairing.points[0] + pairing.points[1],
      headToHead: sum.headToHead || pairing.headToHead !== undefined,
    });
  };
  for (const pairing of season.teammates) {
    const [a, b] = pairing.drivers;
    const share = pairingShare(pairing, headToHead);
    if (share === null) {
      continue;
    }
    const weight =
      pairing.headToHead === undefined
        ? pairing.points[0] + pairing.points[1]
        : weekendsTogether(pairing);
    tally(a, pairing, weight, share);
    tally(b, pairing, weight, 1 - share);
  }
  const lifts = new Map<string, number>();
  for (const [id, sum] of tallies) {
    const seasons = before[id]?.seasons ?? 0;
    if (seasons > 1 || sum.weight <= 0) {
      continue;
    }
    const phase = seasons === 0 ? 1 : constants.secondSeason;
    const credit = Math.min(
      1,
      Math.max(0, (sum.share / sum.weight - constants.floorShare) / (0.5 - constants.floorShare)),
    );
    // The stake, as `stakeOf` reads it, over every pairing's points together.
    const stake = sum.headToHead
      ? 1
      : seasonPoints > 0
        ? Math.min(1, sum.points / seasonPoints / fullStake)
        : 0;
    lifts.set(id, phase * credit * stake);
  }
  return lifts;
}

/**
 * A season's change to a part, lifted for a rookie: a gain grows by up to
 * `boost` of itself, a loss shrinks by up to `cushion`, by `lift` (0-1).
 */
function lifted(change: number, lift: number, constants: RookieConstants): number {
  const scale = change > 0 ? constants.boost : -constants.cushion;
  return change * (1 + scale * lift);
}

/**
 * Everyone's standing after `season`, from the standings before it. A driver
 * seen for the first time arrives as a newcomer, with the skill he had that
 * year, a team as a `newTeam`. A driver not in the season fades and earns
 * nothing, and rises only out of a bad name, towards what a newcomer of his
 * skill starts at (`recovered`). A team not in it is forgotten step by step (`afterAway`).
 *
 * A season still running passes its races so far and a `confidence` below 1
 * (`seasonConfidence`): every change the season makes, fades included,
 * counts by it, and its leaders carry a provisional share of a title; a
 * team's results part moves by `teamResults` (`teamConfidence`), the rest of it by
 * `confidence`. This is reputation so far, a preview read on the way, never a
 * checkpoint.
 */
export function seasonReputations(
  before: Reputations,
  season: ReputationSeason,
  skill: SkillOf,
  constants: MarketConstants = MARKET_CONSTANTS,
  confidence = 1,
  teamResults = confidence,
): Reputations {
  const races = racesIn(season);
  const driverPoints = totalPoints(season.drivers);
  const teamPoints = totalPoints(season.teams);

  // Newcomers join first, so a debutant has a team-mate part, at 0, to duel from.
  const drivers: Record<string, Standing> = { ...before.drivers };
  for (const id of Object.keys(season.drivers)) {
    drivers[id] ??= newcomer(skill.driver(id, season.year), constants.reputation);
  }
  const teams: Record<string, Standing> = { ...before.teams };
  for (const id of Object.keys(season.teams)) {
    teams[id] ??= newTeam(before.teams, () => skill.team(id, season.year), constants.prestige);
  }

  const lifts = rookieLifts(
    season,
    drivers,
    driverPoints,
    constants.duels.fullStake,
    constants.rookies,
    constants.headToHead,
  );
  // Results and titles first: the duels read how much better a team-mate is.
  const seasoned: Record<string, Standing> = {};
  for (const [id, standing] of Object.entries(drivers)) {
    const figures = season.drivers[id];
    const moved = afterSeason(
      standing,
      figures,
      races > 0 ? (figures?.starts ?? 0) / races : 0,
      figures?.starts ?? 0,
      driverPoints > 0 ? (figures?.points ?? 0) / driverPoints : 0,
      confidence,
      constants.reputation,
    );
    const change = lifted(moved.results - standing.results, lifts.get(id) ?? 0, constants.rookies);
    seasoned[id] = { ...moved, results: standing.results + change };
  }
  const duels = duelChanges(
    season,
    drivers,
    seasoned,
    ranksAmong(Object.keys(season.drivers), drivers),
    races,
    driverPoints,
    constants.duels,
    constants.headToHead,
  );
  for (const [id, standing] of Object.entries(seasoned)) {
    const raced = season.drivers[id] !== undefined;
    const moved = {
      ...standing,
      duels:
        duelsKept(standing.duels, raced, constants.duels.keep, confidence) +
        confidence * lifted(duels.get(id) ?? 0, lifts.get(id) ?? 0, constants.rookies),
    };
    drivers[id] = raced
      ? moved
      : recovered(moved, () => skill.driver(id, season.year), confidence, constants);
  }
  for (const [id, { away, ...standing }] of Object.entries(teams)) {
    const figures = season.teams[id];
    if (figures === undefined) {
      teams[id] = afterAway(
        away === undefined ? standing : { ...standing, away },
        confidence,
        constants,
      );
      continue;
    }
    // Per car: a full season is a start in every race for at least one car.
    const share = races > 0 ? Math.min(1, figures.starts / races) : 0;
    const pointsShare = teamPoints > 0 ? figures.points / teamPoints : 0;
    teams[id] = afterSeason(
      standing,
      figures,
      share,
      races,
      pointsShare,
      confidence,
      constants.prestige,
      teamResults,
    );
  }
  return { drivers, teams };
}

/**
 * What each driver's season reads as on its own, on the 1-100 scale: their
 * standing `after` it with the results part replaced by what the season
 * alone was worth. A driver without a start that season has none.
 */
export function seasonReadings(
  season: ReputationSeason,
  after: Reputations,
  constants: MarketConstants = MARKET_CONSTANTS,
): Record<string, number> {
  const races = racesIn(season);
  const points = totalPoints(season.drivers);
  const readings: Record<string, number> = {};
  for (const [id, figures] of Object.entries(season.drivers)) {
    const standing = after.drivers[id];
    if (standing === undefined || figures.starts <= 0 || races <= 0) {
      continue;
    }
    const pointsShare = points > 0 ? figures.points / points : 0;
    const worth = seasonWorth(
      figures,
      figures.starts / races,
      figures.starts,
      pointsShare,
      constants.reputation,
    );
    readings[id] = onScale(standing.titles + standing.duels + worth, constants.reputation.scale);
  }
  return readings;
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
