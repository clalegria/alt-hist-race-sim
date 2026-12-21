/**
 * A season's market: next season's grid forms while this one runs
 * (`docs/design/era-advanced.md` §6). After each race but the last the market
 * ticks: teams take their turns in pecking order, prestige nudged at random,
 * and a signing happens only where both sides clear their reservation value,
 * the least each takes at that point of the season. Early the bars are high
 * and nobody signs; late they fall below what each side expected and the
 * cascade runs. After the last race, teams that fold or shrink release
 * drivers, a team may sack a driver who disappointed it badly, and every seat
 * left is filled by force, so no car starts a season empty.
 *
 * Pure: plain figures in, the year's market and a log of the turns out. It
 * reads no rating: teams judge only what they can see.
 */

import { sameCountry } from "../race/home.js";
import type { Rng } from "../rng/types.js";
import {
  MARKET_CONSTANTS,
  type MarketConstants,
  type NewChallengeConstants,
  type PartnershipConstants,
  type PoachingConstants,
  type ReservationConstants,
  type ReturnConstants,
  type RookieAgeConstants,
  type SigningConstants,
} from "./constants.js";
import { sackOdds } from "./disappointment.js";
import { contractLength, contractOf, coversSeason } from "./market.js";
import type {
  Contract,
  FormerTeam,
  MarketEvent,
  MarketState,
  RetirementReason,
  Seat,
} from "./types.js";

/** A team racing next season, as the market sees it at some point of this one. */
export interface MarketTeam {
  readonly teamId: string;
  /** How many cars it runs next season. */
  readonly seats: number;
  /** Its prestige so far, on 1-100. */
  readonly prestige: number;
  /**
   * How far its season so far falls short of its prestige: its place in the
   * Constructors' Championship minus its place in the prestige order the
   * season opened with, so positive is worse than expected. 0 for a team
   * that is not racing the season.
   */
  readonly shortfall: number;
}

/** What the market can see of everyone after some of the season's races. */
export interface MarketReading {
  /** Next season's teams. */
  readonly teams: readonly MarketTeam[];
  /**
   * Everyone who can race next season, under contract or not, with their
   * reputation so far on 1-100. A contracted driver missing here retires.
   * The same drivers at every reading.
   */
  readonly drivers: Readonly<Record<string, number>>;
  /**
   * How far each driver has fallen short so far, 1-100 points
   * (`disappointments`' totals); missing is none. It costs an expiring
   * driver at renewal and, at the end, can get one under contract sacked.
   */
  readonly disappointment?: Readonly<Record<string, number>>;
}

/** What the market saw after `afterRace` of the season's races. */
export interface MarketTick extends MarketReading {
  readonly afterRace: number;
}

/** What the season's market reads: the season's end, and the ticks before it. */
export interface SeasonMarketInputs extends MarketReading {
  /** The season running. */
  readonly year: number;
  /** How many races it runs, the stamp on everything done after the last. */
  readonly afterRace: number;
  /** Owner-drivers held to their own team next season, when both race it. */
  readonly owners: readonly Seat[];
  /** A reading after each race before the last, in race order; none runs the end alone. */
  readonly ticks?: readonly MarketTick[];
  /**
   * Who stops after this season, and why: each one under contract, and each
   * one without a drive who has raced in the run, retires with it. A
   * contracted driver missing from `drivers` and from here retires past the
   * limit.
   */
  readonly retiring?: Readonly<Record<string, RetirementReason>>;
  /**
   * Each driver who has never started a race, real or in the run, and is not
   * on this season's grid: his age next season. A team wants him less the
   * further he is under his era's rookie age (`rookiePenalty`).
   */
  readonly rookieAges?: Readonly<Record<string, number>>;
  /** How many seasons each driver has started a race in, this one counted; missing is none. */
  readonly seasonsRaced?: Readonly<Record<string, number>>;
  /** Each driver's nationality, a country code; a team leans toward its own (`nationality`). */
  readonly nationalities?: Readonly<Record<string, string>>;
  /** Each team's base next season, a country code: its nationality to the market. */
  readonly teamBases?: Readonly<Record<string, string>>;
  /** The junior partnerships in force next season (`Team.juniorOf`). */
  readonly partnerships?: readonly Partnership[];
  /** The season's drivers' champion, whose title joins his team's record (`formerTeams`). */
  readonly champion?: string | null;
  /**
   * The season's teams that do not race next season (`seasonFolds`). Each
   * signs for next season like any team, its prestige read off the ticks,
   * until it announces after `afterRace` races; then its contracts for next
   * season are void and it signs no more.
   */
  readonly folds?: readonly FoldingTeam[];
  /**
   * Each team talked of as folding, by id: the race the talk surfaced after.
   * From then a driver asks `folds.reluctance` more of it.
   */
  readonly foldTalk?: Readonly<Record<string, number>>;
}

/** A junior team and the senior team it is junior to, next season. */
export interface Partnership {
  readonly seniorId: string;
  readonly juniorId: string;
  /** A full one's senior can call a driver up out of his contract; a loose one leans less. */
  readonly kind: "full" | "loose";
}

/** A team folding at the end of this season: its cars this season, and when it says so. */
export interface FoldingTeam {
  readonly teamId: string;
  readonly seats: number;
  readonly afterRace: number;
}

/** One team's turn in the pecking order: its prestige and the random nudge to it. */
export interface TeamTurn {
  readonly teamId: string;
  readonly prestige: number;
  readonly nudge: number;
}

/** One seat a team signed, when, and why. */
export interface Pick {
  /** Races run when it signed: the season's length for the end's forced fill. */
  readonly afterRace: number;
  readonly teamId: string;
  readonly driverId: string;
  readonly reputation: number;
  /** The team's prestige when it signed. */
  readonly prestige: number;
  /** What the team added for its own driver; 0 for anyone else. */
  readonly bonus: number;
  /** What the team took off its own driver for disappointing it; 0 for anyone else. */
  readonly penalty: number;
  /** What the team took off a rookie for being young for his era (`rookiePenalty`); 0 for anyone else. */
  readonly youth: number;
  /** What the team added for a driver of its own nationality; 0 for anyone else. */
  readonly home: number;
  /** What a junior partnership added or, for another top team, took off; 0 for anyone else. */
  readonly partnership: number;
  /**
   * The least score the team took and the least prestige the driver took:
   * null when either expected nothing, and at the end, where every bar is down.
   */
  readonly teamBar: number | null;
  readonly driverBar: number | null;
  /** The best-reputed driver still free whom the team passed over, if it did. */
  readonly passedOver: string | null;
  /** The team a poached driver was bought out of; null for anyone else. */
  readonly poachedFrom: string | null;
  /** The junior team a driver was called up from out of his contract; null for anyone else. */
  readonly promotedFrom: string | null;
}

/** A top team that wanted a driver under contract it could not buy out this season. */
export interface Approach {
  readonly driverId: string;
  readonly teamId: string;
  /** The odds his contract could be bought out at, for the quality gap the team saw (`buyoutOdds`). */
  readonly odds: number;
}

/** An offer a driver turned down at a tick, for a seat under his bar. */
export interface Refusal {
  readonly driverId: string;
  readonly teamId: string;
  readonly prestige: number;
  readonly bar: number;
}

/** One tick of the season's market. */
export interface TickLog {
  readonly afterRace: number;
  /** The premium a team asked and a driver of average patience asked. */
  readonly teamPremium: number;
  readonly driverPremium: number;
  /** Drivers who could race next season still unsigned for it after the tick. */
  readonly unsigned: number;
  /** Each driver's best refused offer, in the order refused, whether he signed later or not. */
  readonly refusals: readonly Refusal[];
  /** Each top team's approach for a driver it could not buy out, in the order made. */
  readonly approaches: readonly Approach[];
}

/** A driver under contract a team sacked: how disappointed it was, and the odds that gave. */
export interface Sacking {
  readonly teamId: string;
  readonly driverId: string;
  readonly disappointment: number;
  /**
   * Whom the team expected to sign in his place: the driver the ranking gives
   * it with his seat open, null if nobody. When that driver is no better
   * reputed, the team sacked him only for being fed up, at the odds'
   * `fedUpShare`.
   */
  readonly replacement: string | null;
  readonly fedUp: boolean;
  readonly odds: number;
}

/** The year's market after its season, and how it got there. */
export interface SeasonMarket {
  readonly market: MarketState;
  /** Each tick in race order. */
  readonly ticks: readonly TickLog[];
  /** Drivers under contract sacked at the end, in id order. */
  readonly sackings: readonly Sacking[];
  /** The pecking order at the end, first to sign first. */
  readonly order: readonly TeamTurn[];
  /** Every seat signed, in the order signed, the season's and then the end's. */
  readonly picks: readonly Pick[];
  /** Seats left empty because nobody was free to sign. */
  readonly unfilled: number;
  /** Drivers who wanted a new challenge, in id order. */
  readonly newChallenges: readonly string[];
  /** Drivers who kept their retirement to themselves until after the last race, in id order. */
  readonly lateRetirements: readonly string[];
  /** The junior partnerships the market leaned on, as given. */
  readonly partnerships: readonly Partnership[];
}

/** The chance a driver `seasons` in a row at his team wants a new challenge. */
export function challengeOdds(seasons: number, constants: NewChallengeConstants): number {
  return seasons < constants.from
    ? 0
    : Math.min(1, constants.odds + constants.perSeason * (seasons - constants.from));
}

function byId(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * The chance a driver's contract can be bought out, 0-1, when he stands `gap`
 * reputation points above the best free driver the team could sign instead:
 * 0 up to `qualityFrom`, rising in a straight line to `odds` at `qualityFull`.
 */
export function buyoutOdds(gap: number, constants: PoachingConstants): number {
  if (gap <= constants.qualityFrom) {
    return 0;
  }
  const span = constants.qualityFull - constants.qualityFrom;
  return span <= 0
    ? constants.odds
    : constants.odds * Math.min(1, (gap - constants.qualityFrom) / span);
}

/** The usual rookie age of a driver debuting in `year`: the latest era from before it, else the first. */
export function rookieAgeOf(year: number, constants: RookieAgeConstants): number {
  const eras = constants.eras;
  const era = [...eras].reverse().find((candidate) => candidate.from <= year) ?? eras[0];
  return era?.age ?? 0;
}

/** What a team takes off a rookie `age` next season, debuting in `year`, for being young for his era. */
export function rookiePenalty(age: number, year: number, constants: RookieAgeConstants): number {
  const under = rookieAgeOf(year, constants) - age;
  return under > 0 ? constants.weight * under ** constants.steepness : 0;
}

/** How much of each lean a partnership of `kind` has, 0-1: all of it, or `looseShare`. */
export function partnershipShare(
  kind: Partnership["kind"],
  constants: PartnershipConstants,
): number {
  return kind === "full" ? 1 : constants.looseShare;
}

/**
 * A junior team's contract lengths for a driver who has never started, at a
 * partnership's `share`: its `rookieLengthWeights` blended with the usual
 * `lengths`, each first made a share of its own total.
 */
export function juniorLengthWeights(
  share: number,
  lengths: readonly number[],
  constants: PartnershipConstants,
): number[] {
  const shares = (weights: readonly number[]) => {
    const total = weights.reduce((sum, weight) => sum + weight, 0);
    return weights.map((weight) => (total > 0 ? weight / total : 0));
  };
  const usual = shares(lengths);
  const junior = shares(constants.rookieLengthWeights);
  return Array.from(
    { length: Math.max(usual.length, junior.length) },
    (_, index) => (1 - share) * (usual[index] ?? 0) + share * (junior[index] ?? 0),
  );
}

/**
 * How much more prestige a driver asks to race for a former team in `year`:
 * the reluctance, more for a title won with it, in full after one season
 * away and fading for each further one. 0 for a team he never raced for.
 */
export function returnReluctance(
  former: FormerTeam | undefined,
  year: number,
  constants: ReturnConstants,
): number {
  if (former === undefined) {
    return 0;
  }
  const full = constants.reluctance + (former.titles > 0 ? constants.titleReluctance : 0);
  return full * constants.keep ** Math.max(0, year - former.last - 2);
}

/** A renewal bonus for a team `shortfall` places below its prestige, from a uniform draw. */
export function renewalBonus(draw: number, shortfall: number, constants: SigningConstants): number {
  const lean = Math.max(constants.renewalMinLean, 1 + constants.renewalLeanPerPlace * shortfall);
  return constants.renewalBonus * draw ** lean;
}

/**
 * The premium asked with a share `share` (0-1) of the season run, falling
 * from `start` to `end` along the S-curve `ReservationConstants` describes.
 */
export function premium(
  share: number,
  start: number,
  end: number,
  constants: ReservationConstants = MARKET_CONSTANTS.reservation,
): number {
  const p = Math.min(1, Math.max(0, share));
  const k = constants.steepness;
  const fallen = p <= 0 ? 0 : p >= 1 ? 1 : p ** k / (p ** k + (1 - p) ** k);
  return start + (end - start) * fallen;
}

/** How fast a driver's clock runs, from a uniform draw: above 1 impatient, below patient. */
export function patienceOf(draw: number, constants: ReservationConstants): number {
  return 1 + constants.patienceSpread * (2 * draw - 1);
}

/** A bar, or null when it is no bar at all. */
function barOrNull(bar: number): number | null {
  return Number.isFinite(bar) ? bar : null;
}

/**
 * The market of `inputs.year`: `state`, that year's market, with every seat of
 * the next season signed. In order:
 *
 * 0. At every tick, first, a team in `folds` that announces by then stops
 *    signing, and its contracts for next season are void, each released. A
 *    driver released at a tick, for any reason, can sign from the next one;
 *    after the last race, from the end's fill.
 * 1. At the first tick, each owner-driver holds a seat at his own team, his
 *    contract elsewhere cut, for one season at a time.
 * 2. At the first tick at or past `retirementShare` of the season, a
 *    contracted driver who cannot race next season retires: the contract is
 *    cut to end this season. So does one without a drive in `retiring`. A
 *    contracted one may hold it back until after the last race
 *    (`lateRetirementOdds`), his seat looking taken until then.
 * 3. At every tick, teams take turns in pecking order. A team offers its
 *    open seats to the drivers it scores at or above its bar, its premium
 *    never lifting it past the best score among those free to join it, best first (its own
 *    expiring driver gaining the renewal bonus and losing his
 *    disappointment, a rookie young for his era losing `rookiePenalty`); a
 *    driver signs the first offer at or above his, raised for a former team
 *    (`returnReluctance`) and for a team talked of as folding (`foldTalk`,
 *    `reluctance`). A driver who wants a new challenge never signs
 *    with his own team and drops his bar by `discount`. One of the top
 *    `topTeams` may also offer for a driver under contract to a team outside
 *    them `gap` below it, at its bar plus `premium`: if his draw is under the
 *    `buyoutOdds` of his lead over the best free driver it could sign instead,
 *    he is poached, else the approach is logged.
 * 4. After the last race: the folds announced late, steps 1 and 2 if no
 *    tick ran them, and the retirements held back; a team that
 *    folds without announcing releases its drivers, one with more contracts than cars keeps its
 *    owner, then its best-reputed; a team may sack a driver under contract
 *    into next season who disappointed it badly (`sackOdds`), never an owner
 *    at his own team, and does not sign him back. Unless the ranking gives it
 *    a better-reputed driver for the seat, only a team fed up with him does,
 *    at a share of the odds (`fedUpShare`); then teams sign in pecking
 *    order with no bars, each filling all its seats. Last, the season's grid
 *    joins each driver's `formerTeams`, the champion's title with his team.
 *
 * The draws are made up front: the teams' nudges, kept all season, then each
 * expiring driver's renewal draw and each free driver's patience, then a new
 * challenge for each expiring driver long enough at his team, each driver's
 * buy-out draw, and whether each contracted driver
 * retiring holds it back, all in id order, so none depends on the order the
 * inputs are listed in; a chance of 0 draws nothing. Contract
 * lengths follow in the order signed, the sackings before the end's fill; a
 * sacking is drawn only for a driver whose odds are above 0.
 */
export function seasonMarket(
  state: MarketState,
  inputs: SeasonMarketInputs,
  rng: Rng,
  constants: MarketConstants = MARKET_CONSTANTS,
): SeasonMarket {
  const { year, afterRace: rounds, drivers } = inputs;
  const { signing, reservation, poaching } = constants;
  const next = year + 1;
  const ticks = [...(inputs.ticks ?? [])].sort((a, b) => a.afterRace - b.afterRace);
  const contracts: Contract[] = [...state.contracts];
  const events: MarketEvent[] = [...state.events];
  const picks: Pick[] = [];
  const log = (
    afterRace: number,
    kind: MarketEvent["kind"],
    driverId: string,
    teamId: string,
    lastSeason: number,
  ) => events.push({ year, afterRace, kind, driverId, teamId, lastSeason });
  /** Ends a contract with this season; the one in force next season, if any. */
  /** Who holds a contract for next season, kept in step with `contracts`. */
  const heldNext = new Set(contracts.filter((c) => coversSeason(c, next)).map((c) => c.driverId));
  const add = (contract: Contract) => {
    contracts.push(contract);
    heldNext.add(contract.driverId);
  };
  const cut = (driverId: string): Contract | undefined => {
    const index = contracts.findIndex((c) => c.driverId === driverId && coversSeason(c, next));
    const contract = contracts[index];
    if (contract === undefined) {
      return undefined;
    }
    heldNext.delete(driverId);
    if (contract.firstSeason > year) {
      contracts.splice(index, 1);
    } else {
      contracts[index] = { ...contract, lastSeason: year };
    }
    return contract;
  };
  const holders = (teamId: string) =>
    contracts.filter((c) => c.teamId === teamId && coversSeason(c, next)).map((c) => c.driverId);
  const folding = [...(inputs.folds ?? [])].sort((a, b) => byId(a.teamId, b.teamId));
  // Next season's teams, and those folding until they announce it.
  const racing = new Map<string, { readonly seats: number }>(
    [...inputs.teams, ...folding].map((team) => [team.teamId, team]),
  );
  const openSeats = (teamId: string) =>
    Math.max(0, (racing.get(teamId)?.seats ?? 0) - holders(teamId).length);
  const isFree = (driverId: string) => !heldNext.has(driverId);
  /**
   * Every open seat, best first, and one more at `extra` if given: the n-th
   * best-reputed free driver expects the n-th, and a team the driver at its first.
   */
  const ladderOf = (prestige: (teamId: string) => number, extra: string | null = null) =>
    [...racing.keys()]
      .flatMap((id) =>
        Array.from({ length: openSeats(id) + (id === extra ? 1 : 0) }, () => ({
          teamId: id,
          prestige: prestige(id),
        })),
      )
      .sort((a, b) => b.prestige - a.prestige || byId(a.teamId, b.teamId));
  // Who drives for whom this season: no step changes it, only next season's contracts.
  const racedFor = new Map(
    contracts.filter((c) => coversSeason(c, year)).map((c) => [c.driverId, c.teamId]),
  );
  const ownTeam = (driverId: string) => racedFor.get(driverId);
  const poolIds = Object.keys(drivers).sort(byId);

  // The draws.
  const nudges = new Map<string, number>();
  for (const teamId of [...racing.keys()].sort(byId)) {
    nudges.set(teamId, (rng.next() * 2 - 1) * signing.orderNoise);
  }
  const renewalDraws = new Map<string, number>();
  for (const driverId of poolIds) {
    const now = ownTeam(driverId);
    if (now !== undefined && racing.has(now) && isFree(driverId)) {
      renewalDraws.set(driverId, rng.next());
    }
  }
  const patience = new Map<string, number>();
  for (const driverId of poolIds) {
    if (isFree(driverId)) {
      patience.set(driverId, patienceOf(rng.next(), reservation));
    }
  }
  /** Seasons in a row at the team he races for this season, this one counted. */
  const tenure = (driverId: string) => {
    const stint = state.stints[driverId];
    return stint !== undefined && stint.last === year && stint.teamId === ownTeam(driverId)
      ? year - stint.from + 1
      : 0;
  };
  const wantsOut = new Set<string>();
  for (const driverId of poolIds) {
    const odds = challengeOdds(tenure(driverId), constants.newChallenge);
    if (renewalDraws.has(driverId) && odds > 0 && rng.next() < odds) {
      wantsOut.add(driverId);
    }
  }
  /** Whether a team may sign the driver: never one who wants out of it. */
  const willJoin = (teamId: string, driverId: string) =>
    !(wantsOut.has(driverId) && ownTeam(driverId) === teamId);
  /** Each driver's buy-out draw: bought out by a team when under its `buyoutOdds`. */
  const buyoutDraws = new Map<string, number>();
  if (poaching.odds > 0) {
    for (const driverId of poolIds) {
      buyoutDraws.set(driverId, rng.next());
    }
  }
  // Who leaves: anyone holding a contract this season or later who cannot
  // race next, and anyone without a drive the run retires.
  const retiring = inputs.retiring ?? {};
  const leaving = [...new Set([...contracts.map((c) => c.driverId), ...Object.keys(retiring)])]
    .filter((driverId) => !(driverId in drivers) && !(driverId in state.retired))
    .sort(byId);
  const heldBack = new Set<string>();
  if (reservation.lateRetirementOdds > 0) {
    const contracted = new Set(contracts.map((c) => c.driverId));
    for (const driverId of leaving) {
      if (contracted.has(driverId) && rng.next() < reservation.lateRetirementOdds) {
        heldBack.add(driverId);
      }
    }
  }

  const turnOrder = (reading: MarketReading): TeamTurn[] =>
    reading.teams
      .filter((team) => racing.has(team.teamId))
      .map((team) => ({
        teamId: team.teamId,
        prestige: team.prestige,
        nudge: nudges.get(team.teamId) ?? 0,
      }))
      .sort((a, b) => b.prestige + b.nudge - (a.prestige + a.nudge) || byId(a.teamId, b.teamId));

  // Junior partnerships, and who counts as young to a junior team.
  const partnerships = inputs.partnerships ?? [];
  const shareOf = (partnership: Partnership) =>
    partnershipShare(partnership.kind, constants.partnerships);
  const asJunior = (teamId: string) =>
    partnerships.find((partnership) => partnership.juniorId === teamId);
  const young = (driverId: string) =>
    (inputs.seasonsRaced?.[driverId] ?? 0) < constants.partnerships.youngSeasons;

  /** How a team scores a free driver at a reading, and the bonus and penalty in it. */
  const scorer = (teamId: string, reading: MarketReading) => {
    const shortfall = reading.teams.find((team) => team.teamId === teamId)?.shortfall ?? 0;
    const bonus = (driverId: string) => {
      const draw = renewalDraws.get(driverId);
      return ownTeam(driverId) === teamId && draw !== undefined
        ? renewalBonus(draw, shortfall, signing)
        : 0;
    };
    const penalty = (driverId: string) =>
      ownTeam(driverId) === teamId
        ? constants.disappointment.renewalPenalty *
          Math.max(0, reading.disappointment?.[driverId] ?? 0)
        : 0;
    const junior = asJunior(teamId);
    const juniorShare = junior === undefined ? 0 : shareOf(junior);
    const youth = (driverId: string) => {
      const age = inputs.rookieAges?.[driverId];
      return age === undefined
        ? 0
        : rookiePenalty(age, next, constants.rookieAge) * (1 - juniorShare);
    };
    const base = inputs.teamBases?.[teamId];
    const home = (driverId: string) =>
      sameCountry(inputs.nationalities?.[driverId], base) ? constants.nationality.lean : 0;
    const top = new Set(
      reading.teams
        .filter((team) => racing.has(team.teamId))
        .sort((a, b) => b.prestige - a.prestige || byId(a.teamId, b.teamId))
        .slice(0, constants.partnerships.topTeams)
        .map((team) => team.teamId),
    );
    const lean = constants.partnerships;
    const partnership = (driverId: string) => {
      const from = ownTeam(driverId);
      let total = 0;
      if (junior !== undefined) {
        total += young(driverId) ? lean.youth * juniorShare : 0;
        total += junior.kind === "full" && from === junior.seniorId ? lean.demotion : 0;
      }
      for (const other of partnerships) {
        if (from !== other.juniorId || teamId === other.juniorId) {
          continue;
        }
        if (other.seniorId === teamId) {
          total += lean.promotion * shareOf(other);
        } else if (top.has(teamId)) {
          total -= lean.away * shareOf(other);
        }
      }
      return total;
    };
    const reputation = (driverId: string) => reading.drivers[driverId] ?? 0;
    return {
      bonus,
      penalty,
      youth,
      home,
      partnership,
      score: (driverId: string) =>
        reputation(driverId) +
        bonus(driverId) -
        penalty(driverId) -
        youth(driverId) +
        home(driverId) +
        partnership(driverId),
    };
  };

  /** How long a contract a team signs a driver for: a junior's rookie on its own weights. */
  const lengthOf = (teamId: string, driverId: string) => {
    const junior = asJunior(teamId);
    if (junior === undefined || (inputs.seasonsRaced?.[driverId] ?? 0) > 0) {
      return contractLength(rng, constants);
    }
    const weights = juniorLengthWeights(
      shareOf(junior),
      constants.contractLengthWeights,
      constants.partnerships,
    );
    return contractLength(rng, { ...constants, contractLengthWeights: weights });
  };

  const sign = (
    afterRace: number,
    teamId: string,
    driverId: string,
    reading: MarketReading,
    free: readonly string[],
    bars: { teamBar: number; driverBar: number; prestige: number },
    poachedFrom: string | null = null,
    promotedFrom: string | null = null,
  ) => {
    const reputation = reading.drivers[driverId] ?? 0;
    const lastSeason = next + lengthOf(teamId, driverId) - 1;
    const renewing = poachedFrom === null && ownTeam(driverId) === teamId;
    add({ driverId, teamId, firstSeason: next, lastSeason, signedAt: reputation });
    log(afterRace, renewing ? "renewed" : "signed", driverId, teamId, lastSeason);
    const { bonus, penalty, youth, home, partnership } = scorer(teamId, reading);
    const top = free[0];
    picks.push({
      afterRace,
      teamId,
      driverId,
      reputation,
      prestige: bars.prestige,
      bonus: bonus(driverId),
      penalty: penalty(driverId),
      youth: youth(driverId),
      home: home(driverId),
      partnership: partnership(driverId),
      teamBar: barOrNull(bars.teamBar),
      driverBar: barOrNull(bars.driverBar),
      passedOver: top !== undefined && top !== driverId ? top : null,
      poachedFrom,
      promotedFrom,
    });
  };

  // Folds: from its announcement a team's contracts for next season are void.
  const announceFolds = (afterRace: number) => {
    for (const fold of folding) {
      if (fold.afterRace > afterRace || !racing.has(fold.teamId)) {
        continue;
      }
      racing.delete(fold.teamId);
      for (const driverId of holders(fold.teamId).sort(byId)) {
        cut(driverId);
        log(afterRace, "released", driverId, fold.teamId, year);
      }
    }
  };
  /** What a driver adds to his bar for a team talked of as folding by `afterRace`. */
  const foldReluctance = (teamId: string, afterRace: number) => {
    const talk = inputs.foldTalk?.[teamId];
    return talk !== undefined && talk <= afterRace ? constants.folds.reluctance : 0;
  };

  // Owner-drivers.
  const owned = new Map<string, string>();
  let ownersSettled = false;
  const settleOwners = (afterRace: number) => {
    ownersSettled = true;
    for (const { driverId, teamId } of [...inputs.owners].sort((a, b) =>
      byId(a.driverId, b.driverId),
    )) {
      if (!(driverId in drivers) || !racing.has(teamId)) {
        continue;
      }
      owned.set(teamId, driverId);
      if (contractOf(contracts, driverId, next)?.teamId === teamId) {
        continue;
      }
      const elsewhere = cut(driverId);
      if (elsewhere !== undefined) {
        log(afterRace, "released", driverId, elsewhere.teamId, year);
      }
      add({
        driverId,
        teamId,
        firstSeason: next,
        lastSeason: next,
        signedAt: drivers[driverId] ?? 0,
      });
      log(afterRace, ownTeam(driverId) === teamId ? "renewed" : "signed", driverId, teamId, next);
    }
  };

  // Retirements: everyone leaving, those held back only once `late`.
  const retired: Record<string, number> = { ...state.retired };
  let retirementsAnnounced = false;
  let announcedAtTick = false;
  const announceRetirements = (afterRace: number, late: boolean) => {
    retirementsAnnounced = true;
    for (const driverId of leaving) {
      if (driverId in retired || (!late && heldBack.has(driverId))) {
        continue;
      }
      const left = cut(driverId) ?? contractOf(contracts, driverId, year);
      const teamId = left?.teamId ?? state.lastTeams[driverId];
      if (teamId === undefined) {
        continue;
      }
      const reason = retiring[driverId] ?? "limit";
      events.push({ year, afterRace, kind: "retired", driverId, teamId, lastSeason: year, reason });
      retired[driverId] = year;
    }
  };

  // The ticks.
  const tickLogs: TickLog[] = [];
  for (const tick of ticks) {
    const { afterRace } = tick;
    const share = rounds > 0 ? afterRace / rounds : 1;
    announceFolds(afterRace);
    if (!ownersSettled) {
      settleOwners(afterRace);
    }
    if (!retirementsAnnounced && share >= reservation.retirementShare) {
      announceRetirements(afterRace, false);
      announcedAtTick = true;
    }
    // Released at this tick, for any reason: on the market from the next one.
    const releasedNow = new Set(
      events
        .filter((e) => e.year === year && e.kind === "released" && e.afterRace === afterRace)
        .map((e) => e.driverId),
    );
    const onMarket = (driverId: string) => isFree(driverId) && !releasedNow.has(driverId);
    const reputation = (driverId: string) => tick.drivers[driverId] ?? 0;
    const prestigeOf = new Map(tick.teams.map((team) => [team.teamId, team.prestige]));
    const top = new Set(
      [...tick.teams]
        .filter((team) => racing.has(team.teamId))
        .sort((a, b) => b.prestige - a.prestige || byId(a.teamId, b.teamId))
        .slice(0, poaching.topTeams)
        .map((team) => team.teamId),
    );
    const approaches = new Map<string, Approach>();
    /**
     * The drivers under contract next season a top team at `prestige` would
     * offer for at `teamBar`: never at another top team, nor an owner at his own.
     */
    const poachable = (teamId: string, prestige: number, teamBar: number) =>
      top.has(teamId)
        ? ranked.filter((driverId) => {
            const held = contractOf(contracts, driverId, next);
            return (
              held !== undefined &&
              held.teamId !== teamId &&
              !top.has(held.teamId) &&
              owned.get(held.teamId) !== driverId &&
              prestige >= (prestigeOf.get(held.teamId) ?? 0) + poaching.gap &&
              reputation(driverId) >= teamBar + poaching.premium
            );
          })
        : [];
    /**
     * The drivers a senior team may call up out of a contract with its full
     * junior: racing for the junior and held by it next season, never its owner.
     */
    const callable = (teamId: string) => {
      const juniors = new Set(
        partnerships
          .filter((partnership) => partnership.seniorId === teamId && partnership.kind === "full")
          .map((partnership) => partnership.juniorId),
      );
      return ranked.filter((driverId) => {
        const held = contractOf(contracts, driverId, next);
        return (
          held !== undefined &&
          juniors.has(held.teamId) &&
          ownTeam(driverId) === held.teamId &&
          owned.get(held.teamId) !== driverId
        );
      });
    };
    const teamPremium = premium(share, reservation.teamStart, reservation.teamEnd, reservation);
    const driverPremium = (driverId: string) =>
      premium(
        share * (patience.get(driverId) ?? 1),
        reservation.driverStart,
        reservation.driverEnd,
        reservation,
      );
    const refusals = new Map<string, Refusal>();
    const ranked = [...poolIds].sort((a, b) => reputation(b) - reputation(a) || byId(a, b));

    for (const turn of turnOrder(tick)) {
      const { teamId, prestige } = turn;
      const scorers = scorer(teamId, tick);
      const scores = new Map(ranked.map((driverId) => [driverId, scorers.score(driverId)]));
      const score = (driverId: string) => scores.get(driverId) ?? 0;
      while (openSeats(teamId) > 0) {
        const free = ranked.filter(onMarket);
        const ladder = ladderOf((id) => prestigeOf.get(id) ?? 0);
        const expected = free[ladder.findIndex((seat) => seat.teamId === teamId)];
        const willing = free.filter((driverId) => willJoin(teamId, driverId));
        // The premium never lifts the bar past the best free to join: else the top seat waits on nobody.
        const bestScore =
          willing.length === 0 ? Number.POSITIVE_INFINITY : Math.max(...willing.map(score));
        const teamBar =
          expected === undefined
            ? Number.NEGATIVE_INFINITY
            : reputation(expected) +
              Math.min(teamPremium, Math.max(0, bestScore - reputation(expected)));
        const bestFree = willing[0];
        const gapOf = (driverId: string) =>
          reputation(driverId) - (bestFree === undefined ? 0 : reputation(bestFree));
        const juniors = callable(teamId);
        const callUps = new Set(juniors.filter((driverId) => score(driverId) >= teamBar));
        const targets = new Set(
          poachable(teamId, prestige, teamBar).filter((driverId) => !juniors.includes(driverId)),
        );
        const candidates = [
          ...free.filter((driverId) => score(driverId) >= teamBar && willJoin(teamId, driverId)),
          ...targets,
          ...callUps,
        ].sort((a, b) => score(b) - score(a) || byId(a, b));
        let signed = false;
        for (const driverId of candidates) {
          if (callUps.has(driverId)) {
            const fromTeam = cut(driverId)?.teamId ?? "";
            log(afterRace, "promoted", driverId, fromTeam, year);
            sign(
              afterRace,
              teamId,
              driverId,
              tick,
              free,
              { teamBar, driverBar: Number.NEGATIVE_INFINITY, prestige },
              null,
              fromTeam,
            );
            signed = true;
            break;
          }
          if (targets.has(driverId)) {
            const odds = buyoutOdds(gapOf(driverId), poaching);
            if (!((buyoutDraws.get(driverId) ?? 1) < odds)) {
              approaches.set(`${driverId}|${teamId}`, { driverId, teamId, odds });
              continue;
            }
            const from = cut(driverId);
            const fromTeam = from?.teamId ?? "";
            log(afterRace, "poached", driverId, fromTeam, year);
            sign(
              afterRace,
              teamId,
              driverId,
              tick,
              free,
              { teamBar, driverBar: (prestigeOf.get(fromTeam) ?? 0) + poaching.gap, prestige },
              fromTeam,
            );
            signed = true;
            break;
          }
          const seat = ladder[free.indexOf(driverId)];
          const discount = wantsOut.has(driverId) ? constants.newChallenge.discount : 0;
          const reluctance =
            ownTeam(driverId) === teamId
              ? 0
              : returnReluctance(state.formerTeams[driverId]?.[teamId], next, constants.returns);
          const driverBar =
            seat === undefined
              ? Number.NEGATIVE_INFINITY
              : seat.prestige +
                driverPremium(driverId) -
                discount +
                reluctance +
                foldReluctance(teamId, afterRace);
          if (prestige >= driverBar) {
            sign(afterRace, teamId, driverId, tick, free, { teamBar, driverBar, prestige });
            signed = true;
            break;
          }
          const best = refusals.get(driverId);
          if (best === undefined || best.prestige < prestige) {
            refusals.set(driverId, { driverId, teamId, prestige, bar: driverBar });
          }
        }
        if (!signed) {
          break;
        }
      }
    }
    tickLogs.push({
      afterRace,
      teamPremium,
      driverPremium: premium(share, reservation.driverStart, reservation.driverEnd, reservation),
      unsigned: poolIds.filter(isFree).length,
      refusals: [...refusals.values()],
      approaches: [...approaches.values()],
    });
  }

  // The end of the season.
  announceFolds(rounds);
  if (!ownersSettled) {
    settleOwners(rounds);
  }
  announceRetirements(rounds, true);
  const lateRetirements = announcedAtTick
    ? [...heldBack].filter((driverId) => retired[driverId] === year)
    : [];
  const reputation = (driverId: string) => drivers[driverId] ?? 0;
  const disappointment = (driverId: string) => inputs.disappointment?.[driverId] ?? 0;

  // Teams that fold or shrink.
  const teamIds = [
    ...new Set(contracts.filter((c) => coversSeason(c, next)).map((c) => c.teamId)),
  ].sort(byId);
  for (const teamId of teamIds) {
    const seats = racing.get(teamId)?.seats ?? 0;
    const owner = owned.get(teamId);
    const kept = holders(teamId).sort(
      (a, b) =>
        Number(b === owner) - Number(a === owner) || reputation(b) - reputation(a) || byId(a, b),
    );
    for (const driverId of kept.slice(seats)) {
      cut(driverId);
      log(rounds, "released", driverId, teamId, year);
    }
  }

  // Sackings: a driver held into next season by the team he raced for this one.
  const sackings: Sacking[] = [];
  const sacked = new Map<string, string>();
  const endPrestige = new Map(inputs.teams.map((team) => [team.teamId, team.prestige]));
  /** Whom a team would expect in a driver's seat if it let him go: never him, nor anyone it sacked. */
  const replacementFor = (teamId: string, driverId: string): string | null => {
    const free = poolIds
      .filter(
        (id) => isFree(id) && id !== driverId && sacked.get(id) !== teamId && willJoin(teamId, id),
      )
      .sort((a, b) => reputation(b) - reputation(a) || byId(a, b));
    const ladder = ladderOf((id) => endPrestige.get(id) ?? 0, teamId);
    return free[ladder.findIndex((seat) => seat.teamId === teamId)] ?? null;
  };
  for (const driverId of [...new Set(contracts.map((c) => c.driverId))].sort(byId)) {
    const held = contractOf(contracts, driverId, next);
    const raced = contractOf(contracts, driverId, year);
    if (
      held === undefined ||
      raced?.teamId !== held.teamId ||
      held.firstSeason > year ||
      owned.get(held.teamId) === driverId
    ) {
      continue;
    }
    const replacement = replacementFor(held.teamId, driverId);
    const fedUp = replacement === null || reputation(replacement) <= reputation(driverId);
    const odds =
      sackOdds(disappointment(driverId), constants.disappointment) *
      (fedUp ? constants.disappointment.fedUpShare : 1);
    if (odds <= 0 || rng.next() >= odds) {
      continue;
    }
    cut(driverId);
    log(rounds, "sacked", driverId, held.teamId, year);
    sacked.set(driverId, held.teamId);
    sackings.push({
      teamId: held.teamId,
      driverId,
      disappointment: disappointment(driverId),
      replacement,
      fedUp,
      odds,
    });
  }

  // The forced fill: every bar down, every seat signed while anyone is free.
  const order = turnOrder(inputs);
  let unfilled = 0;
  for (const turn of order) {
    const { teamId, prestige } = turn;
    const { score } = scorer(teamId, inputs);
    const open = openSeats(teamId);
    for (let seat = 0; seat < open; seat += 1) {
      const free = poolIds
        .filter(
          (driverId) =>
            isFree(driverId) && sacked.get(driverId) !== teamId && willJoin(teamId, driverId),
        )
        .sort((a, b) => reputation(b) - reputation(a) || byId(a, b));
      if (free.length === 0) {
        unfilled += open - seat;
        break;
      }
      const best = free.reduce((a, b) => (score(b) > score(a) ? b : a));
      sign(rounds, teamId, best, inputs, free, {
        teamBar: Number.NEGATIVE_INFINITY,
        driverBar: Number.NEGATIVE_INFINITY,
        prestige,
      });
    }
  }

  // The season's grid joins each driver's former teams, the champion's title with it.
  const formerTeams: Record<string, Readonly<Record<string, FormerTeam>>> = {
    ...state.formerTeams,
  };
  for (const [driverId, teamId] of [...racedFor].sort(([a], [b]) => byId(a, b))) {
    const titles =
      (formerTeams[driverId]?.[teamId]?.titles ?? 0) + (inputs.champion === driverId ? 1 : 0);
    formerTeams[driverId] = { ...formerTeams[driverId], [teamId]: { last: year, titles } };
  }

  return {
    market: { ...state, contracts, events, retired, formerTeams },
    ticks: tickLogs,
    sackings,
    order,
    picks,
    unfilled,
    newChallenges: [...wantsOut],
    lateRetirements,
    partnerships,
  };
}
