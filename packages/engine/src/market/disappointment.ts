/**
 * Disappointment: what makes a team want rid of a driver
 * (`docs/design/era-advanced.md` §4), in 1-100 reputation points, positive
 * for worse than hoped. Two parts, added up:
 *
 * - **against the team-mate**: the share of their duels the driver took
 *   (`pairingShare`), under what the two reputations the season opened with
 *   predicted. Losing narrowly to a champion is no let-down; losing to a
 *   weaker-reputed team-mate is.
 * - **against the hire**: the reputation the team signed the driver at, over
 *   what this season alone reads as (`seasonReadings`). Car-confounded, as
 *   everything a team sees is: a star in a car that collapsed disappoints
 *   unless he is also beating his team-mate.
 *
 * A season still running counts by its confidence (`seasonConfidence`), so
 * a few odd races early say little. Plain figures in, plain figures out.
 */

import {
  type DisappointmentConstants,
  MARKET_CONSTANTS,
  type MarketConstants,
} from "./constants.js";
import { pairingShare, type ReputationSeason, weekendsTogether } from "./reputation.js";

/** One driver's disappointment and its two parts, in 1-100 points. */
export interface Disappointment {
  readonly teammate: number;
  readonly hire: number;
  /** Both parts, scaled by the season's confidence. */
  readonly total: number;
}

/** What `disappointments` reads, each by driver id, on 1-100. */
export interface DisappointmentInputs {
  readonly season: ReputationSeason;
  /** Everyone's reputation as the season opened. */
  readonly opening: Readonly<Record<string, number>>;
  /** What each driver's season reads as on its own (`seasonReadings`). */
  readonly readings: Readonly<Record<string, number>>;
  /** The reputation each driver's contract this season was signed at. */
  readonly signedAt: Readonly<Record<string, number>>;
  /** How much of the season counts, 1 once it has run. */
  readonly confidence: number;
}

/** The share of a duel the first of two reputations is expected to take. */
export function expectedShare(
  reputation: number,
  teammate: number,
  constants: DisappointmentConstants = MARKET_CONSTANTS.disappointment,
): number {
  return 1 / (1 + Math.exp(-(reputation - teammate) / constants.expectationScale));
}

/**
 * Every driver of the season's disappointment. The team-mate part averages
 * every pairing a driver had, weighted by weekends together; a driver with no
 * team-mate, or none whose duel says anything, has none. The hire part
 * needs both a signing and a reading.
 */
export function disappointments(
  inputs: DisappointmentInputs,
  constants: MarketConstants = MARKET_CONSTANTS,
): Record<string, Disappointment> {
  const { season, opening, readings, signedAt, confidence } = inputs;
  const settings = constants.disappointment;
  const shortfall = new Map<string, number>();
  const races = new Map<string, number>();
  const add = (id: string, gap: number, together: number) => {
    shortfall.set(id, (shortfall.get(id) ?? 0) + gap * together);
    races.set(id, (races.get(id) ?? 0) + together);
  };
  for (const pairing of season.teammates) {
    const share = pairingShare(pairing, constants.headToHead);
    const [a, b] = pairing.drivers;
    const repA = opening[a];
    const repB = opening[b];
    const together = weekendsTogether(pairing);
    if (share === null || together <= 0 || repA === undefined || repB === undefined) {
      continue;
    }
    const expected = expectedShare(repA, repB, settings);
    add(a, expected - share, together);
    add(b, share - expected, together);
  }

  const result: Record<string, Disappointment> = {};
  for (const id of Object.keys(season.drivers).sort()) {
    const together = races.get(id) ?? 0;
    const teammate =
      together > 0 ? (settings.teammateWeight * (shortfall.get(id) ?? 0)) / together : 0;
    const hired = signedAt[id];
    const reading = readings[id];
    const hire = hired === undefined || reading === undefined ? 0 : hired - reading;
    result[id] = { teammate, hire, total: confidence * (teammate + hire) };
  }
  return result;
}

/** The odds a team sacks a driver under contract for `disappointment`, 0 up to `sackOdds`. */
export function sackOdds(
  disappointment: number,
  constants: DisappointmentConstants = MARKET_CONSTANTS.disappointment,
): number {
  const span = constants.sackFull - constants.sackFrom;
  const towards =
    span > 0
      ? (disappointment - constants.sackFrom) / span
      : disappointment > constants.sackFrom
        ? 1
        : 0;
  return constants.sackOdds * Math.min(1, Math.max(0, towards));
}
