import { describe, expect, it } from "vitest";
import { type Car, namesMatch, type SeasonTeams, teamResolver } from "./attribute.js";

const names: Record<string, string> = {
  works: "Works Racing",
  privateer: "Gentleman Entrant",
  other: "Other Cars",
  wannabe: "Wannabe",
};
const makers: Record<string, string> = {
  works: "Works",
  other: "Other",
  buzz: "Buzz",
  kit: "Kit",
};

function season(entries: SeasonTeams["entries"]): SeasonTeams {
  return {
    year: 1970,
    entries,
    teamName: (id) => names[id] ?? id,
    constructorName: (ref) => makers[ref] ?? ref,
  };
}
const car = (driverId: string | null, maker: string): Car => ({ driverId, constructor: maker });

describe("namesMatch", () => {
  it("ignores case and punctuation", () => {
    expect(namesMatch("Team-Lotus", "team lotus")).toBe(true);
  });
  it("accepts one name inside the other", () => {
    expect(namesMatch("Team Lotus", "Lotus")).toBe(true);
    expect(namesMatch("Lotus", "Team Lotus")).toBe(true);
  });
  it("rejects unrelated and empty names", () => {
    expect(namesMatch("Ferrari", "Lotus")).toBe(false);
    expect(namesMatch("", "Lotus")).toBe(false);
    expect(namesMatch("!!!", "!!!")).toBe(false);
  });
});

describe("teamResolver", () => {
  it("gives a works car to the entry named for its constructor", () => {
    const s = season([
      { teamId: "works", drivers: ["d1"] },
      { teamId: "other", drivers: ["d2"] },
    ]);
    const r = teamResolver(s, [car("d1", "works"), car("d2", "other")], {});
    expect(r.car(car("d1", "works"))).toEqual({ teamId: "works", via: "listed" });
    // A driver the file does not list still reaches the works team by name.
    expect(r.car(car(null, "works"))).toEqual({ teamId: "works", via: "tied" });
  });

  it("gives a privateer its listed driver's car, even when a works team runs that constructor", () => {
    const s = season([
      { teamId: "works", drivers: ["d1"] },
      { teamId: "privateer", drivers: ["d2"] },
    ]);
    const cars = [car("d1", "works"), car("d2", "works")];
    const r = teamResolver(s, cars, {});
    expect(r.car(cars[1] as Car)).toEqual({ teamId: "privateer", via: "privateer" });
    expect(r.car(cars[0] as Car).teamId).toBe("works");
  });

  it("sends a one-off drive in another constructor's car to the team running that car", () => {
    const s = season([
      { teamId: "works", drivers: ["d1"] },
      { teamId: "other", drivers: ["d2"] },
    ]);
    const cars = [car("d1", "works"), car("d1", "works"), car("d1", "other"), car("d2", "other")];
    const r = teamResolver(s, cars, {});
    const odd = r.car(car("d1", "other"));
    expect(odd.teamId).toBe("other");
    expect(odd.teamId).not.toBe("works");
  });

  it("ties a constructor raced by two of an entry's drivers, whatever the names", () => {
    // "works" is not a privateer (d1 raced its namesake), so only the two-driver rule can tie buzz.
    const s = season([
      { teamId: "works", drivers: ["d1", "d2", "d3"] },
      { teamId: "other", drivers: ["d4"] },
    ]);
    const cars = [car("d1", "works"), car("d2", "buzz"), car("d3", "buzz"), car("d4", "other")];
    const r = teamResolver(s, cars, {});
    expect(r.car(car(null, "buzz")).teamId).toBe("works");
    expect(r.car(car("d2", "buzz")).teamId).toBe("works");
    expect(r.works("buzz")).toBe("works");
  });

  it("does not tie a constructor on one listed driver's single drive", () => {
    const s = season([
      { teamId: "works", drivers: ["d1"] },
      { teamId: "other", drivers: ["d2"] },
    ]);
    const cars = [car("d1", "works"), car("d1", "kit"), car("d2", "other")];
    const r = teamResolver(s, cars, {});
    expect(r.car(car("d1", "kit"))).toEqual({ teamId: null, via: "none" });
  });

  it("applies overrides by year:constructor:driver and by year:constructor", () => {
    const s = season([{ teamId: "works", drivers: ["d1"] }]);
    const cars = [car("d1", "works"), car("d2", "buzz")];
    const r = teamResolver(s, cars, { "1970:works:d1": "other", "1970:buzz": "privateer" });
    expect(r.car(car("d1", "works"))).toEqual({ teamId: "other", via: "override" });
    expect(r.car(car("d2", "buzz"))).toEqual({ teamId: "privateer", via: "override" });
    expect(r.car(car("d3", "buzz"))).toEqual({ teamId: "privateer", via: "override" });
    // A different year's key does nothing.
    const r2 = teamResolver(s, cars, { "1969:buzz": "privateer" });
    expect(r2.car(car("d2", "buzz")).via).toBe("none");
  });

  it("the driver-specific override beats the constructor-wide one", () => {
    const s = season([{ teamId: "works", drivers: ["d1"] }]);
    const r = teamResolver(s, [car("d1", "buzz")], {
      "1970:buzz:d1": "other",
      "1970:buzz": "privateer",
    });
    expect(r.car(car("d1", "buzz")).teamId).toBe("other");
  });

  it("gives a car with no team null and via none", () => {
    const s = season([{ teamId: "works", drivers: ["d1"] }]);
    const r = teamResolver(s, [car("d1", "works"), car("d9", "buzz")], {});
    expect(r.car(car("d9", "buzz"))).toEqual({ teamId: null, via: "none" });
    expect(r.car(car(null, "buzz"))).toEqual({ teamId: null, via: "none" });
  });

  it("works() names the works team, and the :title override wins", () => {
    const s = season([
      { teamId: "works", drivers: ["d1"] },
      { teamId: "other", drivers: ["d2"] },
    ]);
    const cars = [car("d1", "works"), car("d2", "other")];
    expect(teamResolver(s, cars, {}).works("works")).toBe("works");
    expect(teamResolver(s, cars, {}).works("buzz")).toBeNull();
    expect(teamResolver(s, cars, { "1970:buzz:title": "other" }).works("buzz")).toBe("other");
    expect(teamResolver(s, cars, { "1970:works:title": "other" }).works("works")).toBe("other");
  });
});
