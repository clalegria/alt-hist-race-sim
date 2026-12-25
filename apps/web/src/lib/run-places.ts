/**
 * Where each beat of a run lives in the address bar, and what a URL inside
 * `/run` is allowed to show.
 *
 * **The URL says which place, the store says what is there.** A page reads its
 * year and round from the URL — untrusted input, a reader can type anything —
 * and asks `resolveRunPage` what it may show. A place the reader has reached
 * comes back cut at the cursor (`revealed`, in `reveal.ts`), so no page is ever
 * handed a result the reader has not seen. A place still ahead that the run
 * can get to is "not reached yet"; anything else — a typo, a round the season
 * does not have, a year the run will never reach — is sent to the cursor.
 *
 * Pure apart from the typed link objects, so every rule here is tested without
 * a router or a store.
 */

import { seasonSeed } from "@alt-hist/data";
import { linkOptions } from "@tanstack/react-router";
import { cursorPlace, type Run } from "../store/season.js";
import {
  type DecidedEra,
  newsAfter,
  type RaceNews,
  type RevealedWorld,
  revealed,
} from "./reveal.js";
import { type SeasonTab, seasonTabLink } from "./season-tabs.js";
import { nextEraYear } from "./seasons.js";
import { type Beat, comparePlaces, isReached, type Place, type View } from "./timeline.js";

/** The era's roll of honour, which has one page whatever year it was reached after. */
export const REVIEW_LINK = linkOptions({ to: "/run" });

/**
 * The link to a place: typed against the route tree, so a beat whose page is
 * renamed fails `pnpm typecheck` rather than the reader. A season's `tab`
 * opens it on that tab. Spread into a `Link`,
 * a `navigate` or a `redirect`.
 *
 * The URL's round is the one a reader would say — round 3 is `/round/3` — where
 * the beat's is an index into the season's races.
 */
export function linkTo(place: Place, tab?: SeasonTab) {
  const year = String(place.year);
  switch (place.beat.kind) {
    case "grid":
      return linkOptions({ to: "/run/$year/grid", params: { year } });
    case "qualifying":
      return linkOptions({
        to: "/run/$year/round/$round/qualifying",
        params: { year, round: String(place.beat.round + 1) },
      });
    case "race":
      return linkOptions({
        to: "/run/$year/round/$round/race",
        params: { year, round: String(place.beat.round + 1) },
      });
    case "testing":
      return linkOptions({ to: "/run/$year/testing", params: { year } });
    case "news":
      return linkOptions({
        to: "/run/$year/round/$round/news",
        params: { year, round: String(place.beat.round + 1) },
      });
    case "finalMoves":
      return linkOptions({ to: "/run/$year/final-moves", params: { year } });
    case "summary":
      return tab === undefined
        ? linkOptions({ to: "/run/$year", params: { year } })
        : seasonTabLink(place.year, tab);
    case "review":
      return REVIEW_LINK;
  }
}

export type RunLink = ReturnType<typeof linkTo>;

/**
 * The pages inside `/run`. Each beat kind has one; `season` is the summary
 * beat's, and is also the year's own page from its grid on.
 */
export type RunPage =
  | "review"
  | "season"
  | "grid"
  | "testing"
  | "qualifying"
  | "race"
  | "news"
  | "finalMoves";

/** The URL's own parameters, before anything has checked them. */
export interface RunParams {
  readonly year?: string;
  readonly round?: string;
}

/** A year as the URL spells it: four digits and nothing else. */
export function parseYear(raw: string | undefined): number | null {
  return raw !== undefined && /^\d{4}$/.test(raw) ? Number(raw) : null;
}

/**
 * A round as the URL spells it — counted from 1, no leading zero — as the
 * beat's zero-based index. Whether the season has that many rounds is
 * `resolveRunPage`'s question, since only the world knows.
 */
export function parseRound(raw: string | undefined): number | null {
  return raw !== undefined && /^[1-9]\d{0,2}$/.test(raw) ? Number(raw) - 1 : null;
}

/** The place a season page's URL names, or null for one that names none. */
export function placeFromParams(page: Exclude<RunPage, "review">, params: RunParams): Place | null {
  const year = parseYear(params.year);
  if (year === null) {
    return null;
  }
  if (page === "qualifying" || page === "race" || page === "news") {
    const round = parseRound(params.round);
    return round === null ? null : { year, beat: { kind: page, round } };
  }
  return { year, beat: { kind: page === "season" ? "summary" : page } };
}

/**
 * What a URL inside `/run` shows: a season's beat or the era's review, cut at
 * the cursor; a place the run has still to reach; or a redirect.
 */
export type RunResolution =
  | {
      readonly kind: "season";
      readonly place: Place;
      readonly world: RevealedWorld;
      readonly view: View;
      /** Whether the reader has reached this year's summary, so its champions are known. */
      readonly finished: boolean;
      /** On the news after a race and the final moves, what they tell, as it stood then. */
      readonly news: RaceNews | null;
    }
  | {
      readonly kind: "review";
      readonly place: Place;
      /** The decided years: the crowned ones, and the cursor's own from its summary. */
      readonly run: DecidedEra;
      /** The cursor's year as far as it has got; null from its summary on. */
      readonly inProgress: RevealedWorld | null;
    }
  | { readonly kind: "unreached"; readonly place: Place }
  /**
   * A grid already raced, whose page is its season's Grid tab. Apart from a
   * plain redirect because a page that was showing it is one the run just left,
   * and goes on with the run rather than to the tab.
   */
  | { readonly kind: "raced"; readonly to: ReturnType<typeof seasonTabLink> }
  | { readonly kind: "redirect"; readonly to: RunLink };

/**
 * The years an era can still go on to, in order, after the cursor's: walked
 * with `nextEraYear`, the step the run itself takes, so a year with no seed
 * data ends the list. A one-year run has none.
 */
export function laterYears(run: Run): readonly number[] {
  const years: number[] = [];
  if (run.kind === "era") {
    for (let next = nextEraYear(run.world.year); next !== null; next = nextEraYear(next)) {
      years.push(next);
    }
  }
  return years;
}

/** How many rounds `year` has: the run's own world for its year, the seed data after it. */
function roundsIn(run: Run, year: number): number {
  return year === run.world.year ? run.world.season.races.length : seasonSeed(year).calendar.length;
}

/**
 * Whether a season of `rounds` in this run has `beat` at all: a round it
 * races, and what the market adds only in an advanced era. The last race's
 * news is the final moves, so its round has no news page.
 */
function hasBeat(run: Run, beat: Beat, rounds: number): boolean {
  const advanced = run.world.market !== null;
  switch (beat.kind) {
    case "qualifying":
    case "race":
      return beat.round < rounds;
    case "news":
      return advanced && beat.round + 1 < rounds;
    case "testing":
    case "finalMoves":
      return advanced;
    default:
      return true;
  }
}

/**
 * Whether the run can still get to `place`, which is ahead of the cursor: a
 * beat of the cursor's own year, or of a year an era goes on to, that the year
 * actually has.
 */
function canReach(run: Run, place: Place): boolean {
  return (
    (place.year === run.world.year || laterYears(run).includes(place.year)) &&
    hasBeat(run, place.beat, roundsIn(run, place.year))
  );
}

/**
 * What the page at `page` with `params` may show of `run`.
 *
 * `/run` is an era's overview — the roll of honour and the year in progress —
 * reachable from the era's first grid. A one-year run has no overview, so its
 * `/run` goes on to its season.
 *
 * `/run/1984` is the season's own page, reachable once its grid is: the year
 * as far as the cursor has got, and its summary once that is reached.
 *
 * `/run/1984/grid` is the grid the cursor is on, the one page that edits it.
 * Once raced it goes to the season page's Grid tab, the one place a past grid
 * is drawn, rather than keeping a second copy nothing links to.
 */
export function resolveRunPage(run: Run, page: RunPage, params: RunParams): RunResolution {
  const cursor = cursorPlace(run);
  const toCursor: RunResolution = { kind: "redirect", to: linkTo(cursor) };
  const shown = revealed(run);

  if (page === "review") {
    if (shown.crowned === null) {
      return { kind: "redirect", to: linkTo({ year: run.world.year, beat: { kind: "summary" } }) };
    }
    // A year is decided from its summary, where its champions are named, not
    // only from its review: the roll of honour must not call it in progress.
    const over = isReached(cursor, { year: cursor.year, beat: { kind: "summary" } });
    const decided = over ? { ...shown.crowned, seasons: shown.years } : shown.crowned;
    return {
      kind: "review",
      place: {
        year: shown.crowned.seasons.at(-1)?.year ?? run.world.year,
        beat: { kind: "review" },
      },
      run: decided,
      inProgress: over ? null : (shown.years.at(-1) ?? null),
    };
  }

  const place = placeFromParams(page, params);
  if (place === null || place.beat.kind === "review") {
    return toCursor;
  }
  // The season's page opens with its grid; every other page with its own beat.
  const opens: Place = page === "season" ? { year: place.year, beat: { kind: "grid" } } : place;
  if (!isReached(cursor, opens)) {
    return canReach(run, place) ? { kind: "unreached", place } : toCursor;
  }
  const world = shown.years.find((each) => each.year === place.year);
  const beat = place.beat;
  if (world === undefined || !hasBeat(run, beat, world.season.rounds)) {
    return toCursor;
  }
  if (beat.kind === "grid" && comparePlaces(place, cursor) !== 0) {
    return { kind: "raced", to: seasonTabLink(place.year, "grid") };
  }
  return {
    kind: "season",
    place,
    world,
    view: beat,
    finished: isReached(cursor, { year: place.year, beat: { kind: "summary" } }),
    news:
      beat.kind === "news"
        ? newsAfter(run, place.year, beat.round + 1)
        : beat.kind === "finalMoves"
          ? newsAfter(run, place.year, world.season.rounds)
          : null,
  };
}

/** Where a page inside `/run` is, by the route it matched. */
export function runPageOf(routeId: string): RunPage | null {
  switch (routeId) {
    case "/run/":
      return "review";
    case "/run/$year/":
      return "season";
    case "/run/$year/grid":
      return "grid";
    case "/run/$year/testing":
      return "testing";
    case "/run/$year/final-moves":
      return "finalMoves";
    case "/run/$year/round/$round/news":
      return "news";
    case "/run/$year/round/$round/qualifying":
      return "qualifying";
    case "/run/$year/round/$round/race":
      return "race";
    default:
      return null;
  }
}

/** The setup pages a run is started from — so the page before its first one. */
const SETUP_PAGES: readonly string[] = ["/season/new", "/era/new", "/advanced-era/new"];

/**
 * Whether a navigation is the reader going **back past the run's first
 * page**: a browser Back from inside the run onto the setup page it was
 * started from. That is a way out of the run, and asks first.
 *
 * Every other navigation leaves the run waiting — Home, the top nav, a Back
 * that lands anywhere else — so it is not caught. Start always *pushes* the
 * run's first page, which is what makes the entry behind it the setup page.
 */
export function isBackPastStart(action: string, from: string, to: string): boolean {
  return action === "BACK" && /^\/run(\/|$)/.test(from) && SETUP_PAGES.includes(to);
}
