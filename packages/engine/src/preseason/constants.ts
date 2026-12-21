/**
 * Every tunable number in the pre-season test, in one place. The author's
 * (`CLAUDE.md`): never change one unasked.
 */

/** A range a roll lands evenly in. */
export interface PreseasonRange {
  readonly min: number;
  readonly max: number;
}

/** How many laps a car does in a day, by its reliability, 1-100. */
export interface LapConstants {
  readonly atZero: number;
  readonly atHundred: number;
  /** How far a day strays from that, as a standard deviation. */
  readonly spread: number;
  readonly min: number;
  readonly max: number;
}

/** How a day a car breaks down on goes, on one roll: a washout, else a crawl, else cut short. */
export interface TroubleConstants {
  /** The chance it never sets a time: 0 laps. */
  readonly washoutOdds: number;
  /** The chance it manages only a few very slow laps. */
  readonly crawlOdds: number;
  /** The most laps a crawl manages; below `LapConstants.min`, so a crawl is told by its laps. */
  readonly crawlLaps: number;
  /** Seconds a crawl adds on top of the day's handicap. */
  readonly crawlSlower: PreseasonRange;
  /** The share of its laps a day cut short keeps. */
  readonly shortened: PreseasonRange;
}

/** How the media reads the test. A strength of 1 is one standard deviation from the grid. */
export interface MediaConstants {
  /**
   * How blurred its look at what a timesheet can't show is (long runs, tyre
   * wear, handling), against the grid's real spread: 0 sees the truth, 1 as
   * much guesswork as truth.
   */
  readonly blur: number;
  /** Strength per unit of a driver's dip that season (`PreseasonInputs.dips`). */
  readonly dipWeight: number;
  /** The strength a story needs once there are `fewest`. */
  readonly threshold: number;
  readonly fewest: number;
  readonly most: number;
  readonly perTeam: number;
  readonly perKind: number;
}

export interface PreseasonConstants {
  readonly days: number;
  /** The chance a team of more than one car runs them all on a day, not just one. */
  readonly allCarsOdds: number;
  /** The most seconds a car hides on a day it runs properly. */
  readonly handicapMax: number;
  /** The share of the handicap that is its team's plan for the week, not the car's day, 0-1. */
  readonly planShare: number;
  readonly laps: LapConstants;
  readonly trouble: TroubleConstants;
  readonly media: MediaConstants;
}

/** Starting values, for the author to judge by eye. */
export const PRESEASON_CONSTANTS: PreseasonConstants = {
  days: 3,
  allCarsOdds: 0.6,
  handicapMax: 3,
  planShare: 0.5,
  laps: { atZero: 30, atHundred: 130, spread: 18, min: 12, max: 160 },
  trouble: {
    washoutOdds: 0.2,
    crawlOdds: 0.25,
    crawlLaps: 9,
    crawlSlower: { min: 2, max: 10 },
    shortened: { min: 0.25, max: 0.75 },
  },
  media: {
    blur: 0.75,
    dipWeight: 2,
    threshold: 1.25,
    fewest: 6,
    most: 10,
    perTeam: 2,
    perKind: 2,
  },
};
