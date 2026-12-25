/**
 * A season's market: next season's grid forms while this one runs
 * (`docs/design/era-advanced.md` §6). After each race but the last the market
 * ticks: teams take their turns in pecking order, prestige nudged at random,
 * and a signing happens only where both sides clear their reservation value,
 * the least each takes at that point of the season. Early the bars are high
 * and nobody signs; late they fall below what each side expected and the
 * cascade runs, from the top of the prestige order down: a team signs nobody
 * before its own point of the season. After the last race, teams that fold or
 * shrink release drivers, a team may sack a driver who disappointed it badly,
 * a top team left with a seat raids the midfield, a star left without one may
 * push someone out, and every seat left is filled by force, so no car starts a
 * season empty.
 *
 * Pure: plain figures in, the year's market and a log of the turns out. It
 * reads no rating: teams judge only what they can see.
 */

import type { Rng } from "../rng/types.js";
import {
  MARKET_CONSTANTS,
  type MarketConstants,
  type MemoryConstants,
  type NewChallengeConstants,
  type OpeningConstants,
  type PartnershipConstants,
  type PayOffConstants,
  type PoachingConstants,
  type PushOutConstants,
  type ReservationConstants,
  type ReturnConstants,
  type RookieAgeConstants,
  type SigningConstants,
} from "./constants.js";
import { sackOdds } from "./disappointment.js";
import { contractLength, contractOf, coversSeason } from "./market.js";
import { nationalityLeans } from "./nationality.js";
import type {
  Contract,
  Favourites,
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
  /** Its place in the Constructors' Championship so far; none for a team not in it. */
  readonly place?: number;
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
  /** Each driver's nationality, a country code; teams and drivers lean toward their own (`nationalityLeans`). */
  readonly nationalities?: Readonly<Record<string, string>>;
  /** Each team's base next season, a country code: its nationality to the market. */
  readonly teamBases?: Readonly<Record<string, string>>;
  /** The base of each team's engine next season, as `teamBases`. */
  readonly engineBases?: Readonly<Record<string, string>>;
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
   * The season's teams that race on with fewer cars or more (`seasonCarCuts`,
   * `seasonExtraCars`). Each signs for the `seats` it has now until it announces
   * after `afterRace` races; then it runs what `teams` gives it, signing for a
   * seat gained from that tick on, and releasing whoever no longer fits.
   */
  readonly carChanges?: readonly FoldingTeam[];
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

/** A team folding at the end of this season, or changing how many cars it runs: its cars this season, and when it says so. */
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
  /** What the team added for a driver of its own nationality, or its engine's; 0 for anyone else. */
  readonly home: number;
  /** What the driver added to the prestige of a team of his nationality, in prestige points; 0 for any other. */
  readonly homeTeam: number;
  /** What a junior partnership added or took off (a veteran at a junior, a junior's driver at another top team); 0 for anyone else. */
  readonly partnership: number;
  /** What the team took off a driver it sacked or paid off in an earlier season; 0 for anyone else. */
  readonly memory: number;
  /** What a top team took off a second number one (`numberOnes`); 0 for anyone else. */
  readonly numberOne: number;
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
  /**
   * How his own team kept him from the others: by answering the offer of a
   * rival, `teamId`, or on the claim of its senior team, `teamId`; null for anyone else.
   */
  readonly kept: { readonly by: "answer" | "claim"; readonly teamId: string } | null;
}

/**
 * A top team that wanted a driver under contract and did not get him: it could
 * not buy him out this season, or was not signing yet.
 */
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

/** A driver who would have said yes to a team not signing yet, his bar at or under its prestige. */
export interface Sounding {
  readonly driverId: string;
  readonly teamId: string;
}

/** From when a team signed: the first tick at or past its point of the season, else the season's end. */
export interface TeamOpening {
  readonly teamId: string;
  readonly afterRace: number;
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
  /** Each top team's approach for a driver under contract it did not get, in the order made. */
  readonly approaches: readonly Approach[];
  /** Whom each team not signing yet sounded out and could have had, in the order made. */
  readonly soundings: readonly Sounding[];
  /** Whom each team with a seat open after the tick would most want, most prestigious team first; read by no signing. */
  readonly favourites: readonly Favourites[];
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
   * `fedUpShare`, never its own best-reputed driver. When a star pushed him out, the star, whom it signed.
   */
  readonly replacement: string | null;
  readonly fedUp: boolean;
  /** How far the star who pushed him out stood above him, in reputation points; null if nobody did. */
  readonly pushedOutBy: number | null;
  readonly odds: number;
}

/** A driver under contract paid off at a tick: by a top team for a much better free one, or by a senior team for its junior's. */
export interface PayOff {
  readonly afterRace: number;
  readonly teamId: string;
  readonly driverId: string;
  /** Whom the team signed in his place. */
  readonly replacement: string;
  /** The full junior the replacement raced for, when he took the seat from there; null for a free driver. */
  readonly promotedFrom: string | null;
  /**
   * How far above him the team scored the replacement, his disappointment
   * counted, or how much better reputed its junior's driver was; and the odds that gave.
   */
  readonly gap: number;
  readonly odds: number;
}

/** The year's market after its season, and how it got there. */
export interface SeasonMarket {
  readonly market: MarketState;
  /** Each tick in race order. */
  readonly ticks: readonly TickLog[];
  /** When each team started to sign, in the order they did. */
  readonly openings: readonly TeamOpening[];
  /** Drivers under contract sacked at the end: for disappointing, in id order, then those pushed out. */
  readonly sackings: readonly Sacking[];
  /** Drivers paid off during the season, in the order it happened. */
  readonly payOffs: readonly PayOff[];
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

/**
 * The chance a driver `seasons` in a row at his team wants a new challenge,
 * growing faster with each season for one who has `won` a title with it.
 */
export function challengeOdds(
  seasons: number,
  won: boolean,
  constants: NewChallengeConstants,
): number {
  if (seasons < constants.from) {
    return 0;
  }
  const perSeason = constants.perSeason + (won ? constants.titlePerSeason : 0);
  return Math.min(constants.most, constants.odds + perSeason * (seasons - constants.from));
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
  return risingOdds(gap, constants.qualityFrom, constants.qualityFull, constants.odds);
}

/**
 * The chance a top team pays off a driver, 0-1, for a free one `gap`
 * reputation points above him: 0 up to `gapFrom`, rising in a straight line
 * to `odds` at `gapFull`.
 */
export function payOffOdds(gap: number, constants: PayOffConstants): number {
  return risingOdds(gap, constants.gapFrom, constants.gapFull, constants.odds);
}

/** The chance a full junior's driver `lead` points better reputed than his senior team's weakest takes his seat, 0-1. */
export function takeoverOdds(lead: number, constants: PartnershipConstants["takeover"]): number {
  return risingOdds(lead, constants.leadFrom, constants.leadFull, constants.odds);
}

/** What a free driver `gap` points above one in a seat adds to the odds of that one's sacking, 0-1. */
export function pushOutOdds(gap: number, constants: PushOutConstants): number {
  return risingOdds(gap, constants.gapFrom, constants.gapFull, constants.odds);
}

/**
 * The share of the season from which a team signs: `place` in the prestige
 * order of `count` teams, 0 the top, moved by its uniform `draw`.
 */
export function openingShare(
  place: number,
  count: number,
  draw: number,
  constants: OpeningConstants,
): number {
  const down = count > 1 ? place / (count - 1) : 0;
  return (
    constants.top + (constants.bottom - constants.top) * down + constants.spread * (2 * draw - 1)
  );
}

/** What a team takes off a driver it let go, signing in the season `year`: 0 if it never did. */
export function memoryPenalty(
  former: FormerTeam | undefined,
  year: number,
  constants: MemoryConstants,
): number {
  return former?.letGo === undefined
    ? 0
    : constants.penalty * constants.keep ** Math.max(0, year - former.letGo - 1);
}

/** 0 up to `from`, then a straight line to `odds` at `full` and past it. */
function risingOdds(gap: number, from: number, full: number, odds: number): number {
  if (gap <= from) {
    return 0;
  }
  return full <= from ? odds : odds * Math.min(1, (gap - from) / (full - from));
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
 *    A team changing its cars signs for those it has until it announces, then
 *    for next season's: cutting one, it keeps its owner and its best-reputed,
 *    the rest released.
 * 1. At the first tick, each owner-driver holds a seat at his own team, his
 *    contract elsewhere cut, for one season at a time.
 * 2. At the first tick at or past `retirementShare` of the season, a
 *    contracted driver who cannot race next season retires: the contract is
 *    cut to end this season. So does one without a drive in `retiring`. A
 *    contracted one may hold it back until after the last race
 *    (`lateRetirementOdds`), his seat looking taken until then.
 * 3. At every tick, teams take turns in pecking order. A team offers its
 *    open seats to the drivers it scores at or above its bar, best first, its
 *    premium never lifting the bar past the best score free to join it; a
 *    driver signs the first offer at or above his. Each side expects only
 *    whom it could have: a team ranks the free drivers by its own score, less
 *    the renewal bonus, and a driver the open seats by prestige less what he
 *    asks extra of a team, a former one (`returnReluctance`) or one talked of
 *    as folding (`foldTalk`, `reluctance`); neither counts one he or it may
 *    not sign, and his premium never lifts his bar past the best open seat.
 *    A team's score (`scorer`) is reputation, plus the renewal bonus for its own
 *    expiring driver and its leans, less his disappointment, a young rookie's
 *    `rookiePenalty`, the `memory` of letting him go and, for a second number
 *    one, `numberOnes`. A driver who wants a new challenge never signs
 *    with his own team and drops his bar by `discount`; from `movesFrom` of
 *    the season any team may sign him, its opening or not, and one still free
 *    at `givesUp` drops the idea. One of the top
 *    `topTeams` may also offer for a driver under contract to a team outside
 *    them `gap` below it, at its bar plus `premium`: if his draw is under the
 *    `buyoutOdds` of his lead over the best free driver it could sign instead,
 *    he is poached, else the approach is logged. One of the top
 *    `payOff.topTeams` with no open seat may pay off its weakest driver held
 *    into next season, never an owner, to sign the best free one who would
 *    come and is `payOff.leadFrom` better reputed, if his draw is under the
 *    `payOffOdds` of the gap between their scores; he is on the market from the next
 *    tick and never signs with it again this season. A full junior's senior
 *    does the same for the junior's best driver, under contract there or not,
 *    at the `takeoverOdds` of how much better reputed he is.
 *    A free driver about to sign is renewed by his own team instead, open or
 *    not, if it wants him most of the free drivers and its prestige, lifted by
 *    `answer` near the top of the championship, is no less than the rival's.
 *    A driver a full junior's senior team claims (`claimOn`) signs for those
 *    two only, and the junior renews him a season at a time.
 *    A team before its `openingShare` of the season does none of this: it only
 *    sounds drivers out, which the tick logs.
 * 4. After the last race: the folds announced late, steps 1 and 2 if no
 *    tick ran them, and the retirements held back; a team that
 *    folds without announcing releases its drivers, one with more contracts than cars keeps its
 *    owner and then its best-reputed; then the sackings: a driver who raced
 *    this season for the team holding him into the next may be sacked, at
 *    the `sackOdds` of his disappointment, never an owner and never signed
 *    back by that team this season.
 * 5. The top teams with a seat open sign first: a driver bought out as at a
 *    tick, each target's draw tried best first and, all failing, the last one
 *    `clearLead` ahead of the best free driver; else the best free. Then each
 *    free driver better than any seat still open to him may push out a team's
 *    weakest driver who raced for it this season, a deal just renewed
 *    included, at `pushOutOdds` on top of his `sackOdds`: the team signs him
 *    in the same move, claimed drivers renewed before that. Then every seat left is signed, every bar down: teams in
 *    pecking order, best score first.
 *
 * The draws are made up front: the teams' nudges, kept all season, then each
 * expiring driver's renewal draw and each free driver's patience, then a new
 * challenge for each expiring driver long enough at his team and in the
 * grid's `topShare` by reputation with a seat elsewhere to go to, each driver's
 * buy-out draw, each contracted driver's pay-off draw, whether each contracted driver
 * retiring holds it back, and how far each team's opening moves, all in id
 * order, so none depends on the order the inputs are listed in; a chance of 0
 * draws nothing. Contract lengths follow in the order signed, the sackings before the end's fill; a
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
  // A team cutting or adding a car runs what it has now until it says so.
  const changing = [...(inputs.carChanges ?? [])].sort((a, b) => byId(a.teamId, b.teamId));
  for (const { teamId, seats } of changing) {
    racing.set(teamId, { seats });
  }
  const openSeats = (teamId: string) =>
    Math.max(0, (racing.get(teamId)?.seats ?? 0) - holders(teamId).length);
  const isFree = (driverId: string) => !heldNext.has(driverId);
  // How crowded a nationality is comes from the teams that do race next season, not those folding.
  const nationality = nationalityLeans(
    {
      drivers: inputs.nationalities ?? {},
      teams: inputs.teamBases ?? {},
      engines: inputs.engineBases ?? {},
    },
    inputs.teams.map((team) => team.teamId),
    next,
    constants.nationality,
  );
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
  /** Whether a driver has won a title with a team, in an earlier season, real or the run's. */
  const wonWith = (driverId: string, teamId: string | undefined) =>
    (state.formerTeams[driverId]?.[teamId ?? ""]?.titles ?? 0) > 0;
  /** Whether another team has a seat open for next season that a new challenge could be. */
  const hasElsewhere = (driverId: string) =>
    [...racing.keys()].some(
      (id) => id !== ownTeam(driverId) && !wonWith(driverId, id) && openSeats(id) > 0,
    );
  // The grid's best reputed as the season opens: only they are sure enough of a seat to want one.
  const opened = ticks[0]?.drivers ?? drivers;
  const grid = [...racedFor.keys()].sort(
    (a, b) => (opened[b] ?? 0) - (opened[a] ?? 0) || byId(a, b),
  );
  const sought = new Set(grid.slice(0, Math.ceil(constants.newChallenge.topShare * grid.length)));
  // An owner's next seat is his own team's, wherever he raced this season.
  const owners = new Set(inputs.owners.map((owner) => owner.driverId));
  const wantsOut = new Set<string>();
  for (const driverId of poolIds) {
    if (!sought.has(driverId) || owners.has(driverId) || !hasElsewhere(driverId)) {
      continue;
    }
    const won = wonWith(driverId, ownTeam(driverId));
    const odds = challengeOdds(tenure(driverId), won, constants.newChallenge);
    if (renewalDraws.has(driverId) && odds > 0 && rng.next() < odds) {
      wantsOut.add(driverId);
    }
  }
  /** The team that sacked a driver or paid him off this season. */
  const sackedBy = new Map<string, string>();
  /** Reputation at the reading the market stands at. */
  let reputationNow = (driverId: string): number => drivers[driverId] ?? 0;
  /**
   * The full partnership whose senior team claims a driver of its junior: near
   * enough its own weakest, with a seat at the junior or a contract for one.
   */
  const claimOn = (driverId: string): Partnership | undefined => {
    const from = ownTeam(driverId);
    const partnership = (inputs.partnerships ?? []).find(
      ({ juniorId, kind }) => juniorId === from && kind === "full",
    );
    if (partnership === undefined || !racing.has(partnership.juniorId) || wantsOut.has(driverId)) {
      return undefined;
    }
    const held = contractOf(contracts, driverId, next)?.teamId;
    if (held === undefined ? openSeats(partnership.juniorId) <= 0 : held !== from) {
      return undefined;
    }
    const { within, after, perSeason } = constants.partnerships.claim;
    const past = Math.max(0, (inputs.seasonsRaced?.[driverId] ?? 0) - after);
    const seniors = [...racedFor]
      .filter(([, teamId]) => teamId === partnership.seniorId)
      .map(([id]) => reputationNow(id));
    return seniors.length > 0 &&
      reputationNow(driverId) >= Math.min(...seniors) - within + perSeason * past
      ? partnership
      : undefined;
  };
  /**
   * Whether a team may sign the driver: never one who wants a new challenge
   * when it is his own or he has won a title with it, one it let go, or one
   * another's senior team claims.
   */
  const willJoin = (teamId: string, driverId: string) => {
    if (
      (wantsOut.has(driverId) && (ownTeam(driverId) === teamId || wonWith(driverId, teamId))) ||
      sackedBy.get(driverId) === teamId
    ) {
      return false;
    }
    const claim = claimOn(driverId);
    return claim === undefined || teamId === claim.juniorId || teamId === claim.seniorId;
  };
  /** Each driver's buy-out draw: bought out by a team when under its `buyoutOdds`. */
  const buyoutDraws = new Map<string, number>();
  if (poaching.odds > 0) {
    for (const driverId of poolIds) {
      buyoutDraws.set(driverId, rng.next());
    }
  }
  /**
   * The drivers a team holds into next season on a contract already running,
   * and the draw each is paid off under (`payOffOdds`, `takeoverOdds`).
   */
  const payOffDraws = new Map<string, number>();
  if (constants.payOff.odds > 0 || constants.partnerships.takeover.odds > 0) {
    for (const driverId of poolIds) {
      const held = contractOf(contracts, driverId, next);
      if (held !== undefined && held.firstSeason <= year) {
        payOffDraws.set(driverId, rng.next());
      }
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

  /** How far each team's point to start signing moves, a uniform draw. */
  const openingDraws = new Map<string, number>();
  if (constants.opening.spread > 0) {
    for (const teamId of [...racing.keys()].sort(byId)) {
      openingDraws.set(teamId, rng.next());
    }
  }

  /** A reading as the market orders it: teams by prestige, drivers by reputation. */
  const viewOf = (reading: MarketReading) => {
    const reputation = (driverId: string) => reading.drivers[driverId] ?? 0;
    const prestiges = new Map(reading.teams.map((team) => [team.teamId, team.prestige]));
    return {
      reading,
      reputation,
      prestige: (teamId: string) => prestiges.get(teamId) ?? 0,
      ranked: [...poolIds].sort((a, b) => reputation(b) - reputation(a) || byId(a, b)),
      byPrestige: reading.teams
        .filter((team) => racing.has(team.teamId))
        .sort((a, b) => b.prestige - a.prestige || byId(a.teamId, b.teamId))
        .map((team) => team.teamId),
    };
  };
  type View = ReturnType<typeof viewOf>;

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
  /** The teams that are full juniors to a team. */
  const fullJuniorsOf = (teamId: string) =>
    new Set(
      partnerships
        .filter((partnership) => partnership.seniorId === teamId && partnership.kind === "full")
        .map((partnership) => partnership.juniorId),
    );
  const young = (driverId: string) =>
    (inputs.seasonsRaced?.[driverId] ?? 0) < constants.partnerships.youngSeasons;

  /** What a full junior takes off a driver for the seasons he has raced. */
  const veteranPenalty = (driverId: string) => {
    const { after, perSeason, most } = constants.partnerships.veteran;
    return Math.min(most, perSeason * Math.max(0, (inputs.seasonsRaced?.[driverId] ?? 0) - after));
  };

  /**
   * How a team scores a driver at a reading, and each term in it, as the
   * contracts stand; `leaving` is a driver it holds and would drop for him.
   * `value` is the score without the renewal bonus: what it expects to get.
   */
  const scorer = (teamId: string, view: View, leaving: string | null = null) => {
    const { reading, reputation } = view;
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
    const home = (driverId: string) => nationality.team(teamId, driverId);
    const top = new Set(view.byPrestige.slice(0, constants.partnerships.topTeams));
    const lean = constants.partnerships;
    const partnership = (driverId: string) => {
      const from = ownTeam(driverId);
      let total = 0;
      if (junior !== undefined) {
        total += young(driverId) ? lean.youth * juniorShare : 0;
        if (junior.kind === "full") {
          total += from === junior.seniorId ? lean.demotion : -veteranPenalty(driverId);
        }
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
    const memory = (driverId: string) =>
      memoryPenalty(state.formerTeams[driverId]?.[teamId], year, constants.memory);
    const { numberOnes } = constants;
    const stars = new Set(view.ranked.slice(0, numberOnes.topDrivers));
    const held = view.byPrestige.slice(0, numberOnes.topTeams).includes(teamId)
      ? holders(teamId).filter((driverId) => stars.has(driverId) && driverId !== leaving)
      : [];
    const ownJuniors = fullJuniorsOf(teamId);
    /** A second top driver, unless he and the first both race for the team already, or he for its full junior. */
    const numberOne = (driverId: string) => {
      if (!stars.has(driverId) || ownJuniors.has(ownTeam(driverId) ?? "")) {
        return 0;
      }
      const others = held.filter(
        (star) => star !== driverId && !(ownTeam(driverId) === teamId && ownTeam(star) === teamId),
      );
      if (others.length === 0) {
        return 0;
      }
      const lesser = Math.min(reputation(driverId), Math.max(...others.map(reputation)));
      return numberOnes.penalty + numberOnes.perPoint * Math.max(0, lesser - numberOnes.from);
    };
    const value = (driverId: string) =>
      reputation(driverId) -
      penalty(driverId) -
      youth(driverId) +
      home(driverId) +
      partnership(driverId) -
      memory(driverId) -
      numberOne(driverId);
    return {
      bonus,
      penalty,
      youth,
      home,
      partnership,
      memory,
      numberOne,
      value,
      score: (driverId: string) => value(driverId) + bonus(driverId),
    };
  };

  /** How long a contract a team signs a driver for: a star at a top team, and a junior's rookie, on their own weights. */
  const lengthOf = (teamId: string, driverId: string, view: View) => {
    const { topTeams, topDrivers, lengthWeights } = constants.starDeals;
    if (
      view.byPrestige.slice(0, topTeams).includes(teamId) &&
      view.ranked.slice(0, topDrivers).includes(driverId)
    ) {
      return contractLength(rng, { ...constants, contractLengthWeights: lengthWeights });
    }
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
    view: View,
    free: readonly string[],
    bars: { teamBar: number; driverBar: number; prestige: number },
    poachedFrom: string | null = null,
    promotedFrom: string | null = null,
    kept: Pick["kept"] = null,
  ) => {
    const reputation = view.reputation(driverId);
    // Read before he is on the team's books, as it judged him.
    const terms = scorer(teamId, view);
    // A claimed driver is kept a season at a time, so his senior team is asked again each year.
    const lastSeason = kept?.by === "claim" ? next : next + lengthOf(teamId, driverId, view) - 1;
    const renewing = poachedFrom === null && ownTeam(driverId) === teamId;
    add({ driverId, teamId, firstSeason: next, lastSeason, signedAt: reputation });
    log(afterRace, renewing ? "renewed" : "signed", driverId, teamId, lastSeason);
    const top = free[0];
    picks.push({
      afterRace,
      teamId,
      driverId,
      reputation,
      prestige: bars.prestige,
      bonus: terms.bonus(driverId),
      penalty: terms.penalty(driverId),
      youth: terms.youth(driverId),
      home: terms.home(driverId),
      homeTeam: nationality.driver(teamId, driverId),
      partnership: terms.partnership(driverId),
      memory: terms.memory(driverId),
      numberOne: terms.numberOne(driverId),
      teamBar: barOrNull(bars.teamBar),
      driverBar: barOrNull(bars.driverBar),
      passedOver: top !== undefined && top !== driverId ? top : null,
      poachedFrom,
      promotedFrom,
      kept,
    });
  };
  /** A junior renews the drivers its senior team claims, best first, before it looks at anyone else. */
  const keepClaimed = (afterRace: number, teamId: string, prestige: number, view: View) => {
    for (const driverId of view.ranked) {
      const claim = isFree(driverId) ? claimOn(driverId) : undefined;
      if (claim?.juniorId === teamId && willJoin(teamId, driverId)) {
        const bars = {
          teamBar: Number.NEGATIVE_INFINITY,
          driverBar: Number.NEGATIVE_INFINITY,
          prestige,
        };
        const kept = { by: "claim", teamId: claim.seniorId } as const;
        sign(afterRace, teamId, driverId, view, view.ranked.filter(isFree), bars, null, null, kept);
      }
    }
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

  /** Releases whoever a team holds past the cars it runs: its owner stays, then its best-reputed. */
  const releaseExcess = (afterRace: number, teamId: string, reputation: (id: string) => number) => {
    const owner = owned.get(teamId);
    const kept = holders(teamId).sort(
      (a, b) =>
        Number(b === owner) - Number(a === owner) || reputation(b) - reputation(a) || byId(a, b),
    );
    for (const driverId of kept.slice(racing.get(teamId)?.seats ?? 0)) {
      cut(driverId);
      log(afterRace, "released", driverId, teamId, year);
    }
  };

  // Cars cut or added: from its announcement a team runs next season's.
  const changesAnnounced = new Set<string>();
  const announceCarChanges = (afterRace: number, reputation: (id: string) => number) => {
    for (const change of changing) {
      const { teamId } = change;
      if (change.afterRace > afterRace || changesAnnounced.has(teamId)) {
        continue;
      }
      changesAnnounced.add(teamId);
      racing.set(teamId, {
        seats: inputs.teams.find((team) => team.teamId === teamId)?.seats ?? 0,
      });
      releaseExcess(afterRace, teamId, reputation);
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

  /**
   * The drivers under contract next season a top team could buy out: only out
   * of a team `gap` below it, never another top team, nor an owner of his own.
   */
  const buyable = (teamId: string, view: View) => {
    const top = view.byPrestige.slice(0, poaching.topTeams);
    return top.includes(teamId)
      ? view.ranked.filter((driverId) => {
          const held = contractOf(contracts, driverId, next);
          return (
            held !== undefined &&
            held.teamId !== teamId &&
            !top.includes(held.teamId) &&
            owned.get(held.teamId) !== driverId &&
            willJoin(teamId, driverId) &&
            view.prestige(teamId) >= view.prestige(held.teamId) + poaching.gap
          );
        })
      : [];
  };
  /** The drivers a team may sign, as it values them, best first. */
  const valued = (
    driverIds: readonly string[],
    teamId: string,
    value: (driverId: string) => number,
  ) =>
    driverIds
      .filter((driverId) => willJoin(teamId, driverId))
      .map((driverId) => ({ driverId, value: value(driverId) }))
      .sort((a, b) => b.value - a.value || byId(a.driverId, b.driverId));

  // The ticks.
  const openings = new Map<string, number>();
  const tickLogs: TickLog[] = [];
  const payOffs: PayOff[] = [];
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
    announceCarChanges(afterRace, (driverId) => tick.drivers[driverId] ?? 0);
    // Released at this tick, for any reason: on the market from the next one.
    const releasedNow = new Set(
      events
        .filter((e) => e.year === year && e.kind === "released" && e.afterRace === afterRace)
        .map((e) => e.driverId),
    );
    const onMarket = (driverId: string) => isFree(driverId) && !releasedNow.has(driverId);
    const view = viewOf(tick);
    const { ranked } = view;
    reputationNow = view.reputation;
    const payers = new Set(view.byPrestige.slice(0, constants.payOff.topTeams));
    const signing = new Set(
      view.byPrestige.filter((teamId, place) => {
        const draw = openingDraws.get(teamId) ?? 0.5;
        return share >= openingShare(place, view.byPrestige.length, draw, constants.opening);
      }),
    );
    for (const teamId of signing) {
      if (!openings.has(teamId)) {
        openings.set(teamId, afterRace);
      }
    }
    // Nobody has signed him by now: he is on the market like any other, his own team's too.
    if (share >= constants.newChallenge.givesUp) {
      for (const driverId of [...wantsOut].filter(isFree)) {
        wantsOut.delete(driverId);
      }
    }
    /** A driver after a new challenge moves early, so a team signs him before its opening. */
    const movesNow = (driverId: string) =>
      wantsOut.has(driverId) && share >= constants.newChallenge.movesFrom;
    const approaches = new Map<string, Approach>();
    const soundings: Sounding[] = [];
    /**
     * The drivers a senior team may call up out of a contract with its full
     * junior: racing for the junior and held by it next season, never its owner.
     */
    const callable = (teamId: string) => {
      const juniors = fullJuniorsOf(teamId);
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
    /** What a driver asks of a team on top of any other; less than nothing of one of his nationality. */
    const reluctance = (teamId: string, driverId: string) =>
      (ownTeam(driverId) === teamId
        ? 0
        : returnReluctance(state.formerTeams[driverId]?.[teamId], next, constants.returns)) +
      foldReluctance(teamId, afterRace) -
      nationality.driver(teamId, driverId);
    /** What each open seat a driver could take is worth to him, best first. */
    const worthTo = (
      driverId: string,
      seats: readonly { readonly teamId: string; readonly prestige: number }[],
    ) =>
      seats
        .filter((seat) => willJoin(seat.teamId, driverId))
        .map((seat) => seat.prestige - reluctance(seat.teamId, driverId))
        .sort((a, b) => b - a);
    /**
     * The least prestige a free driver takes from a team, the `rank`-th best
     * free expecting the `rank`-th best of the open `seats` he could take.
     */
    const driverBarOf = (
      teamId: string,
      driverId: string,
      rank: number,
      seats: readonly { readonly teamId: string; readonly prestige: number }[],
    ) => {
      const worth = worthTo(driverId, seats);
      const expected = worth[rank];
      if (expected === undefined) {
        return Number.NEGATIVE_INFINITY;
      }
      const capped = Math.min(driverPremium(driverId), (worth[0] ?? expected) - expected);
      const discount = wantsOut.has(driverId) ? constants.newChallenge.discount : 0;
      return expected + capped - discount + reluctance(teamId, driverId);
    };
    /** Whom a full team would drop first: its lowest-scored driver on a running contract, never an owner. */
    const weakestOf = (teamId: string, own: ReturnType<typeof scorer>) =>
      holders(teamId)
        .filter((driverId) => payOffDraws.has(driverId) && owned.get(teamId) !== driverId)
        .sort((a, b) => own.value(a) - own.value(b) || byId(a, b))[0];
    const payOff = (paid: Omit<PayOff, "afterRace">) => {
      cut(paid.driverId);
      sackedBy.set(paid.driverId, paid.teamId);
      releasedNow.add(paid.driverId);
      log(afterRace, "paidOff", paid.driverId, paid.teamId, year);
      payOffs.push({ afterRace, ...paid });
    };
    /** The best driver of a full team's full junior takes its weakest one's seat, out of a contract there or free. */
    const takeOverWeakest = (teamId: string, prestige: number) => {
      const juniors = fullJuniorsOf(teamId);
      const weakest = weakestOf(teamId, scorer(teamId, view));
      if (juniors.size === 0 || weakest === undefined) {
        return;
      }
      const bound = new Set(callable(teamId));
      const rivals = ranked.filter(
        (driverId) =>
          bound.has(driverId) || (juniors.has(ownTeam(driverId) ?? "") && onMarket(driverId)),
      );
      const best = valued(rivals, teamId, scorer(teamId, view, weakest).value)[0]?.driverId;
      if (best === undefined) {
        return;
      }
      const gap = view.reputation(best) - view.reputation(weakest);
      const odds = takeoverOdds(gap, constants.partnerships.takeover);
      if (!((payOffDraws.get(weakest) ?? 1) < odds)) {
        return;
      }
      const promotedFrom = ownTeam(best) ?? null;
      payOff({ teamId, driverId: weakest, replacement: best, promotedFrom, gap, odds });
      const from = cut(best)?.teamId ?? null;
      if (from !== null) {
        log(afterRace, "promoted", best, from, year);
      }
      const bars = {
        teamBar: Number.NEGATIVE_INFINITY,
        driverBar: Number.NEGATIVE_INFINITY,
        prestige,
      };
      sign(afterRace, teamId, best, view, ranked.filter(onMarket), bars, null, from);
    };
    /** A full top team swaps its weakest driver for the best free one who would come. */
    const payOffWeakest = (teamId: string, prestige: number) => {
      const own = scorer(teamId, view);
      const weakest = weakestOf(teamId, own);
      if (weakest === undefined) {
        return;
      }
      const free = ranked.filter(onMarket);
      const seats = ladderOf(view.prestige, teamId);
      const barOf = (driverId: string) =>
        driverBarOf(teamId, driverId, free.indexOf(driverId), seats);
      const star = valued(free, teamId, scorer(teamId, view, weakest).value).find(
        ({ driverId }) =>
          view.reputation(driverId) - view.reputation(weakest) >= constants.payOff.leadFrom &&
          prestige >= barOf(driverId),
      );
      if (star === undefined) {
        return;
      }
      const gap = star.value - own.value(weakest);
      const odds = payOffOdds(gap, constants.payOff);
      if (!((payOffDraws.get(weakest) ?? 1) < odds)) {
        return;
      }
      const replacement = star.driverId;
      const driverBar = barOf(replacement);
      const teamBar = own.value(weakest) + constants.payOff.gapFrom;
      payOff({ teamId, driverId: weakest, replacement, promotedFrom: null, gap, odds });
      sign(afterRace, teamId, replacement, view, free, { teamBar, driverBar, prestige });
    };

    /**
     * The driver's own team when it would answer another's offer: it has a
     * seat, he is the free driver it wants most, and he prefers it, its
     * championship place this season and his nationality counted.
     */
    const answering = (teamId: string, driverId: string, prestige: number, free: string[]) => {
      const own = ownTeam(driverId);
      if (own === undefined || own === teamId || openSeats(own) <= 0) {
        return undefined;
      }
      if (valued(free, own, scorer(own, view).score)[0]?.driverId !== driverId) {
        return undefined;
      }
      const place = view.reading.teams.find((each) => each.teamId === own)?.place;
      const { leading, second } = constants.answer;
      const lift = place === 1 ? leading : place === 2 ? second : 0;
      const asIfHis = (id: string) => nationality.driver(id, driverId);
      return view.prestige(own) + lift + asIfHis(own) >= prestige + asIfHis(teamId)
        ? own
        : undefined;
    };

    /**
     * Whom each team with a seat open would most want, for the reader: the
     * free drivers it scores best who can expect no seat better than its own
     * by more than `reach`, each at `teamsPerDriver` teams at most.
     */
    const favouritesNow = (): Favourites[] => {
      const { names, teamsPerDriver, reach } = constants.favourites;
      const free = ranked.filter(isFree);
      const rank = new Map(free.map((driverId, index) => [driverId, index]));
      const seats = ladderOf(view.prestige);
      const named = new Map<string, number>();
      return view.byPrestige
        .filter((teamId) => openSeats(teamId) > 0)
        .map((teamId) => {
          const open = openSeats(teamId);
          const within = (driverId: string) => {
            const expected = worthTo(driverId, seats)[rank.get(driverId) ?? 0];
            return (
              expected === undefined ||
              expected + reluctance(teamId, driverId) <= view.prestige(teamId) + reach
            );
          };
          const driverIds: string[] = [];
          const staying: string[] = [];
          let wanted = 0;
          for (const { driverId } of valued(free, teamId, scorer(teamId, view).score)) {
            if (wanted >= open && driverIds.length >= names) {
              break;
            }
            if (!within(driverId)) {
              continue;
            }
            wanted += 1;
            if (ownTeam(driverId) === teamId) {
              if (wanted <= open) {
                staying.push(driverId);
              }
            } else if (driverIds.length < names && (named.get(driverId) ?? 0) < teamsPerDriver) {
              driverIds.push(driverId);
              named.set(driverId, (named.get(driverId) ?? 0) + 1);
            }
          }
          return { afterRace, teamId, driverIds, staying };
        });
    };

    for (const turn of turnOrder(tick)) {
      const { teamId, prestige } = turn;
      const waiting = !signing.has(teamId);
      if (!waiting) {
        keepClaimed(afterRace, teamId, prestige, view);
      }
      if (!waiting && openSeats(teamId) === 0) {
        takeOverWeakest(teamId, prestige);
      }
      if (!waiting && payers.has(teamId) && openSeats(teamId) === 0) {
        payOffWeakest(teamId, prestige);
      }
      while (openSeats(teamId) > 0) {
        // Scored afresh for each seat: whom it has just signed can change what it wants next.
        const { score: scoreOf, value } = scorer(teamId, view);
        const scores = new Map(ranked.map((driverId) => [driverId, scoreOf(driverId)]));
        const score = (driverId: string) => scores.get(driverId) ?? 0;
        const free = ranked.filter(onMarket);
        const seats = ladderOf(view.prestige);
        const willing = valued(free, teamId, value);
        const expected = willing[seats.findIndex((seat) => seat.teamId === teamId)];
        // The premium never lifts the bar past the best free to join: else the top seat waits on nobody.
        const bestScore = Math.max(...willing.map(({ driverId }) => score(driverId)));
        const teamBar =
          expected === undefined
            ? Number.NEGATIVE_INFINITY
            : expected.value + Math.min(teamPremium, Math.max(0, bestScore - expected.value));
        const gapOf = (driverId: string) => value(driverId) - (willing[0]?.value ?? 0);
        const juniors = callable(teamId);
        const callUps = new Set(juniors.filter((driverId) => score(driverId) >= teamBar));
        const targets = new Set(
          buyable(teamId, view).filter(
            (driverId) =>
              !juniors.includes(driverId) && value(driverId) >= teamBar + poaching.premium,
          ),
        );
        const candidates = [
          ...free.filter((driverId) => score(driverId) >= teamBar && willJoin(teamId, driverId)),
          ...targets,
          ...callUps,
        ].sort((a, b) => score(b) - score(a) || byId(a, b));
        let signed = false;
        let sounded = 0;
        for (const driverId of candidates) {
          if (waiting && sounded >= openSeats(teamId)) {
            break;
          }
          if (callUps.has(driverId)) {
            if (waiting) {
              soundings.push({ driverId, teamId });
              sounded += 1;
              continue;
            }
            const fromTeam = cut(driverId)?.teamId ?? "";
            log(afterRace, "promoted", driverId, fromTeam, year);
            sign(
              afterRace,
              teamId,
              driverId,
              view,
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
            if (waiting || !((buyoutDraws.get(driverId) ?? 1) < odds)) {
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
              view,
              free,
              { teamBar, driverBar: view.prestige(fromTeam) + poaching.gap, prestige },
              fromTeam,
            );
            signed = true;
            break;
          }
          const driverBar = driverBarOf(teamId, driverId, free.indexOf(driverId), seats);
          if (prestige >= driverBar) {
            if (waiting && !movesNow(driverId)) {
              soundings.push({ driverId, teamId });
              sounded += 1;
              continue;
            }
            const own = answering(teamId, driverId, prestige, free);
            if (own === undefined) {
              sign(afterRace, teamId, driverId, view, free, { teamBar, driverBar, prestige });
            } else {
              const bars = {
                teamBar: Number.NEGATIVE_INFINITY,
                driverBar: prestige,
                prestige: view.prestige(own),
              };
              const kept = { by: "answer", teamId } as const;
              sign(afterRace, own, driverId, view, free, bars, null, null, kept);
            }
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
      soundings,
      favourites: favouritesNow(),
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
  const end = viewOf(inputs);
  const { reputation } = end;
  reputationNow = reputation;
  for (const teamId of end.byPrestige) {
    if (!openings.has(teamId)) {
      openings.set(teamId, rounds);
    }
  }
  const disappointment = (driverId: string) => inputs.disappointment?.[driverId] ?? 0;
  announceCarChanges(rounds, reputation);

  // Teams that fold or shrink.
  const teamIds = [
    ...new Set(contracts.filter((c) => coversSeason(c, next)).map((c) => c.teamId)),
  ].sort(byId);
  for (const teamId of teamIds) {
    releaseExcess(rounds, teamId, reputation);
  }

  // Sackings: a driver held into next season by the team he raced for this one.
  const sackings: Sacking[] = [];
  const freeAtEnd = (teamId: string, value: (driverId: string) => number) =>
    valued(end.ranked.filter(isFree), teamId, value);
  /**
   * Whom a top team could buy out for a seat open after the last race, best
   * first, with his lead over the best free driver: clearly ahead, and wanted more.
   */
  const raidTargets = (teamId: string, except: string | null = null) => {
    if (poaching.odds <= 0) {
      return [];
    }
    const { value, score } = scorer(teamId, end, except);
    const free = freeAtEnd(teamId, value).filter(({ driverId }) => driverId !== except);
    const best = free[0]?.value ?? 0;
    const bestScore = Math.max(...free.map(({ driverId }) => score(driverId)));
    return valued(buyable(teamId, end), teamId, value)
      .map((target) => ({ ...target, lead: target.value - best }))
      .filter(({ lead, driverId }) => lead >= poaching.premium && score(driverId) > bestScore);
  };
  type Target = ReturnType<typeof raidTargets>[number];
  /** The target who comes though every draw failed: the last clearly better than anyone free. */
  const sureTarget = (targets: readonly Target[]) =>
    targets.filter(({ lead }) => lead >= poaching.clearLead).at(-1);
  /**
   * Whom a team would expect in a driver's seat if it let him go: never him, nor
   * anyone it let go; the ranking's free driver, or a better one it is sure to buy out.
   */
  const replacementFor = (teamId: string, driverId: string): string | null => {
    const { value } = scorer(teamId, end, driverId);
    const free = freeAtEnd(teamId, value).filter((each) => each.driverId !== driverId);
    const expected = free[ladderOf(end.prestige, teamId).findIndex((s) => s.teamId === teamId)];
    const bought = sureTarget(raidTargets(teamId, driverId));
    return bought !== undefined && bought.value > (expected?.value ?? Number.NEGATIVE_INFINITY)
      ? bought.driverId
      : (expected?.driverId ?? null);
  };
  /** Each driver's one sacking draw, made when he first has a chance of it. */
  const sackDraws = new Map<string, number>();
  const sackDraw = (driverId: string) => {
    const draw = sackDraws.get(driverId) ?? rng.next();
    sackDraws.set(driverId, draw);
    return draw;
  };
  const sack = (driverId: string, sacking: Omit<Sacking, "driverId" | "disappointment">) => {
    cut(driverId);
    log(rounds, "sacked", driverId, sacking.teamId, year);
    sackedBy.set(driverId, sacking.teamId);
    sackings.push({ driverId, disappointment: disappointment(driverId), ...sacking });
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
    // Fed up or not, nobody drops the best driver he has for someone worse.
    const outshone = [...racedFor].some(
      ([mate, teamId]) => teamId === held.teamId && reputation(mate) > reputation(driverId),
    );
    const fedUpShare = outshone ? constants.disappointment.fedUpShare : 0;
    const odds =
      sackOdds(disappointment(driverId), constants.disappointment) * (fedUp ? fedUpShare : 1);
    if (odds <= 0 || sackDraw(driverId) >= odds) {
      continue;
    }
    sack(driverId, { teamId: held.teamId, replacement, fedUp, pushedOutBy: null, odds });
  }

  const order = turnOrder(inputs);
  const noBars = (prestige: number) => ({
    teamBar: Number.NEGATIVE_INFINITY,
    driverBar: Number.NEGATIVE_INFINITY,
    prestige,
  });
  /** Signs the best-scored free driver, every bar down; false when nobody is free to join. */
  const signBestFree = ({ teamId, prestige }: TeamTurn): boolean => {
    const { score, value } = scorer(teamId, end);
    const free = end.ranked.filter((id) => isFree(id) && willJoin(teamId, id));
    const best = valued(free, teamId, value).reduce<string | null>(
      (a, { driverId }) => (a === null || score(driverId) > score(a) ? driverId : a),
      null,
    );
    if (best === null) {
      return false;
    }
    sign(rounds, teamId, best, end, free, noBars(prestige));
    return true;
  };

  // The top teams' open seats first: a raid on the midfield, else the best free driver.
  const raiders = new Set(poaching.odds > 0 ? end.byPrestige.slice(0, poaching.topTeams) : []);
  for (const turn of order.filter(({ teamId }) => raiders.has(teamId))) {
    const { teamId, prestige } = turn;
    while (openSeats(teamId) > 0) {
      const targets = raidTargets(teamId);
      const bought =
        targets.find(
          ({ driverId, lead }) => (buyoutDraws.get(driverId) ?? 1) < buyoutOdds(lead, poaching),
        ) ?? sureTarget(targets);
      if (bought !== undefined) {
        const { driverId } = bought;
        const free = end.ranked.filter((id) => isFree(id) && willJoin(teamId, id));
        const from = cut(driverId)?.teamId ?? "";
        log(rounds, "poached", driverId, from, year);
        sign(rounds, teamId, driverId, end, free, noBars(prestige), from);
      } else if (!signBestFree(turn)) {
        break;
      }
    }
  }

  for (const { teamId, prestige } of order) {
    keepClaimed(rounds, teamId, prestige, end);
  }

  // Stars left without a seat, best first, each pushing out a weaker driver at the best team he can.
  const pushOut = (): boolean => {
    const free = end.ranked.filter(isFree);
    const seats = ladderOf(end.prestige);
    for (const star of free) {
      const best = seats.find((seat) => willJoin(seat.teamId, star));
      for (const { teamId, prestige } of order) {
        // Out of options: every seat open to him is at a lesser team than this one.
        if ((best !== undefined && best.prestige >= prestige) || !willJoin(teamId, star)) {
          continue;
        }
        const own = scorer(teamId, end);
        const weakest = holders(teamId)
          .filter((id) => ownTeam(id) === teamId && owned.get(teamId) !== id)
          .sort((a, b) => own.value(a) - own.value(b) || byId(a, b))[0];
        if (weakest === undefined) {
          continue;
        }
        // His disappointment counts once, in the sacking's odds.
        const gap =
          scorer(teamId, end, weakest).value(star) - own.value(weakest) - own.penalty(weakest);
        const pushed = pushOutOdds(gap, constants.pushOut);
        const odds = Math.min(
          1,
          sackOdds(disappointment(weakest), constants.disappointment) + pushed,
        );
        if (pushed <= 0 || sackDraw(weakest) >= odds) {
          continue;
        }
        sack(weakest, { teamId, replacement: star, fedUp: false, pushedOutBy: gap, odds });
        sign(rounds, teamId, star, end, free, noBars(prestige));
        return true;
      }
    }
    return false;
  };
  // Each one frees a driver who may push out another; it ends, as nobody new to a team can be pushed out.
  while (constants.pushOut.odds > 0 && pushOut()) {}

  // The forced fill: every bar down, every seat signed while anyone is free.
  let unfilled = 0;
  for (const turn of order) {
    while (openSeats(turn.teamId) > 0) {
      if (!signBestFree(turn)) {
        unfilled += openSeats(turn.teamId);
        break;
      }
    }
  }

  // The season's grid joins each driver's former teams, the champion's title with it.
  const formerTeams: Record<string, Readonly<Record<string, FormerTeam>>> = {
    ...state.formerTeams,
  };
  for (const [driverId, teamId] of [...racedFor].sort(([a], [b]) => byId(a, b))) {
    const titles =
      (formerTeams[driverId]?.[teamId]?.titles ?? 0) + (inputs.champion === driverId ? 1 : 0);
    const letGo = sackedBy.get(driverId) === teamId ? year : formerTeams[driverId]?.[teamId]?.letGo;
    const former: FormerTeam = { last: year, titles, ...(letGo === undefined ? {} : { letGo }) };
    formerTeams[driverId] = { ...formerTeams[driverId], [teamId]: former };
  }

  return {
    market: { ...state, contracts, events, retired, formerTeams },
    ticks: tickLogs,
    openings: [...openings].map(([teamId, afterRace]) => ({ teamId, afterRace })),
    sackings,
    payOffs,
    order,
    picks,
    unfilled,
    newChallenges: [...wantsOut],
    lateRetirements,
    partnerships,
  };
}
