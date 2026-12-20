import { type CareerTally, EMPTY_TALLY } from "@alt-hist/data";
import { describe, expect, it } from "vitest";
import {
  balanceReport,
  compareTallies,
  formatPoints,
  type MarketYear,
  marketYearReport,
  type Names,
  type Ranked,
  ranked,
  reputationsReport,
  runReport,
  type StandingRow,
  standingsReport,
  whenInSeason,
} from "./report.js";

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

describe("whenInSeason", () => {
  it("says before the first race, or after a numbered one", () => {
    expect(whenInSeason(0)).toBe("Before race 1");
    expect(whenInSeason(7)).toBe("After race 7");
  });
});

describe("marketYearReport", () => {
  const names: Names = {
    driver: (id) => `Driver ${id}`,
    team: (id, year) => `Team ${id} ${year}`,
  };
  const year: MarketYear = {
    year: 1990,
    seed: 5,
    seats: [
      { driverId: "a", teamId: "t1" },
      { driverId: "b", teamId: "t2" },
    ],
    market: {
      contracts: [
        { driverId: "a", teamId: "t1", firstSeason: 1990, lastSeason: 1991, signedAt: 50 },
        { driverId: "b", teamId: "t1", firstSeason: 1989, lastSeason: 1990, signedAt: 50 },
        { driverId: "c", teamId: "t2", firstSeason: 1989, lastSeason: 1990, signedAt: 50 },
      ],
      events: [
        {
          year: 1990,
          afterRace: 0,
          kind: "renewed",
          driverId: "a",
          teamId: "t1",
          lastSeason: 1991,
        },
      ],
    },
    unemployed: ["d"],
    turns: null,
    disappointment: null,
    soFar: {
      marks: [2, 4],
      rows: [
        { driverId: "a", teamId: "t1", opened: 40, readings: [42, 47.5] },
        { driverId: "b", teamId: "t2", opened: 60, readings: [58, 44] },
      ],
    },
  };
  const text = marketYearReport(year, names).join("\n");

  it("heads the year with its seed", () => {
    expect(text.startsWith("1990 (seed 5)")).toBe(true);
  });

  it("says where a contracted driver raced instead, or that they did not race", () => {
    const line = (driverId: string) =>
      text.split("\n").find((l) => l.startsWith(`Driver ${driverId} `)) ?? "";
    expect(line("a")).not.toMatch(/raced for|not on the grid/);
    expect(line("b")).toContain("raced for Team t2 1990");
    expect(line("c")).toContain("not on the grid");
  });

  it("counts each section and names who is without a drive", () => {
    expect(text).toContain(`Contracts (${year.market.contracts.length})`);
    expect(text).toContain(`Without a drive (${year.unemployed.length})`);
    expect(text).toContain("Driver d");
    expect(text).toContain(`Events (${year.market.events.length})`);
    expect(text).toMatch(/Before race 1\s+Renewed\s+Driver a\s+Team t1 1990\s+until 1991/);
  });

  it("says None for an empty section", () => {
    const quiet = marketYearReport(
      { ...year, market: { ...year.market, events: [] }, unemployed: [] },
      names,
    ).join("\n");
    expect(quiet).toMatch(/Without a drive \(0\)\nNone/);
    expect(quiet).toMatch(/Events \(0\)\nNone/);
  });

  /** A pick of the end's forced fill, every bar down. */
  const pick = {
    afterRace: 4,
    teamId: "t1",
    driverId: "a",
    reputation: 40,
    prestige: 40,
    bonus: 0,
    penalty: 0,
    teamBar: null,
    driverBar: null,
    passedOver: null,
  };

  it("lays out each tick of the season: what each side asks, who signed and who turned an offer down", () => {
    const turns = {
      market: year.market,
      order: [{ teamId: "t1", prestige: 42, nudge: 0 }],
      ticks: [
        { afterRace: 1, teamPremium: 7.5, driverPremium: 7.5, unsigned: 3, refusals: [] },
        {
          afterRace: 3,
          teamPremium: -2,
          driverPremium: -1.5,
          unsigned: 2,
          refusals: [{ driverId: "c", teamId: "t2", prestige: 35, bar: 38.5 }],
        },
      ],
      picks: [
        {
          ...pick,
          afterRace: 3,
          reputation: 44,
          prestige: 42,
          teamBar: 41,
          driverBar: 40.5,
          bonus: 2,
        },
        { ...pick, driverId: "b" },
      ],
      sackings: [],
      unfilled: 0,
    };
    const text = marketYearReport({ ...year, turns }, names).join("\n");
    expect(text).toContain("During the season: signed (1)");
    expect(text).toContain("After race 1: teams ask +7.5, drivers +7.5; 3 unsigned");
    expect(text).toContain("After race 3: teams ask -2.0, drivers -1.5; 2 unsigned");
    expect(text).toMatch(/Team t1 1991\s+Driver a\s+44\.0\s+41\.0\s+42\.0\s+40\.5\s+\+2\.0/);
    expect(text).toMatch(/Turned down: Driver c \(asks 38\.5\) Team t2 1991 35\.0/);
    // The tick's pick is not the forced fill's.
    expect(text).toMatch(/forced fill \(1\)[\s\S]*Team t1 1991\s+Driver b/);
  });

  it("lays out the end of season: the order, each pick, and next season's grid", () => {
    const end = {
      market: {
        contracts: [
          ...year.market.contracts,
          { driverId: "d", teamId: "t2", firstSeason: 1991, lastSeason: 1992, signedAt: 50 },
        ],
        events: [],
      },
      order: [
        { teamId: "t2", prestige: 40, nudge: 3 },
        { teamId: "t1", prestige: 42, nudge: -2.5 },
      ],
      picks: [{ ...pick, teamId: "t2", driverId: "d", reputation: 30, passedOver: "c" }],
      ticks: [],
      sackings: [],
      unfilled: 1,
    };
    const text = marketYearReport({ ...year, turns: end }, names).join("\n");
    expect(text).toMatch(/1\s+Team t2 1991\s+40\.0\s+\+3\.0\s+43\.0/);
    expect(text).toMatch(/2\s+Team t1 1991\s+42\.0\s+-2\.5\s+39\.5/);
    expect(text).toMatch(/Team t2 1991\s+Driver d\s+30\.0\s+Driver c/);
    expect(text).toContain("Seats left empty: 1.");
    expect(text).toMatch(/1991 grid\nTeam t2 1991\s+Driver d\nTeam t1 1991\s+Driver a/);
    expect(marketYearReport(year, names).join("\n")).not.toContain("End of season");
  });

  it("reads reputation so far at each mark, best at the end first", () => {
    expect(text).toMatch(/Reputation so far \(2\)/);
    expect(text).toMatch(/Driver\s+Team\s+Opened\s+After 2\s+After 4/);
    expect(text).toMatch(/Driver a\s+Team t1 1990\s+40\.0\s+42\.0\s+47\.5\nDriver b/);
  });

  it("lists only those who disappointed, worst first, with the odds of a sacking", () => {
    const disappointment = {
      a: { teammate: 30, hire: 20, total: 50 },
      b: { teammate: -5, hire: 0, total: -5 },
    };
    const text = marketYearReport({ ...year, disappointment }, names).join("\n");
    expect(text).toContain("End of season: disappointment (1)");
    expect(text).toMatch(/Driver a\s+Team t1 1990\s+\+30\.0\s+\+20\.0\s+50\.0\s+\d+%/);
    expect(text).not.toMatch(/Driver b\s+Team t2 1990\s+-5\.0/);
  });

  it("names each driver sacked and shows a renewal penalty beside the pick", () => {
    const end = {
      market: { contracts: [], events: [] },
      order: [{ teamId: "t1", prestige: 40, nudge: 0 }],
      picks: [{ ...pick, teamId: "t1", driverId: "a", reputation: 30, bonus: 4, penalty: 6 }],
      ticks: [],
      sackings: [{ teamId: "t1", driverId: "b", disappointment: 33, odds: 0.4 }],
      unfilled: 0,
    };
    const text = marketYearReport({ ...year, turns: end }, names).join("\n");
    expect(text).toMatch(/sacked \(1\)[\s\S]*Team t1 1990\s+Driver b\s+33\.0\s+40%/);
    expect(text).toMatch(/Team t1 1991\s+Driver a\s+30\.0\s+\+4\.0\s+-6\.0/);
  });
});

describe("runReport", () => {
  it("puts the opening parts first, in order, then the years in order", () => {
    const names: Names = { driver: () => undefined, team: () => undefined };
    const empty = {
      seats: [],
      market: { contracts: [], events: [] },
      unemployed: [],
      turns: null,
      disappointment: null,
      soFar: { marks: [], rows: [] },
    };
    const text = runReport(
      ["BALANCE", "STANDINGS"],
      [
        { ...empty, year: 1990, seed: 1 },
        { ...empty, year: 1991, seed: 2 },
      ],
      names,
    );
    expect(text.indexOf("BALANCE")).toBe(0);
    expect(text.indexOf("STANDINGS")).toBeLessThan(text.indexOf("1990 (seed 1)"));
    expect(text.indexOf("1990 (seed 1)")).toBeLessThan(text.indexOf("1991 (seed 2)"));
  });
});

describe("standingsReport", () => {
  const standing = (results: number, titles = 0, duels = 0) => ({
    results,
    titles,
    duels,
    titlesWon: 0,
    seasons: 0,
  });
  const driver = (name: string, overrides: Partial<StandingRow> = {}): StandingRow => ({
    name,
    standing: standing(30),
    scaled: 45,
    arrived: 1980,
    skill: 70,
    headStart: 30,
    seat: "Team",
    ...overrides,
  });

  it("ranks by the parts added up, highest first, a tie by name", () => {
    const text = standingsReport(
      1985,
      [
        driver("Low", { standing: standing(20) }),
        driver("High", { standing: standing(30, 10, 5) }),
        driver("Mid B", { standing: standing(40) }),
        driver("Mid A", { standing: standing(35, 5) }),
      ],
      [],
    );
    const order = ["High", "Mid A", "Mid B", "Low"].map((name) => text.indexOf(`  ${name} `));
    expect(order.every((at) => at > 0)).toBe(true);
    expect([...order].sort((a, b) => a - b)).toEqual(order);
  });

  it("shows the 1-100 value beside the raw total", () => {
    const text = standingsReport(1985, [driver("Only", { scaled: 61.2 })], []);
    const row = text.split("\n").find((line) => line.includes("Only")) ?? "";
    expect(row).toMatch(/61\.2\s+30\.0\s+30\.0/);
  });

  it("marks a driver without a drive, and gives teams no team-mate or seat column", () => {
    const text = standingsReport(
      1985,
      [driver("Spare", { seat: "" })],
      [driver("Works", { seat: "" })],
    );
    expect(text).toContain("(no drive)");
    const [drivers, teams] = text.split("Teams (");
    expect(drivers).toContain("Team-mates");
    expect(teams).not.toContain("Team-mates");
    expect(teams).not.toContain("Seat");
  });
});

describe("reputationsReport", () => {
  const entry = (name: string): StandingRow => ({
    name,
    standing: { results: 30, titles: 0, duels: 0, titlesWon: 0, seasons: 0 },
    scaled: 45,
    arrived: 1980,
    skill: 70,
    headStart: 30,
    seat: "Team",
  });

  it("prints every year given, in year order, each with its drivers and teams", () => {
    const years = [1987, 1985, 1986].map((year) => ({
      year,
      drivers: [entry(`Driver ${year}`)],
      teams: [entry(`Team ${year}`)],
    }));
    const text = reputationsReport(years);
    const headings = [...text.matchAll(/^== (\d+) ==$/gm)].map((match) => Number(match[1]));
    expect(headings).toEqual(years.map((y) => y.year).sort((a, b) => a - b));
    const section = text.slice(text.indexOf("== 1986 =="), text.indexOf("== 1987 =="));
    expect(section).toContain("Driver 1986");
    expect(section).toContain("Team 1986");
    expect(section).not.toContain("Driver 1985");
  });
});
