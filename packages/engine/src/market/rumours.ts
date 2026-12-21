/**
 * Rumours: talk in the paddock about next season, for the reader only
 * (`docs/design/era-advanced.md` §6). Each is read off what the paddock can
 * see, never off what will happen: an offer turned down, a top team's
 * approach, a driver's age, a team new next season. So one comes true or
 * fizzles for the reasons a real one does, and a retirement nobody saw coming
 * lands as a shock. Talk of a fold is drawn with the folds (`seasonFolds`).
 *
 * On a stream of its own (`rumourRng`) and never read by the market, so
 * these rumours change no signing. Pure: the season's market and plain figures in,
 * the year's rumours out; whether each came true is derived, never stored.
 */

import { createRng, deriveSeed } from "../rng/index.js";
import type { Rng } from "../rng/types.js";
import { MARKET_CONSTANTS, type MarketConstants } from "./constants.js";
import { type RetirementCandidate, retirementEra } from "./retirement.js";
import type { SeasonMarket } from "./seasonMarket.js";
import type { Fold, MarketEvent, Rumour } from "./types.js";

/** The stream key rumours' dice are derived on (`deriveSeed`). */
const RUMOUR_STREAM = "rumours";

/** Rumours' generator for a year, from the year's seed on a stream of its own. */
export function rumourRng(seed: number): Rng {
  return createRng(deriveSeed(seed, RUMOUR_STREAM));
}

/** What the paddock can see of a season, beyond its market's turns. */
export interface RumourInputs {
  readonly year: number;
  /** How many races the season runs. */
  readonly afterRace: number;
  /** The season's teams. */
  readonly teams: readonly { readonly teamId: string }[];
  /** Next season's teams. */
  readonly nextTeams: readonly string[];
  /** The season's drivers, with their age this season. */
  readonly drivers: readonly RetirementCandidate[];
}

function byId(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * The year's rumours, in the order they surface. In turn, each drawn at its
 * chance, a chance of 0 drawing nothing: talks, once a driver and team a
 * season, at the tick a team's offer was turned down or a top team's
 * approach was made, in the order the ticks logged them, likelier the
 * nearer the offer came to his bar (`talkRange`) or the likelier he looked
 * to be bought out (the approach's odds), never for a driver who signs anywhere at that tick (news, not
 * talk), and drawing nothing for him; then, at a race drawn up to `earlyShare` of the season, in id
 * order, a driver at or past his era's youngest retirement age said to be
 * stopping, and a team new next season said to be entering.
 */
export function seasonRumours(
  turns: Pick<SeasonMarket, "ticks" | "market">,
  inputs: RumourInputs,
  rng: Rng,
  constants: MarketConstants = MARKET_CONSTANTS,
): Rumour[] {
  const { year, afterRace: rounds } = inputs;
  const odds = constants.rumours;
  const rumours: Rumour[] = [];

  const signedAt = new Set(
    turns.market.events
      .filter(
        (event) => event.year === year && (event.kind === "signed" || event.kind === "renewed"),
      )
      .map((event) => `${event.driverId}|${event.afterRace}`),
  );
  const talked = new Set<string>();
  const { poaching } = constants;
  for (const tick of turns.ticks) {
    const talks = [
      ...tick.refusals.map(({ driverId, teamId, prestige, bar }) => ({
        driverId,
        teamId,
        closeness: Math.max(0, 1 - (bar - prestige) / odds.talkRange),
      })),
      ...tick.approaches.map(({ driverId, teamId, odds: buyout }) => ({
        driverId,
        teamId,
        closeness: poaching.odds > 0 ? buyout / poaching.odds : 0,
      })),
    ];
    for (const { driverId, teamId, closeness } of talks) {
      const pair = `${driverId}|${teamId}`;
      if (talked.has(pair) || signedAt.has(`${driverId}|${tick.afterRace}`)) {
        continue;
      }
      talked.add(pair);
      const chance = odds.talkOdds * Math.min(1, closeness);
      if (chance > 0 && rng.next() < chance) {
        rumours.push({ kind: "move", year, afterRace: tick.afterRace, driverId, teamId });
      }
    }
  }

  const lastEarly = Math.min(Math.floor(odds.earlyShare * rounds), rounds - 1);
  const early = () => (lastEarly < 1 ? 0 : rng.nextInt(1, lastEarly + 1));
  const veterans = inputs.drivers
    .filter(({ birthYear, age }) => age >= retirementEra(birthYear, constants.retirement).youngest)
    .map(({ driverId }) => driverId)
    .sort(byId);
  for (const driverId of veterans) {
    if (rng.next() < odds.retirementOdds) {
      rumours.push({ kind: "retire", year, afterRace: early(), driverId });
    }
  }
  const racing = new Set(inputs.teams.map(({ teamId }) => teamId));
  const newcomers = inputs.nextTeams.filter((teamId) => !racing.has(teamId)).sort(byId);
  for (const teamId of newcomers) {
    if (rng.next() < odds.entryOdds) {
      rumours.push({ kind: "enter", year, afterRace: early(), teamId });
    }
  }
  return rumours.sort((a, b) => a.afterRace - b.afterRace);
}

/** How a rumour ended, and after how many of its year's races. */
export interface RumourOutcome {
  readonly cameTrue: boolean;
  readonly afterRace: number;
}

/**
 * How `rumour` ended, read off its year's market `events`, the year's race
 * count `rounds`, next season's teams and the year's `folds`. A move comes true if the driver
 * signs with the team at or after it, whenever that is; else it fizzles at
 * his first signing or retirement from then on, or at the season's end. A
 * retirement comes true when it is announced, else fizzles at the end; a
 * fold comes true when the team announces it, else fizzles at the end, and an
 * entry is settled at the end.
 */
export function rumourOutcome(
  rumour: Rumour,
  events: readonly MarketEvent[],
  rounds: number,
  nextTeams: readonly string[],
  folds: readonly Fold[] = [],
): RumourOutcome {
  if (!("driverId" in rumour)) {
    const races = nextTeams.includes(rumour.teamId);
    if (rumour.kind === "enter") {
      return { cameTrue: races, afterRace: rounds };
    }
    const fold = folds.find((f) => f.year === rumour.year && f.teamId === rumour.teamId);
    return fold === undefined
      ? { cameTrue: !races, afterRace: rounds }
      : { cameTrue: true, afterRace: fold.afterRace };
  }
  const { driverId } = rumour;
  const later = events
    .filter(
      (event) =>
        event.year === rumour.year &&
        event.driverId === driverId &&
        event.afterRace >= rumour.afterRace,
    )
    .sort((a, b) => a.afterRace - b.afterRace);
  if (rumour.kind === "retire") {
    const retired = later.find((event) => event.kind === "retired");
    return retired === undefined
      ? { cameTrue: false, afterRace: rounds }
      : { cameTrue: true, afterRace: retired.afterRace };
  }
  const signings = later.filter((event) => event.kind === "signed" || event.kind === "renewed");
  const match = signings.find((event) => event.teamId === rumour.teamId);
  if (match !== undefined) {
    return { cameTrue: true, afterRace: match.afterRace };
  }
  const ended = later.find(
    (event) => event.kind === "signed" || event.kind === "renewed" || event.kind === "retired",
  );
  return { cameTrue: false, afterRace: ended?.afterRace ?? rounds };
}
