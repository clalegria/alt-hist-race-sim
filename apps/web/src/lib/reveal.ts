/**
 * The gate: a run as far as the reader has got, and nothing past it.
 *
 * The whole year is simulated the moment a seed is drawn, so the store holds
 * results nobody has read yet. Every page inside `/run` reads through
 * `revealed(run)` rather than the store's `Run`, so a page *cannot* show a
 * result past the cursor — it is never handed one. The type is what holds it:
 * `RevealedWorld` is not something a raw `World` can be passed as, so a page
 * handed the ungated world fails `pnpm typecheck`.
 *
 * The cut is by session, not by round. On a qualifying beat the round's race
 * has been run but not revealed, and `RaceResult` carries both halves, so the
 * gate passes a qualifying sheet copied field by field: the finishing order
 * does not exist in what the page receives.
 *
 * An advanced era's market is cut too, but by its news: what happened after a
 * race comes out on the news page that follows it, never on the race's own.
 *
 * Pure, so the whole of it is property-tested without a store or a DOM.
 */

import {
  type Careers,
  type MarketState,
  NO_CAREERS,
  type PreseasonTest,
  type RaceEntryResult,
  type RaceResult,
  type RaceWeather,
  type Rumour,
  type RumourOutcome,
  rumourOutcome,
  type SeasonResult,
} from "@alt-hist/engine";
import { cursorPlace, marketInputsOf, nextGridAt, type Run, type World } from "../store/season.js";
import {
  type GridReputations,
  gridReputationsOf,
  type NextGridView,
  type YearMarketInputs,
} from "./market.js";
import { changedSeats } from "./next-season.js";
import type { Beat, Place } from "./timeline.js";

/** One car's qualifying: where it lined up, and nothing about the race. */
export type QualifyingEntry = Pick<
  RaceEntryResult,
  "driverId" | "teamId" | "gridPosition" | "started" | "qualifyingScore" | "qualifyingGapToPole"
>;

/** A round's qualifying, without its race. A `RaceResult` is one, structurally. */
export interface QualifyingSheet {
  readonly entries: readonly QualifyingEntry[];
  readonly poleDriverId: string;
  readonly nonQualifiers: number;
  /** The weather belongs to the whole weekend, so qualifying says it too. */
  readonly weather: RaceWeather;
}

/**
 * A season as far as the reader has got through it.
 *
 * Still a `SeasonResult` — `races` is every round whose race has been revealed
 * — so every standings call reads it unchanged, and a shorter list of results
 * is simply an earlier table.
 */
export interface SeasonSoFar extends SeasonResult {
  /** How many rounds the season has. Never `races.length`, which stops at the cursor. */
  readonly rounds: number;
  /** The round whose qualifying is revealed and whose race is not, or null. */
  readonly qualifying: { readonly round: number; readonly sheet: QualifyingSheet } | null;
}

/** What an advanced era's year holds that a page may only have cut, or never. */
type Withheld = "market" | "marketFrom" | "reputations" | "reputationsFrom" | "preseason";

/**
 * A year as raced, with nothing of its market: what a page about finished
 * years reads. A `World` and a `RevealedWorld` both are one.
 */
export type RacedYear = Omit<World, Withheld>;

/** A rumour as a reader knows it: how it ended, once the news of that is out, else null. */
type AsKnown<R> = R extends Rumour
  ? Omit<R, "longShot"> & { readonly ended: RumourOutcome | null }
  : never;
export type KnownRumour = AsKnown<Rumour>;

/** The year's market news through the news after `racesRun` races; an item's `afterRace` says which. */
export interface MarketSoFar
  extends Pick<MarketState, "events" | "folds" | "entries" | "carCuts" | "extraCars"> {
  readonly racesRun: number;
  readonly rumours: readonly KnownRumour[];
}

/** A year of the run, cut at the reader's cursor: what every page is handed. */
export type RevealedWorld = Omit<World, "season" | Withheld> & {
  readonly season: SeasonSoFar;
  /** The market as far as the news has told; null outside an advanced era, as are the next two. */
  readonly market: MarketSoFar | null;
  /** The grid's reputations as the latest news page left them. */
  readonly reputations: GridReputations | null;
  /** The test before the first race, once the reader is past the grid. */
  readonly preseason: PreseasonTest | null;
  /** The careers this year raced on, without what is already rolled for the next. */
  readonly careers: Careers;
};

/**
 * What a career tally reads of one year: a whole `World` or a `RevealedWorld`
 * both are one. `rounds` is present only on a year the gate has cut.
 */
export interface TalliedYear {
  readonly year: number;
  readonly points: World["points"];
  /** Who raced it and with which engine, for a row that names the entry. */
  readonly field: World["field"];
  readonly season: SeasonResult & { readonly rounds?: number };
}

/**
 * Whether every race of the year has been revealed. A year cut before its last
 * race is still being written: its leader is not its champion, and a place in
 * it is a place *so far*. A whole world, which carries no `rounds`, is complete.
 */
export function isComplete(year: TalliedYear): boolean {
  const { rounds } = year.season;
  return rounds === undefined || year.season.races.length >= rounds;
}

/** A run, cut at the reader's cursor. */
export interface RevealedRun {
  readonly cursor: Place;
  /** Every year the run has reached, earliest first; the cursor's own last, and cut. */
  readonly years: readonly RevealedWorld[];
  /** An era's crowned years, each whole; null for a one-year run, which has none. */
  readonly crowned: DecidedEra | null;
}

/** An era's decided years, as its overview reads them: an `EraRun` with no market in it. */
export interface DecidedEra {
  readonly startYear: number;
  readonly seasons: readonly RacedYear[];
}

/** A round's qualifying, copied so that no part of its race comes with it. */
function sheetOf(race: RaceResult): QualifyingSheet {
  return {
    entries: race.entries.map((entry) => ({
      driverId: entry.driverId,
      teamId: entry.teamId,
      gridPosition: entry.gridPosition,
      started: entry.started,
      qualifyingScore: entry.qualifyingScore,
      qualifyingGapToPole: entry.qualifyingGapToPole,
    })),
    poleDriverId: race.poleDriverId,
    nonQualifiers: race.nonQualifiers,
    weather: race.weather,
  };
}

/** How many races a reader at `beat` has seen the result of. */
function racesSeen(beat: Beat, rounds: number): number {
  switch (beat.kind) {
    case "grid":
    case "testing":
      return 0;
    case "qualifying":
      return beat.round;
    case "race":
    case "news":
      return beat.round + 1;
    case "summary":
    case "finalMoves":
    case "review":
      return rounds;
  }
}

/**
 * How many races' news a reader at `beat` has read. A race's news follows it
 * on a page of its own, so the race itself never tells it; the last race's,
 * the final moves, come after the summary and before the review.
 */
function newsSeen(beat: Beat, rounds: number): number {
  switch (beat.kind) {
    case "grid":
    case "testing":
      return 0;
    case "qualifying":
    case "race":
      return beat.round;
    case "news":
      return beat.round + 1;
    case "summary":
      return Math.max(0, rounds - 1);
    case "finalMoves":
    case "review":
      return rounds;
  }
}

/** What the gate worked out about a world, kept so a render does not work it out again. */
interface Worked {
  readonly inputs: YearMarketInputs;
  readonly reputations: Map<number, GridReputations>;
  readonly markets: Map<string, MarketSoFar>;
  readonly nextGrids: Map<number, NextGridView | null>;
}

const workedOut = new WeakMap<World, Worked>();

/** A world's market inputs and what was read off them; null outside an advanced era. */
function workedOf(world: World): Worked | null {
  const { reputations } = world;
  if (reputations === null) {
    return null;
  }
  const known = workedOut.get(world);
  if (known !== undefined) {
    return known;
  }
  const fresh = {
    inputs: marketInputsOf({ ...world, reputations }),
    reputations: new Map(),
    markets: new Map(),
    nextGrids: new Map(),
  };
  workedOut.set(world, fresh);
  return fresh;
}

/** `make()` once per `key`. */
function once<K, V>(kept: Map<K, V>, key: K, make: () => V): V {
  const known = kept.get(key);
  if (known !== undefined) {
    return known;
  }
  const made = make();
  kept.set(key, made);
  return made;
}

/**
 * The year's market news through `racesRun` races, for a reader who has read
 * `seen` races' news: only a rumour settled by then says how it ended.
 * Copied field by field, so what the market keeps to itself (retirement ages,
 * next year's careers, which rumours were made up) never comes with it.
 */
function marketSoFar(world: World, racesRun: number, seen: number): MarketSoFar | null {
  const { market } = world;
  const worked = workedOf(world);
  if (market === null || worked === null) {
    return null;
  }
  return once(worked.markets, `${racesRun}:${seen}`, () => {
    const told = <T extends { readonly afterRace: number }>(items: readonly T[]) =>
      items.filter((item) => item.afterRace <= racesRun);
    const rounds = world.season.races.length;
    const nextIds = worked.inputs.nextTeams.map(({ teamId }) => teamId);
    return {
      racesRun,
      events: told(market.events),
      folds: told(market.folds),
      entries: told(market.entries),
      carCuts: told(market.carCuts),
      extraCars: told(market.extraCars),
      rumours: told(market.rumours).map((rumour): KnownRumour => {
        const outcome = rumourOutcome(rumour, market.events, rounds, nextIds, market.folds, market);
        const ended = outcome.afterRace <= seen ? outcome : null;
        if (rumour.kind === "move") {
          const { longShot: _, ...said } = rumour;
          return { ...said, ended };
        }
        return { ...rumour, ended };
      }),
    };
  });
}

/** The grid's reputations after `racesRun` races; null outside an advanced era. */
function reputationsAfter(world: World, racesRun: number): GridReputations | null {
  const worked = workedOf(world);
  return worked === null
    ? null
    : once(worked.reputations, racesRun, () => gridReputationsOf(worked.inputs, racesRun));
}

/** Next season's grid after `racesRun` races; null outside an advanced era. */
function nextGridAfterRaces(world: World, racesRun: number): NextGridView | null {
  const worked = workedOf(world);
  return worked === null
    ? null
    : once(worked.nextGrids, racesRun, () => nextGridAt(world, racesRun));
}

/** One year of the run as a reader at `beat` of it has seen it. */
export function revealYear(world: World, beat: Beat): RevealedWorld {
  const { races } = world.season;
  const seen = newsSeen(beat, races.length);
  const { marketFrom: _, reputationsFrom: __, ...raced } = world;
  const qualifying =
    beat.kind === "qualifying" && races[beat.round] !== undefined
      ? { round: beat.round, sheet: sheetOf(races[beat.round] as RaceResult) }
      : null;
  return {
    ...raced,
    market: marketSoFar(world, seen, seen),
    reputations: reputationsAfter(world, seen),
    preseason: beat.kind === "grid" ? null : world.preseason,
    careers: workedOf(world)?.inputs.marketFrom?.careers ?? NO_CAREERS,
    season: {
      races: races.slice(0, racesSeen(beat, races.length)),
      rounds: races.length,
      qualifying,
    },
  };
}

/**
 * The run as far as the reader has got: every year before the cursor's whole,
 * the cursor's own cut at the cursor.
 */
export function revealed(run: Run): RevealedRun {
  const past = (run.kind === "era" ? run.run.seasons : []).map((world) =>
    revealYear(world, { kind: "review" }),
  );
  const years = [...past, revealYear(run.world, run.cursor)];
  return {
    cursor: cursorPlace(run),
    years,
    crowned:
      run.kind === "era"
        ? { startYear: run.run.startYear, seasons: run.cursor.kind === "review" ? years : past }
        : null,
  };
}

/** What the news page after one race shows, as it stood then. */
export interface RaceNews {
  readonly racesRun: number;
  /**
   * The season's news through that race's. Nothing later is in it, but how a
   * rumour ended, which is told as soon as the reader has read that news too.
   */
  readonly market: MarketSoFar;
  readonly reputations: GridReputations;
  /** Next season's grid, the season after the last season file's included. */
  readonly nextGrid: NextGridView;
  /** The team each driver of this season's grid races for, by driver. */
  readonly racingFor: Readonly<Record<string, string>>;
  /** Which of each team's seats on it changed with this race's news, by team, in seat order. */
  readonly changed: Readonly<Record<string, readonly boolean[]>>;
}

/**
 * The news after `racesRun` of `year`'s races, or null when the reader has not
 * got to it, or the run has none: the one way a page looks back at the market.
 * 0 is the season as it opened, its contracts known.
 */
export function newsAfter(run: Run, year: number, racesRun: number): RaceNews | null {
  const past =
    run.kind === "era" ? run.run.seasons.find((world) => world.year === year) : undefined;
  const world = past ?? (run.world.year === year ? run.world : undefined);
  if (world === undefined || !Number.isInteger(racesRun) || racesRun < 0) {
    return null;
  }
  const rounds = world.season.races.length;
  const seen = past === undefined ? newsSeen(run.cursor, rounds) : rounds;
  const market = racesRun > seen ? null : marketSoFar(world, racesRun, seen);
  const reputations = market === null ? null : reputationsAfter(world, racesRun);
  const nextGrid = market === null ? null : nextGridAfterRaces(world, racesRun);
  return market === null || reputations === null || nextGrid === null
    ? null
    : {
        racesRun,
        market,
        reputations,
        nextGrid,
        racingFor: Object.fromEntries(
          world.field.map(({ driverId, teamId }) => [driverId, teamId]),
        ),
        changed: changedSeats(
          nextGrid.teams,
          (racesRun === 0 ? nextGrid : nextGridAfterRaces(world, racesRun - 1))?.teams ?? [],
        ),
      };
}

/**
 * The qualifying of `round`: the sheet on the cursor's own round, or the
 * whole round's result once its race has been revealed too.
 */
export function qualifyingOf(season: SeasonSoFar, round: number): QualifyingSheet | undefined {
  return season.qualifying?.round === round ? season.qualifying.sheet : season.races[round];
}
