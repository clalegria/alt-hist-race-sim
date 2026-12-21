/**
 * The careers an advanced era rolls, on a stream of their own (`careersRng`):
 * under *Peak timing: Random*, where each driver's peak sits; under *Driver
 * career events: By adaptability*, the off seasons and step downs his seasons
 * throw at him in place of his authored ones, and the first season at a new
 * team he races below his ratings. The ageing curve reads the rolls as it
 * reads an authored career, so it stays deterministic.
 *
 * Pure: who is rolled, how old and how adaptable come in from the caller; new
 * careers go out. Every draw is made in id order, a fixed number per driver.
 */

import type { OffSeason } from "../progression/types.js";
import { createRng, deriveSeed } from "../rng/index.js";
import type { Rng } from "../rng/types.js";
import {
  type AdaptabilityOdds,
  type CareerConstants,
  MARKET_CONSTANTS,
  type SeverityRange,
} from "./constants.js";
import type { Careers, RolledEvents, RolledPeak } from "./types.js";

/**
 * The careers' generator for a year, from the year's seed on a stream of its
 * own: `opening` for what a run's first year rolls before its first race,
 * `next` for the year after, rolled once the market has signed it. Two keys,
 * so the first year's two sets of rolls are not the same dice.
 */
export function careersRng(seed: number, part: "opening" | "next"): Rng {
  return createRng(deriveSeed(seed, `careers:${part}`));
}

function byDriverId<T extends { readonly driverId: string }>(items: readonly T[]): T[] {
  return [...items].sort((a, b) =>
    a.driverId < b.driverId ? -1 : a.driverId > b.driverId ? 1 : 0,
  );
}

/** The odds at `adaptability`, 1-100, straight between their two ends. */
export function oddsAt(odds: AdaptabilityOdds, adaptability: number): number {
  const share = Math.min(Math.max(adaptability, 0), 100) / 100;
  return odds.atZero + (odds.atHundred - odds.atZero) * share;
}

function severity(rng: Rng, range: SeverityRange): number {
  return range.min + (range.max - range.min) * rng.next();
}

/** A driver's authored peak, as the peak roll reads it. */
export interface PeakCandidate {
  readonly driverId: string;
  readonly debutSeason: number;
  readonly peakSeason: number;
  readonly peakSeasons: number;
}

/**
 * `careers` with a peak rolled for every one of `drivers` who has none, in id
 * order: the peak season moved up to `peakShift` either way, never before the
 * debut, and the plateau up to `plateauSpread` longer or shorter, never under 1.
 */
export function rollPeaks(
  careers: Careers,
  drivers: readonly PeakCandidate[],
  rng: Rng,
  constants: CareerConstants = MARKET_CONSTANTS.careers,
): Careers {
  const peaks: Record<string, RolledPeak> = { ...careers.peaks };
  for (const driver of byDriverId(drivers)) {
    if (driver.driverId in peaks) {
      continue;
    }
    const shift = rng.nextInt(-constants.peakShift, constants.peakShift + 1);
    const spread = rng.nextInt(-constants.plateauSpread, constants.plateauSpread + 1);
    peaks[driver.driverId] = {
      peakSeason: Math.max(driver.debutSeason, driver.peakSeason + shift),
      peakSeasons: Math.max(1, driver.peakSeasons + spread),
    };
  }
  return { ...careers, peaks };
}

/** A driver who races `year`, as the season's events read him. */
export interface SeasonCandidate {
  readonly driverId: string;
  /** His age that year. */
  readonly age: number;
  /** His adaptability that year, before the year's events. */
  readonly adaptability: number;
  /** Whether he races for a team other than the one he last raced for; never for a rookie. */
  readonly newTeam: boolean;
}

/** The chance of a step down at `age`, growing past `stepDownFrom`, none before it. */
export function stepDownOdds(
  age: number,
  adaptability: number,
  constants: CareerConstants = MARKET_CONSTANTS.careers,
): number {
  if (age < constants.stepDownFrom) {
    return 0;
  }
  const growth = 1 + constants.stepDownGrowth * (age - constants.stepDownFrom);
  return Math.min(1, oddsAt(constants.stepDownOdds, adaptability) * growth);
}

/**
 * `careers` with `year`'s events rolled for each of `drivers`, in id order:
 * an off season (`offSeasonOdds`), a step down for one who has none
 * (`stepDownOdds`), and for a mover his first season's settling in, an even
 * draw up to `settlingMax` times the share of adaptability he lacks. Five
 * draws a driver, whatever they land on. Each year is rolled once, before
 * its first race: the market rolls the year after it signs.
 */
export function rollSeasonEvents(
  careers: Careers,
  year: number,
  drivers: readonly SeasonCandidate[],
  rng: Rng,
  constants: CareerConstants = MARKET_CONSTANTS.careers,
): Careers {
  const events: Record<string, RolledEvents> = { ...careers.events };
  for (const driver of byDriverId(drivers)) {
    const offRoll = rng.next();
    const offSeverity = severity(rng, constants.offSeasonSeverity);
    const stepRoll = rng.next();
    const stepSeverity = severity(rng, constants.stepDownSeverity);
    const settleRoll = rng.next();
    const before = events[driver.driverId] ?? { offSeasons: [], settling: [] };
    const lacking = 1 - Math.min(Math.max(driver.adaptability, 0), 100) / 100;
    const offSeasons: OffSeason[] =
      offRoll < oddsAt(constants.offSeasonOdds, driver.adaptability)
        ? [...before.offSeasons, { season: year, severity: offSeverity }]
        : [...before.offSeasons];
    const settling: OffSeason[] = driver.newTeam
      ? [
          ...before.settling,
          { season: year, severity: settleRoll * constants.settlingMax * lacking },
        ]
      : [...before.settling];
    const stepped =
      before.stepDown === undefined &&
      stepRoll < stepDownOdds(driver.age, driver.adaptability, constants);
    const stepDown = stepped ? { season: year, severity: stepSeverity } : before.stepDown;
    events[driver.driverId] = {
      ...(stepDown === undefined ? {} : { stepDown }),
      offSeasons,
      settling,
    };
  }
  return { ...careers, events };
}
