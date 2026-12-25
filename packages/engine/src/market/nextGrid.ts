/**
 * Next season's grid as it stands after some of this season's races
 * (`docs/design/era-advanced.md` §12): each seat signed, undecided or open,
 * the names in the running for the unsettled ones, the teams said to be
 * joining and those not racing on. Read off the year's stored market, never
 * stored: an event, a rumour or an announcement stamped later than
 * `racesRun` is not in it, so it can show nothing that has not happened.
 */

import { MARKET_CONSTANTS, type MarketConstants } from "./constants.js";
import { rumourOutcome } from "./rumours.js";
import type { Contract, MarketState, Rumour, Seat } from "./types.js";

/** What the grid is read from. */
export interface NextGridInputs {
  /** The season running. */
  readonly year: number;
  /** How many races it runs, and how many have been run. */
  readonly rounds: number;
  readonly racesRun: number;
  /** The season's grid, and the cars each team entered: one it found no driver for counts. */
  readonly seats: readonly Seat[];
  readonly cars: Readonly<Record<string, number>>;
  /** The contracts as the season opened, before anything cut one (`contractsAtOpening`). */
  readonly contracts: readonly Pick<Contract, "driverId" | "teamId" | "lastSeason">[];
  /** The year's market. */
  readonly market: Pick<
    MarketState,
    "events" | "rumours" | "folds" | "entries" | "carCuts" | "extraCars" | "favourites"
  >;
  /** Next season's teams and their cars. */
  readonly nextTeams: readonly { readonly teamId: string; readonly seats: number }[];
}

/** Live talk about a driver: neither true nor fizzled yet. */
export interface DriverTalk {
  readonly retiring: boolean;
  /** Said to be losing his seat. */
  readonly losing: boolean;
  /** Said to be in talks to stay. */
  readonly staying: boolean;
  /** The other teams he is linked with, in the order the talk surfaced. */
  readonly linked: readonly string[];
}

/** One seat of a team next season, as it stands. */
export type NextSeat =
  | {
      readonly state: "signed";
      readonly driverId: string;
      /** `contract`: one already running; `renewed`: a new one with his team; `joins`: new to the team. */
      readonly how: "contract" | "renewed" | "joins";
      readonly until: number;
      /** The team he leaves to join; null for one staying or without a drive. */
      readonly from: string | null;
      readonly talk: DriverTalk;
    }
  | {
      /** His contract ends this season and nobody has signed him. */
      readonly state: "undecided";
      readonly driverId: string;
      /** Whether he is his own team's first choice for the seat. */
      readonly favourite: boolean;
      readonly talk: DriverTalk;
    }
  | {
      readonly state: "open";
      /** Who leaves it: signed by `teamId`, retired, or let go. Null for a seat nobody had. */
      readonly was: {
        readonly driverId: string;
        readonly why: "signed" | "retired" | "letGo";
        readonly teamId: string | null;
      } | null;
    };

/**
 * A name in the running for a team's unsettled seats: `own`, a driver of its
 * own out of contract with no seat left to show him in, then rumours, then favourites.
 */
export interface SeatName {
  readonly driverId: string;
  readonly kind: "own" | "rumour" | "favourite";
}

/** A team on next season's grid, as it stands. */
export interface NextTeam {
  readonly teamId: string;
  readonly isNew: boolean;
  /** Said to be in trouble, to be cutting a car, and to be adding one. */
  readonly trouble: boolean;
  readonly carCutTalk: boolean;
  readonly extraCarTalk: boolean;
  /** Whether it has said it will run fewer cars, or more. */
  readonly carCut: boolean;
  readonly extraCar: boolean;
  readonly seats: readonly NextSeat[];
  /** One list for all its unsettled seats; empty when every seat is signed. */
  readonly names: readonly SeatName[];
}

/** Next season's grid after `racesRun` races. */
export interface NextGrid {
  readonly year: number;
  readonly racesRun: number;
  readonly teams: readonly NextTeam[];
  /** Teams said to be joining that have not said so, and the race the talk surfaced after. */
  readonly joining: readonly { readonly teamId: string; readonly since: number }[];
  /** This season's teams that have said they will not race. */
  readonly leaving: readonly string[];
}

/**
 * The contracts a season opened with, their real ends on them: `before`, the
 * year before's, still running, and those the year's grid signed before the
 * first race. The year's own list has the ends of the ones it cut.
 */
export function contractsAtOpening(
  year: number,
  before: readonly Contract[],
  events: MarketState["events"],
): Pick<Contract, "driverId" | "teamId" | "lastSeason">[] {
  return [
    ...before.filter((contract) => contract.lastSeason >= year),
    ...events.filter(
      (event) =>
        event.year === year &&
        event.afterRace === 0 &&
        (event.kind === "signed" || event.kind === "renewed"),
    ),
  ].map(({ driverId, teamId, lastSeason }) => ({ driverId, teamId, lastSeason }));
}

/** The grid of the season after `year`, as anyone could know it after `racesRun` races. */
export function nextGridAfter(
  inputs: NextGridInputs,
  constants: MarketConstants = MARKET_CONSTANTS,
): NextGrid {
  const { year, rounds, racesRun, seats, market, nextTeams } = inputs;
  const known = (item: { readonly afterRace: number }) => item.afterRace <= racesRun;
  const events = market.events
    .filter((event) => event.year === year && event.afterRace > 0 && known(event))
    .sort((a, b) => a.afterRace - b.afterRace);
  const racedFor = new Map(seats.map(({ driverId, teamId }) => [driverId, teamId]));

  // Who holds a contract for next season, replayed from the opening one event at a time.
  const held = new Map<
    string,
    { teamId: string; until: number; how: "contract" | "renewed" | "joins" }
  >();
  for (const { driverId, teamId, lastSeason } of inputs.contracts) {
    if (lastSeason > year) {
      held.set(driverId, { teamId, until: lastSeason, how: "contract" });
    }
  }
  const retired = new Set<string>();
  const letGo = new Set<string>();
  for (const { kind, driverId, teamId, lastSeason } of events) {
    if (kind === "signed" || kind === "renewed") {
      const how = kind === "renewed" ? "renewed" : "joins";
      held.set(driverId, { teamId, until: lastSeason, how });
    } else if (kind !== "unretired") {
      held.delete(driverId);
      (kind === "retired" ? retired : letGo).add(driverId);
    }
  }

  // Talk still in the air: surfaced, and neither true nor fizzled yet.
  const nextIds = nextTeams.map(({ teamId }) => teamId);
  const live = market.rumours.filter(
    (rumour) =>
      known(rumour) &&
      rumourOutcome(rumour, market.events, rounds, nextIds, market.folds, market).afterRace >
        racesRun,
  );
  const about = (teamId: string, kind: Rumour["kind"]) =>
    live.some((rumour) => rumour.kind === kind && "teamId" in rumour && rumour.teamId === teamId);
  const talkOf = (driverId: string): DriverTalk => {
    const his = live.filter((rumour) => "driverId" in rumour && rumour.driverId === driverId);
    const linked = his.flatMap((rumour) => (rumour.kind === "move" ? [rumour.teamId] : []));
    const own = racedFor.get(driverId);
    return {
      retiring: his.some((rumour) => rumour.kind === "retire"),
      losing: his.some((rumour) => rumour.kind === "sack"),
      staying: linked.some((teamId) => teamId === own),
      linked: [...new Set(linked.filter((teamId) => teamId !== own))],
    };
  };

  const leaving = market.folds.filter(known).map(({ teamId }) => teamId);
  const announced = new Set(market.entries.filter(known).map(({ teamId }) => teamId));
  const carsNow = new Map(
    [...new Set(seats.map(({ teamId }) => teamId))].map((id) => [id, inputs.cars[id] ?? 0]),
  );
  const carsNext = new Map(nextTeams.map((team) => [team.teamId, team.seats]));
  const carCuts = new Set(market.carCuts.filter(known).map(({ teamId }) => teamId));
  const extraCars = new Set(market.extraCars.filter(known).map(({ teamId }) => teamId));
  const unannounced = new Set(
    [...market.carCuts, ...market.extraCars]
      .filter((change) => !known(change))
      .map(({ teamId }) => teamId),
  );
  /** Its cars next season as far as anyone knows: this season's until it says it is folding, cutting or adding one. */
  const carsOf = (teamId: string) => {
    const now = carsNow.get(teamId) ?? 0;
    return unannounced.has(teamId) ? now : (carsNext.get(teamId) ?? now);
  };

  const teamOf = (teamId: string): NextTeam => {
    const signed: NextSeat[] = [...held]
      .filter(([, contract]) => contract.teamId === teamId)
      .map(([driverId, { until, how }]) => ({
        state: "signed",
        driverId,
        how,
        until,
        from: how === "joins" ? (racedFor.get(driverId) ?? null) : null,
        talk: talkOf(driverId),
      }));
    const mine = seats.filter((seat) => seat.teamId === teamId).map(({ driverId }) => driverId);
    const favourites = market.favourites.find(
      (each) => each.afterRace === racesRun && each.teamId === teamId,
    );
    const staying = new Set(favourites?.staying);
    // Out of contract and still waiting, his team's first choice first; nobody is once the season is over.
    const waiting = mine
      .filter((id) => racesRun < rounds && !held.has(id) && !retired.has(id) && !letGo.has(id))
      .sort((a, b) => Number(staying.has(b)) - Number(staying.has(a)));
    const unsettled = Math.max(0, carsOf(teamId) - signed.length);
    const undecided: NextSeat[] = waiting.slice(0, unsettled).map((driverId) => ({
      state: "undecided",
      driverId,
      favourite: staying.has(driverId),
      talk: talkOf(driverId),
    }));
    const gone = mine.filter((id) => !waiting.includes(id) && held.get(id)?.teamId !== teamId);
    const open: NextSeat[] = Array.from({ length: unsettled - undecided.length }, (_, index) => {
      const driverId = gone[index];
      const to = driverId === undefined ? undefined : held.get(driverId)?.teamId;
      return {
        state: "open",
        was:
          driverId === undefined
            ? null
            : {
                driverId,
                why: to !== undefined ? "signed" : retired.has(driverId) ? "retired" : "letGo",
                teamId: to ?? null,
              },
      };
    });

    const names = new Map<string, SeatName["kind"]>();
    if (unsettled > 0 && racesRun < rounds) {
      const shown = new Set(waiting.slice(0, unsettled));
      const add = (driverId: string, kind: SeatName["kind"]) => {
        if (
          names.size < constants.favourites.names &&
          !names.has(driverId) &&
          !shown.has(driverId)
        ) {
          names.set(driverId, kind);
        }
      };
      for (const driverId of waiting.slice(unsettled)) {
        add(driverId, "own");
      }
      for (const rumour of [...live].reverse()) {
        if (rumour.kind === "move" && rumour.teamId === teamId) {
          add(rumour.driverId, "rumour");
        }
      }
      for (const driverId of favourites?.driverIds ?? []) {
        add(driverId, "favourite");
      }
    }
    return {
      teamId,
      isNew: !carsNow.has(teamId),
      trouble: about(teamId, "fold"),
      carCutTalk: about(teamId, "carCut"),
      extraCarTalk: about(teamId, "extraCar"),
      carCut: carCuts.has(teamId),
      extraCar: extraCars.has(teamId),
      seats: [...signed, ...undecided, ...open],
      names: [...names].map(([driverId, kind]) => ({ driverId, kind })),
    };
  };

  return {
    year: year + 1,
    racesRun,
    teams: [
      ...[...carsNow.keys()].filter((teamId) => !leaving.includes(teamId)),
      ...nextIds.filter((teamId) => !carsNow.has(teamId) && announced.has(teamId)),
    ].map(teamOf),
    joining: live.flatMap((rumour) =>
      rumour.kind === "enter" ? [{ teamId: rumour.teamId, since: rumour.afterRace }] : [],
    ),
    leaving,
  };
}
