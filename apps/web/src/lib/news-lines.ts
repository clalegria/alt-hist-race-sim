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

/** A piece of a story: plain words, or a name the page draws its own way. */
export type NewsPart =
  | string
  | { readonly driverId: string }
  | { readonly teamId: string; readonly year: number };

/**
 * What a story is, for the mark beside it: a driver or team joining, one
 * staying, one leaving, a loss, or only talk, `warning` when it is of a loss.
 */
export type NewsMark = "joins" | "stays" | "leaves" | "loss" | "talk" | "warning";

/** One story, and for an old rumour how it ended, once that is known. */
export interface NewsLine {
  readonly mark: NewsMark;
  readonly parts: readonly NewsPart[];
  readonly ended: string | null;
}

/** What is new after one race: what has happened, and what is only said. */
export interface NewsLines {
  readonly confirmed: readonly NewsLine[];
  readonly rumours: readonly NewsLine[];
}

/** The season's news, and what its sentences need besides. */
export interface NewsSource {
  readonly market: MarketSoFar;
  /** The season running. */
  readonly year: number;
  /** The team each driver races for in it. */
  readonly racingFor: Readonly<Record<string, string>>;
}

/** A sentence, its names kept apart from its words: `` say`${driver} retires` ``. */
function say(words: TemplateStringsArray, ...named: readonly (NewsPart | number)[]): NewsPart[] {
  return words
    .flatMap((word, index): NewsPart[] => {
      const next = named[index];
      return next === undefined ? [word] : [word, typeof next === "number" ? `${next}` : next];
    })
    .filter((part) => part !== "");
}

/** A story as plain text. */
export function lineText({ parts }: Pick<NewsLine, "parts">, teamIn: TeamNameIn): string {
  return parts
    .map((part) =>
      typeof part === "string"
        ? part
        : "driverId" in part
          ? driverName(part.driverId)
          : teamIn(part.teamId, part.year),
    )
    .join("");
}

/** The order confirmed news is told in, the biggest first. */
const EVENT_ORDER: readonly MarketEvent["kind"][] = [
  "unretired",
  "signed",
  "poached",
  "promoted",
  "sacked",
  "paidOff",
  "retired",
  "released",
  "renewed",
];

/**
 * One race's events, the biggest first, but each driver's told together as they
 * happened: let go, then signed elsewhere, never the other way round.
 */
function inOrder(events: readonly MarketEvent[]): MarketEvent[] {
  const byDriver = new Map<string, MarketEvent[]>();
  for (const event of events) {
    byDriver.set(event.driverId, [...(byDriver.get(event.driverId) ?? []), event]);
  }
  const rank = (his: readonly MarketEvent[]) =>
    Math.min(...his.map(({ kind }) => EVENT_ORDER.indexOf(kind)));
  return [...byDriver.values()].sort((a, b) => rank(a) - rank(b)).flat();
}

/** The news after `afterRace` of the season's races, and no other race's. */
export function newsLines(source: NewsSource, afterRace = source.market.racesRun): NewsLines {
  const { market, year } = source;
  const from = <T extends { readonly afterRace: number }>(items: readonly T[]) =>
    items.filter((item) => item.afterRace === afterRace);
  const next = year + 1;
  const line = (mark: NewsMark, parts: readonly NewsPart[]): NewsLine => ({
    mark,
    parts,
    ended: null,
  });
  const cars = (seats: number) => `${count(seats, "car")} in ${next}`;
  return {
    confirmed: [
      ...from(market.folds).map(({ teamId }) =>
        line("loss", say`${{ teamId, year }} will not race in ${next}`),
      ),
      ...from(market.entries).map(({ teamId }) =>
        line("joins", say`${{ teamId, year: next }} will join in ${next}`),
      ),
      ...from(market.carCuts).map(({ teamId, seats }) =>
        line("loss", say`${{ teamId, year }} will only run ${cars(seats)}`),
      ),
      ...from(market.extraCars).map(({ teamId, seats }) =>
        line("joins", say`${{ teamId, year }} will run ${cars(seats)}`),
      ),
      ...inOrder(from(market.events)).map((event) => eventLine(event, source)),
    ],
    rumours: from(market.rumours).map((rumour) => rumourLine(rumour, source)),
  };
}

/** The news of one earlier race. */
export interface EarlierNews extends NewsLines {
  readonly afterRace: number;
}

/** The season's news before the latest race's, the most recent race first, those without any left out. */
export function earlierNews(source: NewsSource): EarlierNews[] {
  return Array.from({ length: Math.max(0, source.market.racesRun - 1) }, (_, index) => {
    const afterRace = source.market.racesRun - 1 - index;
    return { afterRace, ...newsLines(source, afterRace) };
  }).filter(({ confirmed, rumours }) => confirmed.length + rumours.length > 0);
}

function eventLine(event: MarketEvent, { market, year, racingFor }: NewsSource): NewsLine {
  const { kind, driverId, teamId, lastSeason, afterRace } = event;
  const driver = { driverId };
  // A signing is for next season, when the team may race under another name.
  const joins = kind === "signed" || kind === "renewed" || kind === "unretired";
  const team = { teamId, year: joins ? year + 1 : year };
  const line = (mark: NewsMark, parts: readonly NewsPart[]): NewsLine => ({
    mark,
    parts,
    ended: null,
  });
  switch (kind) {
    case "signed": {
      const left = racingFor[driverId];
      return line(
        "joins",
        left === undefined || left === teamId
          ? say`${driver} signs for ${team} until ${lastSeason}`
          : say`${driver} signs for ${team} until ${lastSeason}, leaving ${{ teamId: left, year }}`,
      );
    }
    case "renewed":
      return line("stays", say`${driver} stays at ${team} until ${lastSeason}`);
    case "released": {
      const announced = (
        items: readonly { readonly teamId: string; readonly afterRace: number }[],
      ) => items.some((item) => item.teamId === teamId && item.afterRace === afterRace);
      return line(
        "loss",
        announced(market.folds)
          ? say`${driver} is free after ${team} pull out`
          : announced(market.carCuts)
            ? say`${driver} is free after ${team} cut a car`
            : say`${team} release ${driver}`,
      );
    }
    case "retired":
      return line("leaves", say`${driver} retires`);
    case "sacked":
      return line("loss", say`${team} sack ${driver}`);
    case "paidOff":
      return line("loss", say`${team} pay off ${driver}`);
    case "poached":
      return line("leaves", say`${driver} is bought out of a contract with ${team}`);
    case "promoted":
      return line("leaves", say`${driver} is called up from ${team}`);
    case "unretired":
      return line("joins", say`${driver} comes out of retirement`);
  }
}

function rumourLine(rumour: KnownRumour, { year, racingFor }: NewsSource): NewsLine {
  const next = year + 1;
  const line = (mark: NewsMark, parts: readonly NewsPart[]): NewsLine => ({
    mark,
    parts,
    ended: endedNote(rumour),
  });
  switch (rumour.kind) {
    case "move": {
      const driver = { driverId: rumour.driverId };
      const team = { teamId: rumour.teamId, year: next };
      return line(
        "talk",
        racingFor[rumour.driverId] === rumour.teamId
          ? say`${driver} in talks to stay at ${team}`
          : say`${driver} linked with ${team}`,
      );
    }
    case "sack":
      return line(
        "warning",
        say`${{ driverId: rumour.driverId }} said to be losing the ${{ teamId: rumour.teamId, year }} seat`,
      );
    case "retire":
      return line("talk", say`${{ driverId: rumour.driverId }} said to be retiring`);
    case "comeback":
      return line("talk", say`${{ driverId: rumour.driverId }} said to be coming back`);
    case "fold":
      return line("warning", say`${{ teamId: rumour.teamId, year }} said to be in trouble`);
    case "carCut":
      return line("warning", say`${{ teamId: rumour.teamId, year }} said to be cutting a car`);
    case "extraCar":
      return line("talk", say`${{ teamId: rumour.teamId, year }} said to be adding a car`);
    case "enter":
      return line(
        "talk",
        say`${{ teamId: rumour.teamId, year: next }} said to be joining in ${next}`,
      );
  }
}

/** How a rumour ended, as the note beside it says; null while nobody knows. */
function endedNote({ ended }: KnownRumour): string | null {
  if (ended === null) {
    return null;
  }
  return ended.cameTrue ? `came true after round ${ended.afterRace}` : "came to nothing";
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
