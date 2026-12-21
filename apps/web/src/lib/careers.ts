/**
 * The careers an advanced era rolls (`careers.ts` in the engine), as the app
 * feeds and reads them: who is rolled when, and the drivers the run's ratings
 * come from once they are. The rolls ride on the market's state
 * (`MarketState.careers`); the ageing curve reads them as authored careers.
 */

import { type Driver, driverRatingsFor, drivers, ratedAge } from "@alt-hist/data";
import {
  type Careers,
  careersRng,
  coversSeason,
  emptyMarket,
  type MarketState,
  NO_CAREERS,
  type Rng,
  rollPeaks,
  rollSeasonEvents,
} from "@alt-hist/engine";
import type { RunSettings } from "./run-settings.js";

/** What decides what a run's careers roll. */
export type CareerSettings = Pick<RunSettings, "peakTiming" | "careerEvents">;

/** Whether the settings roll anything at all. */
function rolls(settings: CareerSettings): boolean {
  return settings.peakTiming === "random" || settings.careerEvents === "adaptability";
}

/**
 * `driver` as the run's careers have him: his rolled peak, and his rolled
 * events in place of his own, a mover's settling in as one more off season.
 * A driver with no rolls is as given.
 */
function withCareer(driver: Driver, careers: Careers): Driver {
  const peak = careers.peaks[driver.id];
  const events = careers.events[driver.id];
  if (peak === undefined && events === undefined) {
    return driver;
  }
  const { stepDown: _stepDown, offSeasons: _offSeasons, ...career } = driver;
  const own =
    events === undefined
      ? {
          ...(driver.stepDown === undefined ? {} : { stepDown: driver.stepDown }),
          ...(driver.offSeasons === undefined ? {} : { offSeasons: driver.offSeasons }),
        }
      : {
          ...(events.stepDown === undefined ? {} : { stepDown: events.stepDown }),
          offSeasons: [...events.offSeasons, ...events.settling],
        };
  return {
    ...career,
    ...(peak === undefined
      ? {}
      : { peak: { ...driver.peak, season: peak.peakSeason }, peakSeasons: peak.peakSeasons }),
    ...own,
  };
}

const rolled = new WeakMap<Careers, WeakMap<readonly Driver[], readonly Driver[]>>();

/** `pool` with the run's careers on it, one array per pool and careers (memoised). */
export function withCareers(pool: readonly Driver[], careers: Careers): readonly Driver[] {
  if (Object.keys(careers.peaks).length === 0 && Object.keys(careers.events).length === 0) {
    return pool;
  }
  const byPool = rolled.get(careers) ?? new WeakMap<readonly Driver[], readonly Driver[]>();
  rolled.set(careers, byPool);
  const known = byPool.get(pool);
  if (known !== undefined) {
    return known;
  }
  const made = pool.map((driver) => withCareer(driver, careers));
  byPool.set(pool, made);
  return made;
}

/** A seated driver, as `rollSeasonEvents` reads him in `year` off the careers so far. */
function candidate(driver: Driver, year: number, newTeam: boolean) {
  return {
    driverId: driver.id,
    age: ratedAge(driver, year, "aged"),
    adaptability: driverRatingsFor(driver, year, "aged").adaptability,
    newTeam,
  };
}

/** `year`'s events for `seated`, read off `pool` with `careers` on it. */
function seasonEvents(
  careers: Careers,
  year: number,
  seated: readonly { readonly driverId: string; readonly newTeam: boolean }[],
  pool: readonly Driver[],
  rng: Rng,
): Careers {
  const byId = new Map(withCareers(pool, careers).map((driver) => [driver.id, driver]));
  return rollSeasonEvents(
    careers,
    year,
    seated.flatMap(({ driverId, newTeam }) => {
      const driver = byId.get(driverId);
      return driver === undefined ? [] : [candidate(driver, year, newTeam)];
    }),
    rng,
  );
}

/**
 * What a run's first year rolls before its first race, on the `opening`
 * stream: under random peak timing a peak for every driver whose real career
 * had not ended, then under *By adaptability* the year's events for those
 * `seated`, none of them a mover: the run has no last team for anyone yet.
 */
export function openingCareers(
  seed: number,
  year: number,
  settings: CareerSettings,
  seated: readonly string[],
  pool: readonly Driver[],
): Careers {
  if (!rolls(settings)) {
    return NO_CAREERS;
  }
  const rng = careersRng(seed, "opening");
  const peaked =
    settings.peakTiming === "random"
      ? rollPeaks(
          NO_CAREERS,
          drivers
            .filter((driver) => driver.finalSeason >= year)
            .map((driver) => ({
              driverId: driver.id,
              debutSeason: driver.debutSeason,
              peakSeason: driver.peak.season,
              peakSeasons: driver.peakSeasons,
            })),
          rng,
        )
      : NO_CAREERS;
  return settings.careerEvents === "adaptability"
    ? seasonEvents(
        peaked,
        year,
        seated.map((driverId) => ({ driverId, newTeam: false })),
        pool,
        rng,
      )
    : peaked;
}

/** A run's first market, before anything is signed: empty but for the opening careers. */
export function openingMarket(
  seed: number,
  year: number,
  settings: CareerSettings,
  seated: readonly string[],
  pool: readonly Driver[],
): MarketState {
  return { ...emptyMarket(year), careers: openingCareers(seed, year, settings, seated, pool) };
}

/**
 * `market`, its season's signings done, with the year after's events rolled
 * under *By adaptability*, on the `next` stream: for everyone contracted then,
 * a mover being one whose team differs from the last he raced for in the run.
 */
export function withNextCareers(
  market: MarketState,
  seed: number,
  next: number,
  settings: CareerSettings,
  pool: readonly Driver[],
): MarketState {
  if (settings.careerEvents !== "adaptability") {
    return market;
  }
  const seated = market.contracts
    .filter((contract) => coversSeason(contract, next))
    .map(({ driverId, teamId }) => {
      const last = market.lastTeams[driverId];
      return { driverId, newTeam: last !== undefined && last !== teamId };
    });
  return {
    ...market,
    careers: seasonEvents(market.careers, next, seated, pool, careersRng(seed, "next")),
  };
}
