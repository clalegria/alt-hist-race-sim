/**
 * The driver market's state in an advanced era: built only there, signing the
 * grid as raced, carried from year to year, rebuilt from a recipe, and never
 * touching a race. No assertion reads what a seed produced.
 */

import { FIRST_AUTHORED_SEASON } from "@alt-hist/data";
import { contractOf, coversSeason } from "@alt-hist/engine";
import { describe, expect, it } from "vitest";
import { unemployedPool, yearMarket } from "../lib/market.js";
import { HISTORICAL_SETTINGS, OPENING_TEAMS, type RunSettings } from "../lib/run-settings.js";
import { nextEraYear } from "../lib/seasons.js";
import { recipeOf, runFromRecipe } from "./recipe.js";
import {
  createWorld,
  ERA_RATING_MODE,
  marketInputsOf,
  nextEraWorld,
  type Run,
  type World,
} from "./season.js";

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

  it("records the reputation, 1-100, every contract was signed at", () => {
    const first = eraWorld(true);
    const second = nextEraWorld(first, nextYear());
    for (const world of [first, second]) {
      for (const contract of world.market?.contracts ?? []) {
        expect(contract.signedAt).toBeGreaterThanOrEqual(1);
        expect(contract.signedAt).toBeLessThanOrEqual(100);
      }
    }
  });

  it("signs the first year's grid before the first race, one contract each", () => {
    const world = eraWorld(true);
    expectGridSigned(world);
    const contracts = world.market?.contracts ?? [];
    expect(contracts.filter((c) => c.firstSeason <= world.year)).toHaveLength(world.field.length);
    const opening = world.market?.events.filter((event) => event.afterRace === 0) ?? [];
    expect(opening).toHaveLength(world.field.length);
    for (const event of opening) {
      expect(event).toMatchObject({ year: world.year, kind: "signed" });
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
    // Still in force, unless the second year's own end of season cut it short.
    for (const contract of first.market?.contracts ?? []) {
      if (contract.lastSeason >= second.year) {
        const carried = second.market?.contracts.find(
          (c) =>
            c.driverId === contract.driverId &&
            c.teamId === contract.teamId &&
            c.firstSeason === contract.firstSeason,
        );
        expect(carried?.lastSeason).toBeGreaterThanOrEqual(second.year);
        expect(carried?.lastSeason).toBeLessThanOrEqual(contract.lastSeason);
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

/** The run's first `count` years, each built off the last as Continue does. */
function eraYears(count: number): World[] {
  const years = [eraWorld(true)];
  while (years.length < count) {
    const last = years.at(-1) as World;
    const year = nextEraYear(last.year);
    if (year === null) {
      break;
    }
    years.push(nextEraWorld(last, year));
  }
  return years;
}

describe("the end-of-season market", () => {
  const years = eraYears(3);

  it("seats every year after the first by the contracts the year before signed", () => {
    for (const [index, world] of years.entries()) {
      const before = years[index - 1];
      if (before === undefined) {
        expect(world.marketSeats).toBeNull();
        continue;
      }
      expect(world.marketSeats).not.toBeNull();
      const drivers = world.field.map((entrant) => entrant.driverId);
      expect(new Set(drivers).size).toBe(drivers.length);
      for (const entrant of world.field) {
        expect(
          contractOf(before.market?.contracts ?? [], entrant.driverId, world.year)?.teamId,
        ).toBe(entrant.teamId);
      }
      // Nobody needed signing before the first race: the market had seated them all.
      expect(world.market?.events.filter((event) => event.afterRace === 0)).toEqual([]);
    }
  });

  it("logs its moves during the season, sackings after its last race, for the year that follows", () => {
    for (const world of years) {
      const rounds = world.season.races.length;
      const late = world.market?.events.filter((event) => event.afterRace > 0) ?? [];
      expect(late.length).toBeGreaterThan(0);
      for (const event of late) {
        expect(event.afterRace).toBeLessThanOrEqual(rounds);
        if (event.kind === "sacked") {
          expect(event.afterRace).toBe(rounds);
        }
        if (event.kind === "signed" || event.kind === "renewed" || event.kind === "unretired") {
          expect(event.lastSeason).toBeGreaterThan(world.year);
        } else {
          expect(event.lastSeason).toBe(world.year);
        }
      }
    }
  });

  it("reads the market after every race but the last, and stores what those turns signed", () => {
    for (const world of years) {
      if (world.reputations === null || nextEraYear(world.year) === null) {
        continue;
      }
      const { turns, market } = yearMarket(
        marketInputsOf({ ...world, reputations: world.reputations }),
      );
      const rounds = world.season.races.length;
      expect(turns?.ticks.map((tick) => tick.afterRace)).toEqual(
        Array.from({ length: rounds - 1 }, (_, index) => index + 1),
      );
      expect(market).toEqual(world.market);
    }
  });

  it("knows the engine each team races next season, whatever the run keeps", () => {
    const kept: Partial<RunSettings>[] = [
      {},
      { engineSuppliers: "first" },
      { teams: OPENING_TEAMS },
    ];
    for (const over of kept) {
      let world = eraWorld(true, { ...HISTORICAL_SETTINGS, ...over });
      for (let year = nextEraYear(world.year), n = 0; year !== null && n < 3; n += 1) {
        const { reputations } = world;
        if (reputations === null) {
          throw new Error("expected an advanced era's reputations");
        }
        const expected = new Map(
          marketInputsOf({ ...world, reputations }).nextTeams?.map((t) => [t.teamId, t.engineId]),
        );
        world = nextEraWorld(world, year);
        expect(world.field.length).toBeGreaterThan(0);
        for (const { teamId, engineId } of world.field) {
          expect(engineId, `${teamId} ${world.year}`).toBe(expected.get(teamId));
        }
        year = nextEraYear(world.year);
      }
    }
  });

  it("carries each year's standings into the next", () => {
    const [first, second] = years;
    expect(first?.reputationsFrom).toBeNull();
    expect(first?.reputations).not.toBeNull();
    expect(second?.reputationsFrom).toBe(first?.reputations);
    for (const entrant of first?.field ?? []) {
      expect(first?.reputations?.drivers[entrant.driverId]).toBeDefined();
    }
  });

  it("keeps a year the same when it is rebuilt in place", () => {
    const second = years[1];
    if (second === undefined) {
      throw new Error("expected a second year");
    }
    const again = createWorld(
      second.seed,
      second.year,
      second.ratingMode,
      null,
      null,
      second.randomness,
      null,
      second.settings,
      {
        start: years[0]?.year ?? null,
        lastRaced: null,
        advanced: true,
        lastMarket: second.marketFrom,
        lastReputations: second.reputationsFrom,
      },
    );
    expect(again.field).toEqual(second.field);
    expect(again.market).toEqual(second.market);
  });
});
