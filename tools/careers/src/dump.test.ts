import { describe, expect, it } from "vitest";
import { gridPole, tookStart } from "./dump.js";
import type { RaceRow } from "./model.js";

const row = (driver: string, grid: number | null, maker = "c"): RaceRow => ({
  driver,
  constructor: maker,
  car: "1",
  position: null,
  classified: false,
  grid,
  points: 0,
  started: true,
});

describe("tookStart", () => {
  it("is true whenever a lap was completed", () => {
    expect(tookStart(1, "30", 0, "Did not start")).toBe(true);
  });
  it("is true for a first-lap crash with a grid slot", () => {
    expect(tookStart(0, "1", 5, "Collision")).toBe(true);
    expect(tookStart(0, "1", null, "")).toBe(true);
  });
  it("is false for a withdrawn status, no grid slot, or a non-start detail", () => {
    expect(tookStart(0, "30", 5, "")).toBe(false);
    expect(tookStart(0, "1", 0, "")).toBe(false);
    for (const detail of ["Did not start", "Injured", "Injury"]) {
      expect(tookStart(0, "1", 5, detail)).toBe(false);
    }
  });
});

describe("gridPole", () => {
  it("returns the one driver on grid 1 with their constructor", () => {
    expect(gridPole([row("a", 2), row("b", 1, "bc"), row("c", 3)])).toEqual({
      driver: "b",
      constructor: "bc",
    });
  });
  it("returns null when nobody or two drivers hold grid 1", () => {
    expect(gridPole([row("a", 2), row("b", null)])).toBeNull();
    expect(gridPole([row("a", 1), row("b", 1)])).toBeNull();
    expect(gridPole([])).toBeNull();
  });
});
