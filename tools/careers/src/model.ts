/**
 * The real record, one shape whichever source it came from (the database dump
 * or the API). Drivers and constructors are the source's own reference ids
 * (`max_verstappen`, `team_lotus`), which the dump and the API share; mapping
 * them onto the pools' ids is `match.ts` and `attribute.ts`.
 */

import type { DropRule } from "./points.js";

/** One car in one race, or a share of one: a shared drive is a row per driver. */
export interface RaceRow {
  readonly driver: string;
  readonly constructor: string;
  /** The car number, which tells a shared drive's rows apart from two cars. */
  readonly car: string;
  /** Finishing order, classified or not; null when the source gives none. */
  readonly position: number | null;
  /** Whether the position counts as a finish (wins and podiums need it). */
  readonly classified: boolean;
  /** Starting position, null when the source gives none. */
  readonly grid: number | null;
  /** Real points for this row, already split if the car was shared. */
  readonly points: number;
  /** False for a car that was entered but never took the start. */
  readonly started: boolean;
}

/** Who started from pole, and in what: the record books' pole, not the fastest qualifier. */
export interface Pole {
  readonly driver: string;
  readonly constructor: string;
}

export interface Race {
  readonly year: number;
  readonly round: number;
  readonly name: string;
  /** The Indy 500, a championship round 1950-60 that the app's calendars omit. */
  readonly isIndy: boolean;
  readonly rows: readonly RaceRow[];
  /** The sprint's rows, read for points only. */
  readonly sprint: readonly RaceRow[];
  /** From grid 1; null when that was not one driver (a shared car), until an override says. */
  readonly pole: Pole | null;
}

/** One real season. */
export interface RealSeason {
  readonly year: number;
  readonly races: readonly Race[];
  /** Each driver's total in the stored standings: checked against, not used. */
  readonly standingsPoints: ReadonlyMap<string, number>;
  /** How many results counted, for the official points (`points.ts`). */
  readonly dropRule: DropRule;
  readonly driverChampion: string;
  /** The constructors' champion, from 1958; null before. */
  readonly constructorChampion: string | null;
}

/** A driver as the source knows them, for matching onto the pool. */
export interface RealDriver {
  readonly ref: string;
  readonly forename: string;
  readonly surname: string;
  /** `YYYY-MM-DD`, or "" when unknown. */
  readonly dateOfBirth: string;
}

/** A constructor's display name, for matching onto a team's name that year. */
export type ConstructorNames = ReadonlyMap<string, string>;

/** The first constructors' championship. */
export const FIRST_CONSTRUCTORS_TITLE = 1958;

/** The Indy 500's last year as a championship round. */
export const LAST_INDY_ROUND = 1960;
