import { type CareerTally, EMPTY_TALLY } from "@alt-hist/data";
import { describe, expect, it } from "vitest";
import { balanceReport, compareTallies, formatPoints, type Ranked, ranked } from "./report.js";

const tally = (overrides: Partial<CareerTally>): CareerTally => ({ ...EMPTY_TALLY, ...overrides });
const row = (id: string, overrides: Partial<CareerTally>): Ranked => ({
  id,
  name: id,
  tally: tally(overrides),
});

describe("compareTallies", () => {
  it("ranks titles before wins, wins before podiums, and so on down to points", () => {
    const order = [
      row("a", { titles: 1 }),
      row("b", { wins: 9 }),
      row("c", { podiums: 9 }),
      row("d", { poles: 9 }),
      row("e", { starts: 9 }),
      row("f", { seasons: 9 }),
      row("g", { points: 9 }),
      row("h", {}),
    ];
    const shuffled = [...order].reverse();
    expect(shuffled.sort(compareTallies).map((r) => r.id)).toEqual(order.map((r) => r.id));
  });

  it("breaks a full tie on the id", () => {
    const sorted = [row("z", { wins: 1 }), row("m", { wins: 1 })].sort(compareTallies);
    expect(sorted.map((r) => r.id)).toEqual(["m", "z"]);
  });
});

describe("ranked", () => {
  it("names each id and falls back to the id for an unknown one", () => {
    const rows = ranked(
      new Map([
        ["known", tally({ wins: 2 })],
        ["unknown", tally({ wins: 1 })],
      ]),
      (id) => (id === "known" ? "A Name" : undefined),
    );
    expect(rows.map((r) => r.name)).toEqual(["A Name", "unknown"]);
  });
});

describe("formatPoints", () => {
  it("rounds to two places and drops trailing zeros", () => {
    expect(formatPoints(12)).toBe("12");
    expect(formatPoints(10.5)).toBe("10.5");
    expect(formatPoints(1 / 7)).toBe("0.14");
  });
});

describe("balanceReport", () => {
  it("lists every competitor once, under the right heading, in rank order", () => {
    const drivers = new Map([
      ["d1", tally({ wins: 1 })],
      ["d2", tally({ titles: 1 })],
    ]);
    const teams = new Map([["t1", tally({ starts: 3 })]]);
    const text = balanceReport(
      2001,
      { drivers, teams },
      (id) => `Driver ${id}`,
      (id) => `Team ${id}`,
    );
    expect(text).toContain("2001");
    expect(text).toContain(`Drivers (${drivers.size})`);
    expect(text).toContain(`Teams (${teams.size})`);
    expect(text.indexOf("Driver d2")).toBeLessThan(text.indexOf("Driver d1"));
    expect(text.indexOf("Teams (")).toBeLessThan(text.indexOf("Team t1"));
  });

  it("still writes both headings when the balance is empty", () => {
    const text = balanceReport(
      2001,
      { drivers: new Map(), teams: new Map() },
      () => "",
      () => "",
    );
    expect(text).toContain("Drivers (0)");
    expect(text).toContain("Teams (0)");
  });
});
