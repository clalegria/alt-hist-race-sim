import {
  emptyMarket,
  type MarketEvent,
  type MarketState,
  type NextSeat,
  type PreseasonTest,
  type Rumour,
  type SeasonMarket,
} from "@alt-hist/engine";
import type { NextGridView } from "@alt-hist/web/src/lib/market.js";
import { describe, expect, it } from "vitest";
import {
  type Championship,
  championshipReport,
  formatPoints,
  type MarketYear,
  marketYearReport,
  type Names,
  nextGridReport,
  peaksReport,
  preseasonReport,
  reputationsReport,
  runReport,
  runSummary,
  type StandingRow,
  shortNames,
  standingsReport,
  whenInSeason,
} from "./report.js";

/** A season's totals for a driver or a team: our own figures. */
const totals = {
  wins: 0,
  podiums: 0,
  poles: 0,
  starts: 2,
  retirements: 0,
  nonQualifications: 0,
  bestFinish: 1,
  finishCounts: [1, 1],
};

/** A two-round season: a wins the first, b the second and the title. */
const CHAMPIONSHIP: Championship = {
  rounds: [
    {
      name: "First Grand Prix",
      winner: { driverId: "a", teamId: "t1" },
      pole: "b",
      standings: [
        { driverId: "a", points: 9 },
        { driverId: "b", points: 6 },
      ],
    },
    {
      name: "Second Grand Prix",
      winner: { driverId: "b", teamId: "t2" },
      pole: "b",
      standings: [
        { driverId: "b", points: 15 },
        { driverId: "a", points: 13.5 },
      ],
    },
  ],
  drivers: [
    { ...totals, driverId: "b", teamId: "t2", points: 15, wins: 1, podiums: 2, poles: 2 },
    { ...totals, driverId: "a", teamId: "t1", points: 13.5, wins: 1, podiums: 2 },
  ],
  teams: [
    { ...totals, teamId: "t2", cars: 1, points: 15, wins: 1, podiums: 2, poles: 2 },
    { ...totals, teamId: "t1", cars: 1, points: 13.5, wins: 1, podiums: 2 },
  ],
};

const NO_CHAMPIONSHIP: Championship = { rounds: [], drivers: [], teams: [] };

describe("shortNames", () => {
  const full: Record<string, string> = {
    ayrton: "Ayrton Senna",
    michael: "Michael Schumacher",
    ralf: "Ralf Schumacher",
  };
  const short = shortNames(Object.keys(full), (id) => full[id] ?? id);

  it("gives a surname, or the full name where two drivers share it", () => {
    expect(short("ayrton")).toBe("Senna");
    expect(short("michael")).toBe("Michael Schumacher");
    expect(short("ralf")).toBe("Ralf Schumacher");
  });
});

describe("championshipReport", () => {
  const names: Names = {
    driver: (id) => `Driver ${id}`,
    team: (id, year) => `Team ${id} ${year}`,
    born: () => 1960,
  };
  const text = championshipReport(1990, CHAMPIONSHIP, names).join("\n");

  it("names each round's winner, his team and the pole-sitter", () => {
    expect(text).toContain(`race by race (${CHAMPIONSHIP.rounds.length})`);
    expect(text).toMatch(/1\s+First Grand Prix\s+Driver a\s+Team t1 1990\s+Driver b/);
    expect(text).toMatch(/2\s+Second Grand Prix\s+Driver b\s+Team t2 1990\s+Driver b/);
  });

  it("shows the standings after each round, leader first", () => {
    expect(text).toMatch(/1\s+a 9\s+b 6\n2\s+b 15\s+a 13\.5/);
  });

  it("ends with both final standings in order", () => {
    expect(text).toMatch(
      /drivers' standings \(2\)\n#.*\n1\s+Driver b\s+Team t2 1990\s+15\s+1\s+2\s+2\n2\s+Driver a/,
    );
    expect(text).toMatch(/constructors' standings \(2\)\n#.*\n1\s+Team t2 1990\s+15/);
  });

  it("says None for a season with no rounds", () => {
    const empty = championshipReport(1990, NO_CHAMPIONSHIP, names).join("\n");
    expect(empty).toMatch(/race by race \(0\)\nNone/);
  });
});

describe("preseasonReport", () => {
  const names: Names = {
    driver: (id) => `Driver ${id}`,
    team: (id, year) => `Team ${id} ${year}`,
    born: () => 1960,
  };
  const test: PreseasonTest = {
    days: [
      {
        offWeekBest: 0,
        runs: [
          { driverId: "a", teamId: "t1", laps: 80, gap: 0 },
          { driverId: "b", teamId: "t2", laps: 5, gap: 4.25 },
          { driverId: "c", teamId: "t2", laps: 0, gap: null },
        ],
      },
      { offWeekBest: 0.5, runs: [{ driverId: "b", teamId: "t2", laps: 60, gap: 0 }] },
      { offWeekBest: null, runs: [{ driverId: "c", teamId: "t2", laps: 0, gap: null }] },
    ],
    reports: [
      { kind: "fast", teamId: "t1" },
      { kind: "struggling", driverId: "b", teamId: "t2" },
    ],
  };
  const lines = preseasonReport(1990, test, names);
  const text = lines.join("\n");

  it("shows each day's gaps and laps, and who set no time", () => {
    expect(text).toMatch(/1\s+Driver a\s+Team t1 1990\s+Fastest\s+80/);
    expect(text).toMatch(/2\s+Driver b\s+Team t2 1990\s+\+4\.250\s+5/);
    expect(text).toMatch(/-\s+Driver c\s+Team t2 1990\s+No time\s+0/);
  });

  it("heads each day with its best against the week's", () => {
    const heads = lines.filter((line) => line.startsWith("Pre-season testing: day"));
    expect(heads).toHaveLength(test.days.length);
    expect(heads[1]).toContain("+0.500");
    expect(heads[2]).toContain("nobody set a time");
  });

  it("ends with a line a story, naming who it is about", () => {
    const stories = lines.slice(lines.indexOf(`Media reports (${test.reports.length})`) + 1);
    expect(stories).toHaveLength(test.reports.length);
    expect(stories[0]).toContain("Team t1 1990");
    expect(stories[1]).toContain("Driver b");
    expect(preseasonReport(1990, { ...test, reports: [] }, names).at(-1)).toBe("None");
  });
});

describe("formatPoints", () => {
  it("rounds to two places and drops trailing zeros", () => {
    expect(formatPoints(12)).toBe("12");
    expect(formatPoints(10.5)).toBe("10.5");
    expect(formatPoints(1 / 7)).toBe("0.14");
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
    born: () => 1960,
  };
  const year: MarketYear = {
    year: 1990,
    seed: 5,
    seats: [
      { driverId: "a", teamId: "t1" },
      { driverId: "b", teamId: "t2" },
    ],
    market: {
      ...emptyMarket(1990),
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
    comebackSeekers: [],
    careers: [],
    nextGrids: [],
    preseason: null,
    soFar: {
      marks: [2, 4],
      rows: [
        { driverId: "a", teamId: "t1", opened: 40, readings: [42, 47.5] },
        { driverId: "b", teamId: "t2", opened: 60, readings: [58, 44] },
      ],
    },
    championship: CHAMPIONSHIP,
  };
  const text = marketYearReport(year, names).join("\n");

  it("heads the year with its seed", () => {
    expect(text.startsWith("==== 1990 (seed 5) ====")).toBe(true);
  });

  it("opens with the championship, before the market", () => {
    expect(text.indexOf("Championship: race by race")).toBeLessThan(text.indexOf("Contracts ("));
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
    youth: 0,
    teamBar: null,
    driverBar: null,
    passedOver: null,
    poachedFrom: null,
    home: 0,
    homeTeam: 0,
    partnership: 0,
    memory: 0,
    numberOne: 0,
    promotedFrom: null,
    kept: null,
  };

  it("leaves out the season's negotiations, its signings being events", () => {
    const turns = {
      market: year.market,
      order: [{ teamId: "t1", prestige: 42, nudge: 0 }],
      ticks: [
        {
          afterRace: 3,
          teamPremium: -2,
          driverPremium: -1.5,
          unsigned: 2,
          refusals: [{ driverId: "c", teamId: "t2", prestige: 35, bar: 38.5 }],
          approaches: [],
          soundings: [],
          favourites: [],
        },
      ],
      picks: [
        { ...pick, afterRace: 3 },
        { ...pick, driverId: "b" },
      ],
      sackings: [],
      payOffs: [],
      openings: [],
      unfilled: 0,
      newChallenges: [],
      lateRetirements: [],
      partnerships: [],
    };
    const text = marketYearReport({ ...year, turns }, names).join("\n");
    expect(text).not.toContain("During the season");
    expect(text).not.toContain("Turned down");
    // The tick's pick is not the forced fill's.
    expect(text).toMatch(/forced fill \(1\)[\s\S]*Team t1 1991\s+Driver b/);
  });

  it("leaves out the first year's grid, signed before race 1", () => {
    const signed = {
      year: 1990,
      afterRace: 0,
      kind: "signed" as const,
      driverId: "b",
      teamId: "t2",
      lastSeason: 1991,
    };
    const text = marketYearReport(
      { ...year, market: { ...year.market, events: [...year.market.events, signed] } },
      names,
    ).join("\n");
    expect(text).toContain("Events (1)");
    expect(text).not.toMatch(/Signed\s+Driver b/);
  });

  it("lays out the end of season: the order, each pick, and next season's grid", () => {
    const end = {
      market: {
        ...emptyMarket(1990),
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
      payOffs: [],
      openings: [],
      unfilled: 1,
      newChallenges: [],
      lateRetirements: [],
      partnerships: [],
    };
    const text = marketYearReport({ ...year, turns: end }, names).join("\n");
    expect(text).toMatch(/1\s+Team t2 1991\s+40\.0\s+\+3\.0\s+43\.0/);
    expect(text).toMatch(/2\s+Team t1 1991\s+42\.0\s+-2\.5\s+39\.5/);
    expect(text).toMatch(/Team t2 1991\s+Driver d\s+30\.0\s+Driver c/);
    expect(text).toContain("Seats left empty: 1.");
    expect(text).toMatch(
      /1991 grid\n.*\nTeam t2 1991\s+Driver d 31 \(ROOKIE\)\nTeam t1 1991\s+Driver a 31$/m,
    );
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
      market: emptyMarket(1990),
      order: [{ teamId: "t1", prestige: 40, nudge: 0 }],
      picks: [{ ...pick, teamId: "t1", driverId: "a", reputation: 30, bonus: 4, penalty: 6 }],
      ticks: [],
      payOffs: [],
      openings: [],
      sackings: [
        {
          teamId: "t1",
          driverId: "b",
          disappointment: 33,
          replacement: "c",
          fedUp: true,
          pushedOutBy: null,
          odds: 0.4,
        },
      ],
      unfilled: 0,
      newChallenges: [],
      lateRetirements: [],
      partnerships: [],
    };
    const text = marketYearReport({ ...year, turns: end }, names).join("\n");
    expect(text).toMatch(
      /sacked \(1\)[\s\S]*Team t1 1990\s+Driver b\s+33\.0\s+Driver c\s+fed up\s+40%/,
    );
    expect(text).toMatch(/Team t1 1991\s+Driver a\s+30\.0\s+\+4\.0\s+-6\.0/);
  });

  it("names who a star pushed out and by how much, and marks the star's signing", () => {
    const end = {
      market: emptyMarket(1990),
      order: [{ teamId: "t1", prestige: 40, nudge: 0 }],
      picks: [{ ...pick, teamId: "t1", driverId: "c", reputation: 70 }],
      ticks: [],
      payOffs: [],
      openings: [],
      sackings: [
        {
          teamId: "t1",
          driverId: "b",
          disappointment: 0,
          replacement: "c",
          fedUp: false,
          pushedOutBy: 35,
          odds: 0.4,
        },
      ],
      unfilled: 0,
      newChallenges: [],
      lateRetirements: [],
      partnerships: [],
    };
    const text = marketYearReport({ ...year, turns: end }, names).join("\n");
    expect(text).toMatch(/Team t1 1990\s+Driver b\s+0\.0\s+Driver c\s+pushed out, \+35\.0\s+40%/);
    expect(text).toMatch(/Team t1 1991\s+Driver c\s+70\.0\s+pushed out Driver b/);
  });

  it("lists when each team starts signing, earliest first, the last ones at the season's end", () => {
    const end = {
      market: emptyMarket(1990),
      order: [],
      picks: [],
      ticks: [
        {
          afterRace: 3,
          teamPremium: 0,
          driverPremium: 0,
          unsigned: 0,
          refusals: [],
          approaches: [],
          soundings: [],
          favourites: [],
        },
      ],
      payOffs: [],
      openings: [
        { teamId: "t2", afterRace: 4 },
        { teamId: "t1", afterRace: 2 },
      ],
      sackings: [],
      unfilled: 0,
      newChallenges: [],
      lateRetirements: [],
      partnerships: [],
    };
    const text = marketYearReport({ ...year, turns: end }, names).join("\n");
    expect(text).toMatch(
      /When teams start signing \(2\)\n.*\nAfter race 2\s+Team t1 1991\nAt the season's end\s+Team t2 1991/,
    );
  });

  it("lists the season's rolled career events, with the adaptability read and what each costs", () => {
    const careers = [
      { driverId: "a", teamId: "t1", kind: "settling", adaptability: 40, drop: 0.042 },
      { driverId: "b", teamId: "t2", kind: "stepDown", adaptability: 70, drop: 0.1 },
    ] as const;
    const text = marketYearReport({ ...year, careers }, names).join("\n");
    expect(text).toContain("Careers (2)");
    expect(text).toMatch(/Driver a\s+Team t1 1990\s+settling in\s+40\s+-4\.2%/);
    expect(text).toMatch(/Driver b\s+Team t2 1990\s+step down\s+70\s+-10\.0% from now on/);
    expect(marketYearReport(year, names).join("\n")).toMatch(/Careers \(0\)\nNone/);
  });
});

describe("peaksReport", () => {
  const names: Names = { driver: (id) => `Driver ${id}`, team: () => undefined, born: () => 1960 };
  const line = (driverId: string, authored: [number, number], run: [number, number]) => ({
    driverId,
    authored: { season: authored[0], seasons: authored[1] },
    run: { season: run[0], seasons: run[1] },
  });

  it("lists only the drivers whose peak moved, earliest authored first", () => {
    const text = peaksReport(
      [
        line("late", [1990, 3], [1990, 5]),
        line("same", [1980, 3], [1980, 3]),
        line("early", [1985, 4], [1983, 4]),
      ],
      names,
    ).join("\n");
    expect(text).toContain("Peaks moved (2)");
    expect(text).not.toContain("Driver same");
    expect(text).toMatch(
      /Driver early\s+1985 \(4\)\s+1983 \(4\)\n.*Driver late\s+1990 \(3\)\s+1990 \(5\)/,
    );
  });
});

describe("runReport", () => {
  it("puts the opening parts first, in order, then the years in order", () => {
    const names: Names = { driver: () => undefined, team: () => undefined, born: () => undefined };
    const empty = {
      seats: [],
      market: emptyMarket(1990),
      unemployed: [],
      turns: null,
      disappointment: null,
      comebackSeekers: [],
      soFar: { marks: [], rows: [] },
      championship: NO_CHAMPIONSHIP,
      careers: [],
      nextGrids: [],
      preseason: null,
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

describe("the next season's grid", () => {
  const names: Names = {
    driver: (id) => `Driver ${id}`,
    team: (id, year) => `Team ${id} ${year}`,
    born: (id) => (id === "x" ? undefined : 1960),
  };
  const contract = (driverId: string, teamId: string) => ({
    driverId,
    teamId,
    firstSeason: 1991,
    lastSeason: 1992,
    signedAt: 50,
  });
  const entry = (
    year: number,
    seats: MarketYear["seats"],
    contracts = [] as ReturnType<typeof contract>[],
  ): MarketYear => ({
    year,
    seed: 1,
    seats,
    market: { ...emptyMarket(year), contracts, events: [] },
    unemployed: [],
    turns: {
      market: { ...emptyMarket(year), contracts, events: [] },
      order: [{ teamId: "t1", prestige: 40, nudge: 0 }],
      picks: [],
      ticks: [],
      sackings: [],
      payOffs: [],
      openings: [],
      unfilled: 0,
      newChallenges: [],
      lateRetirements: [],
      partnerships: [],
    },
    disappointment: null,
    comebackSeekers: [],
    soFar: { marks: [], rows: [] },
    championship: NO_CHAMPIONSHIP,
    careers: [],
    nextGrids: [],
    preseason: null,
  });
  const gridLine = (text: string, year: number) =>
    text.split("\n")[text.split("\n").indexOf(`${year} grid`) + 2] ?? "";

  it("marks a driver new to the team, a rookie new to F1, and leaves out an unknown age", () => {
    const seats = [
      { driverId: "a", teamId: "t1" },
      { driverId: "b", teamId: "t2" },
    ];
    const contracts = [
      contract("a", "t1"),
      contract("b", "t1"),
      contract("c", "t1"),
      contract("x", "t1"),
    ];
    const text = marketYearReport(entry(1990, seats, contracts), names).join("\n");
    expect(gridLine(text, 1991)).toBe(
      "Team t1 1991  Driver a 31, Driver b 31 (NEW), Driver c 31 (ROOKIE), Driver x (ROOKIE)",
    );
  });

  it("counts a veteran, or a driver who raced earlier in the run, as no rookie", () => {
    const text = runReport(
      [],
      [
        entry(1990, [{ driverId: "c", teamId: "t2" }]),
        entry(
          1991,
          [{ driverId: "a", teamId: "t1" }],
          [
            { ...contract("c", "t1"), firstSeason: 1992 },
            { ...contract("v", "t1"), firstSeason: 1992 },
            { ...contract("r", "t1"), firstSeason: 1992 },
          ].map((c) => ({ ...c, lastSeason: 1993 })),
        ),
      ],
      names,
      new Set(["v"]),
    );
    expect(gridLine(text, 1992)).toBe(
      "Team t1 1992  Driver c 32 (NEW), Driver v 32 (NEW), Driver r 32 (ROOKIE)",
    );
  });
});

describe("runSummary", () => {
  const names: Names = {
    driver: (id) => `Driver ${id}`,
    team: (id, year) => `Team ${id} ${year}`,
    born: () => 1960,
  };
  const row = (driverId: string, teamId: string, wins: number) => ({
    ...totals,
    driverId,
    teamId,
    points: wins * 9,
    wins,
  });
  const season = (year: number, drivers: ReturnType<typeof row>[]): MarketYear => ({
    year,
    seed: 1,
    seats: [],
    market: emptyMarket(year),
    unemployed: [],
    turns: null,
    disappointment: null,
    comebackSeekers: [],
    soFar: { marks: [], rows: [] },
    championship: {
      rounds: [],
      drivers,
      teams: [{ ...totals, teamId: drivers[0]?.teamId ?? "", cars: 1, points: 1 }],
    },
    careers: [],
    nextGrids: [],
    preseason: null,
  });
  const text = runSummary(
    [
      season(1991, [row("b", "t2", 4), row("a", "t1", 5)]),
      season(1990, [row("a", "t1", 3), row("b", "t1", 1), row("c", "t3", 0)]),
      season(1992, [row("a", "t2", 6), row("b", "t2", 2)]),
    ],
    names,
  ).join("\n");

  it("names each year's champions, in year order", () => {
    expect(text).toMatch(/1990\s+Driver a\s+Team t1 1990\s+27\s+3\s+Team t1 1990\n1991\s+Driver b/);
  });

  it("ranks winners by titles, then wins, leaving out drivers who never won", () => {
    expect(text).toContain("Most successful drivers (2)");
    expect(text).toMatch(/1\s+Driver a\s+2\s+14\s+[\s\S]*\n2\s+Driver b\s+1\s+7\s/);
    expect(text).not.toMatch(/Driver c\s+0/);
  });

  it("lists each spell at a team, unbroken years run together", () => {
    expect(text).toMatch(/Driver a .*Team t1 1990 1990-1991, Team t2 1992 1992$/m);
    expect(text).toMatch(/Driver b .*Team t1 1990 1990, Team t2 1991 1991-1992$/m);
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

describe("marketYearReport: rumours and shocks", () => {
  const names: Names = {
    driver: (id) => `Driver ${id}`,
    team: (id, year) => `Team ${id} ${year}`,
    born: () => 1960,
  };
  const event = (
    kind: MarketEvent["kind"],
    driverId: string,
    teamId: string,
    afterRace: number,
  ) => ({
    year: 1990,
    afterRace,
    kind,
    driverId,
    teamId,
    lastSeason: 1991,
  });
  const pick = {
    afterRace: 1,
    teamId: "t1",
    driverId: "b",
    reputation: 40,
    prestige: 40,
    bonus: 0,
    penalty: 0,
    youth: 0,
    teamBar: 30,
    driverBar: 30,
    passedOver: null,
    poachedFrom: null,
    home: 0,
    homeTeam: 0,
    partnership: 0,
    memory: 0,
    numberOne: 0,
    promotedFrom: null,
    kept: null,
  };
  const turns = (over: Partial<SeasonMarket> = {}): SeasonMarket => ({
    market: emptyMarket(1990),
    order: [{ teamId: "t1", prestige: 42, nudge: 0 }],
    ticks: [],
    picks: [],
    sackings: [],
    payOffs: [],
    openings: [],
    unfilled: 0,
    newChallenges: [],
    lateRetirements: [],
    partnerships: [],
    ...over,
  });
  const base: MarketYear = {
    year: 1990,
    seed: 5,
    seats: [
      { driverId: "a", teamId: "t1" },
      { driverId: "b", teamId: "t2" },
    ],
    market: emptyMarket(1990),
    unemployed: [],
    turns: turns(),
    disappointment: null,
    comebackSeekers: [],
    careers: [],
    nextGrids: [],
    preseason: null,
    soFar: { marks: [], rows: [] },
    championship: CHAMPIONSHIP,
  };
  const report = (over: Partial<MarketYear>) =>
    marketYearReport({ ...base, ...over }, names).join("\n");

  it("leaves both sections out of a year with no next season", () => {
    const text = report({ turns: null });
    expect(text).not.toContain("Rumours (");
    expect(text).not.toContain("Bought out of a contract");
  });

  it("says None for each when the year had nothing", () => {
    const text = report({});
    expect(text).toMatch(/Rumours \(0\)\n.*\nNone/);
    expect(text).toMatch(/Bought out of a contract \(0\)\n.*\nNone/);
    expect(text).toMatch(/Wanted a new challenge \(0\)\n.*\nNone/);
    expect(text).toMatch(/Retirement kept quiet until after the last race \(0\)\nNone/);
  });

  it("lists each rumour with who and what was said, and how it ended", () => {
    const rumours: Rumour[] = [
      { kind: "move", year: 1990, afterRace: 0, driverId: "b", teamId: "t1" },
      { kind: "move", year: 1990, afterRace: 0, driverId: "a", teamId: "t1" },
      { kind: "retire", year: 1990, afterRace: 1, driverId: "a" },
      { kind: "fold", year: 1990, afterRace: 1, teamId: "t2" },
      { kind: "enter", year: 1990, afterRace: 1, teamId: "t3" },
    ];
    const market = {
      ...emptyMarket(1990),
      rumours,
      events: [event("signed", "b", "t1", 1), event("retired", "a", "t1", 1)],
    };
    const text = report({ market });
    expect(text).toContain("Rumours (5)");
    expect(text).toMatch(
      /Before race 1\s+Driver b\s+linked with Team t1 1990\s+came true after race 1/,
    );
    expect(text).toMatch(
      /Before race 1\s+Driver a\s+in talks to stay at Team t1 1990\s+fizzled after race 1/,
    );
    expect(text).toMatch(/After race 1\s+Driver a\s+said to be retiring\s+came true after race 1/);
    // Next season's teams are the order's: t1 only, so t2 is gone and t3 never came.
    expect(text).toMatch(/Team t2 1990\s+said to be in trouble\s+came true at the season's end/);
    expect(text).toMatch(
      /Team t3 1991\s+said to be entering in 1991\s+fizzled at the season's end/,
    );
  });

  it("lists poachings, new challenges and quiet retirements, and labels the event", () => {
    const market = {
      ...emptyMarket(1990),
      stints: { a: { teamId: "t1", from: 1986, last: 1990 } },
      events: [event("poached", "b", "t2", 1)],
    };
    const text = report({
      market,
      turns: turns({
        picks: [
          { ...pick, poachedFrom: "t2" },
          { ...pick, driverId: "a", teamId: "t2", afterRace: 2, poachedFrom: null },
        ],
        newChallenges: ["a", "z"],
        lateRetirements: ["y2", "y1"],
      }),
    });
    expect(text).toMatch(/Bought out of a contract \(1\)/);
    expect(text).toMatch(/After race 1\s+Driver b\s+bought out of Team t2 1990 by Team t1 1990/);
    expect(text).toMatch(/Wanted a new challenge \(2\)/);
    expect(text).toMatch(
      /Driver a\s+5 seasons at Team t1 1990\s+signed with Team t2 1990 after race 2/,
    );
    expect(text).toMatch(/Driver z\s+0 seasons at \?\s+unsigned/);
    expect(text).toMatch(
      /Retirement kept quiet until after the last race \(2\)\nDriver y1, Driver y2/,
    );
    expect(text).toMatch(/After race 1\s+Bought out of\s+Driver b\s+Team t2 1990/);
  });

  it("lists each driver paid off, with who came in and how much better he was", () => {
    const text = report({
      market: { ...emptyMarket(1990), events: [event("paidOff", "b", "t1", 1)] },
      turns: turns({
        payOffs: [
          {
            afterRace: 1,
            teamId: "t1",
            driverId: "b",
            replacement: "c",
            promotedFrom: null,
            gap: 32.5,
            odds: 0.25,
          },
          {
            afterRace: 1,
            teamId: "t1",
            driverId: "a",
            replacement: "d",
            promotedFrom: "t2",
            gap: 8,
            odds: 0.8,
          },
        ],
      }),
    });
    expect(text).toMatch(/Paid off for a better driver \(2\)/);
    expect(text).toMatch(
      /After race 1\s+Driver b\s+paid off by Team t1 1990, which signed Driver c\s+\+32\.5\s+25%/,
    );
    expect(text).toMatch(/which promoted Driver d from Team t2 1990\s+\+8\.0\s+80%/);
    expect(text).toMatch(/After race 1\s+Paid off by\s+Driver b\s+Team t1 1990/);
  });

  it("lists each driver his own team kept, and from whom or for whom", () => {
    const text = report({
      turns: turns({
        picks: [
          { ...pick, driverId: "b", kept: { by: "answer", teamId: "t2" } },
          { ...pick, driverId: "c", kept: { by: "claim", teamId: "t2" } },
          { ...pick, driverId: "d" },
        ],
      }),
    });
    expect(text).toMatch(/Kept from a rival \(2\)/);
    expect(text).toMatch(/Driver b\s+renewed by Team \w+ 1990, answering Team t2 1990's offer/);
    expect(text).toMatch(/Driver c\s+renewed by Team \w+ 1990, claimed by Team t2 1990/);
  });

  it("lists call-ups, the junior teams and every signing a lean touched", () => {
    const market = { ...emptyMarket(1990), events: [event("promoted", "b", "t2", 1)] };
    const text = report({
      market,
      turns: turns({
        picks: [
          { ...pick, promotedFrom: "t2", partnership: 6 },
          { ...pick, driverId: "a", afterRace: 2, home: 3, homeTeam: 1.5 },
          { ...pick, driverId: "c", afterRace: 2 },
        ],
        partnerships: [{ seniorId: "t1", juniorId: "t2", kind: "full" }],
      }),
    });
    expect(text).toMatch(/Called up from a junior team \(1\)/);
    expect(text).toMatch(/After race 1\s+Driver b\s+called up from Team t2 1990 by Team t1 1990/);
    expect(text).toMatch(/After race 1\s+Called up from\s+Driver b\s+Team t2 1990/);
    expect(text).toMatch(
      /Junior teams next season \(1\)\nTeam t2 1991 under Team t1 1991 \(full\)/,
    );
    expect(text).toMatch(/Signings leaned on \(2\)/);
    expect(text).toMatch(/After race 1\s+Team t1 1991\s+Driver b\s+\+6\.0/);
    expect(text).toMatch(/After race 2\s+Team t1 1991\s+Driver a\s+\+3\.0\s+\+1\.5/);
    expect(text).not.toMatch(/Team t1 1991\s+Driver c\s+\+/);
  });

  it("lists what a team held against a signing: letting him go before, or a second number one", () => {
    const text = report({
      turns: turns({
        picks: [
          { ...pick, driverId: "a", memory: 14 },
          { ...pick, driverId: "b", numberOne: 20 },
        ],
      }),
    });
    expect(text).toMatch(/Signings leaned on \(2\)/);
    expect(text).toMatch(/Home\s+His\s+Junior\s+Let go\s+No\. 1/);
    expect(text).toMatch(/Driver a\s+-14\.0/);
    expect(text).toMatch(/Driver b\s+-20\.0/);
  });

  it("lists the retired stars who looked for a drive, and who signed one", () => {
    const text = report({
      comebackSeekers: ["a", "b"],
      market: { ...emptyMarket(1990), events: [event("unretired", "b", "t2", 2)] },
    });
    expect(text).toMatch(/Looked to come out of retirement \(2\)/);
    expect(text).toMatch(/Driver a\s+found no drive, stays retired/);
    expect(text).toMatch(/Driver b\s+signed with Team t2 1990 after race 2/);
  });

  it("lists who raced on past his age this year only, his finish and how often", () => {
    const text = report({
      market: { ...emptyMarket(1990), racedOn: { a: [1990], b: [1989, 1990], c: [1989] } },
    });
    expect(text).toMatch(/Raced on past his retirement age \(2\)/);
    expect(text).toMatch(/Driver a\s+finished 2\s+first time/);
    expect(text).toMatch(/Driver b\s+finished 1\s+2 times now/);
  });

  describe("teams folding", () => {
    const fold = (teamId: string, afterRace: number) => ({ year: 1990, afterRace, teamId });
    const talk = (teamId: string, afterRace: number): Rumour => ({
      kind: "fold",
      year: 1990,
      afterRace,
      teamId,
    });
    const last = CHAMPIONSHIP.rounds.length;
    const withFolds = (
      folds: ReturnType<typeof fold>[],
      rumours: Rumour[],
      events: MarketEvent[],
    ) => report({ market: { ...emptyMarket(1990), folds, rumours, events } });

    it("says None when no team folded", () => {
      expect(report({})).toMatch(/Teams folding \(0\)\n.*\nNone/);
    });

    it("leaves the section out of a year with no next season", () => {
      expect(report({ turns: null })).not.toContain("Teams folding");
    });

    it("lists a fold with when it said so, its talk first and the drivers it freed", () => {
      const text = withFolds(
        [fold("t2", 1)],
        [talk("t2", 0)],
        [event("released", "b", "t2", 1), event("released", "z", "t2", 1)],
      );
      expect(text).toMatch(/Teams folding \(1\)/);
      expect(text).toMatch(
        /After race 1\s+Team t2 1990\s+talked of before race 1\s+freed Driver b, Driver z/,
      );
    });

    it("says no talk first, and the season's end for a late fold", () => {
      const text = withFolds([fold("t2", last)], [], [event("released", "b", "t2", last)]);
      expect(text).toMatch(/At the season's end\s+Team t2 1990\s+no talk first\s+freed Driver b/);
    });

    it("says nobody under contract when it freed no one, reading only its own team's talk and releases", () => {
      const text = withFolds(
        [fold("t2", 1)],
        [talk("t1", 0)],
        [event("released", "a", "t1", 1), event("released", "c", "t2", 2)],
      );
      expect(text).toMatch(/After race 1\s+Team t2 1990\s+no talk first\s+nobody under contract/);
      expect(text).not.toContain("freed");
    });

    it("lists folds in the order they were announced", () => {
      const text = withFolds([fold("t2", 2), fold("t1", 1)], [], []);
      expect(text.indexOf("Team t1 1990")).toBeLessThan(text.indexOf("Team t2 1990"));
    });
  });
});

describe("nextGridReport", () => {
  const names: Names = {
    driver: (id) => `Driver ${id}`,
    team: (id, year) => `Team ${id} ${year}`,
    born: () => 1960,
  };
  const quiet = { retiring: false, losing: false, staying: false, linked: [] };
  const team = (teamId: string, seats: readonly NextSeat[]) => ({
    teamId,
    isNew: false,
    trouble: false,
    carCutTalk: false,
    carCut: false,
    extraCarTalk: false,
    extraCar: false,
    seats,
    names: [],
  });
  const figures = (ids: readonly string[]) =>
    Object.fromEntries(ids.map((id) => [id, { opened: 10, now: 50 }]));
  const view = (over: Partial<NextGridView>): NextGridView => ({
    year: 1991,
    racesRun: 4,
    teams: [],
    joining: [],
    leaving: [],
    reputations: figures(["a", "b", "c", "d", "kid"]),
    prestiges: figures(["t1", "t2"]),
    engines: {},
    contractEnds: {},
    rookies: ["kid"],
    available: { raced: [], juniors: [] },
    ...over,
  });
  const report = (over: Partial<NextGridView>) => nextGridReport(view(over), names).join("\n");

  it("says how each seat stands, with the talk about its driver", () => {
    const text = report({
      teams: [
        team("t1", [
          {
            state: "signed",
            driverId: "a",
            how: "contract",
            until: 1992,
            from: null,
            talk: { ...quiet, losing: true, linked: ["t2"] },
          },
          {
            state: "signed",
            driverId: "b",
            how: "joins",
            until: 1993,
            from: "t2",
            talk: quiet,
          },
          {
            state: "signed",
            driverId: "kid",
            how: "joins",
            until: 1991,
            from: null,
            talk: quiet,
          },
        ]),
        team("t2", [
          {
            state: "undecided",
            driverId: "c",
            favourite: true,
            talk: { ...quiet, retiring: true },
          },
          { state: "open", was: { driverId: "b", why: "signed", teamId: "t1" } },
          { state: "open", was: null },
        ]),
      ],
    });
    expect(text.startsWith("The 1991 grid after race 4\n")).toBe(true);
    expect(text).toMatch(
      /contract\s+Driver a 50\.0\s+until 1992; said to be losing the seat; linked with Team t2 1991/,
    );
    expect(text).toMatch(/new\s+Driver b 50\.0\s+until 1993; from Team t2 1991/);
    expect(text).toMatch(/new\s+Driver kid \(R\) 50\.0\s+until 1991; from the junior series/);
    expect(text).toMatch(/undecided\s+Driver c 50\.0\s+favourite to stay; said to be retiring/);
    expect(text).toMatch(/open\s+-\s+Driver b goes to Team t1 1991/);
    expect(text).toMatch(/open\s+-\s+nobody yet/);
  });

  it("lists the names in the running, and what is said of the team", () => {
    const text = report({
      teams: [
        {
          ...team("t1", [{ state: "open", was: null }]),
          isNew: true,
          trouble: true,
          names: [
            { driverId: "a", kind: "rumour" },
            { driverId: "kid", kind: "favourite" },
          ],
        },
      ],
    });
    expect(text).toMatch(/names\s+-\s+Driver a 50\.0 rumour, Driver kid \(R\) 50\.0 favourite/);
    expect(text).toMatch(/team\s+-\s+new team; said to be in trouble/);
  });

  it("closes with who joins, who leaves, new engines and the drivers without a drive", () => {
    const text = report({
      teams: [team("t1", [{ state: "open", was: null }])],
      joining: [{ teamId: "t9", since: 2 }],
      leaving: ["t3"],
      engines: { t1: { next: "ford", was: "judd" }, t2: { next: "ford", was: null } },
      available: {
        raced: [{ driverId: "d", reputation: 50, age: 30, racingFor: "t2" }],
        juniors: [],
      },
    });
    expect(text).toContain("Said to be joining since race 2: Team t9 1991");
    expect(text).toContain("Not racing: Team t3 1990");
    expect(text).toContain("New engines: Team t1 1991 judd to ford");
    expect(text).not.toContain("Team t2 1991 ");
    expect(text).toContain("Without a drive (1): Driver d 50.0 still at Team t2 1990");
    expect(text).toContain("Junior series (0): None");
  });
});

describe("the year's announcements and talk", () => {
  const names: Names = {
    driver: (id) => `Driver ${id}`,
    team: (id, year) => `Team ${id} ${year}`,
    born: () => 1960,
  };
  const market: MarketState = {
    ...emptyMarket(1990),
    events: [
      { year: 1990, afterRace: 2, kind: "signed", driverId: "a", teamId: "new", lastSeason: 1991 },
      { year: 1990, afterRace: 1, kind: "released", driverId: "b", teamId: "t1", lastSeason: 1990 },
    ],
    rumours: [
      { kind: "enter", year: 1990, afterRace: 0, teamId: "new" },
      { kind: "sack", year: 1990, afterRace: 1, driverId: "a", teamId: "t1" },
      { kind: "carCut", year: 1990, afterRace: 1, teamId: "t2" },
      { kind: "extraCar", year: 1990, afterRace: 1, teamId: "t3" },
      { kind: "move", year: 1990, afterRace: 1, driverId: "b", teamId: "t2", longShot: true },
    ],
    entries: [{ year: 1990, afterRace: 1, teamId: "new" }],
    carCuts: [{ year: 1990, afterRace: 1, teamId: "t1", seats: 1 }],
    extraCars: [{ year: 1990, afterRace: 2, teamId: "new", seats: 2 }],
  };
  const text = marketYearReport(
    {
      year: 1990,
      seed: 5,
      seats: [
        { driverId: "a", teamId: "t1" },
        { driverId: "b", teamId: "t1" },
      ],
      market,
      unemployed: [],
      turns: {
        market,
        order: [],
        picks: [],
        ticks: [],
        payOffs: [],
        openings: [],
        sackings: [],
        unfilled: 0,
        newChallenges: [],
        lateRetirements: [],
        partnerships: [],
      },
      disappointment: null,
      comebackSeekers: [],
      soFar: { marks: [], rows: [] },
      championship: CHAMPIONSHIP,
      careers: [],
      nextGrids: [],
      preseason: null,
    },
    names,
  ).join("\n");

  it("lists a new team with the talk before it and its first signing", () => {
    expect(text).toMatch(
      /Teams joining \(1\)\n.*\nAfter race 1\s+Team new 1991\s+talked of before race 1\s+first signed Driver a after race 2/,
    );
  });

  it("lists a team cutting a car with whom it let go", () => {
    expect(text).toMatch(
      /Teams cutting a car \(1\)\n.*\nAfter race 1\s+Team t1 1990\s+no talk first\s+1 next season\s+released Driver b/,
    );
  });

  it("lists a team adding a car with whom it signed from then on", () => {
    expect(text).toMatch(
      /Teams adding a car \(1\)\n.*\nAt the season's end\s+Team new 1990\s+no talk first\s+2 next season\s+then signed Driver a after race 2/,
    );
    expect(text).toMatch(/Team t3 1990\s+said to be adding a car/);
  });

  it("prints talk of a sacking and a car cut, and marks a long shot", () => {
    expect(text).toMatch(/Driver a\s+said to be losing the Team t1 1990 seat/);
    expect(text).toMatch(/Team t2 1990\s+said to be cutting a car/);
    expect(text).toMatch(/Driver b\s+linked with Team t2 1990 \(long shot\)/);
  });
});
