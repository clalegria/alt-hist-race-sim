/**
 * The test before a season's first race, for the reader only: days of
 * timesheets, and what the media makes of them (`mediaReports.ts`). A day is
 * the race model's own qualifying and breakdowns, the cars and drivers as they
 * are at round 1, with what a test adds: who runs, how much pace each hides
 * and how many laps it does.
 *
 * On a stream of its own (`preseasonRng`) and read by nothing, so it changes
 * no race and no signing. Pure: the grid in, the test out.
 */

import { RACE_CONSTANTS, type RaceConstants } from "../race/constants.js";
import { seasonProgress } from "../race/development.js";
import { qualifyingGapSeconds } from "../race/gaps.js";
import { powertrain } from "../race/powertrain.js";
import { simulateRace } from "../race/simulateRace.js";
import type { RaceEntrant } from "../race/types.js";
import { createRng, deriveSeed } from "../rng/index.js";
import type { Rng } from "../rng/types.js";
import { DRY } from "../weather/index.js";
import { PRESEASON_CONSTANTS, type PreseasonConstants, type PreseasonRange } from "./constants.js";
import { mediaReports } from "./mediaReports.js";
import type { PreseasonInputs, PreseasonTest, TestDay, TestRun } from "./types.js";

/** The stream key the test's dice are derived on (`deriveSeed`). */
const PRESEASON_STREAM = "preseason";

/** The test's generator for a year, from the year's seed on a stream of its own. */
export function preseasonRng(seed: number): Rng {
  return createRng(deriveSeed(seed, PRESEASON_STREAM));
}

function within(range: PreseasonRange, share: number): number {
  return range.min + (range.max - range.min) * share;
}

/**
 * Who runs on each day, by driver id: all a team's cars or just one, on a
 * rotation shuffled for the week, so every team runs daily. Anyone the week
 * left out joins the last day.
 */
function attendance(
  drivers: readonly string[],
  rng: Rng,
  constants: PreseasonConstants,
): ReadonlySet<string>[] {
  const rotation = rng.shuffle(drivers);
  const waiting = new Set(drivers);
  let turn = 0;
  return Array.from({ length: constants.days }, (_, day) => {
    const all = rng.next() < constants.allCarsOdds;
    const running = all ? rotation : rotation.slice(turn, turn + 1);
    if (!all) {
      turn = (turn + 1) % rotation.length;
    }
    for (const driverId of running) {
      waiting.delete(driverId);
    }
    return new Set(day === constants.days - 1 ? [...running, ...waiting] : running);
  });
}

/** A car's day before it is set against the others'. */
interface CarDay {
  readonly entrant: RaceEntrant;
  readonly score: number;
  /** Seconds it is slower than it could have been. */
  readonly hidden: number;
  readonly laps: number;
}

/**
 * The test. In turn, each in the field's order: every team's plan for the
 * week and who it runs, then each day's session for the whole field, whoever
 * runs, and a fixed number of draws a car for its handicap, laps and trouble,
 * so who sits a day out changes nobody else's; then the media's.
 */
export function preseasonTest(
  inputs: PreseasonInputs,
  rng: Rng,
  raceConstants: RaceConstants = RACE_CONSTANTS,
  constants: PreseasonConstants = PRESEASON_CONSTANTS,
): PreseasonTest {
  const { field } = inputs;
  // Everyone counts as a starter: only a starter's car can break down.
  const race: RaceConstants = { ...raceConstants, maxStarters: field.length };
  const { laps, trouble } = constants;
  const inRange = (count: number) => Math.round(Math.min(Math.max(count, laps.min), laps.max));

  const teams = new Map<string, string[]>();
  for (const { teamId, driverId } of field) {
    teams.set(teamId, [...(teams.get(teamId) ?? []), driverId]);
  }
  const plans = new Map(
    [...teams].map(([teamId, drivers]) => [
      teamId,
      { hiding: rng.next(), days: attendance(drivers, rng, constants) },
    ]),
  );

  const week = Array.from({ length: constants.days }, (_, day) => {
    const session = simulateRace(field, rng, race, {
      weather: DRY,
      seasonProgress: seasonProgress(0, inputs.rounds),
    });
    return field.flatMap((entrant, index): CarDay[] => {
      const hidingToday = rng.next();
      const stray = rng.gaussian();
      const howBad = rng.next();
      const lapShare = rng.next();
      const slower = rng.next();
      const entry = session.entries[index];
      const plan = plans.get(entrant.teamId);
      if (entry === undefined || !plan?.days[day]?.has(entrant.driverId)) {
        return [];
      }
      const { reliability } = powertrain(entrant.chassis, entrant.engine, race);
      const usual =
        within({ min: laps.atZero, max: laps.atHundred }, reliability / 100) + laps.spread * stray;
      const hidden =
        constants.handicapMax *
        (constants.planShare * plan.hiding + (1 - constants.planShare) * hidingToday);
      const car = { entrant, score: entry.qualifyingScore, hidden };
      if (!entry.mechanicalFailure) {
        return [{ ...car, laps: inRange(usual) }];
      }
      if (howBad < trouble.washoutOdds) {
        return [{ ...car, laps: 0 }];
      }
      if (howBad < trouble.washoutOdds + trouble.crawlOdds) {
        return [
          {
            ...car,
            hidden: hidden + within(trouble.crawlSlower, slower),
            laps: 1 + Math.floor(lapShare * trouble.crawlLaps),
          },
        ];
      }
      return [{ ...car, laps: inRange(usual * within(trouble.shortened, lapShare)) }];
    });
  });

  const days = timesheets(week, race);
  return { days, reports: mediaReports(days, inputs, rng, race, constants) };
}

/** The quickest of `cars`' times, or null when nobody set one. */
function fastest(cars: readonly { readonly seconds: number | null }[]): number | null {
  const times = cars.flatMap(({ seconds }) => (seconds === null ? [] : [seconds]));
  return times.length === 0 ? null : Math.min(...times);
}

/** Each day's classification: its times against the day's fastest, and that against the week's. */
function timesheets(week: readonly (readonly CarDay[])[], race: RaceConstants): TestDay[] {
  // One mark for the whole week, so the days compare.
  const mark = Math.max(...week.flat().map((car) => car.score));
  const timed = week.map((cars) =>
    cars.map(({ entrant: { driverId, teamId }, score, hidden, laps }) => ({
      driverId,
      teamId,
      laps,
      seconds: laps === 0 ? null : qualifyingGapSeconds(mark, score, race) + hidden,
    })),
  );
  const weekBest = fastest(timed.flat());
  return timed.map((cars) => {
    const best = fastest(cars);
    const runs = cars
      .map(
        ({ seconds, ...run }): TestRun => ({
          ...run,
          gap: seconds === null || best === null ? null : seconds - best,
        }),
      )
      .sort(
        (a, b) =>
          (a.gap ?? Number.MAX_VALUE) - (b.gap ?? Number.MAX_VALUE) ||
          (a.driverId < b.driverId ? -1 : 1),
      );
    return { offWeekBest: best === null || weekBest === null ? null : best - weekBest, runs };
  });
}
