/**
 * Every tunable number in the driver market, in one place. The author's
 * (`CLAUDE.md`): never change one unasked.
 */

export interface MarketConstants {
  /**
   * How long a contract the market hands out runs: the weight of 1 season,
   * 2 seasons, 3 seasons, in that order. Relative weights, not percentages;
   * they need not sum to anything.
   */
  readonly contractLengthWeights: readonly number[];
}

export const MARKET_CONSTANTS: MarketConstants = {
  contractLengthWeights: [1, 1, 1],
};
