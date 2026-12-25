/** The championships as they stood after a round. */

import { championshipStandings } from "@alt-hist/engine";
import { describe, expect, it } from "vitest";
import { seededWorld, shownAt } from "../test-support.js";
import { championshipsAfter } from "./championship.js";

const { world } = shownAt(seededWorld(), { kind: "summary" });
const { season, points } = world;
const after = (races: number) => championshipsAfter(season, races, points);

describe("the championships after a round", () => {
  it("count that round's races and no later one's", () => {
    const earlier = { races: season.races.slice(0, 2) };
    expect(after(2).drivers.standings).toEqual(championshipStandings(earlier, points));
  });

  it("know everyone's place a round earlier, but for the first round", () => {
    expect(after(1).drivers.previous).toBeUndefined();
    const first = after(1).drivers.standings[0];
    expect(after(2).drivers.previous?.get(first?.driverId ?? "")).toBe(1);
  });

  it("name a champion once, on the round it is settled, and keep him after", () => {
    const rounds = Array.from({ length: season.rounds }, (_, index) => after(index + 1));
    for (const table of ["drivers", "constructors"] as const) {
      const settled = rounds.findIndex((round) => round[table].champion !== null);
      expect(settled).toBeGreaterThan(-1);
      expect(rounds.filter((round) => round[table].isNew)).toEqual([rounds[settled]]);
      expect(rounds.slice(settled).every((round) => round[table].champion !== null)).toBe(true);
    }
  });
});
