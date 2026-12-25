/**
 * An advanced era through the store: started on its own settings, stepped
 * through the beats its market adds, and never edited by hand.
 */

import { authoredLineup, swapDrivers } from "@alt-hist/data";
import { beforeEach, describe, expect, it } from "vitest";
import { newsStops } from "../lib/news.js";
import { ADVANCED_SETTINGS, HISTORICAL_SETTINGS } from "../lib/run-settings.js";
import { seasonSeed } from "../lib/seasons.js";
import type { Beat } from "../lib/timeline.js";
import { advancedBeats, YEAR } from "../test-support.js";
import { recipeOf, runFromRecipe } from "./recipe.js";
import { type Run, useSeasonStore } from "./season.js";

const store = () => useSeasonStore.getState();

function current(): Run {
  const { run } = store();
  if (run === null) {
    throw new Error("expected a run");
  }
  return run;
}

/** Every beat Continue shows of the year in the store, from its grid to its review. */
function continued(): Beat[] {
  const beats: Beat[] = [current().cursor];
  while (current().cursor.kind !== "review") {
    store().continueRun();
    beats.push(current().cursor);
  }
  return beats;
}

beforeEach(() => {
  store().setStopAtEmptyNews(false);
  store().simulateEra(3, YEAR, undefined, ADVANCED_SETTINGS, true);
});

describe("an advanced era", () => {
  it("starts with a market, on its own settings rather than the other modes'", () => {
    store().startAdvancedEra(YEAR);
    expect(current().world.market).not.toBeNull();
    expect(current().world.settings).toEqual(ADVANCED_SETTINGS);
    store().startEra(YEAR);
    expect(current().world.market).toBeNull();
    expect(current().world.settings).toEqual(HISTORICAL_SETTINGS);
  });

  it("stops at every race's news that has any, and passes the rest", () => {
    const { world } = current();
    const stops = newsStops(world, false);
    expect(continued()).toEqual(
      advancedBeats(world.season.races.length).filter(
        (beat) => beat.kind !== "news" || stops?.[beat.round],
      ),
    );
  });

  it("stops after every race when asked to, from the moment it is asked", () => {
    const rounds = current().world.season.races.length;
    store().setStopAtEmptyNews(true);
    expect(continued()).toEqual(advancedBeats(rounds));
  });

  it("changes nothing of the run with that setting", () => {
    store().continueRun();
    const before = current();
    store().setStopAtEmptyNews(true);
    expect(current()).toBe(before);
  });

  it("is never edited by hand: its grid is the market's", () => {
    const before = current();
    const seed = seasonSeed(YEAR);
    const lineup = authoredLineup(seed);
    const [one, two] = seed.entries;
    store().setGrid(
      swapDrivers(lineup, one?.drivers[0] ?? "", two?.drivers[0] ?? ""),
      null,
      null,
      null,
      null,
    );
    expect(current()).toBe(before);
  });

  it("is rebuilt from its recipe on every beat it can be left on", () => {
    const run = current();
    for (const cursor of advancedBeats(run.world.season.races.length)) {
      const rebuilt = runFromRecipe(JSON.parse(JSON.stringify(recipeOf({ ...run, cursor }))));
      expect(rebuilt?.cursor, JSON.stringify(cursor)).toEqual(cursor);
    }
  });

  it("is not rebuilt on a beat its year does not have", () => {
    const run = current();
    const last = { kind: "news", round: run.world.season.races.length - 1 } as const;
    expect(
      runFromRecipe(JSON.parse(JSON.stringify(recipeOf({ ...run, cursor: last })))),
    ).toBeNull();
    store().simulateEra(3, YEAR);
    for (const cursor of [
      { kind: "testing" },
      { kind: "news", round: 0 },
      { kind: "finalMoves" },
    ] as const) {
      const stored = JSON.parse(JSON.stringify(recipeOf({ ...current(), cursor })));
      expect(runFromRecipe(stored), cursor.kind).toBeNull();
    }
  });
});
