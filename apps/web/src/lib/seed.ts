/**
 * Seed handling for the UI.
 *
 * `Math.random()` is banned inside the engine — every simulated outcome has to
 * come from the injected seeded PRNG, or nothing is reproducible. Picking
 * *which* seed to run is the opposite case: it is a user action, not part of the
 * simulation, and it happens before any generator exists. So it belongs here, in
 * the app, and never in `packages/engine`.
 */

import { deriveSeed } from "@alt-hist/engine";

/** The largest seed we generate. Keeps it short enough to read aloud or retype. */
export const MAX_SEED = 1_000_000;

export function randomSeed(): number {
  return Math.floor(Math.random() * MAX_SEED) + 1;
}

/** Reads a seed box that may be empty or half-typed, falling back when it is. */
export function parseSeed(raw: string, fallback: number): number {
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) ? parsed : fallback;
}

/** The stream key an era's next year is derived on (`deriveSeed`). */
const NEXT_SEASON_STREAM = "next-season";

/**
 * The seed for the season after this one, derived from this one's seed.
 *
 * An era has to keep going without asking the reader for another number, and
 * `Math.random()` would make the whole run unrepeatable from its first seed. So
 * each year's seed comes from the year before's through a stream of its own:
 * an era is reproducible end to end from the seed it started on, and the years
 * still differ from each other. It reads the seed, never where the year's
 * generator stopped, so a new draw anywhere in a season (a race term, a market
 * roll) leaves every later year's dice alone.
 */
export function nextSeed(seed: number): number {
  return (deriveSeed(seed, NEXT_SEASON_STREAM) % MAX_SEED) + 1;
}
