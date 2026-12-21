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
 */

import { createRng, deriveSeed } from "../rng/index.js";
import type { Rng } from "../rng/types.js";
import { type FoldConstants, MARKET_CONSTANTS, type MarketConstants } from "./constants.js";
import type { Fold, Rumour } from "./types.js";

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

/** How many false fold rumours a season `year`'s era has, on average. */
export function falseFoldRumours(year: number, constants: FoldConstants): number {
  const eras = constants.falseRumours;
  let perSeason = eras[0]?.perSeason ?? 0;
  for (const era of eras) {
    if (era.from <= year) {
      perSeason = era.perSeason;
    }
  }
  return perSeason;
}

/**
 * The season's folds and fold talk. Each team folding, in id order: whether
 * it keeps quiet until after the last race (`lateOdds`), else the race it
 * announces after, an even draw from 1 up to `announceShare` of the season;
 * then whether it is talked about first (`rumourOdds`), at a race drawn
 * before its announcement. Then each team racing on, in id order, is talked
 * about at its chance: the era's `falseRumours` a season shared out up the
 * prestige order from the least prestigious, each team `falloff` as likely as
 * the one below it, capped at 1, at a race drawn like an announcement. A
 * chance of 0 draws nothing.
 */
export function seasonFolds(
  inputs: FoldInputs,
  rng: Rng,
  constants: MarketConstants = MARKET_CONSTANTS,
): SeasonFolds {
  const { year, afterRace: rounds } = inputs;
  const odds = constants.folds;
  const next = new Set(inputs.nextTeams);
  const lastTick = Math.min(Math.floor(odds.announceShare * rounds), rounds - 1);
  /** A race in the announcement window, or before the first when there is none. */
  const inWindow = () => (lastTick < 1 ? 0 : rng.nextInt(1, lastTick + 1));

  const folds: Fold[] = [];
  const rumours: Rumour[] = [];
  const folding = inputs.teams
    .map(({ teamId }) => teamId)
    .filter((teamId) => !next.has(teamId))
    .sort(byId);
  for (const teamId of folding) {
    const late = lastTick < 1 || (odds.lateOdds > 0 && rng.next() < odds.lateOdds);
    const announced = late ? rounds : rng.nextInt(1, lastTick + 1);
    folds.push({ year, afterRace: announced, teamId });
    if (odds.rumourOdds > 0 && rng.next() < odds.rumourOdds) {
      const afterRace = announced > 1 ? rng.nextInt(1, announced) : 0;
      rumours.push({ kind: "fold", year, afterRace, teamId });
    }
  }

  const racingOn = inputs.teams
    .filter(({ teamId }) => next.has(teamId))
    .sort((a, b) => a.prestige - b.prestige || byId(a.teamId, b.teamId))
    .map(({ teamId }) => teamId);
  const weights = racingOn.map((_, rank) => odds.falloff ** rank);
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  const perSeason = falseFoldRumours(year, odds);
  const chances = new Map(
    racingOn.map((teamId, rank) => [
      teamId,
      total > 0 ? Math.min(1, (perSeason * (weights[rank] ?? 0)) / total) : 0,
    ]),
  );
  for (const teamId of [...racingOn].sort(byId)) {
    const chance = chances.get(teamId) ?? 0;
    if (chance > 0 && rng.next() < chance) {
      rumours.push({ kind: "fold", year, afterRace: inWindow(), teamId });
    }
  }
  return { folds, rumours: rumours.sort((a, b) => a.afterRace - b.afterRace) };
}
