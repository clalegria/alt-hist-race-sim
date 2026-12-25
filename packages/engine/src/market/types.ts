/**
 * The driver market's state: who is signed where, until when, and what
 * happened. Plain data, so a world holding it still serialises
 * (`docs/design/era-advanced.md` §2, *what is stored and what is derived*).
 */

import type { OffSeason, StepDown } from "../progression/types.js";

/** A driver signed to a team for a span of seasons, both ends counted. */
export interface Contract {
  readonly driverId: string;
  /** The team's permanent id, the same across its names (`team-eras.md`). */
  readonly teamId: string;
  readonly firstSeason: number;
  readonly lastSeason: number;
  /**
   * The driver's reputation, 1-100, when the team signed him: what it hoped
   * for, which disappointment measures him against. Recorded, never re-read.
   */
  readonly signedAt: number;
}

/**
 * Something the market did, stamped with where in the season it happened:
 * `afterRace` is how many of the year's races had been run, 0 for before the
 * first, so the reveal can show it only once the reader has passed that race.
 */
export interface MarketEvent {
  readonly year: number;
  readonly afterRace: number;
  /**
   * A new contract: `renewed` with the team whose contract just ran out,
   * `signed` with any other, or the first one the run gave the driver.
   * A contract cut short: `released` by a team that folds, shrinks or loses
   * its owner-driver's seat to him, `retired` when the driver stops racing,
   * `sacked` by a team he disappointed or that wanted a star left without a seat,
   * `paidOff` during the season by a top team that signs a much better free
   * driver in his place, or a senior team its full junior's, `poached` by a bigger team buying
   * him out (`teamId` the team he leaves; his `signed` follows), `promoted`
   * by a senior team calling him up out of its full junior's, the same way.
   * `unretired` when a retired driver comes back (`teamId` the team he joins;
   * his `signed` follows).
   */
  readonly kind:
    | "signed"
    | "renewed"
    | "released"
    | "retired"
    | "sacked"
    | "paidOff"
    | "poached"
    | "promoted"
    | "unretired";
  readonly driverId: string;
  /** For a driver without a drive who retires, the team he last raced for in the run. */
  readonly teamId: string;
  /**
   * The contract's last season: for a cut one, the season it now ends with;
   * for a driver without a drive who retires, the year he retires in.
   */
  readonly lastSeason: number;
  /** Why a `retired` driver stopped; absent on every other kind. */
  readonly reason?: RetirementReason;
}

/**
 * Why a driver retires: `age`, the retirement age rolled for him (random
 * retirement); `career`, his real final season (historical retirement);
 * `limit`, past the signing pool's ages; `gaveUp`, an older driver without a
 * drive who chose to stop.
 */
export type RetirementReason = "age" | "career" | "limit" | "gaveUp";

/**
 * The market as one year left it.
 *
 * `contracts` are every contract in force that year or signed for a later one;
 * a contract that ran out before the year is gone. `events` are that year's
 * only: a run's history is its years' events in order. Who is unemployed is
 * derived, never stored: the run's signing pool minus everyone holding a
 * contract.
 */
export interface MarketState {
  /** The run's first season: a driver whose real career ended before it stays retired. */
  readonly since: number;
  readonly contracts: readonly Contract[];
  readonly events: readonly MarketEvent[];
  /** Everyone who has raced in the run, by id: the team he last raced for. */
  readonly lastTeams: Readonly<Record<string, string>>;
  /**
   * Under random retirement, each driver's retirement age, by id: the age of
   * the last season he may race. Rolled once, the first year he can be signed
   * (`retirementAge`), never re-rolled; racing on raises it by one (`raceOn`).
   */
  readonly retirementAges: Readonly<Record<string, number>>;
  /** The seasons each driver due to stop decided to race on after, by id (`raceOn`). */
  readonly racedOn: Readonly<Record<string, readonly number[]>>;
  /**
   * Everyone the run has retired, by id: the year he retired in. Never signed
   * again unless he comes back, which takes him off it (`seekComebacks`).
   */
  readonly retired: Readonly<Record<string, number>>;
  /** The season each driver who came out of retirement came back for, by id: once at most. */
  readonly comebacks: Readonly<Record<string, number>>;
  readonly careers: Careers;
  /**
   * Each driver's latest unbroken run of seasons at one team, by id: the run's
   * seasons, and in its first year the real ones before it (`openingMarket`).
   */
  readonly stints: Readonly<Record<string, Stint>>;
  /**
   * Every team each driver has raced for, by driver then team id: the real
   * seasons before the run (`openingFormerTeams`), then the run's, each added
   * once its season is over.
   */
  readonly formerTeams: Readonly<Record<string, Readonly<Record<string, FormerTeam>>>>;
  /** That year's rumours only, like `events`; whether each came true is derived (`rumourOutcome`). */
  readonly rumours: readonly Rumour[];
  /** That year's folds only, like `rumours`: each team folding and when it said so. */
  readonly folds: readonly Fold[];
  /** That year's announcements of new teams, like `folds`. */
  readonly entries: readonly Entry[];
  /** That year's teams cutting cars, like `folds`. */
  readonly carCuts: readonly CarCut[];
  /** That year's teams adding cars, like `folds`. */
  readonly extraCars: readonly ExtraCar[];
  /** Whom each team with a seat open would most want, race by race, that year's only. */
  readonly favourites: readonly Favourites[];
}

/**
 * A team racing this season that will not race the next, announcing it after
 * `afterRace` races (the season's length: after the last). From then its
 * contracts for next season are void (`seasonFolds`).
 */
export interface Fold {
  readonly year: number;
  readonly afterRace: number;
  readonly teamId: string;
}

/** A team new next season saying so after `afterRace` races, before or as it first signs anyone (`seasonEntries`). */
export interface Entry {
  readonly year: number;
  readonly afterRace: number;
  readonly teamId: string;
}

/**
 * A team racing on with fewer cars, announcing it after `afterRace` races.
 * Until then it signs for the cars it has; from then it runs `seats`, and
 * whoever no longer fits is released (`seasonCarCuts`).
 */
export interface CarCut {
  readonly year: number;
  readonly afterRace: number;
  readonly teamId: string;
  /** Its cars next season. */
  readonly seats: number;
}

/**
 * A team racing on with more cars, announcing it after `afterRace` races.
 * Until then it signs for the cars it has; from then for `seats` (`seasonExtraCars`).
 */
export interface ExtraCar {
  readonly year: number;
  readonly afterRace: number;
  readonly teamId: string;
  /** Its cars next season. */
  readonly seats: number;
}

/**
 * Whom a team with a seat open after `afterRace` races would most want of the
 * drivers it could plausibly get, for the reader only: no signing reads it.
 */
export interface Favourites {
  readonly afterRace: number;
  readonly teamId: string;
  /** Drivers of other teams or none, most wanted first. */
  readonly driverIds: readonly string[];
  /** Its own drivers out of contract it would choose first for its open seats. */
  readonly staying: readonly string[];
}

/** A team a driver has raced for: the last season he did, and the titles he won with it. */
export interface FormerTeam {
  readonly last: number;
  readonly titles: number;
  /** The season it last sacked him or paid him off, in the run; absent if it never did. */
  readonly letGo?: number;
}

/** Seasons in a row a driver raced for one team, both ends counted. */
export interface Stint {
  readonly teamId: string;
  readonly from: number;
  readonly last: number;
}

/**
 * Talk in the paddock, stamped like an event (`afterRace`), for the reader;
 * the market reads only a `fold`, a driver shying away from the team. `move`: a driver linked with a team, his
 * own for a new contract; `retire`: a driver said to be stopping; `fold`: a
 * team said to be in trouble; `enter`: a team said to be joining next season;
 * `carCut` and `extraCar`: a team said to be cutting or adding a car; `sack`: a driver under contract
 * said to be losing his seat at his team.
 */
export type Rumour =
  | {
      readonly kind: "move";
      readonly year: number;
      readonly afterRace: number;
      readonly driverId: string;
      readonly teamId: string;
      /** An outlandish link nobody in the market made (`longShots`): for the report, never the reader. */
      readonly longShot?: true;
    }
  | {
      readonly kind: "sack";
      readonly year: number;
      readonly afterRace: number;
      readonly driverId: string;
      readonly teamId: string;
    }
  | {
      readonly kind: "retire" | "comeback";
      readonly year: number;
      readonly afterRace: number;
      readonly driverId: string;
    }
  | {
      readonly kind: "fold" | "enter" | "carCut" | "extraCar";
      readonly year: number;
      readonly afterRace: number;
      readonly teamId: string;
    };

/** Under *Peak timing: Random*, where a driver's peak sits in the run. */
export interface RolledPeak {
  readonly peakSeason: number;
  readonly peakSeasons: number;
}

/**
 * Under *Driver career events: By adaptability*, what a driver's seasons in
 * the run have thrown at him, in place of his authored events.
 */
export interface RolledEvents {
  readonly stepDown?: StepDown;
  readonly offSeasons: readonly OffSeason[];
  /** A first season at a new team, in off seasons' units. */
  readonly settling: readonly OffSeason[];
}

/**
 * The careers the run rolled, by driver id: each rolled once and never
 * re-rolled (`careers.ts`). A world's market holds the rolls through the
 * season after it, the one its contracts sign.
 */
export interface Careers {
  readonly peaks: Readonly<Record<string, RolledPeak>>;
  readonly events: Readonly<Record<string, RolledEvents>>;
}

/** One seat on a grid as raced: who drove for whom. */
export interface Seat {
  readonly driverId: string;
  readonly teamId: string;
}
