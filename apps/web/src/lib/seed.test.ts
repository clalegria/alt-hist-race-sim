import { describe, expect, it } from "vitest";
import { MAX_SEED, nextSeed, parseSeed, randomSeed } from "./seed.js";

describe("parseSeed", () => {
  it("reads an integer", () => {
    expect(parseSeed("12", 1)).toBe(12);
  });

  it("falls back on anything that is not one", () => {
    // The input is a text field, so it is empty or half-typed a lot of the time.
    expect(parseSeed("", 4)).toBe(4);
    expect(parseSeed("-", 4)).toBe(4);
    expect(parseSeed("abc", 4)).toBe(4);
  });
});

describe("randomSeed", () => {
  it("returns a positive integer", () => {
    for (let i = 0; i < 200; i += 1) {
      const seed = randomSeed();
      expect(Number.isInteger(seed)).toBe(true);
      expect(seed).toBeGreaterThan(0);
    }
  });

  it("does not keep returning the same one", () => {
    const seen = new Set(Array.from({ length: 50 }, () => randomSeed()));
    expect(seen.size).toBeGreaterThan(1);
  });
});

describe("nextSeed", () => {
  it("gives the same next seed for the same seed", () => {
    expect(nextSeed(42)).toBe(nextSeed(42));
  });

  it("stays a seed the reader could have picked", () => {
    for (let seed = 1; seed <= 500; seed += 1) {
      const next = nextSeed(seed);
      expect(Number.isInteger(next)).toBe(true);
      expect(next).toBeGreaterThan(0);
      expect(next).toBeLessThanOrEqual(MAX_SEED);
    }
  });

  it("sends neighbouring seeds to unrelated years", () => {
    const nexts = Array.from({ length: 100 }, (_, i) => nextSeed(i + 1));
    expect(new Set(nexts).size).toBe(nexts.length);
  });
});
