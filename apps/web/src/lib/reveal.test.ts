/**
 * The gate: a run cut at the cursor. Walked through every beat of a one-year
 * run and a two-year era, so each beat is the cursor once; counts come off the
 * worlds, never written down.
 */

import { describe, expect, it } from "vitest";
import { createWorld, crowned, ERA_RATING_MODE, type Run, stepRun } from "../store/season.js";
import { seededWorld, YEAR } from "../test-support.js";
import { newsAfter, qualifyingOf, revealed } from "./reveal.js";
import { resolveRunPage } from "./run-places.js";
import { HISTORICAL_SETTINGS } from "./run-settings.js";
import { isReached } from "./timeline.js";

/** What a qualifying entry carries, and all it may: nothing about the race. */
const QUALIFYING_KEYS = [
  "driverId",
  "gridPosition",
  "qualifyingGapToPole",
  "qualifyingScore",
  "started",
  "teamId",
];
const SHEET_KEYS = ["entries", "nonQualifiers", "poleDriverId", "weather"];

/** Every cursor a run passes through, from `run` until it ends or leaves `lastYear`. */
function walk(run: Run, lastYear: number): Run[] {
  const runs: Run[] = [];
  for (let at: Run | null = run; at !== null && at.world.year <= lastYear; at = stepRun(at)) {
    runs.push(at);
  }
  return runs;
}

const season = walk(
  { kind: "season", world: seededWorld(3, "aged", YEAR), cursor: { kind: "grid" } },
  YEAR,
);
const era = walk(
  {
    kind: "era",
    run: { startYear: YEAR, seasons: [] },
    world: seededWorld(3, "aged", YEAR),
    cursor: { kind: "grid" },
  },
  YEAR + 1,
);

describe.each([
  ["a one-year run", season],
  ["an era", era],
])("the gate over %s", (_, runs) => {
  it("walks more than one year's worth of beats, or proves nothing", () => {
    expect(runs.length).toBeGreaterThan(2);
  });

  it("hands over no race the reader has not reached", () => {
    for (const run of runs) {
      const shown = revealed(run);
      const label = JSON.stringify(shown.cursor);
      for (const year of shown.years) {
        year.season.races.forEach((_, round) => {
          const place = { year: year.year, beat: { kind: "race", round } } as const;
          expect(isReached(shown.cursor, place), label).toBe(true);
        });
      }
    }
  });

  it("withholds nothing the reader has reached", () => {
    for (const run of runs) {
      const shown = revealed(run);
      const label = JSON.stringify(shown.cursor);
      const current = shown.years.at(-1);
      const all = run.world.season.races;
      const seen = all.filter((_, round) =>
        isReached(shown.cursor, { year: run.world.year, beat: { kind: "race", round } }),
      );
      expect(current?.season.races, label).toEqual(seen);
      // The same objects, not copies: a reached race is handed over as it was run.
      current?.season.races.forEach((race, round) => {
        expect(race, label).toBe(all[round]);
      });
      expect(current?.season.rounds, label).toBe(all.length);
      const past = run.kind === "era" ? run.run.seasons : [];
      past.forEach((world, index) => {
        expect(shown.years[index]?.season.races, label).toEqual(world.season.races);
      });
      expect(shown.years.length, label).toBe(past.length + 1);
    }
  });

  it("shows a qualifying sheet only on the cursor's own qualifying, with no race in it", () => {
    for (const run of runs) {
      const shown = revealed(run);
      const label = JSON.stringify(shown.cursor);
      const current = shown.years.at(-1);
      const qualifying = current?.season.qualifying ?? null;
      if (run.cursor.kind !== "qualifying") {
        expect(qualifying, label).toBeNull();
        continue;
      }
      expect(qualifying?.round, label).toBe(run.cursor.round);
      const sheet = qualifying?.sheet;
      expect(Object.keys(sheet ?? {}).sort(), label).toEqual(SHEET_KEYS);
      expect(sheet?.entries.length, label).toBe(run.world.field.length);
      for (const entry of sheet?.entries ?? []) {
        expect(Object.keys(entry).sort(), label).toEqual(QUALIFYING_KEYS);
      }
      // What the qualifying page reads is that sheet.
      expect(current && qualifyingOf(current.season, run.cursor.round), label).toBe(sheet);
    }
  });

  it("agrees with the run about which years are crowned", () => {
    for (const run of runs) {
      const shown = revealed(run).crowned;
      const years = run.kind === "era" ? crowned(run).seasons : null;
      expect(shown?.seasons.map((each) => each.year) ?? null).toEqual(
        years?.map((each) => each.year) ?? null,
      );
      shown?.seasons.forEach((each, index) => {
        expect(each.season.races).toEqual(years?.[index]?.season.races);
      });
    }
  });
});

describe("an earlier round's qualifying", () => {
  it("is the round's own result once its race has been revealed", () => {
    const over = season.at(-1);
    expect(over?.cursor.kind).toBe("summary");
    if (over === undefined) {
      return;
    }
    const current = revealed(over).years.at(-1);
    expect(current && qualifyingOf(current.season, 0)).toBe(over.world.season.races[0]);
  });
});

describe("the gate over an advanced era's market", () => {
  const runs = walk(
    {
      kind: "era",
      run: { startYear: YEAR, seasons: [] },
      world: createWorld(
        3,
        YEAR,
        ERA_RATING_MODE,
        null,
        null,
        undefined,
        null,
        HISTORICAL_SETTINGS,
        { advanced: true },
      ),
      cursor: { kind: "grid" },
    },
    YEAR + 1,
  );
  /** Each cursor with the year it is in, as the gate hands it over. */
  const cursors = runs.map((run) => {
    const shown = revealed(run).years.at(-1);
    if (shown?.market == null || shown.reputations === null || run.world.market === null) {
      throw new Error("An advanced era's year came without its market");
    }
    const { market, reputations } = shown;
    return { run, shown, market, reputations, whole: run.world.market };
  });

  it("holds a race's news back from the race's own page, and the last race's from the summary", () => {
    for (const { run, market } of cursors) {
      const rounds = run.world.season.races.length;
      const { cursor } = run;
      const read =
        cursor.kind === "race" || cursor.kind === "qualifying"
          ? cursor.round
          : cursor.kind === "news"
            ? cursor.round + 1
            : { grid: 0, testing: 0, summary: rounds - 1, finalMoves: rounds, review: rounds }[
                cursor.kind
              ];
      expect(market.racesRun, cursor.kind).toBe(read);
    }
  });

  it("hands over the news read so far, all of it and nothing later", () => {
    for (const { market, whole } of cursors) {
      for (const kind of ["events", "folds", "entries", "carCuts", "extraCars"] as const) {
        const read = whole[kind].filter((item) => item.afterRace <= market.racesRun);
        expect(market[kind], kind).toEqual(read);
      }
      const talk = whole.rumours.filter((rumour) => rumour.afterRace <= market.racesRun);
      expect(market.rumours).toHaveLength(talk.length);
      for (const { ended } of market.rumours) {
        expect(ended?.afterRace ?? 0).toBeLessThanOrEqual(market.racesRun);
      }
    }
    // By the review every rumour has ended one way or the other.
    const over = cursors.filter(({ run }) => run.cursor.kind === "review");
    expect(over.flatMap(({ market }) => market.rumours).length).toBeGreaterThan(0);
    for (const { market } of over) {
      expect(market.rumours.every((rumour) => rumour.ended !== null)).toBe(true);
    }
  });

  it("never hands over what the market keeps to itself", () => {
    const marked = cursors.flatMap(({ whole }) => whole.rumours.filter((r) => "longShot" in r));
    expect(marked.length).toBeGreaterThan(0);
    for (const { shown, market } of cursors) {
      expect(market.rumours.some((rumour) => "longShot" in rumour)).toBe(false);
      expect(market).not.toHaveProperty("retirementAges");
      expect(market).not.toHaveProperty("careers");
      expect(shown).not.toHaveProperty("marketFrom");
      expect(shown).not.toHaveProperty("reputationsFrom");
    }
  });

  it("moves no reputation before the first news, and shows the test only past the grid", () => {
    for (const { run, shown, market, reputations } of cursors) {
      if (market.racesRun === 0) {
        for (const { opened, now } of Object.values(reputations.drivers)) {
          expect(now).toBeCloseTo(opened);
        }
      }
      expect(shown.preseason === null).toBe(run.cursor.kind === "grid");
    }
    const over = cursors.filter(({ run }) => run.cursor.kind === "review");
    const moved = over.flatMap(({ reputations }) =>
      Object.values(reputations.drivers).filter(({ opened, now }) => opened !== now),
    );
    expect(moved.length).toBeGreaterThan(0);
  });

  it("looks back at a race's news as it stood, but for how its rumours ended", () => {
    const last = runs.at(-1);
    if (last === undefined) {
      throw new Error("The walk is empty");
    }
    for (const { run, market, reputations } of cursors) {
      const { racesRun } = market;
      const then = newsAfter(run, run.world.year, racesRun);
      const now = newsAfter(last, run.world.year, racesRun);
      expect(then?.market).toEqual(market);
      expect(then?.reputations).toEqual(reputations);
      expect(now?.nextGrid).toEqual(then?.nextGrid);
      expect(now?.reputations).toEqual(then?.reputations);
      const bare = (news: typeof now) => ({
        ...news?.market,
        rumours: news?.market.rumours.map(({ ended: _, ...rumour }) => rumour),
      });
      expect(bare(now)).toEqual(bare(then));
    }
  });

  it("tells no news the reader has not got to, nor of a race or year that is not there", () => {
    for (const { run, market } of cursors) {
      expect(newsAfter(run, run.world.year, market.racesRun + 1)).toBeNull();
      expect(newsAfter(run, run.world.year + 1, 0)).toBeNull();
    }
    const [first] = runs;
    expect(first && newsAfter(first, YEAR, -1)).toBeNull();
    expect(first && newsAfter(first, YEAR, 0.5)).toBeNull();
    expect(era.every((run) => newsAfter(run, YEAR, 0) === null)).toBe(true);
  });

  it("keeps the overview clear of the final moves until the reader is past them", () => {
    const atSummary = runs.filter((run) => run.cursor.kind === "summary");
    expect(atSummary.length).toBeGreaterThan(0);
    for (const run of atSummary) {
      const overview = resolveRunPage(run, "review", {});
      const latest = overview.kind === "review" ? overview.run.seasons.at(-1) : undefined;
      expect(latest?.year).toBe(run.world.year);
      // What is in hand, whatever its type lets a page read.
      expect(latest).toEqual(revealed(run).years.at(-1));
      expect(latest).not.toEqual(run.world);
    }
  });
});
