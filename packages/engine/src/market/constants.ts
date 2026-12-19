/**
 * Every tunable number in the driver market, in one place. The author's
 * (`CLAUDE.md`): never change one unasked.
 */

/**
 * How a reputation (a driver's) or a prestige (a team's) is built, one season at
 * a time (`reputation.ts`). Every value is a starting point the author sets
 * by watching the market; none is fitted.
 */
export interface StandingConstants {
  /** Where a newcomer of `skillMidpoint` starts, and what "unknown" means. */
  readonly unknown: number;
  /** The skill (an overall, 1-100) that starts exactly at `unknown`. */
  readonly skillMidpoint: number;
  /** Reputation per skill point above or below the midpoint, at the start. */
  readonly skillWeight: number;
  /** What a full season with no result is worth. */
  readonly seasonFloor: number;
  /** Added for winning every race of a season: a rate, so half the races is half. */
  readonly winWeight: number;
  /** Added for every pole of a season, as a rate like the wins. */
  readonly poleWeight: number;
  /** Added for taking every point handed out that season: a share, so a fifth is a fifth. */
  readonly pointsWeight: number;
  /**
   * How far one full season moves the results part towards what that season
   * was worth, 0-1. A part-season moves it by its share of the races, so a
   * few starts leave a reputation near where it was.
   */
  readonly resultsPull: number;
  /** Added for each title. */
  readonly titleWeight: number;
  /** The share of the titles part kept from one year to the next, 0-1: titles fade slowly. */
  readonly titleKeep: number;
}

/** Beating team-mates: how much it is worth, and how fast it fades. Drivers only. */
export interface DuelConstants {
  /** The most a full season against one team-mate can move a reputation. */
  readonly weight: number;
  /**
   * What a reputation gap promises: the stronger of two team-mates is expected
   * to take 1 / (1 + 10^(-gap / scale)) of their points. Larger means a gap
   * promises less, so beating a better team-mate is a smaller surprise.
   */
  readonly scale: number;
  /** The share of the team-mate part kept from one year to the next, 0-1. */
  readonly keep: number;
}

export interface MarketConstants {
  /**
   * How long a contract the market hands out runs: the weight of 1 season,
   * 2 seasons, 3 seasons, in that order. Relative weights, not percentages;
   * they need not sum to anything.
   */
  readonly contractLengthWeights: readonly number[];
  /** A driver's reputation, from results, titles and team-mates. */
  readonly reputation: StandingConstants;
  readonly duels: DuelConstants;
  /** A team's prestige, from results and titles; its skill is its car's overall. */
  readonly prestige: StandingConstants;
}

export const MARKET_CONSTANTS: MarketConstants = {
  contractLengthWeights: [1, 1, 1],
  reputation: {
    unknown: 30,
    skillMidpoint: 75,
    skillWeight: 0.8,
    seasonFloor: 20,
    winWeight: 60,
    poleWeight: 20,
    pointsWeight: 200,
    resultsPull: 0.4,
    titleWeight: 25,
    titleKeep: 0.94,
  },
  duels: {
    weight: 30,
    scale: 120,
    keep: 0.85,
  },
  prestige: {
    unknown: 30,
    skillMidpoint: 75,
    skillWeight: 0.8,
    seasonFloor: 20,
    winWeight: 60,
    poleWeight: 20,
    pointsWeight: 200,
    resultsPull: 0.4,
    titleWeight: 25,
    titleKeep: 0.94,
  },
};
