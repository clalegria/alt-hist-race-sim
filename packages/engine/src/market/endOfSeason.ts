/**
 * The end-of-season market: after a season's last race, every seat of the
 * next season is filled. Teams sign in pecking order, prestige nudged at
 * random, each filling all its open seats before the next; a team ranks the
 * drivers it can sign by reputation, its own expiring drivers lifted by a
 * random renewal bonus. Then every seat left is filled by force, so no car
 * starts a season empty (`docs/design/era-advanced.md` §6).
 *
 * Pure: plain figures in, the year's market and a log of the turns out. It
 * reads no rating: teams judge only what they can see.
 */

import type { Rng } from "../rng/types.js";
import { MARKET_CONSTANTS, type MarketConstants, type SigningConstants } from "./constants.js";
import { contractLength, contractOf, coversSeason } from "./market.js";
import type { Contract, MarketEvent, MarketState, Seat } from "./types.js";

/** A team racing next season, as the market sees it. */
export interface MarketTeam {
  readonly teamId: string;
  /** How many cars it runs next season. */
  readonly seats: number;
  /** Its prestige after the season, on 1-100. */
  readonly prestige: number;
  /**
   * How far its season fell short of its prestige: its place in the
   * Constructors' Championship minus its place in the prestige order the
   * season opened with, so positive is worse than expected. 0 for a team
   * that did not race the season.
   */
  readonly shortfall: number;
}

/** What the end-of-season market reads about the season ending and the next one. */
export interface EndOfSeasonInputs {
  /** The season ending. */
  readonly year: number;
  /** How many races it ran, the stamp on every event the market logs. */
  readonly afterRace: number;
  /** Next season's teams. */
  readonly teams: readonly MarketTeam[];
  /**
   * Everyone who can race next season, under contract or not, with their
   * reputation after the season on 1-100. A contracted driver missing here
   * retires.
   */
  readonly drivers: Readonly<Record<string, number>>;
  /** Owner-drivers held to their own team next season, when both race it. */
  readonly owners: readonly Seat[];
}

/** One team's turn in the pecking order: its prestige and the random nudge to it. */
export interface TeamTurn {
  readonly teamId: string;
  readonly prestige: number;
  readonly nudge: number;
}

/** One seat a team signed in its turn, and why. */
export interface Pick {
  readonly teamId: string;
  readonly driverId: string;
  readonly reputation: number;
  /** What the team added for its own driver; 0 for anyone else. */
  readonly bonus: number;
  /** The best-reputed driver still free whom the team passed over, if it did. */
  readonly passedOver: string | null;
}

/** The year's market after its end of season, and how it got there. */
export interface EndOfSeason {
  readonly market: MarketState;
  /** The pecking order, first to sign first. */
  readonly order: readonly TeamTurn[];
  /** Every seat signed, in the order signed. */
  readonly picks: readonly Pick[];
  /** Seats left empty because nobody was free to sign. */
  readonly unfilled: number;
}

function byId(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** A renewal bonus for a team `shortfall` places below its prestige, from a uniform draw. */
export function renewalBonus(draw: number, shortfall: number, constants: SigningConstants): number {
  const lean = Math.max(constants.renewalMinLean, 1 + constants.renewalLeanPerPlace * shortfall);
  return constants.renewalBonus * draw ** lean;
}

/**
 * The end of season `inputs.year`: `state`, that year's market, with every
 * seat of the next season signed. In order:
 *
 * 1. A contracted driver who cannot race next season retires: the contract
 *    is cut to end this season.
 * 2. Each owner-driver holds a seat at his own team, his contract elsewhere
 *    cut, for one season at a time.
 * 3. A team that folds releases its drivers; one with more contracts than
 *    cars keeps its owner, then its best-reputed, and releases the rest.
 * 4. Teams sign in pecking order, each filling all its seats.
 *
 * Every draw is made up front, teams and then drivers in id order, so none
 * depends on the order the inputs are listed in. Contract lengths follow, in
 * the order signed.
 */
export function endOfSeason(
  state: MarketState,
  inputs: EndOfSeasonInputs,
  rng: Rng,
  constants: MarketConstants = MARKET_CONSTANTS,
): EndOfSeason {
  const { year, afterRace, drivers } = inputs;
  const next = year + 1;
  const contracts: Contract[] = [...state.contracts];
  const events: MarketEvent[] = [...state.events];
  const log = (kind: MarketEvent["kind"], driverId: string, teamId: string, lastSeason: number) =>
    events.push({ year, afterRace, kind, driverId, teamId, lastSeason });
  /** Ends a contract with this season; the one in force next season, if any. */
  const cut = (driverId: string): Contract | undefined => {
    const index = contracts.findIndex((c) => c.driverId === driverId && coversSeason(c, next));
    const contract = contracts[index];
    if (contract === undefined) {
      return undefined;
    }
    if (contract.firstSeason > year) {
      contracts.splice(index, 1);
    } else {
      contracts[index] = { ...contract, lastSeason: year };
    }
    return contract;
  };
  const reputation = (driverId: string) => drivers[driverId] ?? 0;
  const holders = (teamId: string) =>
    contracts.filter((c) => c.teamId === teamId && coversSeason(c, next)).map((c) => c.driverId);

  // 1. Retirements: anyone holding a contract this season or later who cannot race next.
  const contracted = [...new Set(contracts.map((c) => c.driverId))].sort(byId);
  for (const driverId of contracted) {
    if (driverId in drivers) {
      continue;
    }
    const left = cut(driverId) ?? contractOf(contracts, driverId, year);
    if (left !== undefined) {
      log("retired", driverId, left.teamId, year);
    }
  }

  // 2. Owner-drivers.
  const racing = new Map(inputs.teams.map((team) => [team.teamId, team]));
  const owned = new Map<string, string>();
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
      log("released", driverId, elsewhere.teamId, year);
    }
    contracts.push({ driverId, teamId, firstSeason: next, lastSeason: next });
    const now = contractOf(contracts, driverId, year)?.teamId;
    log(now === teamId ? "renewed" : "signed", driverId, teamId, next);
  }

  // 3. Teams that fold or shrink.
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
      log("released", driverId, teamId, year);
    }
  }

  // 4. The draws, then the turns.
  const { signing } = constants;
  const nudges = new Map<string, number>();
  for (const team of [...inputs.teams].sort((a, b) => byId(a.teamId, b.teamId))) {
    nudges.set(team.teamId, (rng.next() * 2 - 1) * signing.orderNoise);
  }
  // A driver whose contract with a racing team ends this season, and who is free.
  const bonuses = new Map<string, number>();
  for (const driverId of Object.keys(drivers).sort(byId)) {
    const now = contractOf(contracts, driverId, year);
    const team = now === undefined ? undefined : racing.get(now.teamId);
    if (team !== undefined && contractOf(contracts, driverId, next) === undefined) {
      bonuses.set(driverId, renewalBonus(rng.next(), team.shortfall, signing));
    }
  }
  const order: TeamTurn[] = inputs.teams
    .map((team) => ({
      teamId: team.teamId,
      prestige: team.prestige,
      nudge: nudges.get(team.teamId) ?? 0,
    }))
    .sort((a, b) => b.prestige + b.nudge - (a.prestige + a.nudge) || byId(a.teamId, b.teamId));

  const picks: Pick[] = [];
  let unfilled = 0;
  for (const turn of order) {
    const { teamId } = turn;
    const open = (racing.get(teamId)?.seats ?? 0) - holders(teamId).length;
    for (let seat = 0; seat < open; seat += 1) {
      const free = Object.keys(drivers)
        .filter((driverId) => contractOf(contracts, driverId, next) === undefined)
        .sort((a, b) => reputation(b) - reputation(a) || byId(a, b));
      if (free.length === 0) {
        unfilled += open - seat;
        break;
      }
      const bonusFor = (driverId: string) =>
        contractOf(contracts, driverId, year)?.teamId === teamId ? (bonuses.get(driverId) ?? 0) : 0;
      const score = (driverId: string) => reputation(driverId) + bonusFor(driverId);
      const best = free.reduce((a, b) => (score(b) > score(a) ? b : a));
      const lastSeason = next + contractLength(rng, constants) - 1;
      const renewing = contractOf(contracts, best, year)?.teamId === teamId;
      contracts.push({ driverId: best, teamId, firstSeason: next, lastSeason });
      log(renewing ? "renewed" : "signed", best, teamId, lastSeason);
      const top = free[0];
      picks.push({
        teamId,
        driverId: best,
        reputation: reputation(best),
        bonus: bonusFor(best),
        passedOver: top !== undefined && top !== best ? top : null,
      });
    }
  }

  return { market: { contracts, events }, order, picks, unfilled };
}
