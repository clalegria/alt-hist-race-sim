/**
 * What the paddock says, a sentence each: the driver market's news, its
 * rumours, and the media's reports from testing. Pure, so every kind is worded
 * in one place and tested without a screen.
 */

import type { MarketEvent, MediaReport } from "@alt-hist/engine";
import { count } from "./format.js";
import { driverName } from "./names.js";
import type { KnownRumour, MarketSoFar } from "./reveal.js";

/** A team's name in a year of the run (`useTeamNameIn`). */
export type TeamNameIn = (teamId: string, year?: number) => string;

/** What is new after one race: what has happened, and what is only said. */
export interface NewsLines {
  readonly confirmed: readonly string[];
  readonly rumours: readonly string[];
}

/** The news after the last race `market` tells of, and no earlier race's. */
export function newsLines(market: MarketSoFar, year: number, teamIn: TeamNameIn): NewsLines {
  const latest = <T extends { readonly afterRace: number }>(items: readonly T[]) =>
    items.filter((item) => item.afterRace === market.racesRun);
  const next = year + 1;
  const cars = (seats: number) => `${count(seats, "car")} in ${next}`;
  return {
    confirmed: [
      ...latest(market.folds).map(
        ({ teamId }) => `${teamIn(teamId, year)} will not race in ${next}`,
      ),
      ...latest(market.entries).map(({ teamId }) => `${teamIn(teamId, next)} will join in ${next}`),
      ...latest(market.carCuts).map(
        ({ teamId, seats }) => `${teamIn(teamId, year)} will only run ${cars(seats)}`,
      ),
      ...latest(market.extraCars).map(
        ({ teamId, seats }) => `${teamIn(teamId, year)} will run ${cars(seats)}`,
      ),
      ...latest(market.events).map((event) => eventLine(event, year, teamIn)),
    ],
    rumours: latest(market.rumours).map((rumour) => rumourLine(rumour, year, teamIn)),
  };
}

function eventLine(
  { kind, driverId, teamId, lastSeason }: MarketEvent,
  year: number,
  teamIn: TeamNameIn,
): string {
  const driver = driverName(driverId);
  // A signing is for next season, when the team may race under another name.
  const joins = kind === "signed" || kind === "renewed" || kind === "unretired";
  const team = teamIn(teamId, joins ? year + 1 : year);
  switch (kind) {
    case "signed":
      return `${driver} signs for ${team} until ${lastSeason}`;
    case "renewed":
      return `${driver} stays at ${team} until ${lastSeason}`;
    case "released":
      return `${team} release ${driver}`;
    case "retired":
      return `${driver} retires`;
    case "sacked":
      return `${team} sack ${driver}`;
    case "paidOff":
      return `${team} pay off ${driver}`;
    case "poached":
      return `${driver} is bought out of a contract with ${team}`;
    case "promoted":
      return `${driver} is called up from ${team}`;
    case "unretired":
      return `${driver} comes out of retirement`;
  }
}

function rumourLine(rumour: KnownRumour, year: number, teamIn: TeamNameIn): string {
  switch (rumour.kind) {
    case "move":
      return `${driverName(rumour.driverId)} linked with ${teamIn(rumour.teamId, year + 1)}`;
    case "sack":
      return `${driverName(rumour.driverId)} said to be losing the ${teamIn(rumour.teamId, year)} seat`;
    case "retire":
      return `${driverName(rumour.driverId)} said to be retiring`;
    case "comeback":
      return `${driverName(rumour.driverId)} said to be coming back`;
    case "fold":
      return `${teamIn(rumour.teamId, year)} said to be in trouble`;
    case "carCut":
      return `${teamIn(rumour.teamId, year)} said to be cutting a car`;
    case "extraCar":
      return `${teamIn(rumour.teamId, year)} said to be adding a car`;
    case "enter":
      return `${teamIn(rumour.teamId, year + 1)} said to be joining in ${year + 1}`;
  }
}

/** One of the media's reports from testing, right or wrong. */
export function mediaLine(report: MediaReport, year: number, teamIn: TeamNameIn): string {
  const team = teamIn(report.teamId, year);
  switch (report.kind) {
    case "fast":
      return `${team} look particularly fast`;
    case "surprise":
      return `${team} look much quicker than anyone expected`;
    case "disappointing":
      return `${team} look well short of the pace expected of them`;
    case "longRuns":
      return `${team} looked very fast on long runs`;
    case "poorLongRuns":
      return `${team} struggled for pace on long runs`;
    case "tyreWear":
      return `${team} seem to be wearing their tyres out on long runs`;
    case "difficult":
      return `The ${team} car looks difficult to drive`;
    case "unreliable":
      return `${team} had a lot of reliability problems`;
    case "smooth":
      return `${team} had a very smooth week, with very few problems`;
    case "goodForm":
      return `${driverName(report.driverId)} (${team}) seems to be on good form`;
    case "poorForm":
      return `${driverName(report.driverId)} (${team}) seems to be off form`;
    case "struggling":
      return `${driverName(report.driverId)} is struggling to settle in at ${team}`;
  }
}
