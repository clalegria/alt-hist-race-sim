/**
 * The pre-season test on an advanced era's world: there only, of the year's own
 * grid, rebuilt with it, and touching nothing. No assertion reads what a seed
 * produced.
 */

import { FIRST_AUTHORED_SEASON } from "@alt-hist/data";
import { DEFAULT_RANDOMNESS_LEVEL, NO_CAREERS, NO_REPUTATIONS } from "@alt-hist/engine";
import { describe, expect, it } from "vitest";
import { preseasonInputs } from "../lib/preseason.js";
import { HISTORICAL_SETTINGS, type RunSettings } from "../lib/run-settings.js";
import { nextEraYear, seasonSeed } from "../lib/seasons.js";
import { recipeOf, runFromRecipe } from "./recipe.js";
import {
  createWorld,
  ERA_RATING_MODE,
  nextEraWorld,
  preseasonConstants,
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

function secondYear(first: World): World {
  const year = nextEraYear(YEAR);
  if (year === null) {
    throw new Error("No year after the first playable one");
  }
  return nextEraWorld(first, year);
}

describe("the pre-season test", () => {
  it("exists only in an advanced era", () => {
    expect(eraWorld(false).preseason).toBeNull();
    expect(eraWorld(true).preseason).not.toBeNull();
  });

  it("runs the year's own grid, in the first year and after", () => {
    const first = eraWorld(true);
    for (const world of [first, secondYear(first)]) {
      const seats = new Map(world.field.map((car) => [car.driverId, car.teamId]));
      const runs = world.preseason?.days.flatMap((day) => day.runs) ?? [];
      expect(new Set(runs.map((run) => run.driverId))).toEqual(new Set(seats.keys()));
      for (const run of runs) {
        expect(run.teamId).toBe(seats.get(run.driverId));
      }
    }
  });

  it("is rebuilt exactly from a saved run", () => {
    const first = eraWorld(true);
    const run: Run = {
      kind: "era",
      run: { startYear: first.year, seasons: [first] },
      world: secondYear(first),
      cursor: { kind: "grid" },
    };
    expect(runFromRecipe(JSON.parse(JSON.stringify(recipeOf(run))))).toEqual(run);
  });

  it("breaks no car under Breakdowns: None", () => {
    const world = eraWorld(true, { ...HISTORICAL_SETTINGS, breakdowns: "none" });
    for (const run of world.preseason?.days.flatMap((day) => day.runs) ?? []) {
      expect(run.gap).not.toBeNull();
    }
  });

  it("is as hard on a car whatever the season's own retirement factor", () => {
    const season = seasonSeed(YEAR);
    const risk = (retirementFactor: typeof season.retirementFactor) =>
      preseasonConstants(
        { ...season, retirementFactor },
        DEFAULT_RANDOMNESS_LEVEL,
        HISTORICAL_SETTINGS,
      ).mechanicalDnfEraScale;
    expect(risk(1)).toBe(risk(10));
  });
});

describe("preseasonInputs", () => {
  const [car] = eraWorld(true).field;
  if (car === undefined) {
    throw new Error("An empty grid");
  }
  const { market } = eraWorld(true);
  if (market === null) {
    throw new Error("An advanced era without a market");
  }
  const { driverId, teamId } = car;
  const year = {
    year: YEAR,
    field: [car],
    rounds: 1,
    before: NO_REPUTATIONS,
    skill: { driver: () => 50, team: () => 50 },
    careers: NO_CAREERS,
  };
  const signings = (former: Record<string, { last: number; titles: number }>) =>
    preseasonInputs({
      ...year,
      marketFrom: { ...market, formerTeams: { [driverId]: former } },
    }).newSignings;

  it("counts a driver new when his latest team is another", () => {
    const at = (last: number) => ({ last, titles: 0 });
    expect(signings({ another: at(YEAR - 1) })).toEqual([driverId]);
    expect(signings({ another: at(YEAR - 1), [teamId]: at(YEAR - 4) })).toEqual([driverId]);
    expect(signings({ another: at(YEAR - 4), [teamId]: at(YEAR - 1) })).toEqual([]);
  });

  it("never counts a rookie new", () => {
    expect(signings({})).toEqual([]);
  });

  it("adds up a driver's dips that season, and no other's", () => {
    const events = {
      settling: [{ season: YEAR, severity: 0.5 }],
      offSeasons: [
        { season: YEAR, severity: 0.25 },
        { season: YEAR - 1, severity: 1 },
      ],
    };
    const dips = (careers: typeof NO_CAREERS) =>
      preseasonInputs({ ...year, careers, marketFrom: market }).dips;
    expect(dips({ ...NO_CAREERS, events: { [driverId]: events } })).toEqual({ [driverId]: 0.75 });
    expect(dips(NO_CAREERS)).toEqual({});
  });
});
