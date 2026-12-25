/**
 * Folds: a team racing this season but not the next says so during the
 * season, and the paddock talks first (`docs/design/era-advanced.md` §6).
 * Which teams fold is the season files' (next season's teams); this draws
 * when each announces, whether it was talked about before, and the false
 * talk about teams that race on, mostly the least prestigious, as often as
 * the era's real folds.
 *
 * On a stream of its own (`foldRng`), drawn before the season's market: the
 * market voids a folding team's contracts at its announcement and reads the
 * talk, so drivers shy away from a team said to be in trouble. Pure.
 *
 * A team racing on with fewer cars comes out the same way (`seasonCarCuts`),
 * and so does one with more (`seasonExtraCars`), each on a stream of its own;
 * their talk is for the reader only.
 */

import { createRng, deriveSeed } from "../rng/index.js";
import type { Rng } from "../rng/types.js";
import {
  type AnnouncementConstants,
  type FoldConstants,
  type FoldEra,
  MARKET_CONSTANTS,
  type MarketConstants,
} from "./constants.js";
import type { CarCut, ExtraCar, Fold, Rumour } from "./types.js";

/** The stream key folds' dice are derived on (`deriveSeed`). */
const FOLD_STREAM = "folds";

/** Folds' generator for a year, from the year's seed on a stream of its own. */
export function foldRng(seed: number): Rng {
  return createRng(deriveSeed(seed, FOLD_STREAM));
}

/** What the paddock can see of a season's teams. */
export interface FoldInputs {
  readonly year: number;
  /** How many races the season runs. */
  readonly afterRace: number;
  /** The season's teams, with their prestige as it opened, 1-100. */
  readonly teams: readonly { readonly teamId: string; readonly prestige: number }[];
  /** Next season's teams: any of the season's missing here folds. */
  readonly nextTeams: readonly string[];
}

/** The season's folds and the talk of folds, true and false, in the order it surfaced. */
export interface SeasonFolds {
  readonly folds: readonly Fold[];
  readonly rumours: readonly Rumour[];
}

function byId(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** How many teams a season `year`'s era talks of falsely, on average. */
function falseTalk(year: number, eras: readonly FoldEra[]): number {
  let perSeason = eras[0]?.perSeason ?? 0;
  for (const era of eras) {
    if (era.from <= year) {
      perSeason = era.perSeason;
    }
  }
  return perSeason;
}

/** How many false fold rumours a season `year`'s era has, on average. */
export function falseFoldRumours(year: number, constants: FoldConstants): number {
  return falseTalk(year, constants.falseRumours);
}

/** A team and the race something about it came out after. */
interface Word {
  readonly teamId: string;
  readonly afterRace: number;
}

/**
 * When each of `going` announces its news, and the talk, true and false.
 * Each team going, in id order: whether it keeps quiet until after the last
 * race (`lateOdds`), else the race it announces after, an even draw from 1 up
 * to `announceShare` of the season; then whether it is talked about first
 * (`rumourOdds`), at a race drawn before its announcement. Then each team of
 * `staying`, in id order, is talked about at its chance: the era's
 * `falseRumours` a season shared out up the prestige order from the least
 * prestigious, each team `falloff` as likely as the one below it, capped at
 * 1, at a race drawn like an announcement. A chance of 0 draws nothing.
 */
function announcements(
  year: number,
  rounds: number,
  going: readonly string[],
  staying: readonly { readonly teamId: string; readonly prestige: number }[],
  odds: AnnouncementConstants,
  rng: Rng,
): { readonly announced: readonly Word[]; readonly talk: readonly Word[] } {
  const lastTick = Math.min(Math.floor(odds.announceShare * rounds), rounds - 1);
  /** A race in the announcement window, or before the first when there is none. */
  const inWindow = () => (lastTick < 1 ? 0 : rng.nextInt(1, lastTick + 1));

  const announced: Word[] = [];
  const talk: Word[] = [];
  for (const teamId of [...going].sort(byId)) {
    const late = lastTick < 1 || (odds.lateOdds > 0 && rng.next() < odds.lateOdds);
    const at = late ? rounds : rng.nextInt(1, lastTick + 1);
    announced.push({ teamId, afterRace: at });
    if (odds.rumourOdds > 0 && rng.next() < odds.rumourOdds) {
      talk.push({ teamId, afterRace: at > 1 ? rng.nextInt(1, at) : 0 });
    }
  }

  const ranked = [...staying]
    .sort((a, b) => a.prestige - b.prestige || byId(a.teamId, b.teamId))
    .map(({ teamId }) => teamId);
  const weights = ranked.map((_, rank) => odds.falloff ** rank);
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  const perSeason = falseTalk(year, odds.falseRumours);
  const chances = new Map(
    ranked.map((teamId, rank) => [
      teamId,
      total > 0 ? Math.min(1, (perSeason * (weights[rank] ?? 0)) / total) : 0,
    ]),
  );
  for (const teamId of [...ranked].sort(byId)) {
    const chance = chances.get(teamId) ?? 0;
    if (chance > 0 && rng.next() < chance) {
      talk.push({ teamId, afterRace: inWindow() });
    }
  }
  return { announced, talk: talk.sort((a, b) => a.afterRace - b.afterRace) };
}

/** The season's folds, each team missing next season, and the talk of folds (`announcements`). */
export function seasonFolds(
  inputs: FoldInputs,
  rng: Rng,
  constants: MarketConstants = MARKET_CONSTANTS,
): SeasonFolds {
  const { year, teams } = inputs;
  const next = new Set(inputs.nextTeams);
  const { announced, talk } = announcements(
    year,
    inputs.afterRace,
    teams.filter(({ teamId }) => !next.has(teamId)).map(({ teamId }) => teamId),
    teams.filter(({ teamId }) => next.has(teamId)),
    constants.folds,
    rng,
  );
  return {
    folds: announced.map((word) => ({ year, ...word })),
    rumours: talk.map((word) => ({ kind: "fold", year, ...word })),
  };
}

/** The stream key car cuts' dice are derived on (`deriveSeed`). */
const CAR_CUT_STREAM = "car-cuts";

/** Car cuts' generator for a year, from the year's seed on a stream of its own. */
export function carCutRng(seed: number): Rng {
  return createRng(deriveSeed(seed, CAR_CUT_STREAM));
}

/** What the paddock can see of the cars each team runs. */
export interface CarChangeInputs {
  readonly year: number;
  /** How many races the season runs. */
  readonly afterRace: number;
  /** The season's teams that race on: cars this season and next, and prestige as it opened. */
  readonly teams: readonly {
    readonly teamId: string;
    readonly prestige: number;
    readonly seats: number;
    readonly nextSeats: number;
  }[];
}

/** The season's teams cutting cars and the talk of it, true and false. */
export interface SeasonCarCuts {
  readonly carCuts: readonly CarCut[];
  readonly rumours: readonly Rumour[];
}

/**
 * The season's car cuts: each team with fewer cars next season, announced and
 * talked about as a fold is (`announcements`). False talk names only teams
 * with a car to spare.
 */
export function seasonCarCuts(
  { year, afterRace, teams }: CarChangeInputs,
  rng: Rng,
  constants: MarketConstants = MARKET_CONSTANTS,
): SeasonCarCuts {
  const nextSeats = new Map(teams.map((team) => [team.teamId, team.nextSeats]));
  const cutting = (team: CarChangeInputs["teams"][number]) => team.nextSeats < team.seats;
  const { announced, talk } = announcements(
    year,
    afterRace,
    teams.filter(cutting).map(({ teamId }) => teamId),
    teams.filter((team) => !cutting(team) && team.seats > 1),
    constants.carCuts,
    rng,
  );
  return {
    carCuts: announced.map((word) => ({ year, ...word, seats: nextSeats.get(word.teamId) ?? 0 })),
    rumours: talk.map((word) => ({ kind: "carCut", year, ...word })),
  };
}

/** The stream key extra cars' dice are derived on (`deriveSeed`). */
const EXTRA_CAR_STREAM = "extra-cars";

/** Extra cars' generator for a year, from the year's seed on a stream of its own. */
export function extraCarRng(seed: number): Rng {
  return createRng(deriveSeed(seed, EXTRA_CAR_STREAM));
}

/** The season's teams adding cars and the talk of it, true and false. */
export interface SeasonExtraCars {
  readonly extraCars: readonly ExtraCar[];
  readonly rumours: readonly Rumour[];
}

/**
 * The season's extra cars: each team with more cars next season, announced
 * and talked about as a fold is (`announcements`). False talk names only
 * teams keeping their cars that run fewer than the biggest do.
 */
export function seasonExtraCars(
  { year, afterRace, teams }: CarChangeInputs,
  rng: Rng,
  constants: MarketConstants = MARKET_CONSTANTS,
): SeasonExtraCars {
  const nextSeats = new Map(teams.map((team) => [team.teamId, team.nextSeats]));
  const most = Math.max(0, ...teams.map((team) => team.seats));
  const { announced, talk } = announcements(
    year,
    afterRace,
    teams.filter((team) => team.nextSeats > team.seats).map(({ teamId }) => teamId),
    teams.filter((team) => team.nextSeats === team.seats && team.seats < most),
    constants.extraCars,
    rng,
  );
  return {
    extraCars: announced.map((word) => ({
      year,
      ...word,
      seats: nextSeats.get(word.teamId) ?? 0,
    })),
    rumours: talk.map((word) => ({ kind: "extraCar", year, ...word })),
  };
}
