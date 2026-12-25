/** The market's news and testing's reports in words: every kind says who and where. */

import type { MarketEvent, MediaReport } from "@alt-hist/engine";
import { describe, expect, it } from "vitest";
import { SEED, YEAR } from "../test-support.js";
import { driverName } from "./names.js";
import { earlierNews, lineText, mediaLine, type NewsLine, newsLines } from "./news-lines.js";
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

const source = (said: Partial<MarketSoFar>, racingFor: Record<string, string> = {}) => ({
  market: { ...NONE, ...said },
  year: YEAR,
  racingFor,
});
const text = (line: NewsLine) => lineText(line, teamIn);
const lines = (said: Partial<MarketSoFar>, racingFor?: Record<string, string>) => {
  const { confirmed, rumours } = newsLines(source(said, racingFor));
  return { confirmed: confirmed.map(text), rumours: rumours.map(text) };
};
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

  it("says which team a driver who signs elsewhere leaves, and none when he leaves none", () => {
    const [from, to] = [teamId, SEED.entries[1]?.teamId ?? ""];
    const signed = { ...event("signed"), teamId: to };
    const leaving = teamIn(from, YEAR);
    expect(lines({ events: [signed] }, { [driverId]: from }).confirmed[0]).toContain(leaving);
    expect(lines({ events: [signed] }).confirmed[0]).not.toContain("leaving");
    expect(lines({ events: [signed] }, { [driverId]: to }).confirmed[0]).not.toContain("leaving");
  });

  it("tells one driver's news together, as it happened, the biggest story first", () => {
    const other = SEED.entries[1]?.drivers[0] ?? "";
    const retires = { ...event("retired"), driverId: other };
    const said = lines({ events: [retires, event("released"), event("signed")] }).confirmed;
    expect(said).toEqual([
      ...lines({ events: [event("released")] }).confirmed,
      ...lines({ events: [event("signed")] }).confirmed,
      ...lines({ events: [retires] }).confirmed,
    ]);
  });

  it("says why a driver is let go when his team folds or cuts a car", () => {
    const change = { teamId, year: YEAR, afterRace: 2 };
    const released = [event("released")];
    const said = [
      lines({ events: released }),
      lines({ events: released, folds: [change] }),
      lines({ events: released, carCuts: [{ ...change, seats: 1 }] }),
    ].map(({ confirmed }) => confirmed.at(-1));
    expect(new Set(said).size).toBe(said.length);
  });

  it("tells talk of a driver's own team as talks to stay", () => {
    const move = { kind: "move", driverId, teamId, year: YEAR, afterRace: 2, ended: null } as const;
    const own = lines({ rumours: [move] }, { [driverId]: teamId }).rumours;
    expect(own).not.toEqual(lines({ rumours: [move] }).rumours);
  });

  it("notes how a rumour ended, and nothing while it is still in the air", () => {
    const note = (ended: KnownRumour["ended"]) =>
      newsLines(
        source({ rumours: [{ kind: "retire", driverId, year: YEAR, afterRace: 2, ended }] }),
      ).rumours[0]?.ended;
    expect(note(null)).toBeNull();
    expect(note({ cameTrue: true, afterRace: 7 })).toContain("round 7");
    expect(note({ cameTrue: false, afterRace: 7 })).not.toBe(
      note({ cameTrue: true, afterRace: 7 }),
    );
  });

  it("keeps earlier races' news apart, the latest first, without the quiet ones", () => {
    const events = [event("signed", 1), event("retired", 3), event("sacked", 5)];
    const earlier = earlierNews(source({ events, racesRun: 5 }));
    expect(earlier.map(({ afterRace }) => afterRace)).toEqual([3, 1]);
    expect(earlierNews(source({ events, racesRun: 1 }))).toEqual([]);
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
