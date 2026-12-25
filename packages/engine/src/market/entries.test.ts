import { describe, expect, it } from "vitest";
import { createRng, createRngFromSource } from "../rng/index.js";
import { MARKET_CONSTANTS, type MarketConstants } from "./constants.js";
import { type EntryInputs, entryRng, seasonEntries } from "./entries.js";
import { rumourRng } from "./rumours.js";
import type { MarketEvent } from "./types.js";

const YEAR = 1990;
const ROUNDS = 16;
const EARLY = 0.5;
const SEEDS = Array.from({ length: 60 }, (_, index) => index + 1);

const config = (entryOdds: number): MarketConstants => ({
  ...MARKET_CONSTANTS,
  rumours: { ...MARKET_CONSTANTS.rumours, entryOdds, earlyShare: EARLY },
});

const signed = (teamId: string, afterRace: number, year = YEAR): MarketEvent => ({
  year,
  afterRace,
  kind: "signed",
  driverId: "ace",
  teamId,
  lastSeason: year + 1,
});

const inputs = (over: Partial<EntryInputs> = {}): EntryInputs => ({
  year: YEAR,
  afterRace: ROUNDS,
  teams: [{ teamId: "old" }],
  nextTeams: ["old", "newB", "newA"],
  events: [],
  ...over,
});

describe("seasonEntries", () => {
  it("announces exactly the teams new next season, once each, in id order", () => {
    const { entries } = seasonEntries(inputs(), createRng(1), config(1));
    expect(entries.map(({ teamId, year }) => [teamId, year])).toEqual([
      ["newA", YEAR],
      ["newB", YEAR],
    ]);
    expect(seasonEntries(inputs({ nextTeams: ["old"] }), createRng(1), config(1))).toEqual({
      entries: [],
      rumours: [],
    });
  });

  it("announces each before it first signs anyone, or before the end if it signs nobody", () => {
    for (const first of [2, 5, ROUNDS]) {
      const events = [
        signed("newA", first + 1),
        signed("newA", first),
        signed("newB", 1, YEAR - 1),
      ];
      for (const seed of SEEDS) {
        const { entries } = seasonEntries(inputs({ events }), createRng(seed), config(0));
        const at = (teamId: string) => entries.find((e) => e.teamId === teamId)?.afterRace ?? 0;
        expect(at("newA")).toBeGreaterThanOrEqual(1);
        expect(at("newA")).toBeLessThan(first);
        // Last year's signing is not this year's news.
        expect(at("newB")).toBeGreaterThanOrEqual(1);
        expect(at("newB")).toBeLessThan(ROUNDS);
      }
    }
  });

  it("announces with the signing when an owner takes his seat after the first race, untalked of", () => {
    for (const seed of SEEDS) {
      const { entries, rumours } = seasonEntries(
        inputs({ nextTeams: ["old", "newA"], events: [signed("newA", 1)] }),
        createRng(seed),
        config(1),
      );
      expect(entries).toEqual([{ year: YEAR, afterRace: 1, teamId: "newA" }]);
      expect(rumours).toEqual([]);
    }
  });

  it("talks of a team strictly before it says so, within the early share, in order", () => {
    let talked = 0;
    for (const seed of SEEDS) {
      const { entries, rumours } = seasonEntries(inputs(), createRng(seed), config(1));
      for (const rumour of rumours) {
        talked += 1;
        const teamId = "teamId" in rumour ? rumour.teamId : "";
        const said = entries.find((entry) => entry.teamId === teamId)?.afterRace ?? 0;
        expect(rumour.kind).toBe("enter");
        expect(rumour.afterRace).toBeGreaterThanOrEqual(1);
        expect(rumour.afterRace).toBeLessThan(said);
        expect(rumour.afterRace).toBeLessThanOrEqual(EARLY * ROUNDS);
      }
      const stamps = rumours.map((rumour) => rumour.afterRace);
      expect(stamps).toEqual([...stamps].sort((a, b) => a - b));
    }
    expect(talked).toBeGreaterThan(0);
  });

  it("talks of none at odds of 0, drawing nothing for it", () => {
    let draws = 0;
    const rng = createRngFromSource({
      next: () => {
        draws += 1;
        return 0.5;
      },
      getState: () => [0, 0, 0, 0],
    });
    const { entries, rumours } = seasonEntries(inputs(), rng, config(0));
    expect(rumours).toEqual([]);
    expect(draws).toBe(entries.length);
  });

  it("has a stream of its own, per seed", () => {
    expect(entryRng(3).next()).toBe(entryRng(3).next());
    expect(entryRng(3).next()).not.toBe(rumourRng(3).next());
  });
});
