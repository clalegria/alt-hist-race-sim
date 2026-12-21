/**
 * Rumours: talk in the paddock about next season, for the reader only
 * (`docs/design/era-advanced.md` §6). Each is read off what the paddock can
 * see, never off what will happen: an offer turned down, a top team's
 * approach, a driver's age, a team low in the prestige order. So one comes
 * true or fizzles for the reasons a real one does, and a fold or retirement
 * nobody saw coming lands as a shock.
 *
 * On a stream of its own (`rumourRng`) and never read by the market, so
 * rumours change no signing. Pure: the season's market and plain figures in,
 * the year's rumours out; whether each came true is derived, never stored.
 */

import { createRng, deriveSeed } from "../rng/index.js";
import type { Rng } from "../rng/types.js";
import { MARKET_CONSTANTS, type MarketConstants } from "./constants.js";
import { type RetirementCandidate, retirementEra } from "./retirement.js";
import type { SeasonMarket } from "./seasonMarket.js";
import type { MarketEvent, Rumour } from "./types.js";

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
  /** The season's teams, with their prestige as it opened, 1-100. */
  readonly teams: readonly { readonly teamId: string; readonly prestige: number }[];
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
 * chance: talks, once a driver and team a season, at the tick a team's offer
 * was turned down or a top team's approach was made, in the order the ticks
 * logged them, never for a driver who signs anywhere at that tick (news, not
 * talk), and drawing nothing for him; then, at a race drawn up to `earlyShare` of the season, in id
 * order, a driver at or past his era's youngest retirement age said to be
 * stopping, one of the `foldTeams` least prestigious teams said to be in
 * trouble, and a team new next season said to be entering.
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
  for (const tick of turns.ticks) {
    for (const { driverId, teamId } of [...tick.refusals, ...tick.approaches]) {
      const pair = `${driverId}|${teamId}`;
      if (talked.has(pair) || signedAt.has(`${driverId}|${tick.afterRace}`)) {
        continue;
      }
      talked.add(pair);
      if (rng.next() < odds.talkOdds) {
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
  const strugglers = [...inputs.teams]
    .sort((a, b) => a.prestige - b.prestige || byId(a.teamId, b.teamId))
    .slice(0, odds.foldTeams)
    .map(({ teamId }) => teamId)
    .sort(byId);
  for (const teamId of strugglers) {
    if (rng.next() < odds.foldOdds) {
      rumours.push({ kind: "fold", year, afterRace: early(), teamId });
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
 * count `rounds` and next season's teams. A move comes true if the driver
 * signs with the team at or after it, whenever that is; else it fizzles at
 * his first signing or retirement from then on, or at the season's end. A
 * retirement comes true when it is announced, else fizzles at the end; a
 * fold or an entry is settled at the end.
 */
export function rumourOutcome(
  rumour: Rumour,
  events: readonly MarketEvent[],
  rounds: number,
  nextTeams: readonly string[],
): RumourOutcome {
  if (!("driverId" in rumour)) {
    const races = nextTeams.includes(rumour.teamId);
    return { cameTrue: rumour.kind === "fold" ? !races : races, afterRace: rounds };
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
