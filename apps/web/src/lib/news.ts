/**
 * Which of a year's races had news after them, for Continue: it always stops
 * at a news page with something on it, and passes an empty one by unless the
 * reader asked to stop at every one.
 */

import type { MarketState } from "@alt-hist/engine";
import type { World } from "../store/season.js";

/** What a news page tells: everything the market stamps with the race it followed. */
const TOLD = [
  "events",
  "rumours",
  "folds",
  "entries",
  "carCuts",
  "extraCars",
] as const satisfies readonly (keyof MarketState)[];

/**
 * Whether Continue stops at the news after each of the year's races, by round;
 * null outside an advanced era, which has no news. The last race's comes on the
 * final moves page, which is always a stop.
 */
export function newsStops(
  { market, season }: Pick<World, "market" | "season">,
  stopAtEmpty: boolean,
): readonly boolean[] | null {
  if (market === null) {
    return null;
  }
  const told = new Set(TOLD.flatMap((kind) => market[kind].map((item) => item.afterRace)));
  return season.races.map((_, round) => stopAtEmpty || told.has(round + 1));
}
