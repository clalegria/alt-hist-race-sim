/**
 * What the media makes of the pre-season test: a grain of truth, sometimes
 * wide of the mark. Speed, laps and a driver against his team-mate are read
 * off the timesheets, so a team hiding less pace looks fast and an unlucky one
 * looks unreliable; long runs, tyre wear and handling, which a timesheet can't
 * show, off a blurred look at the car's real ratings.
 *
 * Every story has a strength in standard deviations from the grid, so a story
 * about reliability and one about pace can be ranked together.
 */

import type { CarSpec } from "../model/ratings.js";
import type { RaceConstants } from "../race/constants.js";
import { developedCar, seasonProgress } from "../race/development.js";
import { powertrain } from "../race/powertrain.js";
import type { Rng } from "../rng/types.js";
import type { PreseasonConstants } from "./constants.js";
import type { MediaReport, PreseasonInputs, TestDay } from "./types.js";

/** What a story is about. A team gets one a topic, so no two contradict or repeat each other. */
const TOPICS: Readonly<Record<MediaReport["kind"], string>> = {
  fast: "pace",
  surprise: "pace",
  disappointing: "pace",
  longRuns: "longRuns",
  poorLongRuns: "longRuns",
  tyreWear: "longRuns",
  difficult: "handling",
  unreliable: "laps",
  smooth: "laps",
  goodForm: "driver",
  poorForm: "driver",
  struggling: "driver",
};

interface Story {
  readonly report: MediaReport;
  readonly strength: number;
}

/** A narrower spread than this is rounding, not a difference. */
const NO_SPREAD = 1e-9;

/** Each value in standard deviations above the mean; all 0 when they don't differ. */
function standardised(values: ReadonlyMap<string, number>): Map<string, number> {
  const all = [...values.values()];
  const mean = all.reduce((sum, value) => sum + value, 0) / all.length;
  const spread = Math.sqrt(all.reduce((sum, value) => sum + (value - mean) ** 2, 0) / all.length);
  return new Map(
    [...values].map(([id, value]) => [id, spread < NO_SPREAD ? 0 : (value - mean) / spread]),
  );
}

/** `values` in lists by key. */
function grouped(values: readonly (readonly [string, number])[]): Map<string, number[]> {
  const lists = new Map<string, number[]>();
  for (const [key, value] of values) {
    lists.set(key, [...(lists.get(key) ?? []), value]);
  }
  return lists;
}

/** Each one's best time, its sign flipped so that higher is quicker. */
function quickest(times: ReadonlyMap<string, readonly number[]>): Map<string, number> {
  return new Map([...times].map(([id, seconds]) => [id, -Math.min(...seconds)]));
}

/** Stories about each team's pace, against the grid and against its prestige. */
function paceStories(
  teamTimes: ReadonlyMap<string, readonly number[]>,
  prestige: PreseasonInputs["prestige"],
): Story[] {
  const pace = standardised(quickest(teamTimes));
  const expected = standardised(
    new Map([...pace.keys()].map((teamId) => [teamId, prestige[teamId] ?? 0])),
  );
  const beyond = standardised(
    new Map([...pace].map(([teamId, speed]) => [teamId, speed - (expected.get(teamId) ?? 0)])),
  );
  return [
    ...[...pace].map(([teamId, strength]) => ({
      report: { kind: "fast" as const, teamId },
      strength,
    })),
    ...[...beyond].flatMap(([teamId, strength]) => [
      { report: { kind: "surprise" as const, teamId }, strength },
      { report: { kind: "disappointing" as const, teamId }, strength: -strength },
    ]),
  ];
}

/** Stories about each team's laps a car a day. */
function lapStories(teamLaps: ReadonlyMap<string, readonly number[]>): Story[] {
  const average = new Map(
    [...teamLaps].map(([teamId, laps]) => [
      teamId,
      laps.reduce((sum, count) => sum + count, 0) / laps.length,
    ]),
  );
  return [...standardised(average)].flatMap(([teamId, strength]) => [
    { report: { kind: "smooth" as const, teamId }, strength },
    { report: { kind: "unreliable" as const, teamId }, strength: -strength },
  ]);
}

/**
 * Stories a timesheet can't show, off a blurred look at each team's car at
 * round 1. Draws three values a team, in id order.
 */
function carStories(inputs: PreseasonInputs, rng: Rng, race: RaceConstants, blur: number): Story[] {
  const cars = new Map<string, CarSpec>();
  for (const { teamId, chassis, engine, developmentTrend } of inputs.field) {
    if (!cars.has(teamId)) {
      const car = powertrain(chassis, engine, race);
      cars.set(teamId, developedCar(car, developmentTrend, seasonProgress(0, inputs.rounds), race));
    }
  }
  const read = (value: (car: CarSpec) => number) =>
    standardised(new Map([...cars].map(([teamId, car]) => [teamId, value(car)])));
  const racePace = read((car) => car.racing);
  const overOneLap = read((car) => car.racing - car.qualifying);
  const handling = read((car) => car.consistency);
  // Scaled back to the truth's own spread, so guesswork makes no story stronger.
  const blurred = (truth: number | undefined) =>
    ((truth ?? 0) + blur * rng.gaussian()) / Math.sqrt(1 + blur ** 2);
  return [...cars.keys()].sort().flatMap((teamId): Story[] => {
    const longRuns = blurred(racePace.get(teamId));
    const tyres = blurred(overOneLap.get(teamId));
    const drives = blurred(handling.get(teamId));
    return [
      { report: { kind: "longRuns", teamId }, strength: longRuns },
      { report: { kind: "poorLongRuns", teamId }, strength: -longRuns },
      { report: { kind: "tyreWear", teamId }, strength: -tyres },
      { report: { kind: "difficult", teamId }, strength: -drives },
    ];
  });
}

/** Stories about each driver's form: his best against his quickest team-mate's, less any dip. */
function driverStories(
  driverTimes: ReadonlyMap<string, readonly number[]>,
  { field, newSignings, dips }: PreseasonInputs,
  dipWeight: number,
): Story[] {
  const best = quickest(driverTimes);
  const overMate = standardised(
    new Map(
      field.flatMap(({ driverId, teamId }): [string, number][] => {
        const own = best.get(driverId);
        const mates = field.flatMap((other) => {
          const time = best.get(other.driverId);
          const mate = other.teamId === teamId && other.driverId !== driverId;
          return mate && time !== undefined ? [time] : [];
        });
        return own === undefined || mates.length === 0
          ? []
          : [[driverId, own - Math.max(...mates)]];
      }),
    ),
  );
  return field.flatMap(({ driverId, teamId }): Story[] => {
    const form = (overMate.get(driverId) ?? 0) - dipWeight * (dips[driverId] ?? 0);
    const poor = newSignings.includes(driverId) ? "struggling" : "poorForm";
    return [
      { report: { kind: "goodForm", driverId, teamId }, strength: form },
      { report: { kind: poor, driverId, teamId }, strength: -form },
    ];
  });
}

/**
 * The strongest stories, strongest first: up to `most`, only those over
 * `threshold` once there are `fewest`, at most `perTeam` about a team, one a
 * topic, and `perKind` alike.
 */
export function mediaReports(
  days: readonly TestDay[],
  inputs: PreseasonInputs,
  rng: Rng,
  race: RaceConstants,
  constants: PreseasonConstants,
): MediaReport[] {
  const { media, trouble } = constants;
  const all = days.flatMap(({ offWeekBest, runs }) =>
    runs.map((run) => ({ ...run, offWeekBest: offWeekBest ?? 0 })),
  );
  // A crawl's time says nothing about pace, so nobody reads one.
  const times = all.flatMap(({ driverId, teamId, laps, gap, offWeekBest }) =>
    gap === null || laps <= trouble.crawlLaps
      ? []
      : [{ driverId, teamId, seconds: offWeekBest + gap }],
  );
  const stories = [
    ...paceStories(grouped(times.map((run) => [run.teamId, run.seconds])), inputs.prestige),
    ...lapStories(grouped(all.map((run) => [run.teamId, run.laps]))),
    ...carStories(inputs, rng, race, media.blur),
    ...driverStories(
      grouped(times.map((run) => [run.driverId, run.seconds])),
      inputs,
      media.dipWeight,
    ),
  ];

  const about = ({ report }: Story) =>
    `${"driverId" in report ? report.driverId : report.teamId}|${report.kind}`;
  const ranked = stories
    .filter((story) => story.strength > 0)
    .sort((a, b) => b.strength - a.strength || (about(a) < about(b) ? -1 : 1));
  const chosen: MediaReport[] = [];
  for (const { report, strength } of ranked) {
    if (
      chosen.length >= media.most ||
      (chosen.length >= media.fewest && strength < media.threshold)
    ) {
      break;
    }
    const sameTeam = chosen.filter((other) => other.teamId === report.teamId);
    const alike = chosen.filter((other) => other.kind === report.kind);
    if (
      sameTeam.length < media.perTeam &&
      alike.length < media.perKind &&
      sameTeam.every((other) => TOPICS[other.kind] !== TOPICS[report.kind])
    ) {
      chosen.push(report);
    }
  }
  return chosen;
}
