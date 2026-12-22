import { describe, expect, it } from "vitest";
import type { NationalityConstants } from "./constants.js";
import { gridShare, nationalityLeans, nationalityStrength } from "./nationality.js";

/** Our own values: different for each lean, so which one was used shows. */
const LEANS: NationalityConstants = {
  team: 10,
  engine: 4,
  driver: 6,
  crowding: 0,
  early: { from: 1950, until: 1990, times: 3 },
};
const LATE = 2000;

const drivers = { ita: "IT", brit: "GB", jap: "JP" };
/** Lotus is British with a Japanese engine, Ferrari Italian through and through. */
const teams = { lotus: "GB", ferrari: "IT", brm: "GB" };
const engines = { lotus: "JP", ferrari: "IT", brm: "GB" };
const leans = (over: Partial<NationalityConstants> = {}, year = LATE) =>
  nationalityLeans({ drivers, teams, engines }, ["lotus", "ferrari", "brm"], year, {
    ...LEANS,
    ...over,
  });

describe("gridShare", () => {
  it("is the share of the codes that are the country's, 0 for no grid or no country", () => {
    expect(gridShare("GB", ["GB", "gb", "IT", "FR"])).toBe(0.5);
    expect(gridShare("JP", ["GB", "IT"])).toBe(0);
    expect(gridShare("GB", [])).toBe(0);
    expect(gridShare(undefined, ["GB"])).toBe(0);
  });
});

describe("nationalityStrength", () => {
  it("falls from its early strength to 1 and never changes after", () => {
    expect(nationalityStrength(1940, LEANS)).toBe(3);
    expect(nationalityStrength(1950, LEANS)).toBe(3);
    expect(nationalityStrength(1970, LEANS)).toBeCloseTo(2);
    for (let year = 1951; year <= 1990; year += 1) {
      expect(nationalityStrength(year, LEANS)).toBeLessThan(nationalityStrength(year - 1, LEANS));
    }
    for (const year of [1990, 1991, 2026, 2100]) {
      expect(nationalityStrength(year, LEANS)).toBe(1);
    }
  });
});

describe("nationalityLeans", () => {
  it("gives a team its own lean, its engine's only when that is another nationality", () => {
    const { team } = leans();
    expect(team("lotus", "brit")).toBe(10);
    expect(team("lotus", "jap")).toBe(4);
    expect(team("lotus", "ita")).toBe(0);
    // Team and engine both his: once, not added up.
    expect(team("ferrari", "ita")).toBe(10);
  });

  it("gives a driver a lean to a team of his own, never to its engine", () => {
    const { driver } = leans();
    expect(driver("lotus", "brit")).toBe(6);
    expect(driver("lotus", "jap")).toBe(0);
    expect(driver("ferrari", "ita")).toBe(6);
    expect(driver("ferrari", "brit")).toBe(0);
  });

  it("is worth less the more of the grid's teams and engines share the nationality", () => {
    const { team, driver } = leans({ crowding: 1 });
    // Of six codes, three are British, two Italian and one Japanese.
    expect(team("brm", "brit")).toBeCloseTo(10 * (1 - 3 / 6));
    expect(team("ferrari", "ita")).toBeCloseTo(10 * (1 - 2 / 6));
    expect(team("lotus", "jap")).toBeCloseTo(4 * (1 - 1 / 6));
    expect(driver("ferrari", "ita")).toBeCloseTo(6 * (1 - 2 / 6));
  });

  it("is stronger on both sides in the early years", () => {
    const { team, driver } = leans({}, 1950);
    expect(team("lotus", "brit")).toBe(30);
    expect(team("lotus", "jap")).toBe(12);
    expect(driver("ferrari", "ita")).toBe(18);
  });

  it("leans nowhere without nationalities", () => {
    const { team, driver } = nationalityLeans(
      { drivers: {}, teams: {}, engines: {} },
      ["lotus"],
      LATE,
      LEANS,
    );
    expect(team("lotus", "brit")).toBe(0);
    expect(driver("lotus", "brit")).toBe(0);
  });
});
