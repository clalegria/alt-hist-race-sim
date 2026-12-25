/**
 * The links around a session page: the switch between the round's qualifying,
 * its race and in an advanced era its news, and where moving to another round leads.
 *
 * **They move between places and never reveal.** A link is offered only to a
 * place the reader has reached; anything ahead is drawn disabled, and the way
 * there is Continue, in the run bar. Pure, so every rule is tested without a
 * router or a store.
 */

import { linkTo, type RunLink } from "./run-places.js";
import { isReached, type Place } from "./timeline.js";

export interface SessionNav {
  /** This round's qualifying and race; null for one not reached. */
  readonly qualifying: RunLink | null;
  readonly race: RunLink | null;
  /** The news after the race, null while not reached; absent for a round that has none. */
  readonly news?: RunLink | null;
}

/** The pages of one round. */
export type RoundPage = "qualifying" | "race" | "news";

/** A round's pages, in the order they are reached. */
const ROUND_PAGES: readonly RoundPage[] = ["qualifying", "race", "news"];

/** The link to `at` if the reader at `cursor` has reached it, else null. */
function reached(cursor: Place, at: Place): RunLink | null {
  return isReached(cursor, at) ? linkTo(at) : null;
}

/**
 * Where moving to another round of `year` lands, keeping the page on
 * screen: that round's `kind` if reached, else the furthest page before it the
 * reader can go to — its qualifying, in a round whose race is still ahead —
 * else null, a round not reached. The last of the year's `rounds` has no news
 * page, so moving there from the news lands on its race.
 *
 * The one rule for moving between rounds, so the breadcrumb's round menu and
 * the steps either side (`page-steps.ts`) cannot disagree about where a round
 * leads.
 */
export function roundPlace(
  cursor: Place,
  year: number,
  kind: RoundPage,
  round: number,
  rounds: number,
): Place | null {
  const last = kind === "news" && round + 1 >= rounds ? "race" : kind;
  return (
    ROUND_PAGES.slice(0, ROUND_PAGES.indexOf(last) + 1)
      .reverse()
      .map((page): Place => ({ year, beat: { kind: page, round } }))
      .find((place) => isReached(cursor, place)) ?? null
  );
}

/** The link to where `roundPlace` lands, or null for a round not reached. */
export function roundLink(
  cursor: Place,
  year: number,
  kind: RoundPage,
  round: number,
  rounds: number,
): RunLink | null {
  const place = roundPlace(cursor, year, kind, round, rounds);
  return place === null ? null : linkTo(place);
}

/**
 * The switch between the qualifying, the race and the news of the round at
 * `place`, for a reader at `cursor`. Null when `place` is not in a round.
 * `newsRounds` is how many of the year's rounds have a news page, from the
 * first: none outside an advanced era.
 */
export function sessionNav(cursor: Place, place: Place, newsRounds = 0): SessionNav | null {
  const beat = place.beat;
  if (beat.kind !== "qualifying" && beat.kind !== "race" && beat.kind !== "news") {
    return null;
  }
  const { year } = place;
  return {
    ...(beat.round < newsRounds
      ? { news: reached(cursor, { year, beat: { kind: "news", round: beat.round } }) }
      : {}),
    qualifying: reached(cursor, { year, beat: { kind: "qualifying", round: beat.round } }),
    race: reached(cursor, { year, beat: { kind: "race", round: beat.round } }),
  };
}

/** A round's two pages: where the calendar's expansion of a round raced leads. */
export interface RoundPages {
  readonly qualifying: RunLink;
  readonly race: RunLink;
}

/** The pages of `round` (zero-based) of `year`. Only for a round whose race is reached. */
export function roundPages(year: number, round: number): RoundPages {
  return {
    qualifying: linkTo({ year, beat: { kind: "qualifying", round } }),
    race: linkTo({ year, beat: { kind: "race", round } }),
  };
}

/** The page of `year`'s pre-season testing: where the calendar's testing row leads. */
export function testingPage(year: number): RunLink {
  return linkTo({ year, beat: { kind: "testing" } });
}

/** The race page of `round` (zero-based) of `year`: where a race by race's round leads. */
export function racePage(year: number, round: number): RunLink {
  return roundPages(year, round).race;
}
