/** The market's news and testing's reports in words: every kind says who and where. */

import type { MarketEvent, MediaReport } from "@alt-hist/engine";
import { describe, expect, it } from "vitest";
import { SEED, YEAR } from "../test-support.js";
import { driverName } from "./names.js";
import { mediaLine, newsLines } from "./news-lines.js";
import type { KnownRumour, MarketSoFar } from "./reveal.js";

const entry = SEED.entries[0];
const teamId = entry?.teamId ?? "";
const driverId = entry?.drivers[0] ?? "";
/** A team's name that says which year it was asked for. */
const teamIn = (id: string, year?: number) => `${id}@${year}`;

const NONE: MarketSoFar = {
  racesRun: 2,
  events: [],
  folds: [],
  entries: [],
  carCuts: [],
  extraCars: [],
  rumours: [],
};

const lines = (said: Partial<MarketSoFar>) => newsLines({ ...NONE, ...said }, YEAR, teamIn);
const event = (kind: MarketEvent["kind"], afterRace = 2): MarketEvent => ({
  kind,
  driverId,
  teamId,
  year: YEAR,
  afterRace,
  lastSeason: YEAR + 2,
});

const EVENTS: readonly MarketEvent["kind"][] = [
  "signed",
  "renewed",
  "released",
  "retired",
  "sacked",
  "paidOff",
  "poached",
  "promoted",
  "unretired",
];

describe("the news in words", () => {
  it("says each thing that happened in its own words, naming the driver", () => {
    const said = EVENTS.map((kind) => lines({ events: [event(kind)] }).confirmed);
    for (const [at, each] of said.entries()) {
      expect(each, EVENTS[at]).toHaveLength(1);
      expect(each[0], EVENTS[at]).toContain(driverName(driverId));
    }
    expect(new Set(said.map(([line]) => line)).size).toBe(EVENTS.length);
  });

  it("names the team a driver joins as next season has it, and one he leaves as this one does", () => {
    expect(lines({ events: [event("signed")] }).confirmed[0]).toContain(teamIn(teamId, YEAR + 1));
    expect(lines({ events: [event("sacked")] }).confirmed[0]).toContain(teamIn(teamId, YEAR));
  });

  it("keeps what is only said apart from what has happened", () => {
    const stamp = { year: YEAR, afterRace: 2, ended: null };
    const rumours: KnownRumour[] = [
      { ...stamp, kind: "move", driverId, teamId },
      { ...stamp, kind: "sack", driverId, teamId },
      { ...stamp, kind: "retire", driverId },
      { ...stamp, kind: "comeback", driverId },
      { ...stamp, kind: "fold", teamId },
      { ...stamp, kind: "carCut", teamId },
      { ...stamp, kind: "extraCar", teamId },
      { ...stamp, kind: "enter", teamId },
    ];
    const said = lines({ rumours });
    expect(said.confirmed).toEqual([]);
    expect(new Set(said.rumours).size).toBe(rumours.length);
  });

  it("tells one race's news alone", () => {
    const said = lines({ events: [event("signed", 1), event("sacked"), event("retired", 3)] });
    expect(said.confirmed).toEqual(lines({ events: [event("sacked")] }).confirmed);
  });
});

describe("the media's reports in words", () => {
  it("says each kind in its own words, naming the team", () => {
    const teams = [
      "fast",
      "surprise",
      "disappointing",
      "longRuns",
      "poorLongRuns",
      "tyreWear",
      "difficult",
      "unreliable",
      "smooth",
    ] as const;
    const drivers = ["goodForm", "poorForm", "struggling"] as const;
    const reports: MediaReport[] = [
      ...teams.map((kind) => ({ kind, teamId })),
      ...drivers.map((kind) => ({ kind, driverId, teamId })),
    ];
    const said = reports.map((report) => mediaLine(report, YEAR, teamIn));
    expect(new Set(said).size).toBe(reports.length);
    for (const line of said) {
      expect(line).toContain(teamIn(teamId, YEAR));
    }
  });
});
