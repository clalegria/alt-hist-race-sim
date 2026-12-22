/**
 * When drivers stop: the retirement age random retirement rolls for each
 * driver, one near the front of the championship racing on past it, an older
 * driver without a drive giving up, and a retired star coming back. All on a
 * stream of their own (`retirementRng`), so a retirement draw never moves a signing.
 *
 * Pure: who is eligible, and how old, come in from the caller; a new market
 * state goes out.
 */

import { createRng, deriveSeed } from "../rng/index.js";
import type { Rng } from "../rng/types.js";
import { MARKET_CONSTANTS, type RetirementConstants, type RetirementEra } from "./constants.js";
import type { MarketEvent, MarketState } from "./types.js";

/** The stream key retirement's dice are derived on (`deriveSeed`). */
const RETIREMENT_STREAM = "retirement";

/** Retirement's generator for a year, from the year's seed on a stream of its own. */
export function retirementRng(seed: number): Rng {
  return createRng(deriveSeed(seed, RETIREMENT_STREAM));
}

/**
 * A retirement age for a driver born in `birthYear` and now `age`, the age of
 * the last season he may race: an even draw between the youngest and oldest of
 * the era of the season he turns `eraAge`. He has raced to `age` already, so
 * the draw starts there if that is later, and reaches at least `lateSeasons`
 * past it: a run's opening grid does not retire at once for being old.
 */
export function retirementAge(
  rng: Rng,
  birthYear: number,
  age: number,
  constants: RetirementConstants = MARKET_CONSTANTS.retirement,
): number {
  const era = retirementEra(birthYear, constants);
  const youngest = Math.max(era.youngest, age);
  const oldest = Math.max(era.oldest, age + constants.lateSeasons);
  return rng.nextInt(youngest, oldest + 1);
}

/** The retirement era of a driver born in `birthYear`: that of the season he turns `eraAge`. */
export function retirementEra(
  birthYear: number,
  constants: RetirementConstants = MARKET_CONSTANTS.retirement,
): RetirementEra {
  const season = birthYear + constants.eraAge;
  const era =
    [...constants.eras].reverse().find((each) => each.from <= season) ?? constants.eras[0];
  if (era === undefined) {
    throw new Error("No retirement eras");
  }
  return era;
}

/** A driver the market may sign this season, as retirement reads him. */
export interface RetirementCandidate {
  readonly driverId: string;
  readonly birthYear: number;
  /** His age this season. */
  readonly age: number;
}

/**
 * `state` with a retirement age for every one of `drivers` who has none and
 * has not retired, rolled in id order.
 */
export function rollRetirementAges(
  state: MarketState,
  drivers: readonly RetirementCandidate[],
  rng: Rng,
  constants: RetirementConstants = MARKET_CONSTANTS.retirement,
): MarketState {
  const ages: Record<string, number> = { ...state.retirementAges };
  const unrolled = drivers
    .filter(({ driverId }) => !(driverId in ages) && !(driverId in state.retired))
    .sort((a, b) => (a.driverId < b.driverId ? -1 : a.driverId > b.driverId ? 1 : 0));
  for (const { driverId, birthYear, age } of unrolled) {
    ages[driverId] = retirementAge(rng, birthYear, age, constants);
  }
  return { ...state, retirementAges: ages };
}

/** A driver of the season's grid, as racing on reads him when retirements are announced. */
export interface RaceOnCandidate {
  readonly driverId: string;
  /** His age this season. */
  readonly age: number;
  /** His place in the championship so far, 1 the leader. */
  readonly place: number;
}

/** The chance, 0-1, a driver in `place` who has gone on `times` seasons already goes on another. */
export function raceOnOdds(
  place: number,
  times: number,
  constants: RetirementConstants["raceOn"],
): number {
  const span = constants.until - 1;
  const share = span > 0 ? Math.min(1, Math.max(0, (constants.until - place) / span)) : 0;
  return constants.odds * share * constants.keep ** times;
}

/**
 * `state` with the drivers who race on after `year`: each whose rolled age
 * makes this his last season goes on one more at `raceOnOdds`, his age raised
 * by one, so he is asked again next year. Drawn in id order, for those with
 * a chance only.
 */
export function raceOn(
  state: MarketState,
  year: number,
  drivers: readonly RaceOnCandidate[],
  rng: Rng,
  constants: RetirementConstants = MARKET_CONSTANTS.retirement,
): MarketState {
  const ages: Record<string, number> = { ...state.retirementAges };
  const racedOn: Record<string, readonly number[]> = { ...state.racedOn };
  const due = drivers
    .filter(({ driverId, age }) => ages[driverId] === age && !(driverId in state.retired))
    .sort((a, b) => (a.driverId < b.driverId ? -1 : a.driverId > b.driverId ? 1 : 0));
  for (const { driverId, age, place } of due) {
    const before = racedOn[driverId] ?? [];
    const odds = raceOnOdds(place, before.length, constants.raceOn);
    if (odds > 0 && rng.next() < odds) {
      ages[driverId] = age + 1;
      racedOn[driverId] = [...before, year];
    }
  }
  return { ...state, retirementAges: ages, racedOn };
}

/** A driver the run has retired, as a comeback reads him. */
export interface ComebackCandidate {
  readonly driverId: string;
  /** His age next season, the one he would come back for. */
  readonly age: number;
  /** What the retired year left of his reputation, 1-100. */
  readonly reputation: number;
}

/**
 * The chance, 0-1, a driver of `reputation` who would be `age` looks for a
 * drive `away` seasons after his last: 0 outside the window or once too old.
 */
export function comebackOdds(
  { age, reputation }: Pick<ComebackCandidate, "age" | "reputation">,
  away: number,
  constants: RetirementConstants["comeback"],
): number {
  const { after, until, under, reputationFrom: from, reputationFull: full, odds } = constants;
  if (away < after || away > until || age >= under || reputation <= from) {
    return 0;
  }
  return odds * (full > from ? Math.min(1, (reputation - from) / (full - from)) : 1);
}

/** The retired stars who could come back in a year: those looking for a drive, and the rest. */
export interface ComebackSeekers {
  readonly looking: readonly string[];
  readonly idle: readonly string[];
}

/**
 * `state` with the retired drivers looking for a drive in `year`'s market back
 * among those who can sign, each until an age drawn up to `seasons` seasons
 * out. One draw each in id order at `comebackOdds`, nobody asked who has come
 * back before. `settleComebacks` retires again whom nobody signs.
 */
export function seekComebacks(
  state: MarketState,
  year: number,
  drivers: readonly ComebackCandidate[],
  rng: Rng,
  constants: RetirementConstants = MARKET_CONSTANTS.retirement,
): { readonly market: MarketState; readonly seekers: ComebackSeekers } {
  const retired: Record<string, number> = { ...state.retired };
  const ages: Record<string, number> = { ...state.retirementAges };
  const looking: string[] = [];
  const idle: string[] = [];
  const sorted = [...drivers].sort((a, b) =>
    a.driverId < b.driverId ? -1 : a.driverId > b.driverId ? 1 : 0,
  );
  for (const driver of sorted) {
    const { driverId, age } = driver;
    const last = retired[driverId];
    if (last === undefined || driverId in state.comebacks) {
      continue;
    }
    const odds = comebackOdds(driver, year + 1 - last, constants.comeback);
    if (odds <= 0) {
      continue;
    }
    if (rng.next() >= odds) {
      idle.push(driverId);
      continue;
    }
    looking.push(driverId);
    delete retired[driverId];
    ages[driverId] = age + rng.nextInt(0, Math.max(1, constants.comeback.seasons));
  }
  return { market: { ...state, retired, retirementAges: ages }, seekers: { looking, idle } };
}

/**
 * `state`, `year`'s market once signed, with each driver `looking` for a drive
 * settled: one holding a contract for next season has come back, an
 * `unretired` event before his signing; anyone else is retired as `before` had him.
 */
export function settleComebacks(
  state: MarketState,
  before: MarketState,
  year: number,
  looking: readonly string[],
): MarketState {
  const next = year + 1;
  const retired: Record<string, number> = { ...state.retired };
  const ages: Record<string, number> = { ...state.retirementAges };
  const comebacks: Record<string, number> = { ...state.comebacks };
  const events = [...state.events];
  for (const driverId of looking) {
    const held = state.contracts.find(
      (c) => c.driverId === driverId && c.firstSeason <= next && next <= c.lastSeason,
    );
    if (held === undefined) {
      const last = before.retired[driverId];
      const age = before.retirementAges[driverId];
      if (last !== undefined) {
        retired[driverId] = last;
      }
      if (age !== undefined) {
        ages[driverId] = age;
      }
      continue;
    }
    comebacks[driverId] = next;
    const at = events.findIndex(
      (event) => event.year === year && event.driverId === driverId && event.kind === "signed",
    );
    const signing = events[at];
    if (signing !== undefined) {
      events.splice(at, 0, { ...signing, kind: "unretired" });
    }
  }
  return { ...state, events, retired, retirementAges: ages, comebacks };
}

/** What giving up reads, at the end of `year`'s market. */
export interface GiveUpInputs {
  readonly year: number;
  /** The stamp: the year's race count. */
  readonly afterRace: number;
  /** Everyone who can race next season and holds no contract for it, by id, with his age then. */
  readonly free: Readonly<Record<string, number>>;
}

/**
 * `state` after the season's last signings, with the drivers who gave up
 * retired: each free driver who has raced in the run and is `giveUpFrom` or
 * older next season stops at `giveUpOdds`, drawn in id order for those
 * drivers only. The rest stay free to sign.
 */
export function giveUps(
  state: MarketState,
  inputs: GiveUpInputs,
  rng: Rng,
  constants: RetirementConstants = MARKET_CONSTANTS.retirement,
): MarketState {
  const { year, afterRace } = inputs;
  const events: MarketEvent[] = [...state.events];
  const retired: Record<string, number> = { ...state.retired };
  const eligible = Object.keys(inputs.free)
    .filter(
      (driverId) =>
        (inputs.free[driverId] ?? 0) >= constants.giveUpFrom &&
        driverId in state.lastTeams &&
        !(driverId in retired),
    )
    .sort();
  for (const driverId of eligible) {
    const teamId = state.lastTeams[driverId];
    if (teamId === undefined || rng.next() >= constants.giveUpOdds) {
      continue;
    }
    events.push({
      year,
      afterRace,
      kind: "retired",
      driverId,
      teamId,
      lastSeason: year,
      reason: "gaveUp",
    });
    retired[driverId] = year;
  }
  return { ...state, events, retired };
}
