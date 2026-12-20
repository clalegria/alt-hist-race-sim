/**
 * The driver market's state: who is signed where, until when, and what
 * happened. Plain data, so a world holding it still serialises
 * (`docs/design/era-advanced.md` §2, *what is stored and what is derived*).
 */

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
   * `sacked` by a team he disappointed.
   */
  readonly kind: "signed" | "renewed" | "released" | "retired" | "sacked";
  readonly driverId: string;
  readonly teamId: string;
  /** The contract's last season: for a cut one, the season it now ends with. */
  readonly lastSeason: number;
}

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
  readonly contracts: readonly Contract[];
  readonly events: readonly MarketEvent[];
}

/** One seat on a grid as raced: who drove for whom. */
export interface Seat {
  readonly driverId: string;
  readonly teamId: string;
}
