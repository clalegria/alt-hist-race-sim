/** The camera over Home's track: what it does to a point, and the boxes round the cars. */

import { describe, expect, it } from "vitest";
import { CAR_MODELS } from "./car-models.js";
import { carBox, carFrame, PX_PER_M, project } from "./track-view.js";

describe("the camera", () => {
  it("shows nearer points lower and further back, and higher ones higher", () => {
    const here = project([0, 0, 0]);
    expect(here.x).toBeCloseTo(0);
    expect(here.y).toBeCloseTo(0);
    expect(project([0, 0, 1]).y).toBeGreaterThan(0);
    expect(project([0, 0, 1]).x).toBeLessThan(0);
    expect(project([0, 1, 0]).y).toBeLessThan(0);
    expect(project([1, 0, 0]).x).toBe(PX_PER_M);
  });
});

describe("a car's box", () => {
  it("holds all four wheels of every car, and its picture holds the box", () => {
    for (const { decade, wheels } of CAR_MODELS) {
      const box = carBox(decade);
      const frame = carFrame(decade);
      for (const { x, radius, z, halfWidth } of [wheels.front, wheels.rear]) {
        for (const side of [-1, 1]) {
          for (const y of [0, 2 * radius]) {
            const point = project([x, y, side * (z + halfWidth)]);
            expect(point.x).toBeGreaterThan(box.left);
            expect(point.x).toBeLessThan(box.right);
            expect(point.y).toBeGreaterThanOrEqual(box.top - 1e-9);
            expect(point.y).toBeLessThanOrEqual(box.bottom + 1e-9);
          }
        }
      }
      expect(frame.left).toBeLessThan(box.left);
      expect(frame.right).toBeGreaterThan(box.right);
      expect(frame.top).toBeLessThan(box.top);
      expect(frame.bottom).toBeGreaterThan(box.bottom);
    }
  });

  it("is a decade's, whatever the season in it", () => {
    for (const { decade } of CAR_MODELS) {
      expect(carBox(decade + 6)).toBe(carBox(decade));
    }
  });
});
