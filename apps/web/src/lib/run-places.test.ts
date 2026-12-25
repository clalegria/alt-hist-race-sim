/**
 * Where each beat lives in the address bar, and what a URL inside `/run` may
 * show. Runs are built straight from worlds, so any beat can be the cursor
 * without stepping the store there; counts come off the world.
 */

import { seasonSeed } from "@alt-hist/data";
import { describe, expect, it } from "vitest";
import { cursorPlace, type Run, stepRun } from "../store/season.js";
import { advancedBeats, advancedWorld, eraAt, seededWorld, YEAR } from "../test-support.js";
import { revealYear } from "./reveal.js";
import {
  isBackPastStart,
  laterYears,
  linkTo,
  parseRound,
  parseYear,
  placeFromParams,
  type RunPage,
  resolveRunPage,
  runPageOf,
} from "./run-places.js";
import { seasonTabLink } from "./season-tabs.js";
import { type Beat, isReached, type Place } from "./timeline.js";

const first = seededWorld(3, "aged", YEAR);
const second = seededWorld(4, "aged", YEAR + 1);
const ROUNDS = first.season.races.length;

function season(cursor: Beat): Run {
  return { kind: "season", world: first, cursor };
}

/** An era in its second year, the first crowned behind it. */
function era(cursor: Beat): Run {
  return { kind: "era", run: { startYear: YEAR, seasons: [first] }, world: second, cursor };
}

/** The page and params a link names, as the router would hand them back. */
function paramsOf(place: Place): {
  page: Exclude<RunPage, "review">;
  params: Record<string, string>;
} {
  const link = linkTo(place);
  const params = "params" in link ? (link.params as Record<string, string>) : {};
  const page =
    link.to === "/run/$year/grid"
      ? "grid"
      : link.to === "/run/$year/round/$round/qualifying"
        ? "qualifying"
        : link.to === "/run/$year/round/$round/race"
          ? "race"
          : "season";
  return { page, params };
}

/** Every beat of a season with `rounds` rounds, grid to summary. */
function beatsOf(rounds: number): Beat[] {
  const beats: Beat[] = [{ kind: "grid" }];
  for (let round = 0; round < rounds; round += 1) {
    beats.push({ kind: "qualifying", round }, { kind: "race", round });
  }
  beats.push({ kind: "summary" });
  return beats;
}

describe("a place's URL", () => {
  it("reads back as the same place, for every beat of a season", () => {
    for (const beat of beatsOf(ROUNDS)) {
      const place: Place = { year: YEAR, beat };
      const { page, params } = paramsOf(place);
      expect(placeFromParams(page, params), JSON.stringify(beat)).toEqual(place);
    }
  });

  it("counts rounds from 1, as a reader says them", () => {
    const link = linkTo({ year: YEAR, beat: { kind: "race", round: 0 } });
    expect("params" in link && link.params).toEqual({ year: String(YEAR), round: "1" });
  });

  it("gives the era's review one page whatever year it follows", () => {
    expect(linkTo({ year: YEAR, beat: { kind: "review" } }).to).toBe("/run");
  });
});

describe("the URL's parameters", () => {
  it("take a four-digit year and nothing else", () => {
    expect(parseYear(String(YEAR))).toBe(YEAR);
    for (const bad of [undefined, "", "84", "19844", "1984x", " 1984", "-1984", "1e3"]) {
      expect(parseYear(bad), String(bad)).toBeNull();
    }
  });

  it("take a round counted from 1, without a leading zero", () => {
    expect(parseRound("1")).toBe(0);
    expect(parseRound("16")).toBe(15);
    for (const bad of [undefined, "", "0", "01", "-1", "1.5", "x", "1000"]) {
      expect(parseRound(bad), String(bad)).toBeNull();
    }
  });
});

describe("what a page inside /run shows", () => {
  const cursor: Beat = { kind: "race", round: Math.min(2, ROUNDS - 1) };
  const run = season(cursor);
  const redirectsToCursor = (page: RunPage, params: Record<string, string>, of: Run = run) => {
    const resolved = resolveRunPage(of, page, params);
    expect(resolved.kind, `${page} ${JSON.stringify(params)}`).toBe("redirect");
    expect(resolved.kind === "redirect" && resolved.to).toEqual(linkTo(cursorPlace(of)));
  };

  it("shows every beat the reader has reached, and says the rest is not reached yet", () => {
    const beats = beatsOf(ROUNDS);
    const at = beats.findIndex((beat) => JSON.stringify(beat) === JSON.stringify(cursor));
    beats.forEach((beat, index) => {
      const { page, params } = paramsOf({ year: YEAR, beat });
      const resolved = resolveRunPage(run, page, params);
      // The summary's page is the season's own, there from the grid on. The
      // grid, once raced, is that page's Grid tab.
      const shown = index <= at || beat.kind === "summary";
      const raced = beat.kind === "grid" && index < at;
      expect(resolved.kind, JSON.stringify(beat)).toBe(
        raced ? "raced" : shown ? "season" : "unreached",
      );
      if (resolved.kind === "season") {
        expect(resolved.view).toEqual(beat);
        expect(resolved.world.year).toBe(YEAR);
      }
      if (resolved.kind === "unreached") {
        expect(resolved.place).toEqual({ year: YEAR, beat });
      }
    });
  });

  it("hands a page the season cut at the cursor, not the whole of it", () => {
    const resolved = resolveRunPage(run, "season", { year: String(YEAR) });
    expect(resolved.kind === "season" && resolved.world.season).toEqual(
      revealYear(first, cursor).season,
    );
  });

  it("sends a year the run will never reach, or a malformed one, to the cursor", () => {
    redirectsToCursor("grid", { year: String(YEAR - 1) });
    // Another year of a one-year run is never reached.
    redirectsToCursor("grid", { year: String(YEAR + 1) });
    redirectsToCursor("grid", { year: "nineteen" });
  });

  it("sends a round the season does not have to the cursor, before and after it is over", () => {
    for (const of of [run, season({ kind: "summary" })]) {
      for (const round of ["0", String(ROUNDS + 1), "x"]) {
        redirectsToCursor("race", { year: String(YEAR), round }, of);
      }
    }
  });

  it("shows the grid page only while the cursor is on it, and a raced one as the Grid tab", () => {
    const onGrid = resolveRunPage(season({ kind: "grid" }), "grid", { year: String(YEAR) });
    expect(onGrid.kind).toBe("season");
    const past = resolveRunPage(run, "grid", { year: String(YEAR) });
    expect(past.kind === "raced" && past.to).toEqual(seasonTabLink(YEAR, "grid"));
  });

  it("shows the season's page from its grid on, finished only once the summary is reached", () => {
    for (const beat of beatsOf(ROUNDS)) {
      const resolved = resolveRunPage(season(beat), "season", { year: String(YEAR) });
      expect(resolved.kind, JSON.stringify(beat)).toBe("season");
      expect(resolved.kind === "season" && resolved.finished, JSON.stringify(beat)).toBe(
        beat.kind === "summary",
      );
      // Cut at the cursor, like every other page.
      expect(resolved.kind === "season" && resolved.world.season).toEqual(
        revealYear(first, beat).season,
      );
    }
  });

  it("sends a one-year run's /run on to its season, wherever the cursor is", () => {
    for (const beat of [{ kind: "grid" }, cursor, { kind: "summary" }] as const) {
      const resolved = resolveRunPage(season(beat), "review", {});
      expect(resolved.kind === "redirect" && resolved.to, JSON.stringify(beat)).toEqual(
        linkTo({ year: YEAR, beat: { kind: "summary" } }),
      );
    }
  });
});

describe("what a page inside an era shows", () => {
  it("shows a crowned year's pages whole, whatever the cursor is doing now", () => {
    const run = era({ kind: "grid" });
    // All but its grid, which is the season page's Grid tab (the test below).
    for (const beat of beatsOf(first.season.races.length).filter((one) => one.kind !== "grid")) {
      const { page, params } = paramsOf({ year: YEAR, beat });
      const resolved = resolveRunPage(run, page, params);
      expect(resolved.kind, JSON.stringify(beat)).toBe("season");
      expect(resolved.kind === "season" && resolved.world.season.races).toEqual(first.season.races);
    }
  });

  it("sends a crowned year's grid page to its season's Grid tab", () => {
    const resolved = resolveRunPage(era({ kind: "grid" }), "grid", { year: String(YEAR) });
    expect(resolved.kind === "raced" && resolved.to).toEqual(seasonTabLink(YEAR, "grid"));
  });

  it("shows the overview with the crowned years and the year in progress, cut at the cursor", () => {
    for (const cursor of [{ kind: "grid" }, { kind: "race", round: 0 }] as const) {
      const resolved = resolveRunPage(era(cursor), "review", {});
      expect(resolved.kind === "review" && resolved.run.seasons).toEqual([
        revealYear(first, { kind: "review" }),
      ]);
      expect(resolved.kind === "review" && resolved.inProgress).toEqual(revealYear(second, cursor));
    }
  });

  it("counts the year on the cursor as decided from its summary, where its champions are named", () => {
    for (const cursor of [{ kind: "summary" }, { kind: "review" }] as const) {
      const resolved = resolveRunPage(era(cursor), "review", {});
      expect(resolved.kind === "review" && resolved.run.seasons).toEqual([
        revealYear(first, { kind: "review" }),
        revealYear(second, cursor),
      ]);
      expect(resolved.kind === "review" && resolved.inProgress).toBeNull();
    }
  });

  it("shows the overview from the era's first grid, before anything is crowned", () => {
    const fresh: Run = {
      kind: "era",
      run: { startYear: YEAR, seasons: [] },
      world: first,
      cursor: { kind: "grid" },
    };
    const resolved = resolveRunPage(fresh, "review", {});
    expect(resolved.kind).toBe("review");
    expect(resolved.kind === "review" && resolved.run.seasons).toEqual([]);
    expect(resolved.kind === "review" && resolved.inProgress?.year).toBe(YEAR);
  });

  it("says a year the era will go on to is not reached yet, for any round it has", () => {
    const run = era({ kind: "grid" });
    const later = laterYears(run)[0];
    expect(later).toBeDefined();
    if (later === undefined) {
      return;
    }
    const rounds = seasonSeed(later).calendar.length;
    for (const beat of [
      { kind: "grid" },
      { kind: "qualifying", round: rounds - 1 },
      { kind: "race", round: 0 },
      { kind: "summary" },
    ] as const) {
      const { page, params } = paramsOf({ year: later, beat });
      expect(resolveRunPage(run, page, params).kind, JSON.stringify(beat)).toBe("unreached");
    }
    const tooFar = resolveRunPage(run, "race", { year: String(later), round: String(rounds + 1) });
    expect(tooFar.kind).toBe("redirect");
  });

  it("sends a year before the era started to the cursor", () => {
    const resolved = resolveRunPage(era({ kind: "grid" }), "grid", { year: String(YEAR - 1) });
    expect(resolved.kind).toBe("redirect");
  });
});

describe("the gate, at the only door pages have", () => {
  /** A two-year era stepped through every beat, so each is the cursor once. */
  function everyCursor(): Run[] {
    const runs: Run[] = [];
    let run: Run | null = {
      kind: "era",
      run: { startYear: YEAR, seasons: [] },
      world: first,
      cursor: { kind: "grid" },
    };
    while (run !== null && run.world.year <= YEAR + 1) {
      runs.push(run);
      run = stepRun(run);
    }
    return runs;
  }

  it("hands no page a result past the cursor, whatever URL it is asked for", () => {
    for (const run of everyCursor()) {
      const cursor = cursorPlace(run);
      for (const year of [YEAR, YEAR + 1]) {
        for (const beat of beatsOf(run.world.season.races.length)) {
          const { page, params } = paramsOf({ year, beat });
          const resolved = resolveRunPage(run, page, params);
          if (resolved.kind !== "season") {
            continue;
          }
          const label = `${JSON.stringify(cursor)} → ${year} ${JSON.stringify(beat)}`;
          // Every race handed over is one whose race beat the reader has reached.
          resolved.world.season.races.forEach((_, round) => {
            expect(isReached(cursor, { year, beat: { kind: "race", round } }), label).toBe(true);
          });
          const sheet = resolved.world.season.qualifying;
          if (sheet !== null) {
            expect(cursor, label).toEqual({
              year,
              beat: { kind: "qualifying", round: sheet.round },
            });
          }
        }
      }
    }
  });
});

describe("the pages an advanced era adds", () => {
  const advanced = advancedWorld();
  const rounds = advanced.season.races.length;
  const news = { kind: "news", round: 0 } as const;
  const pages: readonly (readonly [Beat, RunPage, Record<string, string>, string])[] = [
    [{ kind: "testing" }, "testing", { year: String(YEAR) }, "/run/$year/testing"],
    [news, "news", { year: String(YEAR), round: "1" }, "/run/$year/round/$round/news"],
    [{ kind: "finalMoves" }, "finalMoves", { year: String(YEAR) }, "/run/$year/final-moves"],
  ];

  it("have an address each, which reads back as the same place", () => {
    for (const [beat, page, params, to] of pages) {
      const place = { year: YEAR, beat };
      expect(linkTo(place)).toMatchObject({ to, params });
      expect(placeFromParams(page as Exclude<RunPage, "review">, params)).toEqual(place);
    }
  });

  it("show once reached, news a reader passed by included, and say so until then", () => {
    const beats = advancedBeats(rounds);
    const step = (beat: Beat) => beats.findIndex((b) => JSON.stringify(b) === JSON.stringify(beat));
    for (const cursor of beats) {
      for (const [beat, page, params] of pages) {
        const resolved = resolveRunPage(eraAt(advanced, cursor), page, params);
        const reached = step(beat) <= step(cursor);
        expect(resolved.kind, `${page} at ${JSON.stringify(cursor)}`).toBe(
          reached ? "season" : "unreached",
        );
        if (resolved.kind === "season") {
          expect(resolved.view).toEqual(beat);
          // Testing is not the market's news; the other two pages are.
          expect(resolved.news === null).toBe(beat.kind === "testing");
        }
      }
    }
  });

  it("tell a race's news as it stood then, however far the run has got", () => {
    const at = (cursor: Beat) => {
      const resolved = resolveRunPage(eraAt(advanced, cursor), "news", {
        year: String(YEAR),
        round: "1",
      });
      return resolved.kind === "season" ? resolved.news : null;
    };
    const then = at(news);
    const later = at({ kind: "review" });
    expect(then?.market.racesRun).toBe(1);
    expect(later?.nextGrid).toEqual(then?.nextGrid);
    expect(later?.market.events).toEqual(then?.market.events);
  });

  it("send the last round's news, which is the final moves, to the cursor", () => {
    const run = eraAt(advanced, { kind: "review" });
    const resolved = resolveRunPage(run, "news", { year: String(YEAR), round: String(rounds) });
    expect(resolved).toEqual({ kind: "redirect", to: linkTo(cursorPlace(run)) });
  });

  it("are not there in a run without a market", () => {
    for (const run of [season({ kind: "summary" }), eraAt(first, { kind: "review" })]) {
      for (const [, page, params] of pages) {
        expect(resolveRunPage(run, page, params), page).toEqual({
          kind: "redirect",
          to: linkTo(cursorPlace(run)),
        });
      }
    }
  });
});

describe("the route a page matched", () => {
  it("names a page for every route inside /run, and none outside it", () => {
    expect(runPageOf("/run/")).toBe("review");
    expect(runPageOf("/run/$year/")).toBe("season");
    expect(runPageOf("/run/$year/grid")).toBe("grid");
    expect(runPageOf("/run/$year/round/$round/qualifying")).toBe("qualifying");
    expect(runPageOf("/run/$year/round/$round/race")).toBe("race");
    expect(runPageOf("/season/new")).toBeNull();
    expect(runPageOf("/run")).toBeNull();
  });
});

describe("going back past the run's first page", () => {
  it("is a Back from inside the run onto a setup page", () => {
    expect(isBackPastStart("BACK", `/run/${YEAR}/grid`, "/season/new")).toBe(true);
    expect(isBackPastStart("BACK", `/run/${YEAR}/grid`, "/era/new")).toBe(true);
    expect(isBackPastStart("BACK", "/run", "/era/new")).toBe(true);
    expect(isBackPastStart("BACK", `/run/${YEAR}/grid`, "/advanced-era/new")).toBe(true);
  });

  it("is not a Back that lands anywhere else, which leaves the run waiting", () => {
    expect(isBackPastStart("BACK", `/run/${YEAR}/round/2/race`, `/run/${YEAR}/grid`)).toBe(false);
    expect(isBackPastStart("BACK", `/run/${YEAR}/grid`, "/")).toBe(false);
  });

  it("is not a Back from outside the run, or a step forward onto a setup page", () => {
    expect(isBackPastStart("BACK", "/", "/season/new")).toBe(false);
    expect(isBackPastStart("BACK", "/runner", "/season/new")).toBe(false);
    expect(isBackPastStart("PUSH", `/run/${YEAR}/grid`, "/season/new")).toBe(false);
    expect(isBackPastStart("FORWARD", `/run/${YEAR}/grid`, "/season/new")).toBe(false);
  });
});
