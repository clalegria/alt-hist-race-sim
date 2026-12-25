/**
 * The driver market's bookkeeping: its own dice, contract lengths, who holds a
 * contract, and the stand-in that signs a grid until the market proper exists.
 *
 * Pure, like the rest of the engine: seats and a generator in, a new state out.
 */

import { createRng, deriveSeed } from "../rng/index.js";
import type { Rng } from "../rng/types.js";
import { MARKET_CONSTANTS, type MarketConstants } from "./constants.js";
import type { Careers, Contract, MarketEvent, MarketState, Seat, Stint } from "./types.js";

/** Careers with nothing rolled: every driver as authored. */
export const NO_CAREERS: Careers = { peaks: {}, events: {} };

/** The stream key the market's dice are derived on (`deriveSeed`). */
const MARKET_STREAM = "market";

/**
 * The market's generator for a year, from the year's seed on a stream of its
 * own, so no market draw ever moves a race result or another setting's roll.
 */
export function marketRng(seed: number): Rng {
  return createRng(deriveSeed(seed, MARKET_STREAM));
}

/** A market with nothing in it yet, for a run starting in `since`. */
export function emptyMarket(since: number): MarketState {
  return {
    since,
    contracts: [],
    events: [],
    lastTeams: {},
    retirementAges: {},
    racedOn: {},
    comebacks: {},
    retired: {},
    careers: NO_CAREERS,
    stints: {},
    formerTeams: {},
    rumours: [],
    folds: [],
    entries: [],
    carCuts: [],
    extraCars: [],
    favourites: [],
  };
}

/** A contract's length in seasons, drawn on `contractLengthWeights`. */
export function contractLength(rng: Rng, constants: MarketConstants = MARKET_CONSTANTS): number {
  const weights = constants.contractLengthWeights;
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  if (!(total > 0)) {
    throw new RangeError("contractLengthWeights must have a positive total");
  }
  let draw = rng.next() * total;
  for (let index = 0; index < weights.length; index += 1) {
    draw -= weights[index] ?? 0;
    if (draw < 0) {
      return index + 1;
    }
  }
  // Floating-point leftovers land on the last length with any weight.
  return weights.findLastIndex((weight) => weight > 0) + 1;
}

/** Whether a contract covers `year`. */
export function coversSeason(contract: Contract, year: number): boolean {
  return contract.firstSeason <= year && year <= contract.lastSeason;
}

/** The driver's contract in force in `year`, if any. */
export function contractOf(
  contracts: readonly Contract[],
  driverId: string,
  year: number,
): Contract | undefined {
  return contracts.find(
    (contract) => contract.driverId === driverId && coversSeason(contract, year),
  );
}

/** The drivers among `driverIds` who hold no contract in force in `year`, in the order given. */
export function unsigned(
  driverIds: readonly string[],
  contracts: readonly Contract[],
  year: number,
): string[] {
  const signed = new Set(
    contracts.filter((contract) => coversSeason(contract, year)).map((c) => c.driverId),
  );
  return driverIds.filter((driverId) => !signed.has(driverId));
}

/**
 * **A stand-in for the market**, until the end-of-season market (step 4 of
 * the build order in `docs/design/era-advanced.md`) replaces it.
 *
 * The year's grid as raced, `seats`, signed into the market: every contract
 * of `previous` that still runs is kept, and each seated driver with none in
 * force gets one with the team they race for, of a random length, logged
 * before the first race. A driver whose contract has not run out keeps it
 * even when history put them in another car; the grid does not follow the
 * contracts until the market proper chooses it.
 *
 * Each seated driver's stint runs on if he raced for the same team the year
 * before, else starts this year. `previous` is the market the year before
 * left, or null for a run's first year; `reputation` is each driver's as the year opens, 1-100, which a new
 * contract records. Drivers are signed in id order, so the draws do not depend on how the
 * grid happens to be listed.
 */
export function signGrid(
  previous: MarketState | null,
  seats: readonly Seat[],
  year: number,
  reputation: (driverId: string) => number,
  rng: Rng,
  constants: MarketConstants = MARKET_CONSTANTS,
): MarketState {
  const before = previous?.contracts ?? [];
  const contracts: Contract[] = before.filter((contract) => contract.lastSeason >= year);
  const events: MarketEvent[] = [];
  const ordered = [...seats].sort((a, b) =>
    a.driverId < b.driverId ? -1 : a.driverId > b.driverId ? 1 : 0,
  );
  for (const { driverId, teamId } of ordered) {
    if (contractOf(contracts, driverId, year) !== undefined) {
      continue;
    }
    const lastSeason = year + contractLength(rng, constants) - 1;
    const ended = contractOf(before, driverId, year - 1);
    contracts.push({
      driverId,
      teamId,
      firstSeason: year,
      lastSeason,
      signedAt: reputation(driverId),
    });
    events.push({
      year,
      afterRace: 0,
      kind: ended?.teamId === teamId ? "renewed" : "signed",
      driverId,
      teamId,
      lastSeason,
    });
  }
  const from = previous ?? emptyMarket(year);
  const lastTeams: Record<string, string> = { ...from.lastTeams };
  const stints: Record<string, Stint> = { ...from.stints };
  for (const { driverId, teamId } of ordered) {
    lastTeams[driverId] = teamId;
    const stint = stints[driverId];
    const runsOn = stint?.teamId === teamId && stint.last === year - 1;
    stints[driverId] = { teamId, from: runsOn ? stint.from : year, last: year };
  }
  return {
    ...from,
    contracts,
    events,
    lastTeams,
    stints,
    rumours: [],
    folds: [],
    entries: [],
    carCuts: [],
    extraCars: [],
    favourites: [],
  };
}
