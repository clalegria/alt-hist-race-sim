/**
 * The driver market's state in an advanced era: built only there, signing the
 * grid as raced, carried from year to year, rebuilt from a recipe, and never
 * touching a race. No assertion reads what a seed produced.
 */

import { FIRST_AUTHORED_SEASON } from "@alt-hist/data";
import { contractOf, coversSeason } from "@alt-hist/engine";
import { describe, expect, it } from "vitest";
import { unemployedPool } from "../lib/market.js";
import { HISTORICAL_SETTINGS, type RunSettings } from "../lib/run-settings.js";
import { nextEraYear } from "../lib/seasons.js";
import { recipeOf, runFromRecipe } from "./recipe.js";
import { createWorld, ERA_RATING_MODE, nextEraWorld, type Run, type World } from "./season.js";

const YEAR = FIRST_AUTHORED_SEASON;
const SEED = 11;

function eraWorld(advanced: boolean, settings: RunSettings = HISTORICAL_SETTINGS): World {
  return createWorld(SEED, YEAR, ERA_RATING_MODE, null, null, undefined, null, settings, {
    advanced,
  });
}

function nextYear(): number {
  const year = nextEraYear(YEAR);
  if (year === null) {
    throw new Error("No year after the first playable one");
  }
  return year;
}

/** Every driver on the world's grid holds a contract in force that year. */
function expectGridSigned(world: World): void {
  const contracts = world.market?.contracts ?? [];
  for (const entrant of world.field) {
    expect(contractOf(contracts, entrant.driverId, world.year)).toBeDefined();
  }
}

describe("the market's state", () => {
  it("exists only in an advanced era", () => {
    const basic = eraWorld(false);
    expect(basic.market).toBeNull();
    expect(basic.marketFrom).toBeNull();
    expect(eraWorld(true).market).not.toBeNull();
  });

  it("never touches a race", () => {
    const basic = eraWorld(false);
    const advanced = eraWorld(true);
    expect(advanced.field).toEqual(basic.field);
    expect(advanced.season).toEqual(basic.season);
    expect(advanced.rngState).toEqual(basic.rngState);
  });

  it("signs the first year's grid before the first race, one contract each", () => {
    const world = eraWorld(true);
    expectGridSigned(world);
    const market = world.market;
    expect(market?.contracts).toHaveLength(world.field.length);
    expect(market?.events).toHaveLength(world.field.length);
    for (const event of market?.events ?? []) {
      expect(event).toMatchObject({ year: world.year, afterRace: 0, kind: "signed" });
    }
    expect(world.marketFrom).toBeNull();
  });

  it("is carried into the next year, keeping the contracts that still run", () => {
    const first = eraWorld(true);
    const second = nextEraWorld(first, nextYear());
    expect(second.marketFrom).toEqual(first.market);
    expectGridSigned(second);
    for (const contract of second.market?.contracts ?? []) {
      expect(contract.lastSeason).toBeGreaterThanOrEqual(second.year);
    }
    for (const contract of first.market?.contracts ?? []) {
      if (contract.lastSeason >= second.year) {
        expect(second.market?.contracts).toContainEqual(contract);
      }
    }
    for (const event of second.market?.events ?? []) {
      expect(event.year).toBe(second.year);
    }
  });

  it("stays off in a basic era's next year", () => {
    expect(nextEraWorld(eraWorld(false), nextYear()).market).toBeNull();
  });

  it("sets *Who drives where* aside", () => {
    const settings: RunSettings = {
      ...HISTORICAL_SETTINGS,
      seating: { kind: "random", includeUnemployed: false },
    };
    const world = eraWorld(true, settings);
    expect(world.settings.seating).toBeNull();
    expect(world.reseated).toBeNull();
  });

  it("is rebuilt exactly from a saved run", () => {
    const first = eraWorld(true);
    const run: Run = {
      kind: "era",
      run: { startYear: first.year, seasons: [first] },
      world: nextEraWorld(first, nextYear()),
      cursor: { kind: "grid" },
    };
    const recipe = JSON.parse(JSON.stringify(recipeOf(run)));
    expect(runFromRecipe(recipe)).toEqual(run);
    // A recipe that forgets the run was advanced rebuilds another run, and is refused.
    recipe.worlds[0].advanced = false;
    expect(runFromRecipe(recipe)).toBeNull();
  });
});

describe("unemployedPool", () => {
  it("is empty without a market", () => {
    expect(unemployedPool(eraWorld(false))).toEqual([]);
  });

  it("holds nobody under contract, and nobody twice", () => {
    const world = eraWorld(true);
    const pool = unemployedPool(world);
    expect(new Set(pool).size).toBe(pool.length);
    const contracts = world.market?.contracts ?? [];
    for (const driverId of pool) {
      expect(contracts.some((c) => c.driverId === driverId && coversSeason(c, world.year))).toBe(
        false,
      );
    }
    for (const entrant of world.field) {
      expect(pool).not.toContain(entrant.driverId);
    }
  });
});
