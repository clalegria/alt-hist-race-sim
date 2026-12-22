/**
 * The cars' measurements, which the side view and the track's pictures are both
 * made from: the rules a change to a model must keep, never what one measures.
 */

import { describe, expect, it } from "vitest";
import { CAR_MODELS, carExtent, sampler } from "./car-models.js";

const MODELS = CAR_MODELS.map((model) => [model.decade, model] as const);

/** Whether numbers only ever rise. */
const rising = (values: readonly number[]) =>
  values.every((value, i) => i === 0 || value > (values[i - 1] ?? value));

describe("the car models", () => {
  it.each(MODELS)("%i has its cross-sections in order, tail to nose", (_, model) => {
    for (const { stations } of [...model.lofts, ...(model.pods ? [model.pods] : [])]) {
      expect(stations.length).toBeGreaterThan(1);
      expect(rising(stations.map(([x]) => x))).toBe(true);
    }
    for (const { stations } of model.lofts) {
      for (const [, halfWidth, bottom, top] of stations) {
        expect(halfWidth).toBeGreaterThan(0);
        expect(top).toBeGreaterThan(bottom);
      }
    }
  });

  it.each(MODELS)("%i has its rear wheels behind its front, inside its length", (_, model) => {
    const { front, rear, rim } = model.wheels;
    const [back, nose] = carExtent(model);
    expect(rear.x).toBeLessThan(front.x);
    expect(back).toBeLessThanOrEqual(rear.x - rear.radius);
    expect(nose).toBeGreaterThanOrEqual(front.x);
    expect(rim).toBeGreaterThan(0);
    expect(rim).toBeLessThan(1);
  });
});

describe("sampler", () => {
  const stations = [
    [0, 1, 0, 2],
    [1, 3, 1, 4],
    [3, 2, 1, 3],
  ] as const;

  it("passes through every station", () => {
    const section = sampler(stations);
    for (const station of stations) {
      section(station[0]).forEach((value, i) => {
        expect(value).toBeCloseTo(station[i] ?? Number.NaN);
      });
    }
  });

  it("never swells past the stations either side of a point", () => {
    const section = sampler(stations);
    for (let x = 0; x <= 3; x += 0.05) {
      const [, halfWidth] = section(x);
      expect(halfWidth).toBeGreaterThanOrEqual(1 - 1e-9);
      expect(halfWidth).toBeLessThanOrEqual(3 + 1e-9);
    }
  });
});
