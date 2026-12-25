/**
 * The driver market's state in an advanced era: built only there, signing the
 * grid as raced, carried from year to year, rebuilt from a recipe, and never
 * touching a race. No assertion reads what a seed produced.
 */

import { authoredSeasons, FIRST_AUTHORED_SEASON, hasSeason, seasonSeed } from "@alt-hist/data";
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
  nextGridAt,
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
      if (world.reputations === null) {
        throw new Error("expected an advanced era's reputations");
      }
      const { turns, market } = yearMarket(
        marketInputsOf({ ...world, reputations: world.reputations }),
      );
      const rounds = world.season.races.length;
      expect(turns.ticks.map((tick) => tick.afterRace)).toEqual(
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
          marketInputsOf({ ...world, reputations }).nextTeams.map((t) => [t.teamId, t.engineId]),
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

describe("next season's grid", () => {
  const first = eraWorld(true);
  const worlds = [first, nextEraWorld(first, nextYear())];
  /** Each world after each of its races, the last included. */
  const grids = worlds.flatMap((world) =>
    world.season.races.map((_, index) => {
      const view = nextGridAt(world, index + 1);
      if (view === null) {
        throw new Error(`No grid after race ${index + 1} of ${world.year}`);
      }
      return { world, racesRun: index + 1, view };
    }),
  );

  it("exists only in an advanced era", () => {
    expect(nextGridAt(eraWorld(false), 1)).toBeNull();
  });

  it("carries the last season's teams, cars and engines on past the last season file", () => {
    for (const retirement of [null, "random"] as const) {
      const last = createWorld(
        SEED,
        Math.max(...authoredSeasons),
        ERA_RATING_MODE,
        null,
        null,
        undefined,
        null,
        { ...HISTORICAL_SETTINGS, retirement },
        { advanced: true },
      );
      const rounds = last.season.races.length;
      const view = nextGridAt(last, rounds);
      expect(view?.year).toBe(last.year + 1);
      expect(new Set(view?.teams.map((team) => team.teamId))).toEqual(
        new Set(last.field.map((entrant) => entrant.teamId)),
      );
      expect(view?.teams.flatMap((team) => team.seats).length).toBe(last.field.length);
      expect(Object.values(view?.engines ?? {}).every(({ was }) => was === null)).toBe(true);
      expect([last.market?.folds, last.market?.entries]).toEqual([[], []]);
      // A driver still racing in the last file has not retired there.
      const retired = last.market?.events.filter((event) => event.kind === "retired") ?? [];
      expect(retired.length).toBeLessThan(last.field.length);
      if (retirement === null) {
        expect(retired).toEqual([]);
      }
      expect(view?.teams.some((team) => team.seats.some((s) => s.state === "signed"))).toBe(true);
      expect(last.market?.events.some((event) => event.afterRace > 0)).toBe(true);
    }
  });

  it("puts nobody in two seats, nor in a seat and without a drive", () => {
    for (const { view } of grids) {
      const seated = view.teams.flatMap((team) =>
        team.seats.flatMap((seat) => (seat.state === "open" ? [] : [seat.driverId])),
      );
      expect(new Set(seated).size).toBe(seated.length);
      const free = [...view.available.raced, ...view.available.juniors].map((d) => d.driverId);
      expect(new Set(free).size).toBe(free.length);
      expect(free.filter((id) => seated.includes(id))).toEqual([]);
    }
  });

  it("has a figure for everyone and every team it names", () => {
    for (const { view } of grids) {
      const named = [
        ...view.teams.flatMap((team) => [
          ...team.seats.flatMap((seat) => (seat.state === "open" ? [] : [seat.driverId])),
          ...team.names.map((name) => name.driverId),
        ]),
        ...view.available.raced.map((driver) => driver.driverId),
        ...view.available.juniors.map((driver) => driver.driverId),
      ];
      for (const id of named) {
        expect(view.reputations[id]?.now, id).toBeGreaterThan(0);
      }
      for (const team of view.teams) {
        expect(view.prestiges[team.teamId]?.now, team.teamId).toBeGreaterThan(0);
        expect(view.engines[team.teamId]?.next, team.teamId).toBeDefined();
      }
    }
  });

  it("lists the best teams and the best free drivers first", () => {
    for (const { view } of grids) {
      const standing = view.teams.map((team) => view.prestiges[team.teamId]?.now ?? 0);
      expect(standing).toEqual([...standing].sort((a, b) => b - a));
      for (const list of [view.available.raced, view.available.juniors]) {
        const order = list.map((driver) => driver.reputation);
        expect(order).toEqual([...order].sort((a, b) => b - a));
      }
    }
  });

  it("ends the season as the grid the next one signs over: its contracts, and no other", () => {
    for (const { world, racesRun, view } of grids) {
      if (racesRun < world.season.races.length) {
        continue;
      }
      const held = (world.market?.contracts ?? [])
        .filter((contract) => contract.lastSeason > world.year)
        .map((contract) => `${contract.driverId}|${contract.teamId}`);
      const signed = view.teams.flatMap((team) =>
        team.seats.flatMap((seat) =>
          seat.state === "signed" ? [`${seat.driverId}|${team.teamId}`] : [],
        ),
      );
      expect(signed.sort()).toEqual(held.sort());
    }
  });

  it("shows a driver still racing without next year's seat as still at his team", () => {
    let shown = 0;
    for (const { world, view } of grids) {
      const teams = new Map(world.field.map((entrant) => [entrant.driverId, entrant.teamId]));
      for (const driver of view.available.raced) {
        expect(driver.racingFor).toBe(teams.get(driver.driverId) ?? null);
        shown += driver.racingFor === null ? 0 : 1;
      }
    }
    expect(shown).toBeGreaterThan(0);
  });
});

describe("the year's new teams", () => {
  const years = authoredSeasons.filter((year) => hasSeason(year + 1));
  const idsOf = (year: number) => [
    ...new Set(seasonSeed(year).entries.map((entry) => entry.teamId)),
  ];
  const joiningAfter = (year: number) =>
    idsOf(year + 1).filter((teamId) => !idsOf(year).includes(teamId));
  const year = years.find((each) => joiningAfter(each).length > 0) ?? 0;
  const world = createWorld(
    SEED,
    year,
    ERA_RATING_MODE,
    null,
    null,
    undefined,
    null,
    HISTORICAL_SETTINGS,
    { advanced: true },
  );
  const market = world.market;

  it("each says so once, before anyone signs for it or is linked with it", () => {
    expect(market?.entries.map((entry) => entry.teamId).sort()).toEqual(joiningAfter(year).sort());
    for (const { teamId, afterRace } of market?.entries ?? []) {
      const signings = (market?.events ?? []).filter(
        (event) => event.teamId === teamId && event.kind === "signed",
      );
      expect(signings.every((event) => event.afterRace >= afterRace)).toBe(true);
      const heard = Math.min(
        afterRace,
        ...(market?.rumours ?? []).flatMap((rumour) =>
          rumour.kind === "enter" && rumour.teamId === teamId ? [rumour.afterRace] : [],
        ),
      );
      for (const rumour of market?.rumours ?? []) {
        if (rumour.kind === "move" && rumour.teamId === teamId) {
          expect(rumour.afterRace).toBeGreaterThanOrEqual(heard);
        }
      }
    }
  });
});

describe("the year's extra cars", () => {
  const years = authoredSeasons.filter((year) => hasSeason(year + 1));
  const carsIn = (year: number) =>
    new Map(seasonSeed(year).entries.map((entry) => [entry.teamId, entry.drivers.length]));
  const addingAfter = (year: number) => {
    const next = carsIn(year + 1);
    return [...carsIn(year)].flatMap(([teamId, now]) =>
      (next.get(teamId) ?? 0) > now ? [teamId] : [],
    );
  };
  const year = years.find((each) => addingAfter(each).length > 0) ?? 0;
  const world = createWorld(
    SEED,
    year,
    ERA_RATING_MODE,
    null,
    null,
    undefined,
    null,
    HISTORICAL_SETTINGS,
    { advanced: true },
  );

  it("are each said once, and hidden from next season's grid until then", () => {
    const extraCars = world.market?.extraCars ?? [];
    expect(extraCars.map((each) => each.teamId).sort()).toEqual(addingAfter(year).sort());
    for (const { teamId, afterRace, seats } of extraCars) {
      const cars = (racesRun: number) =>
        nextGridAt(world, racesRun)?.teams.find((team) => team.teamId === teamId)?.seats.length;
      expect(cars(afterRace)).toBe(seats);
      expect(cars(afterRace - 1)).toBe(carsIn(year).get(teamId));
    }
  });

  it("are not made of a car the team found no driver for", () => {
    const next = nextEraWorld(world, year + 1);
    const inputs = (seats: World["marketSeats"], field: World["field"]) =>
      marketInputsOf({
        ...next,
        reputations: next.reputations as NonNullable<World["reputations"]>,
        marketSeats: seats,
        field,
      });
    const [teamId, drivers] =
      Object.entries(next.marketSeats ?? {}).find(([, seats]) => seats.length > 1) ?? [];
    if (teamId === undefined || drivers === undefined) {
      throw new Error("No team of two");
    }
    const short = { ...next.marketSeats, [teamId]: [...drivers.slice(0, -1), null] };
    const field = next.field.filter((entrant) => entrant.driverId !== drivers.at(-1));
    expect(inputs(short, field).cars[teamId]).toBe(drivers.length);
    const { market } = yearMarket(inputs(short, field));
    expect(market.extraCars.map((each) => each.teamId)).toEqual(
      next.market?.extraCars.map((each) => each.teamId),
    );
  });
});
