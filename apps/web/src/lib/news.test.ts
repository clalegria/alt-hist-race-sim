/** Which races Continue stops after for their news. */

import { describe, expect, it } from "vitest";
import { advancedWorld, seededWorld } from "../test-support.js";
import { newsStops } from "./news.js";
import { revealYear } from "./reveal.js";

const world = advancedWorld();

describe("the news Continue stops at", () => {
  it("is none at all outside an advanced era", () => {
    expect(newsStops(seededWorld(), false)).toBeNull();
    expect(newsStops(seededWorld(), true)).toBeNull();
  });

  it("is every race's whose page has something new on it, and no other's", () => {
    const stops = newsStops(world, false);
    expect(stops).toHaveLength(world.season.races.length);
    stops?.forEach((stop, round) => {
      const { market } = revealYear(world, { kind: "review" });
      if (market === null) {
        throw new Error("an advanced era has a market");
      }
      const told = [
        market.events,
        market.rumours,
        market.folds,
        market.entries,
        market.carCuts,
        market.extraCars,
      ].some((items) => items.some(({ afterRace }) => afterRace === round + 1));
      expect(stop, `round ${round}`).toBe(told);
    });
  });

  it("is never skipped, whatever else is, and is every race's when asked to stop at them all", () => {
    if (world.market === null) {
      throw new Error("an advanced era has a market");
    }
    const { events } = world.market;
    const event = events[0];
    if (event === undefined) {
      throw new Error("the market signs somebody");
    }
    const quiet = {
      ...world.market,
      events: [{ ...event, afterRace: 1 }],
      rumours: [],
      folds: [],
      entries: [],
      carCuts: [],
      extraCars: [],
    };
    const only = newsStops({ season: world.season, market: quiet }, false);
    expect(only?.map((stop, round) => (stop ? round : -1)).filter((round) => round >= 0)).toEqual([
      0,
    ]);
    const all = newsStops({ season: world.season, market: quiet }, true);
    expect(all?.every((stop) => stop)).toBe(true);
  });
});
