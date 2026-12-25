/**
 * The run bar as data: which actions each beat offers, and the trail to a page.
 * Every beat is covered, both terminals included, because an action missing
 * from the wrong beat strands the reader with no way on.
 */

import { championshipStandings } from "@alt-hist/engine";
import { describe, expect, it } from "vitest";
import { cursorPlace, type Run } from "../store/season.js";
import { advancedBeats, advancedWorld, eraAt, seededWorld, YEAR } from "../test-support.js";
import { driverName } from "./names.js";
import { newsStops } from "./news.js";
import { driversLink, teamsLink } from "./roster-places.js";
import {
  type BarWidth,
  CONTINUE_BLOCKED,
  type Crumb,
  crumbsFor,
  jumpPlace,
  jumpTarget,
  jumpYears,
  type RunActionKey,
  type RunActionsLayout,
  type RunBarState,
  type RunSlot,
  returnFor,
  runActionsFor,
  runBarFor,
  runLeader,
  runTitle,
  sectionsMenu,
} from "./run-bar.js";
import { linkTo, REVIEW_LINK } from "./run-places.js";
import { PLAYABLE_SEASONS } from "./seasons.js";
import { roundLink } from "./session-nav.js";
import { type Beat, isReached } from "./timeline.js";

const world = seededWorld(3, "aged", YEAR);
const ROUNDS = world.season.races.length;
/** The ends of the authored range, off the data: an era runs between them. */
const FIRST_PLAYABLE = PLAYABLE_SEASONS[0] ?? 0;
const LAST_PLAYABLE = PLAYABLE_SEASONS.at(-1) ?? 0;

function season(cursor: Beat): Run {
  return { kind: "season", world, cursor };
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

function era(cursor: Beat, of = world): Run {
  return { kind: "era", run: { startYear: of.year, seasons: [] }, world: of, cursor };
}

describe("the run bar's actions", () => {
  it("offers Continue and the full-season skip on the grid, and no restart", () => {
    expect(runBarFor(season({ kind: "grid" }))).toEqual({
      cursor: `${YEAR} · Grid`,
      next: `${YEAR} · Round 1 of ${ROUNDS} · Qualifying`,
      skip: "Simulate whole season",
      jump: false,
      settings: false,
      restartSeason: false,
      restartEra: false,
      steps: ROUNDS,
      stepsDone: 0,
    });
  });

  it("counts a round run once its race is shown, all of them from the summary on", () => {
    const beats = [...beatsOf(ROUNDS), { kind: "review" } as const];
    let before = 0;
    for (const beat of beats) {
      const bar = runBarFor(era(beat));
      const name = JSON.stringify(beat);
      expect(bar.steps, name).toBe(ROUNDS);
      const expected =
        beat.kind === "grid"
          ? 0
          : beat.kind === "qualifying"
            ? beat.round
            : beat.kind === "race"
              ? beat.round + 1
              : ROUNDS;
      expect(bar.stepsDone, name).toBe(expected);
      expect(bar.stepsDone, name).toBeGreaterThanOrEqual(before);
      before = bar.stepsDone;
    }
    expect(before).toBe(ROUNDS);
  });

  it("offers Continue, the skip and Restart season through the season", () => {
    for (const round of new Set([0, Math.floor((ROUNDS - 1) / 2), ROUNDS - 2])) {
      for (const kind of ["qualifying", "race"] as const) {
        const bar = runBarFor(season({ kind, round }));
        expect(bar.next, `${kind} ${round}`).not.toBeNull();
        expect(bar.skip, `${kind} ${round}`).toBe("Simulate rest of season");
        expect(bar.restartSeason, `${kind} ${round}`).toBe(true);
      }
    }
    // Qualifying for the last round still has a race left to skip past.
    expect(runBarFor(season({ kind: "qualifying", round: ROUNDS - 1 })).skip).toBe(
      "Simulate rest of season",
    );
  });

  it("drops the skip after the last race, where Continue is the summary", () => {
    const bar = runBarFor(season({ kind: "race", round: ROUNDS - 1 }));
    expect(bar.next).toBe(`${YEAR} · End of the season`);
    expect(bar.skip).toBeNull();
  });

  it("offers nothing forward from a one-year run's summary, but still Restart season", () => {
    const bar = runBarFor(season({ kind: "summary" }));
    expect(bar.next).toBeNull();
    expect(bar.skip).toBeNull();
    expect(bar.jump).toBe(false);
    expect(bar.restartSeason).toBe(true);
  });

  it("never offers a one-year run a jump or an era to restart", () => {
    for (const beat of beatsOf(ROUNDS)) {
      const bar = runBarFor(season(beat));
      expect(bar.jump, beat.kind).toBe(false);
      expect(bar.restartEra, beat.kind).toBe(false);
    }
  });

  it("offers an era a jump from every beat while a later year is ahead", () => {
    const first = seededWorld(3, "aged", FIRST_PLAYABLE);
    for (const beat of [...beatsOf(first.season.races.length), { kind: "review" } as const]) {
      expect(runBarFor(era(beat, first)).jump, beat.kind).toBe(true);
    }
  });

  it("offers no jump in the last authored year, where the skip is the only way on", () => {
    const last = seededWorld(3, "aged", LAST_PLAYABLE);
    expect(runBarFor(era({ kind: "grid" }, last)).jump).toBe(false);
    expect(runBarFor(era({ kind: "review" }, last)).jump).toBe(false);
  });

  it("takes an era's summary on to its review", () => {
    expect(runBarFor(era({ kind: "summary" })).next).toBe(`${YEAR} · Between seasons`);
  });

  it("leads an era's review on to the next year's grid, with no season to restart", () => {
    const first = seededWorld(3, "aged", FIRST_PLAYABLE);
    const bar = runBarFor(era({ kind: "review" }, first));
    expect(bar.next).toBe(`${FIRST_PLAYABLE + 1} · Grid`);
    expect(bar.restartSeason).toBe(false);
    expect(bar.restartEra).toBe(true);
    expect(bar.skip).toBeNull();
  });

  it("offers Restart era once anything has been revealed, and not on the first grid", () => {
    expect(runBarFor(era({ kind: "grid" })).restartEra).toBe(false);
    expect(runBarFor(era({ kind: "qualifying", round: 0 })).restartEra).toBe(true);
    const later: Run = {
      kind: "era",
      run: { startYear: YEAR, seasons: [world] },
      world: seededWorld(4, "aged", YEAR + 1),
      cursor: { kind: "grid" },
    };
    expect(runBarFor(later).restartEra).toBe(true);
  });

  it("offers nothing forward from the review of the last authored year", () => {
    const last = seededWorld(3, "aged", LAST_PLAYABLE);
    const bar = runBarFor(era({ kind: "review" }, last));
    expect(bar.next).toBeNull();
    expect(bar.jump).toBe(false);
  });

  it("calls the last authored year's review the end of the era, not a pause", () => {
    const last = seededWorld(3, "aged", LAST_PLAYABLE);
    expect(runBarFor(era({ kind: "review" }, last)).cursor).toBe(
      `${LAST_PLAYABLE} · End of the era`,
    );
    expect(runBarFor(era({ kind: "summary" }, last)).next).toBe(
      `${LAST_PLAYABLE} · End of the era`,
    );
  });

  it("walks an era's season exactly as a one-year run's, the summary aside", () => {
    // The point of running the era on the season's beats rather than beside
    // them: if Continue, the skip or the season's restart differed, there would
    // be two reveals to keep in step. What an era adds is its own: the jump
    // across years, and restarting the whole of it.
    const beats: Beat[] = [
      { kind: "grid" },
      { kind: "qualifying", round: 0 },
      { kind: "race", round: 0 },
      { kind: "race", round: ROUNDS - 1 },
    ];
    for (const beat of beats) {
      const { jump: _jump, restartEra: _restartEra, ...inEra } = runBarFor(era(beat));
      const { jump: _j, restartEra: _r, ...alone } = runBarFor(season(beat));
      expect(inEra, beat.kind).toEqual(alone);
    }
  });

  it("names the run on the Resume card", () => {
    expect(runTitle(season({ kind: "grid" }))).toBe(`${YEAR} season`);
    expect(runTitle(era({ kind: "grid" }))).toBe(`Era from ${YEAR}`);
  });
});

describe("an advanced era's run bar", () => {
  const advanced = advancedWorld();
  const rounds = advanced.season.races.length;
  const beats = advancedBeats(rounds);

  it("counts the test, each race, its news and the final moves as a step each", () => {
    const done = beats.map((beat) => runBarFor(eraAt(advanced, beat)).stepsDone);
    const { steps } = runBarFor(eraAt(advanced, { kind: "grid" }));
    expect(steps).toBe(1 + 2 * rounds);
    expect(done[0]).toBe(0);
    expect(done.at(-1)).toBe(steps);
    for (let i = 1; i < beats.length; i += 1) {
      const beat = beats[i] as Beat;
      const counted = ["testing", "race", "news", "finalMoves"].includes(beat.kind);
      expect((done[i] ?? 0) - (done[i - 1] ?? 0), JSON.stringify(beat)).toBe(counted ? 1 : 0);
    }
  });

  it("offers its settings once the first grid is behind, and a run without a market none", () => {
    for (const beat of beats) {
      const bar = runBarFor(eraAt(advanced, beat));
      expect(bar.settings, JSON.stringify(beat)).toBe(beat.kind !== "grid");
      const { menu } = runActionsFor(bar, { away: false, editingGrid: false, roundPage: false });
      const entry = menu.find(({ key }) => key === "settings");
      expect(entry !== undefined).toBe(bar.settings);
      expect(entry?.destructive ?? false).toBe(false);
    }
    for (const beat of beatsOf(ROUNDS)) {
      expect(runBarFor(era(beat)).settings).toBe(false);
    }
  });

  it("names the news as next after a race that had some, or after any when asked to", () => {
    const next = (stopAtEmpty: boolean, round: number) =>
      runBarFor(eraAt(advanced, { kind: "race", round }), stopAtEmpty).next;
    const stops = newsStops(advanced, false);
    for (let round = 0; round + 1 < rounds; round += 1) {
      expect(next(true, round)).toContain("News");
      expect(next(false, round)?.includes("News"), `round ${round}`).toBe(stops?.[round]);
    }
  });

  it("is offered the rest of the season until its last race is run", () => {
    const skip = (beat: Beat) => runBarFor(eraAt(advanced, beat)).skip;
    expect(skip({ kind: "testing" })).toBe(skip({ kind: "grid" }));
    expect(skip({ kind: "news", round: 0 })).toBe(skip({ kind: "race", round: 0 }));
    expect(skip({ kind: "race", round: rounds - 1 })).toBeNull();
    expect(skip({ kind: "finalMoves" })).toBeNull();
  });

  it("is titled as the advanced era it is", () => {
    expect(runTitle(eraAt(advanced, { kind: "grid" }))).not.toBe(runTitle(era({ kind: "grid" })));
  });
});

describe("where the bar puts each action", () => {
  const first = seededWorld(3, "aged", FIRST_PLAYABLE);
  const last = seededWorld(3, "aged", LAST_PLAYABLE);
  /**
   * Every beat of a one-year run and of an era's first year, its review
   * included, and the review of the era's last year, where nothing is next:
   * every set of actions the bar can be handed.
   */
  const runs: readonly Run[] = [
    ...beatsOf(ROUNDS).map((beat) => season(beat)),
    ...[...beatsOf(first.season.races.length), { kind: "review" } as const].map((beat) =>
      era(beat, first),
    ),
    era({ kind: "review" }, last),
  ];
  /**
   * Every run, on the cursor's own page and away from it, on a round's page
   * and off one: the cursor's own page is a round's exactly when the cursor is.
   */
  const cases = runs.flatMap((run) => {
    const onRound = run.cursor.kind === "qualifying" || run.cursor.kind === "race";
    return [
      { away: false, roundPage: onRound },
      { away: true, roundPage: false },
      { away: true, roundPage: true },
    ].map(({ away, roundPage }) => ({
      run,
      state: runBarFor(run),
      away,
      roundPage,
      name: `${run.kind} ${runBarFor(run).cursor}${away ? " away" : ""}${roundPage ? " on a round" : ""}`,
    }));
  });

  /** What the slot lets the reader press, if anything. */
  function inSlot(slot: RunSlot): RunActionKey[] {
    switch (slot.kind) {
      case "back":
        return ["back"];
      case "restart":
        return [slot.key];
      case "continue":
        return slot.disabled === null ? ["continue"] : [];
    }
  }

  /** Whether something drawn from `from` up shows at `width`. */
  function shows(from: BarWidth, width: BarWidth): boolean {
    return from === "md" || width === "lg";
  }

  /** What a wide screen lets the reader press at `width`: the bar, the slot, ⋯. */
  function wide(layout: RunActionsLayout, width: BarWidth): RunActionKey[] {
    return [
      ...layout.bar.filter((button) => shows(button.from, width)).map((button) => button.key),
      ...inSlot(layout.wideSlot),
      ...layout.menu
        .filter((entry) => entry.onBarFrom === null || !shows(entry.onBarFrom, width))
        .map((entry) => entry.key),
    ];
  }

  /** What a phone lets the reader press: the slot and ⋯. */
  function phone(layout: RunActionsLayout): RunActionKey[] {
    return [...inSlot(layout.phoneSlot), ...layout.menu.map((entry) => entry.key)];
  }

  /** Everything `runBarFor` offers, plus the way back away from the cursor. */
  function offered(state: RunBarState, away: boolean): RunActionKey[] {
    return [
      ...(away ? (["back"] as const) : []),
      ...(state.next === null ? [] : (["continue"] as const)),
      ...(state.skip === null ? [] : (["skip"] as const)),
      ...(state.jump ? (["jump"] as const) : []),
      ...(state.restartSeason ? (["restartSeason"] as const) : []),
      ...(state.restartEra ? (["restartEra"] as const) : []),
      "exit",
    ];
  }

  it("ends a wide screen with Continue, or the run's restart where nothing is next", () => {
    for (const { run, state, away, roundPage, name } of cases) {
      const { wideSlot } = runActionsFor(state, { away, editingGrid: false, roundPage });
      expect(wideSlot, name).toEqual(
        state.next === null
          ? {
              kind: "restart",
              key: run.kind === "era" ? "restartEra" : "restartSeason",
              primary: !away,
            }
          : { kind: "continue", primary: !away, disabled: null },
      );
    }
  });

  it("offers each action exactly once at each width, and nothing runBarFor withholds", () => {
    for (const { state, away, roundPage, name } of cases) {
      const layout = runActionsFor(state, { away, editingGrid: false, roundPage });
      const expected = offered(state, away).sort();
      for (const width of ["md", "lg"] as const) {
        expect(wide(layout, width).sort(), `${name} ${width}`).toEqual(expected);
      }
      expect(phone(layout).sort(), `${name} phone`).toEqual(expected);
    }
  });

  it("keeps the restarts and Exit run in ⋯, never on the bar, but the one in the slot", () => {
    for (const { state, away, roundPage, name } of cases) {
      const layout = runActionsFor(state, { away, editingGrid: false, roundPage });
      const slot = layout.wideSlot.kind === "restart" ? layout.wideSlot.key : null;
      for (const key of ["restartSeason", "restartEra", "exit"] as const) {
        expect(
          layout.bar.map((button) => button.key),
          name,
        ).not.toContain(key);
        for (const entry of layout.menu.filter((each) => each.key === key)) {
          // Only a phone away from the cursor, whose slot is the way back, lists the slot's.
          expect(entry.onBarFrom, `${name} ${key}`).toBe(key === slot && away ? "md" : null);
        }
      }
      // Red marks exactly the entries that throw work away.
      for (const entry of layout.menu) {
        expect(entry.destructive, `${name} ${entry.key}`).toBe(
          ["restartSeason", "restartEra", "exit"].includes(entry.key),
        );
      }
      expect(
        layout.menu.map((entry) => entry.key),
        name,
      ).toContain("exit");
    }
  });

  it("puts the skip beside ⋯ on a wide screen", () => {
    for (const { state, away, roundPage, name } of cases.filter(
      (each) => each.state.skip !== null,
    )) {
      expect(
        runActionsFor(state, { away, editingGrid: false, roundPage }).bar.at(-1)?.key,
        name,
      ).toBe("skip");
    }
  });

  it("keeps Jump to… in ⋯ below `lg`, and every other way forward on the bar from `md`", () => {
    for (const { state, away, roundPage, name } of cases) {
      const layout = runActionsFor(state, { away, editingGrid: false, roundPage });
      for (const button of layout.bar) {
        expect(button.from, `${name} ${button.key}`).toBe(button.key === "jump" ? "lg" : "md");
      }
    }
  });

  it("keeps Jump to… in ⋯ at every width on a round's page, where the trail needs the room", () => {
    const offering = cases.filter((each) => each.state.jump);
    expect(offering.some((each) => each.roundPage)).toBe(true);
    for (const { state, away, roundPage, name } of offering) {
      const layout = runActionsFor(state, { away, editingGrid: false, roundPage });
      const onBar = layout.bar.some((button) => button.key === "jump");
      expect(onBar, name).toBe(!roundPage);
      const entry = layout.menu.find((each) => each.key === "jump");
      expect(entry?.onBarFrom, name).toBe(roundPage ? null : "lg");
    }
  });

  it("leads with the way back away from the cursor, and gives it a phone's slot", () => {
    for (const { state, away, roundPage, name } of cases) {
      const layout = runActionsFor(state, { away, editingGrid: false, roundPage });
      if (away) {
        expect(layout.bar[0]?.key, name).toBe("back");
        expect(layout.phoneSlot.kind, name).toBe("back");
      } else {
        expect(
          layout.bar.map((button) => button.key),
          name,
        ).not.toContain("back");
        expect(layout.phoneSlot, name).toEqual(layout.wideSlot);
      }
    }
  });

  it("holds Continue, disabled, while the grid is being edited, and offers nothing else", () => {
    const state = runBarFor(season({ kind: "grid" }));
    const layout = runActionsFor(state, { away: false, editingGrid: true, roundPage: false });
    expect(layout.wideSlot).toEqual({
      kind: "continue",
      primary: true,
      disabled: CONTINUE_BLOCKED.editing,
    });
    expect(layout.phoneSlot).toEqual(layout.wideSlot);
    expect(layout.bar).toEqual([]);
    expect(layout.menu).toEqual([]);
  });
});

describe("where a jump lands", () => {
  const first = seededWorld(3, "aged", FIRST_PLAYABLE);

  it("offers this year while its end is ahead, then every later year the era reaches", () => {
    expect(jumpYears(era({ kind: "race", round: 0 }, first))).toEqual(PLAYABLE_SEASONS);
    expect(jumpYears(era({ kind: "summary" }, first))).toEqual(PLAYABLE_SEASONS.slice(1));
    expect(jumpYears(era({ kind: "review" }, first))).toEqual(PLAYABLE_SEASONS.slice(1));
  });

  it("offers a one-year run its own year alone, until its end", () => {
    expect(jumpYears(season({ kind: "grid" }))).toEqual([YEAR]);
    expect(jumpYears(season({ kind: "summary" }))).toEqual([]);
  });

  it("lands on the year and the point the reader picked", () => {
    const run = era({ kind: "grid" }, first);
    expect(jumpTarget(run, { year: FIRST_PLAYABLE + 5, point: "start" })).toEqual(
      jumpPlace(FIRST_PLAYABLE + 5, "start"),
    );
    expect(jumpTarget(run, { year: FIRST_PLAYABLE + 5, point: "end" })).toEqual({
      year: FIRST_PLAYABLE + 5,
      beat: { kind: "summary" },
    });
  });

  it("defaults to the end of the next year", () => {
    expect(jumpTarget(era({ kind: "grid" }, first), { year: null, point: "end" })).toEqual(
      jumpPlace(FIRST_PLAYABLE + 1, "end"),
    );
  });

  it("falls back to a year still ahead when the one picked has been passed", () => {
    // The dialog outlives the jump it describes, and honouring a year behind the
    // run would hand the store a target it can only refuse.
    const run = era({ kind: "review" }, seededWorld(3, "aged", FIRST_PLAYABLE + 4));
    expect(jumpTarget(run, { year: FIRST_PLAYABLE + 2, point: "end" })).toEqual(
      jumpPlace(FIRST_PLAYABLE + 5, "end"),
    );
    expect(jumpTarget(run, { year: LAST_PLAYABLE + 1, point: "end" })).toEqual(
      jumpPlace(FIRST_PLAYABLE + 5, "end"),
    );
  });

  it("stops this year at its end, its start being behind the run", () => {
    const run = era({ kind: "race", round: 0 }, first);
    expect(jumpTarget(run, { year: FIRST_PLAYABLE, point: "start" })).toEqual(
      jumpPlace(FIRST_PLAYABLE, "end"),
    );
  });

  it("has nowhere to land once the run has nothing ahead", () => {
    const last = seededWorld(3, "aged", LAST_PLAYABLE);
    expect(jumpTarget(era({ kind: "review" }, last), { year: null, point: "end" })).toBeNull();
  });
});

describe("the breadcrumbs", () => {
  const raceTwo: Beat = { kind: "race", round: 1 };

  it("start at the year in a one-year run, and end on the page itself", () => {
    const crumbs = crumbsFor(season({ kind: "summary" }), { year: YEAR, beat: raceTwo });
    expect(crumbs.map((crumb) => crumb.label)).toEqual([String(YEAR), "Round 2", "Race"]);
    // The season is finished, so its page is reached and linked; the page
    // itself, and a round with no page of its own, are not links.
    expect(crumbs[0]?.link).toEqual(linkTo({ year: YEAR, beat: { kind: "summary" } }));
    expect(crumbs.slice(1).every((crumb) => crumb.link === undefined)).toBe(true);
  });

  it("link the year's page from any page of a year begun, finished or not", () => {
    const crumbs = crumbsFor(season(raceTwo), { year: YEAR, beat: { kind: "grid" } });
    expect(crumbs.map((crumb) => crumb.label)).toEqual([String(YEAR), "Grid"]);
    expect(crumbs[0]?.link).toEqual(linkTo({ year: YEAR, beat: { kind: "summary" } }));
    expect(crumbs[1]?.link).toBeUndefined();
  });

  it("link nowhere the reader has not reached", () => {
    // A later year's page, asked for ahead of the cursor: "Not reached yet".
    const crumbs = crumbsFor(era({ kind: "grid" }), { year: YEAR + 1, beat: raceTwo });
    expect(crumbs.map((crumb) => crumb.label)).toEqual([
      "Era",
      String(YEAR + 1),
      "Round 2",
      "Race",
    ]);
    expect(crumbs.slice(1).every((crumb) => crumb.link === undefined)).toBe(true);
  });

  it("start at the era inside one, linking its overview and the year", () => {
    const next = seededWorld(4, "aged", YEAR + 1);
    const run: Run = {
      kind: "era",
      run: { startYear: YEAR, seasons: [world] },
      world: next,
      cursor: { kind: "grid" },
    };
    const crumbs = crumbsFor(run, { year: YEAR + 1, beat: { kind: "grid" } });
    expect(crumbs.map((crumb) => crumb.label)).toEqual(["Era", String(YEAR + 1), "Grid"]);
    expect(crumbs[0]?.link).toEqual(REVIEW_LINK);
    expect(crumbs[1]?.link).toEqual(linkTo({ year: YEAR + 1, beat: { kind: "summary" } }));
  });

  it("are the era alone on its roll of honour", () => {
    const run = era({ kind: "review" });
    const crumbs = crumbsFor(run, { year: YEAR, beat: { kind: "review" } });
    expect(crumbs).toEqual([{ label: "Era", menu: sectionsMenu("overview") }]);
  });

  it("link the era's overview before anything has been crowned", () => {
    const run = era({ kind: "grid" });
    const crumbs = crumbsFor(run, { year: YEAR, beat: { kind: "grid" } });
    expect(crumbs[0]).toEqual({ label: "Era", link: REVIEW_LINK, menu: sectionsMenu(null) });
  });

  it("lead to a person's page from the root, through their list", () => {
    const run = era({ kind: "race", round: 1 });
    const driverId = world.field[0]?.driverId ?? "";
    const crumbs = crumbsFor(run, { page: "driver", id: driverId });
    expect(crumbs.map((crumb) => crumb.label)).toEqual(["Era", "Drivers", driverName(driverId)]);
    expect(crumbs[0]?.link).toEqual(REVIEW_LINK);
    expect(crumbs[1]?.link).toEqual(driversLink());
    expect(crumbs[2]?.link).toBeUndefined();
    // A list is the last crumb on its own page.
    const list = crumbsFor(era({ kind: "grid" }), { page: "teams" });
    expect(list.map((crumb) => crumb.label)).toEqual(["Era", "Teams"]);
    expect(list[1]?.link).toBeUndefined();
  });

  it("are the cursor's for a people page in a one-year run, which has none", () => {
    const run = season(raceTwo);
    expect(crumbsFor(run, { page: "teams" })).toEqual(crumbsFor(run, cursorPlace(run)));
  });
});

describe("the breadcrumbs' menus", () => {
  const next = seededWorld(4, "aged", YEAR + 1);
  /** An era in its second year, the first crowned behind it. */
  const secondYear = (cursor: Beat): Run => ({
    kind: "era",
    run: { startYear: YEAR, seasons: [world] },
    world: next,
    cursor,
  });
  const menuOf = (crumbs: readonly Crumb[], label: string) =>
    crumbs.find((crumb) => crumb.menu?.label === label)?.menu;

  it("list every year the run has reached, each to its season page", () => {
    const run = secondYear({ kind: "race", round: 0 });
    for (const year of [YEAR, YEAR + 1]) {
      const menu = menuOf(crumbsFor(run, { year, beat: { kind: "grid" } }), "Other years");
      expect(menu?.items.map((item) => item.label)).toEqual([String(YEAR), String(YEAR + 1)]);
      expect(menu?.items.map((item) => item.link)).toEqual([
        linkTo({ year: YEAR, beat: { kind: "summary" } }),
        linkTo({ year: YEAR + 1, beat: { kind: "summary" } }),
      ]);
      expect(menu?.items.filter((item) => item.current).map((item) => item.label)).toEqual([
        String(year),
      ]);
    }
  });

  it("offer no other years in a one-year run, or on a year not reached", () => {
    const one = crumbsFor(season({ kind: "summary" }), { year: YEAR, beat: { kind: "summary" } });
    expect(menuOf(one, "Other years")).toBeUndefined();
    const ahead = crumbsFor(secondYear({ kind: "grid" }), {
      year: YEAR + 2,
      beat: { kind: "race", round: 0 },
    });
    // The root's sections are there whatever the page; no sibling menu is.
    expect(
      ahead.some((crumb) => crumb.menu !== undefined && crumb.menu.label !== "Run sections"),
    ).toBe(false);
  });

  it("put an era's sections on the root, marking the one the page is in", () => {
    const many = secondYear({ kind: "race", round: 0 });
    const sections = (crumbs: readonly Crumb[]) => menuOf(crumbs, "Run sections");
    const current = (crumbs: readonly Crumb[]) =>
      sections(crumbs)
        ?.items.filter((item) => item.current)
        .map((item) => item.label);

    // An era's root is Era: the overview and the two lists.
    const onYear = crumbsFor(many, { year: YEAR, beat: { kind: "grid" } });
    expect(onYear[0]?.menu?.label).toBe("Run sections");
    expect(sections(onYear)?.items.map((item) => item.label)).toEqual([
      "Champions",
      "All drivers",
      "All teams",
    ]);
    expect(sections(onYear)?.items.map((item) => item.link)).toEqual([
      REVIEW_LINK,
      driversLink(),
      teamsLink(),
    ]);
    expect(current(onYear)).toEqual([]);
    expect(current(crumbsFor(many, { page: "driver", id: "x" }))).toEqual(["All drivers"]);
    expect(current(crumbsFor(many, { page: "teams" }))).toEqual(["All teams"]);
  });

  it("give a one-year run's year no menu, only its link to the season page", () => {
    const summary = linkTo({ year: YEAR, beat: { kind: "summary" } });
    for (const cursor of beatsOf(ROUNDS)) {
      for (const page of beatsOf(ROUNDS)) {
        if (!isReached({ year: YEAR, beat: cursor }, { year: YEAR, beat: page })) {
          continue;
        }
        const crumbs = crumbsFor(season(cursor), { year: YEAR, beat: page });
        expect(crumbs[0]?.label).toBe(String(YEAR));
        expect(crumbs[0]?.menu).toBeUndefined();
        // The season page is the year's own, so there it is the page, unlinked.
        expect(crumbs[0]?.link).toEqual(page.kind === "summary" ? undefined : summary);
      }
    }
  });

  it("list every round of the year, linking only the ones reached, where the round links go", () => {
    for (const cursor of beatsOf(ROUNDS)) {
      const at = { year: YEAR, beat: cursor };
      for (const page of beatsOf(ROUNDS)) {
        if (
          (page.kind !== "qualifying" && page.kind !== "race") ||
          !isReached(at, { year: YEAR, beat: page })
        ) {
          continue;
        }
        const label = `${JSON.stringify(cursor)} → ${JSON.stringify(page)}`;
        const menu = menuOf(crumbsFor(season(cursor), { year: YEAR, beat: page }), "Other rounds");
        expect(menu?.items, label).toHaveLength(ROUNDS);
        menu?.items.forEach((item, round) => {
          expect(item.link, `${label} round ${round}`).toEqual(
            roundLink(at, YEAR, page.kind, round, ROUNDS),
          );
          expect(item.current).toBe(round === page.round);
          expect(item.label.startsWith(`${round + 1} · `)).toBe(true);
        });
      }
    }
  });

  it("give nothing ahead of the cursor a link", () => {
    const at = { year: YEAR, beat: { kind: "qualifying", round: 1 } } as const;
    const menu = menuOf(crumbsFor(season(at.beat), at), "Other rounds");
    for (const item of menu?.items ?? []) {
      if (item.link !== null) {
        const params = "params" in item.link ? (item.link.params as Record<string, string>) : {};
        const kind = item.link.to.endsWith("qualifying") ? "qualifying" : "race";
        const place = { year: YEAR, beat: { kind, round: Number(params.round) - 1 } } as const;
        expect(isReached(at, place), item.label).toBe(true);
      }
    }
    expect(menu?.items.filter((item) => item.link === null)).toHaveLength(ROUNDS - 2);
  });
});

describe("the way back to where the run is", () => {
  it("is not offered on the cursor's own page, whatever the beat", () => {
    for (const beat of beatsOf(ROUNDS)) {
      expect(returnFor(season(beat), { year: YEAR, beat }), JSON.stringify(beat)).toBeNull();
      expect(returnFor(era(beat), { year: YEAR, beat }), JSON.stringify(beat)).toBeNull();
    }
    expect(returnFor(era({ kind: "review" }), { year: YEAR, beat: { kind: "review" } })).toBeNull();
  });

  it("leads from any other page to the cursor's, named as the bar names the cursor", () => {
    const cursor: Beat = { kind: "race", round: Math.min(2, ROUNDS - 1) };
    const run = season(cursor);
    for (const beat of beatsOf(ROUNDS)) {
      if (JSON.stringify(beat) === JSON.stringify(cursor)) {
        continue;
      }
      expect(returnFor(run, { year: YEAR, beat }), JSON.stringify(beat)).toEqual({
        label: runBarFor(run).cursor,
        link: linkTo({ year: YEAR, beat: cursor }),
      });
    }
    // An era's overview, opened from its first grid.
    const overview = returnFor(era({ kind: "grid" }), { year: YEAR, beat: { kind: "review" } });
    expect(overview?.link).toEqual(linkTo({ year: YEAR, beat: { kind: "grid" } }));
  });

  it("is always offered on a people page, which is never the cursor's", () => {
    for (const beat of beatsOf(ROUNDS)) {
      for (const run of [season(beat), era(beat)]) {
        for (const page of ["drivers", "teams", "driver", "team"] as const) {
          expect(
            returnFor(run, { page, id: "x" })?.link,
            `${page} ${JSON.stringify(beat)}`,
          ).toEqual(linkTo({ year: YEAR, beat }));
        }
      }
    }
  });
});

describe("the leader on the Resume card", () => {
  it("is nobody before the season has shown a race", () => {
    for (const beat of [{ kind: "grid" }, { kind: "qualifying", round: 0 }] as const) {
      expect(runLeader(season(beat)), beat.kind).toBeNull();
      expect(runLeader(era(beat)), beat.kind).toBeNull();
    }
  });

  it("is the team of whoever tops the table as far as the cursor, never further", () => {
    for (const beat of beatsOf(ROUNDS)) {
      // The races the run bar counts as shown: the table goes no further.
      const shown = runBarFor(season(beat)).stepsDone;
      if (shown === 0) {
        continue;
      }
      const table = { ...world.season, races: world.season.races.slice(0, shown) };
      const leader = championshipStandings(table, world.points)[0];
      expect(runLeader(season(beat)), JSON.stringify(beat)).toMatchObject({
        teamId: leader?.teamId,
        year: YEAR,
      });
    }
  });

  it("names the leader, and calls them champion only from the summary on", () => {
    for (const beat of [...beatsOf(ROUNDS), { kind: "review" } as const]) {
      const label = runLeader(era(beat))?.label;
      if (label === undefined) {
        continue;
      }
      const shown = runBarFor(era(beat)).stepsDone;
      const table = { ...world.season, races: world.season.races.slice(0, shown) };
      const leader = championshipStandings(table, world.points)[0];
      const name = JSON.stringify(beat);
      expect(label.startsWith(`${driverName(leader?.driverId ?? "")} (`), name).toBe(true);
      expect(label, name).toMatch(
        beat.kind === "summary" || beat.kind === "review"
          ? new RegExp(`\\) is the ${YEAR} champion$`)
          : new RegExp(`\\) leads the ${YEAR} championship$`),
      );
    }
  });
});
