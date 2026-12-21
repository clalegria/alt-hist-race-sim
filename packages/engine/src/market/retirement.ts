/**
 * When drivers stop: the retirement age random retirement rolls for each
 * driver, and an older driver without a drive giving up. Both on a stream of
 * their own (`retirementRng`), so a retirement draw never moves a signing.
 *
 * Pure: who is eligible, and how old, come in from the caller; a new market
 * state goes out.
 */

import { createRng, deriveSeed } from "../rng/index.js";
import type { Rng } from "../rng/types.js";
import { MARKET_CONSTANTS, type RetirementConstants, type RetirementEra } from "./constants.js";
import type { MarketEvent, MarketState } from "./types.js";

/** The stream key retirement's dice are derived on (`deriveSeed`). */
const RETIREMENT_STREAM = "retirement";

/** Retirement's generator for a year, from the year's seed on a stream of its own. */
export function retirementRng(seed: number): Rng {
  return createRng(deriveSeed(seed, RETIREMENT_STREAM));
}

/**
 * A retirement age for a driver born in `birthYear`, the age of the last
 * season he may race: an even draw between the youngest and oldest of the era
 * of the season he turns `eraAge`.
 */
export function retirementAge(
  rng: Rng,
  birthYear: number,
  constants: RetirementConstants = MARKET_CONSTANTS.retirement,
): number {
  const era = retirementEra(birthYear, constants);
  return rng.nextInt(era.youngest, era.oldest + 1);
}

/** The retirement era of a driver born in `birthYear`: that of the season he turns `eraAge`. */
export function retirementEra(
  birthYear: number,
  constants: RetirementConstants = MARKET_CONSTANTS.retirement,
): RetirementEra {
  const season = birthYear + constants.eraAge;
  const era =
    [...constants.eras].reverse().find((each) => each.from <= season) ?? constants.eras[0];
  if (era === undefined) {
    throw new Error("No retirement eras");
  }
  return era;
}

/** A driver the market may sign this season, as retirement reads him. */
export interface RetirementCandidate {
  readonly driverId: string;
  readonly birthYear: number;
  /** His age this season. */
  readonly age: number;
}

/**
 * `state` with a retirement age for every one of `drivers` who has none and
 * has not retired, rolled in id order. A driver already older than his roll
 * races this season out and stops after it.
 */
export function rollRetirementAges(
  state: MarketState,
  drivers: readonly RetirementCandidate[],
  rng: Rng,
  constants: RetirementConstants = MARKET_CONSTANTS.retirement,
): MarketState {
  const ages: Record<string, number> = { ...state.retirementAges };
  const unrolled = drivers
    .filter(({ driverId }) => !(driverId in ages) && !(driverId in state.retired))
    .sort((a, b) => (a.driverId < b.driverId ? -1 : a.driverId > b.driverId ? 1 : 0));
  for (const { driverId, birthYear, age } of unrolled) {
    ages[driverId] = Math.max(age, retirementAge(rng, birthYear, constants));
  }
  return { ...state, retirementAges: ages };
}

/** What giving up reads, at the end of `year`'s market. */
export interface GiveUpInputs {
  readonly year: number;
  /** The stamp: the year's race count. */
  readonly afterRace: number;
  /** Everyone who can race next season and holds no contract for it, by id, with his age then. */
  readonly free: Readonly<Record<string, number>>;
}

/**
 * `state` after the season's last signings, with the drivers who gave up
 * retired: each free driver who has raced in the run and is `giveUpFrom` or
 * older next season stops at `giveUpOdds`, drawn in id order for those
 * drivers only. The rest stay free to sign.
 */
export function giveUps(
  state: MarketState,
  inputs: GiveUpInputs,
  rng: Rng,
  constants: RetirementConstants = MARKET_CONSTANTS.retirement,
): MarketState {
  const { year, afterRace } = inputs;
  const events: MarketEvent[] = [...state.events];
  const retired: Record<string, number> = { ...state.retired };
  const eligible = Object.keys(inputs.free)
    .filter(
      (driverId) =>
        (inputs.free[driverId] ?? 0) >= constants.giveUpFrom &&
        driverId in state.lastTeams &&
        !(driverId in retired),
    )
    .sort();
  for (const driverId of eligible) {
    const teamId = state.lastTeams[driverId];
    if (teamId === undefined || rng.next() >= constants.giveUpOdds) {
      continue;
    }
    events.push({
      year,
      afterRace,
      kind: "retired",
      driverId,
      teamId,
      lastSeason: year,
      reason: "gaveUp",
    });
    retired[driverId] = year;
  }
  return { ...state, events, retired };
}
