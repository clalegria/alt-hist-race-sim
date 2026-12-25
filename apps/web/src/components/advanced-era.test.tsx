/**
 * The advanced era's own screens: its three beats, its grid, and its settings,
 * locked and not.
 */

import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { STARTING_RANDOMNESS_LEVEL } from "../lib/preferences.js";
import { revealYear } from "../lib/reveal.js";
import { resolveRunPage } from "../lib/run-places.js";
import { ADVANCED_SETTINGS } from "../lib/run-settings.js";
import { roundPages } from "../lib/session-nav.js";
import type { Beat, View } from "../lib/timeline.js";
import { inRouter, renderRoute } from "../test-router.js";
import {
  advancedWorld,
  eraAt,
  seededWorld,
  settingsPanel,
  shownAt,
  textOf,
  YEAR,
} from "../test-support.js";
import { EMPTY_NEWS_NAME } from "./MarketSettings.js";
import { changedTabs, defaultChoice, RunSettingsFields } from "./RunSettingsDialog.js";
import { SeasonView } from "./SeasonView.js";

const world = advancedWorld();
const REVIEW: Beat = { kind: "review" };

describe("the pages the market adds", () => {
  const page = (kind: "testing" | "news" | "finalMoves") => {
    const resolved = resolveRunPage(eraAt(world, REVIEW), kind, { year: String(YEAR), round: "1" });
    if (resolved.kind !== "season") {
      throw new Error("the page is not reached");
    }
    return inRouter(
      <SeasonView world={resolved.world} view={resolved.view} news={resolved.news} />,
    );
  };

  it("draws testing: the reports first, then the best times and each day's, one showing", async () => {
    const html = await page("testing");
    const sheets = 1 + (world.preseason?.days.length ?? 0);
    expect(html.split("<h1").length - 1).toBe(1);
    expect(html.indexOf("Media reports")).toBeGreaterThan(-1);
    expect(html.indexOf("Media reports")).toBeLessThan(html.indexOf("<table"));
    expect(html.split("<table").length - 1).toBe(sheets);
    expect(html.split('role="tab"').length - 1).toBe(sheets);
    expect(html.split('hidden=""').length - 1).toBe(sheets - 1);
  });

  it("lists testing on the calendar, linked once it is reached", async () => {
    const calendar = (of: typeof world, cursor: Beat) =>
      inRouter(
        <SeasonView
          world={revealYear(of, cursor)}
          view={{ kind: "summary" }}
          finished={false}
          tab="calendar"
          pagesOf={(round) => roundPages(YEAR, round)}
        />,
      );
    const href = `href="/run/${YEAR}/testing"`;
    const ahead = await calendar(world, { kind: "grid" });
    expect(ahead).toContain(">Testing<");
    expect(ahead).not.toContain(href);
    expect(await calendar(world, { kind: "testing" })).toContain(href);
    expect(await calendar(seededWorld(), REVIEW)).not.toContain(">Testing<");
  });

  it("draws the news and the final moves, with next season's grid", async () => {
    for (const kind of ["news", "finalMoves"] as const) {
      const html = await page(kind);
      expect(html.split("<h1").length - 1, kind).toBe(1);
      expect(html, kind).toContain("Confirmed");
      expect(html, kind).toContain("Rumours");
      expect(textOf(html), kind).toContain(`${YEAR + 1} grid`);
    }
  });
});

describe("the grid", () => {
  const grid = (of: typeof world) => {
    const view: View = { kind: "grid" };
    return inRouter(<SeasonView {...shownAt(of, view)} onGridChange={() => {}} />);
  };

  it("has nothing to edit by hand in an advanced era, as another run's has", async () => {
    expect(await grid(seededWorld())).toContain("Edit grid");
    expect(await grid(world)).not.toContain("Edit grid");
  });
});

describe("the settings", () => {
  const choice = {
    randomness: STARTING_RANDOMNESS_LEVEL,
    ratingMode: "aged" as const,
    settings: ADVANCED_SETTINGS,
  };
  const form = (lock: string | null = null) =>
    renderToStaticMarkup(
      <RunSettingsFields
        choice={choice}
        year={YEAR}
        unit="era"
        eraSettings
        advanced
        emptyNews={{ stop: false }}
        lock={lock}
      />,
    );
  const group = (html: string, label: string) => html.includes(`aria-label="${label}"`);

  it("offer the market's own, and not who drives where", () => {
    const html = form();
    for (const label of ["Retirement", "Peak timing", "Driver career events", EMPTY_NEWS_NAME]) {
      expect(group(html, label), label).toBe(true);
    }
    expect(textOf(html)).toContain("Drivers who can be signed");
    expect(textOf(html)).not.toContain("Who drives where");
  });

  it("keep the market's own out of a basic era's", () => {
    const html = renderToStaticMarkup(
      <RunSettingsFields choice={choice} year={YEAR} unit="era" eraSettings lock={null} />,
    );
    for (const label of ["Retirement", "Peak timing", EMPTY_NEWS_NAME]) {
      expect(group(html, label), label).toBe(false);
    }
  });

  it("leave only what to do without news to change once the run is under way", () => {
    const races = settingsPanel(form("Fixed for a test."), "races");
    const at = races.indexOf(`aria-label="${EMPTY_NEWS_NAME}"`);
    expect(at).toBeGreaterThan(-1);
    // Every fieldset opened before it is closed again, the disabled one included.
    const before = races.slice(0, races.lastIndexOf("<", at));
    expect(before).toContain("<fieldset disabled");
    expect(before.split("<fieldset").length).toBe(before.split("</fieldset>").length);
  });

  it("open on their own defaults, which restoring them goes back to", () => {
    expect(changedTabs(choice, true, true).size).toBe(0);
    const changed = {
      ...choice,
      settings: { ...ADVANCED_SETTINGS, retirement: null },
    };
    expect(changedTabs(changed, true, true).size).toBe(1);
    expect(defaultChoice(changed, true, true).settings).toEqual(ADVANCED_SETTINGS);
  });
});

describe("the setup page", () => {
  it("starts an advanced era, with its settings and no scenarios", async () => {
    const { html, pathname } = await renderRoute("/advanced-era/new");
    expect(pathname).toBe("/advanced-era/new");
    expect(textOf(html)).toContain("Start an advanced era in ");
    expect(html.split("<h1").length - 1).toBe(1);
    expect(html).toContain(">Settings<");
    expect(html).not.toContain("Scenarios");
  });
});
