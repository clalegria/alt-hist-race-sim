/** What the news page reads off next season's grid: changed seats, the tally, and each driver's next move. */

import type { DriverTalk, MarketEvent, NextSeat, NextTeam } from "@alt-hist/engine";
import { describe, expect, it } from "vitest";
import { YEAR } from "../test-support.js";
import { changedSeats, nextMove, seatTally } from "./next-season.js";

const QUIET: DriverTalk = { retiring: false, losing: false, staying: false, linked: [] };

const undecided = (driverId: string, said: Partial<DriverTalk> = {}): NextSeat => ({
  state: "undecided",
  driverId,
  favourite: false,
  talk: { ...QUIET, ...said },
});
const signed = (driverId: string, how: "contract" | "renewed" | "joins"): NextSeat => ({
  state: "signed",
  driverId,
  how,
  until: YEAR + 2,
  from: null,
  talk: QUIET,
});
const OPEN: NextSeat = { state: "open", was: null };

const team = (teamId: string, ...seats: NextSeat[]): NextTeam => ({
  teamId,
  isNew: false,
  trouble: false,
  carCutTalk: false,
  extraCarTalk: false,
  carCut: false,
  extraCar: false,
  seats,
  names: [],
});

describe("the seats a race's news changed", () => {
  it("are those signed, vacated or added since, whatever order they come in", () => {
    const before = [team("a", undecided("one"), undecided("two"))];
    const after = [team("a", signed("two", "renewed"), undecided("one")), team("b", OPEN)];
    expect(changedSeats(after, before)).toEqual({ a: [true, false], b: [true] });
  });

  it("are none when only the talk about them moved", () => {
    const after = [team("a", undecided("one", { linked: ["b"] }))];
    expect(changedSeats(after, [team("a", undecided("one"))])).toEqual({ a: [false] });
  });

  it("are matched one to one, so a second open seat is new beside a first", () => {
    const after = [team("a", OPEN, OPEN)];
    expect(changedSeats(after, [team("a", OPEN)])).toEqual({ a: [false, true] });
  });
});

describe("the tally of seats", () => {
  it("counts every seat once, by its state", () => {
    const teams = [team("a", signed("one", "contract"), undecided("two")), team("b", OPEN, OPEN)];
    expect(seatTally(teams)).toEqual({ signed: 1, undecided: 1, open: 2 });
  });
});

describe("a driver's next move", () => {
  const event = (kind: MarketEvent["kind"], afterRace = 2): MarketEvent => ({
    kind,
    driverId: "one",
    teamId: "a",
    year: YEAR,
    afterRace,
    lastSeason: YEAR,
  });
  const move = (teams: NextTeam[], ...events: MarketEvent[]) =>
    nextMove("one", "a", { teams }, { events });

  it("is where he has signed", () => {
    expect(move([team("a", signed("one", "renewed"))])?.kind).toBe("stays");
    expect(move([team("a", OPEN), team("b", signed("one", "joins"))])).toEqual({
      kind: "joins",
      teamId: "b",
    });
  });

  it("is nothing to tell while he is under contract, or undecided", () => {
    expect(move([team("a", signed("one", "contract"))])).toBeNull();
    expect(move([team("a", undecided("one"))], event("signed", 0))).toBeNull();
  });

  it("is out once he retires or is let go, until he signs again", () => {
    expect(move([team("a", OPEN)], event("retired"))).toEqual({ kind: "retires" });
    expect(move([team("a", OPEN)], event("sacked"))).toEqual({ kind: "leaves" });
    const signedSince = [team("a", OPEN), team("b", signed("one", "joins"))];
    expect(move(signedSince, event("sacked"))?.kind).toBe("joins");
  });
});
