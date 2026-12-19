import { describe, expect, it } from "vitest";
import type { Car, TeamResolver } from "./attribute.js";
import type { Pole, Race, RaceRow, RealSeason } from "./model.js";
import { tallyYear } from "./tally.js";

const row = (
  driver: string,
  maker: string,
  position: number | null,
  points = 0,
  car = driver,
  started = true,
): RaceRow => ({
  driver,
  constructor: maker,
  car,
  position,
  classified: position !== null,
  grid: null,
  points,
  started,
});

const race = (
  rows: RaceRow[],
  extra: { sprint?: RaceRow[]; pole?: Pole | null; isIndy?: boolean } = {},
): Race => ({
  year: 1970,
  round: 1,
  name: "r",
  isIndy: extra.isIndy ?? false,
  rows,
  sprint: extra.sprint ?? [],
  pole: extra.pole ?? null,
});

const season = (
  races: Race[],
  champion: string,
  constructorChampion: string | null,
): RealSeason => ({
  year: 1970,
  races,
  standingsPoints: new Map(),
  dropRule: { best: -1, split: 0 },
  driverChampion: champion,
  constructorChampion,
});

// Real refs "rX" are pool drivers "dX"; "ghost" and "indy" are not in the pool.
const driverOf = (ref: string) => (ref.startsWith("r") ? `d${ref.slice(1)}` : undefined);
// A constructor "cN" belongs to team "tN"; "nobody" belongs to no team.
const resolver: TeamResolver = {
  car: ({ constructor: maker }: Car) =>
    maker === "nobody"
      ? { teamId: null, via: "none" }
      : { teamId: `t${maker.slice(1)}`, via: "listed" },
  works: (maker) => (maker === "missing" ? null : `t${maker.slice(1)}`),
};

describe("tallyYear", () => {
  it("counts a driver once per race, even in a shared drive", () => {
    const shared = race([
      row("r1", "c1", 1, 4, "7"),
      row("r1", "c1", 1, 4, "7"),
      row("r2", "c1", 5, 0, "8"),
    ]);
    const t = tallyYear(season([shared], "r2", null), driverOf, resolver, new Map());
    const d1 = t.drivers.get("d1");
    expect(d1).toMatchObject({ starts: 1, wins: 1, podiums: 1, seasons: 1 });
  });

  it("counts a driver who drove two cars once, at their better place", () => {
    const r = race([row("r1", "c1", 8, 0, "7"), row("r1", "c2", 2, 6, "9")]);
    const d1 = tallyYear(season([r], "r1", null), driverOf, resolver, new Map()).drivers.get("d1");
    expect(d1).toMatchObject({ starts: 1, wins: 0, podiums: 1 });
  });

  it("counts a team's starts, wins and podiums per distinct car", () => {
    // One shared winning car (two rows) and a second car on the podium: 2 cars, 1 win.
    const r = race([
      row("r1", "c1", 1, 4, "7"),
      row("r2", "c1", 1, 4, "7"),
      row("r3", "c1", 3, 1, "8"),
      row("r4", "c1", null, 0, "9", false),
    ]);
    const team = tallyYear(season([r], "r1", null), driverOf, resolver, new Map()).teams.get("t1");
    const cars = new Set(r.rows.filter((x) => x.started).map((x) => x.car));
    expect(team?.starts).toBe(cars.size);
    expect(team?.wins).toBe(1);
    expect(team?.podiums).toBe(2);
    // Driver starts count the driver, not the car: r4 never started.
  });

  it("sums race and sprint rows into team points", () => {
    const r = race([row("r1", "c1", 1, 9), row("r2", "c1", 2, 6)], {
      sprint: [row("r1", "c1", 1, 3), row("r2", "c2", 2, 2)],
    });
    const t = tallyYear(season([r], "r1", null), driverOf, resolver, new Map());
    expect(t.teams.get("t1")?.points).toBe(9 + 6 + 3);
    expect(t.teams.get("t2")?.points).toBe(2);
  });

  it("gives team poles to the pole driver's team", () => {
    const r = race([row("r1", "c1", 2), row("r2", "c2", 1)], {
      pole: { driver: "r2", constructor: "c2" },
    });
    const t = tallyYear(season([r], "r1", null), driverOf, resolver, new Map());
    expect(t.teams.get("t2")?.poles).toBe(1);
    expect(t.teams.get("t1")?.poles).toBe(0);
    expect(t.drivers.get("d2")?.poles).toBe(1);
  });

  it("credits the champion a title and adds the caller's points", () => {
    const r = race([row("r1", "c1", 1), row("r2", "c1", 2)]);
    const t = tallyYear(
      season([r], "r2", null),
      driverOf,
      resolver,
      new Map([
        ["r1", 12.5],
        ["r2", 20],
      ]),
    );
    expect(t.drivers.get("d2")?.titles).toBe(1);
    expect(t.drivers.get("d1")?.titles).toBe(0);
    expect(t.drivers.get("d1")?.points).toBe(12.5);
    expect(t.drivers.get("d2")?.points).toBe(20);
  });

  it("gives the constructors' title via works, and throws when none is found", () => {
    const r = race([row("r1", "c1", 1)]);
    const t = tallyYear(season([r], "r1", "c3"), driverOf, resolver, new Map());
    expect(t.teams.get("t3")?.titles).toBe(1);
    expect(() => tallyYear(season([r], "r1", "missing"), driverOf, resolver, new Map())).toThrow(
      /title override/,
    );
  });

  it("lists non-pool drivers with honours in dropped, flagging indy-only", () => {
    const indy = race([row("indy", "c1", 1), row("ghost", "c1", 2)], { isIndy: true });
    const gp = race([row("ghost", "c1", 1), row("quiet", "c1", 9), row("r1", "c1", 5)]);
    const t = tallyYear(season([indy, gp], "r1", null), driverOf, resolver, new Map());
    expect(t.dropped.get("indy")?.indyOnly).toBe(true);
    expect(t.dropped.get("ghost")?.indyOnly).toBe(false);
    expect(t.dropped.get("ghost")?.tally).toMatchObject({ wins: 1, podiums: 2 });
    expect(t.dropped.has("quiet")).toBe(false);
    expect(t.drivers.has("d1")).toBe(true);
  });

  it("reports cars no team claims, and credits the driver anyway", () => {
    const r = race([row("r1", "nobody", 1, 9), row("r2", "c1", 2, 6)]);
    const t = tallyYear(season([r], "r1", null), driverOf, resolver, new Map());
    expect(t.unattributed.map((u) => u.row.driver)).toEqual(["r1"]);
    expect(t.drivers.get("d1")?.wins).toBe(1);
    const teamPoints = [...t.teams.values()].reduce((s, x) => s + x.points, 0);
    expect(teamPoints).toBe(6);
  });

  describe("team-mates", () => {
    const pairs = (races: Race[]) =>
      tallyYear(season(races, "r1", null), driverOf, resolver, new Map()).teammates;

    it("pairs two drivers of one team, summing their points over the races they shared", () => {
      const first = race([row("r2", "c1", 1, 9), row("r1", "c1", 2, 6)]);
      const second = race([row("r1", "c1", 1, 9), row("r2", "c1", null)]);
      expect(pairs([first, second])).toEqual([
        { teamId: "t1", drivers: ["d1", "d2"], races: 2, points: [15, 9] },
      ]);
    });

    it("pairs every two drivers of a three-car team, and nobody across teams", () => {
      const r = race([
        row("r1", "c1", 1),
        row("r2", "c1", 2),
        row("r3", "c1", 3),
        row("r4", "c2", 4),
      ]);
      expect(pairs([r]).map((p) => p.drivers)).toEqual([
        ["d1", "d2"],
        ["d1", "d3"],
        ["d2", "d3"],
      ]);
    });

    it("leaves out co-drivers of one car, non-starters, drivers outside the pool and the Indy 500", () => {
      const shared = race([row("r1", "c1", 1, 4, "7"), row("r2", "c1", 1, 4, "7")]);
      const nonStarter = race([row("r1", "c1", 1), row("r2", "c1", null, 0, "r2", false)]);
      const ghost = race([row("r1", "c1", 1), row("ghost", "c1", 2)]);
      const indy = race([row("r1", "c1", 1), row("r2", "c1", 2)], { isIndy: true });
      expect(pairs([shared, nonStarter, ghost, indy])).toEqual([]);
    });

    it("leaves out a driver whose only car was one the other also drove", () => {
      const takenOver = race([
        row("r1", "c1", 1, 4, "7"),
        row("r2", "c1", null, 0, "8"),
        row("r2", "c1", 1, 4, "7"),
      ]);
      expect(pairs([takenOver])).toEqual([]);
    });

    it("adds each one's sprint points", () => {
      const r = race([row("r1", "c1", 1, 8), row("r2", "c1", 2, 6)], {
        sprint: [row("r2", "c1", 1, 3)],
      });
      expect(pairs([r])).toEqual([
        { teamId: "t1", drivers: ["d1", "d2"], races: 1, points: [8, 9] },
      ]);
    });
  });
});
