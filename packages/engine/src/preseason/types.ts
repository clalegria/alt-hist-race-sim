/** What the pre-season test reads, and the test as plain data, so a world holding it still serialises. */

import type { RaceEntrant } from "../race/types.js";

/** What the test and the media read about the season to come. */
export interface PreseasonInputs {
  /** The grid that will race round 1. */
  readonly field: readonly RaceEntrant[];
  /** How many races the season runs. */
  readonly rounds: number;
  /** Each team's prestige going in, 1-100: what is expected of it. */
  readonly prestige: Readonly<Record<string, number>>;
  /** Drivers who last raced for another team; never a rookie. */
  readonly newSignings: readonly string[];
  /** How far below himself a driver is this season, settling in or off form, 0-1; absent for none. */
  readonly dips: Readonly<Record<string, number>>;
}

/** One car's day. */
export interface TestRun {
  readonly driverId: string;
  readonly teamId: string;
  /** 0 when it broke down before setting a time. */
  readonly laps: number;
  /** Seconds behind the day's fastest; null with no laps. */
  readonly gap: number | null;
}

/** One day's timesheet. */
export interface TestDay {
  /** Seconds the day's fastest time is off the week's; null when nobody set one. */
  readonly offWeekBest: number | null;
  /** Fastest first, then those without a time by id. */
  readonly runs: readonly TestRun[];
}

/**
 * What the media says about a team, right or wrong. Its pace: `fast`, against
 * the grid; `surprise` or `disappointing`, against its prestige. What a
 * timesheet can't show: `longRuns` or `poorLongRuns`, its race pace;
 * `tyreWear`, race pace well short of its one-lap pace; `difficult`, a car
 * that is hard to drive. Its laps: `unreliable` or `smooth`.
 */
export type TeamReportKind =
  | "fast"
  | "surprise"
  | "disappointing"
  | "longRuns"
  | "poorLongRuns"
  | "tyreWear"
  | "difficult"
  | "unreliable"
  | "smooth";

/** What it says about a driver: `struggling` is poor form in a new signing. */
export type DriverReportKind = "goodForm" | "poorForm" | "struggling";

/** One story, as a fact for a screen or a report to word. */
export type MediaReport =
  | { readonly kind: TeamReportKind; readonly teamId: string }
  | { readonly kind: DriverReportKind; readonly driverId: string; readonly teamId: string };

/** The test before a season's first race. */
export interface PreseasonTest {
  readonly days: readonly TestDay[];
  /** Strongest first. */
  readonly reports: readonly MediaReport[];
}
