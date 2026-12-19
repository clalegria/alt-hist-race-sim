import type { Driver } from "@alt-hist/data";
import { describe, expect, it } from "vitest";
import { matchDrivers, normalName } from "./match.js";
import type { RealDriver } from "./model.js";

const pool = (id: string, name: string, birthYear: number): Driver =>
  ({ id, name, birthYear }) as unknown as Driver;
const real = (ref: string, forename: string, surname: string, born: string): RealDriver => ({
  ref,
  forename,
  surname,
  dateOfBirth: born,
});

describe("normalName", () => {
  it("drops accents, case, punctuation and spaces", () => {
    expect(normalName("José  O'Brien-Smith Jr.")).toBe("joseobriensmithjr");
  });

  it("makes differently written forms equal", () => {
    expect(normalName("Zoë Ångström")).toBe(normalName("zoe angstrom"));
  });
});

describe("matchDrivers", () => {
  it("pass 1: full name and birth year", () => {
    const m = matchDrivers(
      [pool("d1", "Anna Zed", 1950)],
      [real("r1", "Anna", "Zed", "1950-03-01")],
      {},
    );
    expect(m.byRef.get("r1")).toBe("d1");
    expect(m.unmatched).toEqual([]);
  });

  it("does not match the same name born in another year in pass 1", () => {
    const m = matchDrivers(
      [pool("d1", "Anna Zed", 1950)],
      [real("r1", "Anna", "Zed", "1955-03-01")],
      {},
    );
    expect(m.byRef.size).toBe(0);
    expect(m.unmatched.map((d) => d.id)).toEqual(["d1"]);
  });

  it("pass 2: pool name ending in the surname, with birth year", () => {
    const m = matchDrivers(
      [pool("d1", "Anna Maria Zed", 1950)],
      [real("r1", "Ann", "Zed", "1950-01-01")],
      {},
    );
    expect(m.byRef.get("r1")).toBe("d1");
  });

  it("pass 3: the same id with birth year one out, not two", () => {
    const near = matchDrivers(
      [pool("r1", "Totally Different", 1950)],
      [real("r1", "A", "B", "1951-01-01")],
      {},
    );
    expect(near.byRef.get("r1")).toBe("r1");
    const far = matchDrivers(
      [pool("r1", "Totally Different", 1950)],
      [real("r1", "A", "B", "1952-01-01")],
      {},
    );
    expect(far.byRef.size).toBe(0);
  });

  it("claims only a unique candidate: two candidates mean no match", () => {
    const m = matchDrivers(
      [pool("d1", "Anna Zed", 1950)],
      [real("r1", "Anna", "Zed", "1950-01-01"), real("r2", "Anna", "Zed", "1950-06-01")],
      {},
    );
    expect(m.byRef.size).toBe(0);
    expect(m.unmatched.map((d) => d.id)).toEqual(["d1"]);
  });

  it("matches each real driver to at most one pool driver", () => {
    const m = matchDrivers(
      [pool("d1", "Anna Zed", 1950), pool("d2", "Bea Zed", 1950)],
      [real("r1", "Anna", "Zed", "1950-01-01")],
      {},
    );
    // pass 1 gives r1 to d1; pass 2 must not hand it to d2 as well.
    expect(m.byRef.get("r1")).toBe("d1");
    expect([...m.byRef.values()].filter((id) => id === "d2")).toEqual([]);
    expect(m.unmatched.map((d) => d.id)).toEqual(["d2"]);
  });

  it("overrides win over a name match, and take their ref out of the passes", () => {
    const m = matchDrivers(
      [pool("d1", "Anna Zed", 1950)],
      [real("r1", "Anna", "Zed", "1950-01-01"), real("r9", "Q", "Q", "")],
      { d1: "r9" },
    );
    expect(m.byRef.get("r9")).toBe("d1");
    expect(m.byRef.has("r1")).toBe(false);
  });

  it("throws on an override naming a missing driver or ref", () => {
    const drivers = [pool("d1", "Anna Zed", 1950)];
    const refs = [real("r1", "Anna", "Zed", "1950-01-01")];
    expect(() => matchDrivers(drivers, refs, { d1: "nope" })).toThrow(/does not exist/);
    expect(() => matchDrivers(drivers, refs, { nope: "r1" })).toThrow(/does not exist/);
    const twins = [...drivers, pool("d2", "Bea Zed", 1951)];
    expect(() => matchDrivers(twins, refs, { d1: "r1", d2: "r1" })).toThrow(/second pool id/);
  });

  it("every matched pair is one to one", () => {
    const drivers = [
      pool("d1", "Anna Zed", 1950),
      pool("d2", "Bob Yu", 1960),
      pool("d3", "Cy X", 1970),
    ];
    const refs = [real("r1", "Anna", "Zed", "1950-01-01"), real("r2", "Bob", "Yu", "1960-01-01")];
    const m = matchDrivers(drivers, refs, {});
    expect(new Set(m.byRef.values()).size).toBe(m.byRef.size);
    expect(m.byRef.size + m.unmatched.length).toBe(drivers.length);
  });
});
