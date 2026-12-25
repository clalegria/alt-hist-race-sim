/**
 * Rumours: talk in the paddock about next season, for the reader only
 * (`docs/design/era-advanced.md` §6). Each is read off what the paddock can
 * see, never off what will happen: an offer turned down, a driver sounded out
 * by a team not signing yet, a top team's approach, a driver's age, a team new next season. So one comes true or
 * fizzles for the reasons a real one does, and a retirement nobody saw coming
 * lands as a shock. Talk of a fold is drawn with the folds (`seasonFolds`).
 *
 * Two more kinds are drawn apart, each on its own stream: talk of a sacking
 * (`sackTalk`), off a driver's season so far, and a few outlandish links nobody
 * in the market made (`longShots`). A new team's talk is `entries.ts`.
 *
 * On a stream of its own (`rumourRng`) and never read by the market, so
 * these rumours change no signing. Pure: the season's market and plain figures in,
 * the year's rumours out; whether each came true is derived, never stored.
 */

import { createRng, deriveSeed } from "../rng/index.js";
import type { Rng } from "../rng/types.js";
import {
  MARKET_CONSTANTS,
  type MarketConstants,
  type RetirementEra,
  type RumourConstants,
  type SackTalkConstants,
} from "./constants.js";
import { type ComebackSeekers, type RetirementCandidate, retirementEra } from "./retirement.js";
import type { SeasonMarket } from "./seasonMarket.js";
import type {
  CarCut,
  Contract,
  Entry,
  ExtraCar,
  Favourites,
  Fold,
  MarketEvent,
  Rumour,
  Seat,
} from "./types.js";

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
  /**
   * The race each team new next season was first heard of after, by id, talk
   * or announcement (`seasonEntries`): nobody is linked with it before.
   */
  readonly heardOf?: Readonly<Record<string, number>>;
  /** The season's drivers, with their age this season. */
  readonly drivers: readonly RetirementCandidate[];
  /** The retired stars who could come back, and which are looking for a drive. */
  readonly comebacks?: ComebackSeekers;
}

/** The chance, 0-1, a driver `age` this season is said to be stopping: 0 under his era's youngest age. */
export function retirementTalkOdds(
  age: number,
  era: RetirementEra,
  constants: RumourConstants["retirementOdds"],
): number {
  if (age < era.youngest) {
    return 0;
  }
  const span = era.oldest - era.youngest;
  const share = span > 0 ? Math.min(1, (age - era.youngest) / span) : 1;
  return constants.atYoungest + (constants.atOldest - constants.atYoungest) * share;
}

function byId(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/**
 * The year's rumours, in the order they surface. In turn, each drawn at its
 * chance, a chance of 0 drawing nothing: talks, once a driver and team a
 * season, at the tick a team's offer was turned down, a top team's
 * approach was made or a team not signing yet sounded him out, in the order the ticks logged them, likelier the
 * nearer the offer came to his bar (`talkRange`) or the likelier he looked
 * to be bought out (the approach's odds), and likeliest for one who would have said yes, never for a driver who signs anywhere at that tick (news, not
 * talk), nor with a new team nobody has heard of yet (`heardOf`), and drawing nothing for either; then, at a race drawn up to `earlyShare` of the season, in id
 * order, a driver at or past his era's youngest retirement age said to be
 * stopping, likelier the older (`retirementTalkOdds`), and a retired star said to
 * be coming back, likelier if he is looking for a drive. A comeback already signed by then is news, not talk.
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
      ...tick.soundings.map((sounding) => ({ ...sounding, closeness: 1 })),
    ];
    for (const { driverId, teamId, closeness } of talks) {
      const pair = `${driverId}|${teamId}`;
      if ((inputs.heardOf?.[teamId] ?? 0) > tick.afterRace) {
        continue;
      }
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
    .map(({ driverId, birthYear, age }) => ({
      driverId,
      chance: retirementTalkOdds(
        age,
        retirementEra(birthYear, constants.retirement),
        odds.retirementOdds,
      ),
    }))
    .sort((a, b) => byId(a.driverId, b.driverId));
  for (const { driverId, chance } of veterans) {
    if (chance > 0 && rng.next() < chance) {
      rumours.push({ kind: "retire", year, afterRace: early(), driverId });
    }
  }
  const { looking = [], idle = [] } = inputs.comebacks ?? {};
  const stars = [
    ...looking.map((driverId) => ({ driverId, chance: odds.comebackOdds.looking })),
    ...idle.map((driverId) => ({ driverId, chance: odds.comebackOdds.idle })),
  ].sort((a, b) => byId(a.driverId, b.driverId));
  for (const { driverId, chance } of stars) {
    if (chance <= 0 || rng.next() >= chance) {
      continue;
    }
    const afterRace = early();
    const back = turns.market.events.find(
      (event) => event.year === year && event.driverId === driverId && event.kind === "signed",
    );
    if (back === undefined || back.afterRace > afterRace) {
      rumours.push({ kind: "comeback", year, afterRace, driverId });
    }
  }
  return rumours.sort((a, b) => a.afterRace - b.afterRace);
}

/** The stream keys of the talk drawn apart from `seasonRumours`' (`deriveSeed`). */
const SACK_TALK_STREAM = "sack-talk";
const LONG_SHOT_STREAM = "long-shots";

/** Sacking talk's generator for a year, on a stream of its own. */
export function sackTalkRng(seed: number): Rng {
  return createRng(deriveSeed(seed, SACK_TALK_STREAM));
}

/** Long shots' generator for a year, on a stream of its own. */
export function longShotRng(seed: number): Rng {
  return createRng(deriveSeed(seed, LONG_SHOT_STREAM));
}

/** What the paddock can see of the drivers under contract. */
export interface SackTalkInputs {
  readonly year: number;
  /** Each race before the last, in order, with everyone's disappointment so far, 1-100 points. */
  readonly ticks: readonly {
    readonly afterRace: number;
    readonly disappointment?: Readonly<Record<string, number>>;
  }[];
  /** The season's grid. */
  readonly seats: readonly Seat[];
  /** The contracts the season opened with, and the year's events that cut them. */
  readonly contracts: readonly Contract[];
  readonly events: readonly MarketEvent[];
  /** Owner-drivers, whom nobody can sack. */
  readonly owners: readonly Seat[];
}

/** The chance, 0-1, a driver so disappointing has been talked about by now. */
export function sackTalkOdds(disappointment: number, constants: SackTalkConstants): number {
  const { from, full, odds } = constants;
  if (disappointment <= from) {
    return 0;
  }
  return full > from ? odds * Math.min(1, (disappointment - from) / (full - from)) : odds;
}

/**
 * Talk of sackings: each driver racing for a team that holds him into next
 * season too, never an owner, on one draw a season, in id order. He is talked
 * about at the first race his disappointment so far makes the chance
 * (`sackTalkOdds`) pass his draw, so a season getting no worse makes no new
 * talk. Nobody is once his contract is cut, that race's news included.
 */
export function sackTalk(
  { year, ticks, seats, contracts, events, owners }: SackTalkInputs,
  rng: Rng,
  constants: MarketConstants = MARKET_CONSTANTS,
): Rumour[] {
  const odds = constants.rumours.sackTalk;
  const owned = new Set(owners.map(({ driverId, teamId }) => `${driverId}|${teamId}`));
  const rumours: Rumour[] = [];
  if (odds.odds <= 0) {
    return rumours;
  }
  for (const { driverId, teamId } of [...seats].sort((a, b) => byId(a.driverId, b.driverId))) {
    const held = contracts.some(
      (contract) =>
        contract.driverId === driverId &&
        contract.teamId === teamId &&
        contract.firstSeason <= year &&
        contract.lastSeason > year,
    );
    if (!held || owned.has(`${driverId}|${teamId}`)) {
      continue;
    }
    const draw = rng.next();
    const gone = Math.min(
      Number.POSITIVE_INFINITY,
      ...events
        .filter(
          (event) => event.year === year && event.driverId === driverId && event.afterRace > 0,
        )
        .map((event) => event.afterRace),
    );
    const tick = ticks.find(
      ({ disappointment }) => draw < sackTalkOdds(disappointment?.[driverId] ?? 0, odds),
    );
    if (tick !== undefined && tick.afterRace < gone) {
      rumours.push({ kind: "sack", year, afterRace: tick.afterRace, driverId, teamId });
    }
  }
  return rumours.sort((a, b) => a.afterRace - b.afterRace);
}

/** What a far-fetched story is made from. */
export interface LongShotInputs {
  readonly year: number;
  /** How many races the season runs. */
  readonly afterRace: number;
  /** The season's grid. */
  readonly seats: readonly Seat[];
  readonly owners: readonly Seat[];
  /** Each team's prestige, 1-100, new ones included. */
  readonly prestige: Readonly<Record<string, number>>;
  /** The teams with a seat open after each race (`TickLog.favourites`). */
  readonly open: readonly Pick<Favourites, "afterRace" | "teamId">[];
  readonly events: readonly MarketEvent[];
  readonly heardOf?: Readonly<Record<string, number>>;
  /** The year's other rumours: no pair is linked twice. */
  readonly rumours: readonly Rumour[];
}

/**
 * The season's outlandish links: `perSeason` on average, each at a race drawn
 * up to `until` of the season, between a driver and a team with a seat open
 * then, drawn evenly from the pairs whose team and his stand `gapFrom` to
 * `gapTo` apart, a star at a small team or a nobody at a great one. Never a
 * driver with news of his own by then, an owner, or one already in a long
 * shot. A race with no such pair makes no story.
 */
export function longShots(
  inputs: LongShotInputs,
  rng: Rng,
  constants: MarketConstants = MARKET_CONSTANTS,
): Rumour[] {
  const { year, afterRace: rounds, prestige } = inputs;
  const { perSeason, gapFrom, gapTo, until } = constants.rumours.longShots;
  const lastRace = Math.min(Math.floor(until * rounds), rounds - 1);
  if (perSeason <= 0 || lastRace < 1) {
    return [];
  }
  const owners = new Set(inputs.owners.map(({ driverId }) => driverId));
  const linked = new Set(
    inputs.rumours.flatMap((rumour) =>
      rumour.kind === "move" ? [`${rumour.driverId}|${rumour.teamId}`] : [],
    ),
  );
  const seats = [...inputs.seats].sort((a, b) => byId(a.driverId, b.driverId));
  const count = Math.floor(perSeason) + (rng.next() < perSeason % 1 ? 1 : 0);
  const stories: Rumour[] = [];
  const told = new Set<string>();
  for (let story = 0; story < count; story += 1) {
    const afterRace = rng.nextInt(1, lastRace + 1);
    const busy = new Set(
      inputs.events
        .filter((e) => e.year === year && e.afterRace > 0 && e.afterRace <= afterRace)
        .map((e) => e.driverId),
    );
    const open = inputs.open
      .filter((seat) => seat.afterRace === afterRace)
      .map(({ teamId }) => teamId)
      .filter((teamId) => (inputs.heardOf?.[teamId] ?? 0) <= afterRace)
      .sort(byId);
    const pairs = seats
      .filter(({ driverId }) => !busy.has(driverId) && !owners.has(driverId) && !told.has(driverId))
      .flatMap(({ driverId, teamId: own }) =>
        open
          .filter((teamId) => {
            const gap = Math.abs((prestige[own] ?? 0) - (prestige[teamId] ?? 0));
            return (
              teamId !== own &&
              gap >= gapFrom &&
              gap <= gapTo &&
              !linked.has(`${driverId}|${teamId}`)
            );
          })
          .map((teamId) => ({ driverId, teamId })),
      );
    const pair = pairs.length === 0 ? undefined : pairs[rng.nextInt(0, pairs.length)];
    if (pair !== undefined) {
      told.add(pair.driverId);
      stories.push({ kind: "move", year, afterRace, ...pair, longShot: true });
    }
  }
  return stories.sort((a, b) => a.afterRace - b.afterRace);
}

/** How a rumour ended, and after how many of its year's races. */
export interface RumourOutcome {
  readonly cameTrue: boolean;
  readonly afterRace: number;
}

/** What else a year's teams announced, each settling the talk of it. */
export interface Announced {
  readonly entries?: readonly Entry[];
  readonly carCuts?: readonly CarCut[];
  readonly extraCars?: readonly ExtraCar[];
}

/**
 * How `rumour` ended, read off its year's market `events`, the year's race
 * count `rounds`, next season's teams and the year's `folds`. A move comes true if the driver
 * signs with the team at or after it, whenever that is; else it fizzles at
 * his first signing or retirement from then on, or at the season's end. A
 * retirement comes true when it is announced, a comeback when he signs, else
 * each fizzles at the end; a
 * fold, a new team, a car cut and an extra car come true when the team announces them, else
 * are settled at the end. Talk of a sacking comes true when his team sacks him
 * or pays him off, and fizzles when he leaves it any other way, or at the end.
 */
export function rumourOutcome(
  rumour: Rumour,
  events: readonly MarketEvent[],
  rounds: number,
  nextTeams: readonly string[],
  folds: readonly Fold[] = [],
  { entries = [], carCuts = [], extraCars = [] }: Announced = {},
): RumourOutcome {
  if (!("driverId" in rumour)) {
    const races = nextTeams.includes(rumour.teamId);
    if (rumour.kind !== "fold") {
      const said = { enter: entries, carCut: carCuts, extraCar: extraCars }[rumour.kind].find(
        (word) => word.year === rumour.year && word.teamId === rumour.teamId,
      );
      return {
        cameTrue: said !== undefined || (rumour.kind === "enter" && races),
        afterRace: said?.afterRace ?? rounds,
      };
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
  if (rumour.kind === "sack") {
    const left = later.find((event) => event.teamId === rumour.teamId);
    return {
      cameTrue: left?.kind === "sacked" || left?.kind === "paidOff",
      afterRace: left?.afterRace ?? rounds,
    };
  }
  if (rumour.kind !== "move") {
    const kind = rumour.kind === "retire" ? "retired" : "unretired";
    const happened = later.find((event) => event.kind === kind);
    return happened === undefined
      ? { cameTrue: false, afterRace: rounds }
      : { cameTrue: true, afterRace: happened.afterRace };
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
