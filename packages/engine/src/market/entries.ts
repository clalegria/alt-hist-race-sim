/**
 * New teams: one racing next season but not this one says so during the
 * season, before it first signs anyone, and the paddock may talk first
 * (`docs/design/era-advanced.md` §12). Which teams join is the season files'.
 *
 * Drawn after the season's market, on a stream of its own (`entryRng`), so an
 * announcement moves no signing. Pure.
 */

import { createRng, deriveSeed } from "../rng/index.js";
import type { Rng } from "../rng/types.js";
import { MARKET_CONSTANTS, type MarketConstants } from "./constants.js";
import type { Entry, MarketEvent, Rumour } from "./types.js";

/** The stream key new teams' dice are derived on (`deriveSeed`). */
const ENTRY_STREAM = "entries";

/** New teams' generator for a year, from the year's seed on a stream of its own. */
export function entryRng(seed: number): Rng {
  return createRng(deriveSeed(seed, ENTRY_STREAM));
}

/** What the year's new teams did. */
export interface EntryInputs {
  readonly year: number;
  /** How many races the season runs. */
  readonly afterRace: number;
  /** The season's teams, and next season's: any of those missing here is new. */
  readonly teams: readonly { readonly teamId: string }[];
  readonly nextTeams: readonly string[];
  /** The year's market events: who signed where, and when. */
  readonly events: readonly MarketEvent[];
}

/** The season's new teams and the talk before them, in the order it surfaced. */
export interface SeasonEntries {
  readonly entries: readonly Entry[];
  readonly rumours: readonly Rumour[];
}

/**
 * The season's new teams, in id order. Each announces after a race drawn
 * evenly from the first to the last before it first signs anyone. One whose
 * first signing comes after the first race, an owner taking his own team's
 * seat, announces with it: one story. Then whether it is talked about first
 * (`entryOdds`), at a race before its announcement no later than `earlyShare`
 * of the season; one with no race before it surprises everyone.
 */
export function seasonEntries(
  inputs: EntryInputs,
  rng: Rng,
  constants: MarketConstants = MARKET_CONSTANTS,
): SeasonEntries {
  const { year, afterRace: rounds } = inputs;
  const { entryOdds, earlyShare } = constants.rumours;
  const racing = new Set(inputs.teams.map(({ teamId }) => teamId));
  const entries: Entry[] = [];
  const rumours: Rumour[] = [];
  for (const teamId of inputs.nextTeams.filter((id) => !racing.has(id)).sort()) {
    const signings = inputs.events
      .filter((event) => event.year === year && event.teamId === teamId && event.kind === "signed")
      .map((event) => event.afterRace);
    const firstSigning = Math.min(rounds, ...signings);
    const announced = firstSigning <= 1 ? firstSigning : rng.nextInt(1, firstSigning);
    entries.push({ year, afterRace: announced, teamId });
    const lastTalk = Math.min(Math.max(1, Math.floor(earlyShare * rounds)), announced - 1);
    if (lastTalk >= 1 && entryOdds > 0 && rng.next() < entryOdds) {
      rumours.push({ kind: "enter", year, afterRace: rng.nextInt(1, lastTalk + 1), teamId });
    }
  }
  return { entries, rumours: rumours.sort((a, b) => a.afterRace - b.afterRace) };
}
