/**
 * The team cars from the side: that every drawing is well formed, that every
 * decade the app covers has one, and that cars side by side stand level.
 *
 * Nothing here asserts what a car looks like: the models are the author's to
 * change. Only the rules a change must keep.
 */

import { describe, expect, it } from "vitest";
import {
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  CAR_DRAWINGS,
  type CarDrawing,
  carDrawingFor,
  GROUND,
} from "./car-drawings.js";
import { decadeOf, SEASON_DECADES, SEASON_YEARS } from "./seasons.js";

function shapesOf(drawing: CarDrawing) {
  return [...drawing.behind, ...drawing.front, ...drawing.over];
}

describe("the drawings", () => {
  it.each(CAR_DRAWINGS.map((drawing) => [drawing.decade, drawing] as const))(
    "%i is a well-formed drawing",
    (_, drawing) => {
      for (const d of [drawing.silhouette, ...shapesOf(drawing).map((shape) => shape.d)]) {
        expect(d, "a path uses only path commands and finite numbers").toMatch(
          /^M[MLHVCQAZmlhvcqaz\d\s,.-]+$/,
        );
      }
      for (const shape of shapesOf(drawing)) {
        expect(
          shape.role !== undefined || shape.shine !== undefined,
          "a shape has a colour, or light to lay over one",
        ).toBe(true);
      }
    },
  );

  it("keeps every helmet and wheel on the canvas", () => {
    for (const { helmet, wheels } of CAR_DRAWINGS) {
      for (const { cx, cy, r } of [helmet, ...wheels]) {
        expect(cx - r).toBeGreaterThanOrEqual(0);
        expect(cx + r).toBeLessThanOrEqual(CANVAS_WIDTH);
        expect(cy - r).toBeGreaterThanOrEqual(0);
        expect(cy + r).toBeLessThanOrEqual(CANVAS_HEIGHT);
      }
    }
  });

  it("puts every car's wheels on the same ground", () => {
    // A car whose tyres stop short of the ground floats above the others when
    // two cards sit side by side from different decades.
    for (const { wheels } of CAR_DRAWINGS) {
      for (const wheel of wheels) {
        expect(wheel.cy + wheel.r).toBeCloseTo(GROUND);
      }
    }
  });

  it("wears the livery's three colours on every car", () => {
    for (const drawing of CAR_DRAWINGS) {
      const roles = new Set(shapesOf(drawing).map((shape) => shape.role));
      for (const role of ["P", "1", "2"] as const) {
        expect(roles, `the ${drawing.decade} car has no "${role}"`).toContain(role);
      }
    }
  });

  it("draws every decade differently", () => {
    const outlines = new Set(CAR_DRAWINGS.map((drawing) => drawing.silhouette));
    expect(outlines.size).toBe(CAR_DRAWINGS.length);
  });
});

describe("choosing a car for a season", () => {
  it("has one car for every decade the app covers", () => {
    expect(CAR_DRAWINGS.map((drawing) => drawing.decade)).toEqual(SEASON_DECADES);
  });

  it("gives every season its own decade's car", () => {
    for (const year of SEASON_YEARS) {
      expect(carDrawingFor(year).decade).toBe(decadeOf(year));
    }
  });

  it("keeps the nearest car for a year outside the range", () => {
    const first = CAR_DRAWINGS[0];
    const last = CAR_DRAWINGS.at(-1);
    expect(carDrawingFor((first?.decade ?? 0) - 1)).toBe(first);
    expect(carDrawingFor((last?.decade ?? 0) + 25)).toBe(last);
  });
});
