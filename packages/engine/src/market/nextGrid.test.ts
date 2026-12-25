import { describe, expect, it } from "vitest";
import { MARKET_CONSTANTS, type MarketConstants } from "./constants.js";
import { emptyMarket } from "./market.js";
import { contractsAtOpening, type NextGridInputs, nextGridAfter } from "./nextGrid.js";
import type { MarketEvent, MarketState } from "./types.js";

const YEAR = 1990;
const ROUNDS = 10;
const NAMES = 3;
const CONSTANTS: MarketConstants = {
  ...MARKET_CONSTANTS,
  favourites: { ...MARKET_CONSTANTS.favourites, names: NAMES },
};

const event = (
  kind: MarketEvent["kind"],
  driverId: string,
  teamId: string,
  afterRace: number,
  lastSeason = kind === "signed" || kind === "renewed" ? YEAR + 2 : YEAR,
): MarketEvent => ({ year: YEAR, afterRace, kind, driverId, teamId, lastSeason });

const deal = (driverId: string, teamId: string, lastSeason: number) => ({
  driverId,
  teamId,
  lastSeason,
});

/** Two teams of two: a1 is held into next season, everyone else is out of contract. */
function inputs(
  racesRun: number,
  market: Partial<MarketState> = {},
  over: Partial<NextGridInputs> = {},
): NextGridInputs {
  return {
    year: YEAR,
    rounds: ROUNDS,
    racesRun,
    seats: [
      { driverId: "a1", teamId: "a" },
      { driverId: "a2", teamId: "a" },
      { driverId: "b1", teamId: "b" },
      { driverId: "b2", teamId: "b" },
    ],
    cars: { a: 2, b: 2 },
    contracts: [
      deal("a1", "a", YEAR + 1),
      deal("a2", "a", YEAR),
      deal("b1", "b", YEAR),
      deal("b2", "b", YEAR),
    ],
    market: { ...emptyMarket(YEAR), ...market },
    nextTeams: [
      { teamId: "a", seats: 2 },
      { teamId: "b", seats: 2 },
    ],
    ...over,
  };
}

const gridOf = (...args: Parameters<typeof inputs>) => nextGridAfter(inputs(...args), CONSTANTS);
const teamIn = (grid: ReturnType<typeof gridOf>, teamId: string) => {
  const team = grid.teams.find((each) => each.teamId === teamId);
  if (team === undefined) {
    throw new Error(`No ${teamId} on the grid`);
  }
  return team;
};

describe("contractsAtOpening", () => {
  it("is the contracts still running and those signed before the first race, their real ends on them", () => {
    const full = (driverId: string, lastSeason: number) => ({
      ...deal(driverId, "a", lastSeason),
      firstSeason: YEAR - 2,
      signedAt: 50,
    });
    const opening = contractsAtOpening(
      YEAR,
      [full("over", YEAR - 1), full("last", YEAR), full("held", YEAR + 1)],
      [
        event("signed", "grid", "b", 0, YEAR + 1),
        event("signed", "later", "b", 3),
        { ...event("signed", "old", "b", 0), year: YEAR - 1 },
      ],
    );
    expect(opening).toEqual([
      deal("last", "a", YEAR),
      deal("held", "a", YEAR + 1),
      deal("grid", "b", YEAR + 1),
    ]);
  });
});

describe("nextGridAfter: seats", () => {
  it("opens with contracts signed and everyone else undecided", () => {
    const team = teamIn(gridOf(1), "a");
    expect(team.seats).toMatchObject([
      { state: "signed", driverId: "a1", how: "contract", until: YEAR + 1, from: null },
      { state: "undecided", driverId: "a2", favourite: false },
    ]);
  });

  it("tells a renewal from a new signing, with the team he leaves and the seat he leaves open", () => {
    const events = [event("renewed", "b1", "b", 2), event("signed", "b2", "a", 3)];
    const grid = gridOf(3, { events });
    expect(teamIn(grid, "b").seats).toMatchObject([
      { state: "signed", driverId: "b1", how: "renewed" },
      { state: "open", was: { driverId: "b2", why: "signed", teamId: "a" } },
    ]);
    // a2's own team has no seat left to show him in once b2 takes it.
    expect(teamIn(grid, "a").seats).toMatchObject([
      { state: "signed", driverId: "a1" },
      { state: "signed", driverId: "b2", how: "joins", from: "b" },
    ]);
  });

  it("names nobody's old team for one who joins without a drive", () => {
    const grid = gridOf(2, { events: [event("signed", "new", "a", 2)] });
    expect(teamIn(grid, "a").seats[1]).toMatchObject({ driverId: "new", how: "joins", from: null });
  });

  it("opens the seat of one who retires, is sacked, or is let go", () => {
    for (const [kind, why] of [
      ["retired", "retired"],
      ["sacked", "letGo"],
      ["paidOff", "letGo"],
      ["released", "letGo"],
    ] as const) {
      const grid = gridOf(4, { events: [event(kind, "a1", "a", 4)] });
      expect(teamIn(grid, "a").seats).toMatchObject([
        { state: "undecided", driverId: "a2" },
        { state: "open", was: { driverId: "a1", why, teamId: null } },
      ]);
    }
  });

  it("holds one released and signed again by the later news", () => {
    const events = [event("signed", "a1", "b", 6), event("released", "a1", "a", 4)];
    expect(teamIn(gridOf(6, { events }), "b").seats).toMatchObject([
      { state: "signed", driverId: "a1", from: "a" },
      { state: "undecided" },
    ]);
  });

  it("fills each team's cars exactly, whatever has happened", () => {
    const events = [event("signed", "b1", "a", 2), event("retired", "b2", "b", 5)];
    for (let racesRun = 1; racesRun <= ROUNDS; racesRun += 1) {
      for (const team of gridOf(racesRun, { events }).teams) {
        expect(team.seats).toHaveLength(2);
      }
    }
  });

  it("leaves nobody undecided once the season is over", () => {
    const states = gridOf(ROUNDS).teams.flatMap((team) => team.seats.map((seat) => seat.state));
    expect(states).not.toContain("undecided");
  });
});

describe("nextGridAfter: names in the running", () => {
  const favourites = [
    { afterRace: 4, teamId: "a", driverIds: ["f1", "f2", "f3"], staying: [] },
    { afterRace: 5, teamId: "a", driverIds: ["f9"], staying: ["a2"] },
  ];
  const link = (driverId: string, afterRace: number) => ({
    kind: "move" as const,
    year: YEAR,
    afterRace,
    driverId,
    teamId: "a",
  });

  it("puts rumours first, the latest at the head, then that race's favourites, to the cap", () => {
    const rumours = [link("r1", 2), link("r2", 3), link("late", 5)];
    expect(teamIn(gridOf(4, { favourites, rumours }), "a").names).toEqual([
      { driverId: "r2", kind: "rumour" },
      { driverId: "r1", kind: "rumour" },
      { driverId: "f1", kind: "favourite" },
    ]);
  });

  it("names nobody twice, nor the driver shown in the seat", () => {
    const rumours = [link("f1", 2), link("a2", 2)];
    const team = teamIn(gridOf(4, { favourites, rumours }), "a");
    expect(team.names.map((name) => name.driverId)).toEqual(["f1", "f2", "f3"]);
    expect(team.seats[1]).toMatchObject({ driverId: "a2", talk: { staying: true, linked: [] } });
  });

  it("marks the team's own first choice favourite to stay, at that race only", () => {
    const own = (racesRun: number) => teamIn(gridOf(racesRun, { favourites }), "a").seats[1];
    expect(own(4)).toMatchObject({ driverId: "a2", favourite: false });
    expect(own(5)).toMatchObject({ driverId: "a2", favourite: true });
  });

  it("drops a rumour once it fizzles, and every name once the seats are signed", () => {
    const rumours = [link("r1", 2)];
    const elsewhere = [event("signed", "r1", "b", 4)];
    expect(teamIn(gridOf(3, { rumours, events: elsewhere }), "a").names).toHaveLength(1);
    expect(teamIn(gridOf(4, { rumours, events: elsewhere }), "a").names).toEqual([]);
    const renewed = [event("renewed", "a2", "a", 4)];
    expect(teamIn(gridOf(4, { favourites, rumours, events: renewed }), "a").names).toEqual([]);
  });

  it("names a team's own driver when more wait than it has seats for", () => {
    const events = [event("signed", "new", "b", 2)];
    const team = teamIn(gridOf(3, { events }), "b");
    expect(team.seats.map((seat) => seat.state)).toEqual(["signed", "undecided"]);
    expect(team.names).toEqual([{ driverId: "b2", kind: "own" }]);
  });
});

describe("nextGridAfter: teams coming and going", () => {
  const nextTeams = [
    { teamId: "a", seats: 1 },
    { teamId: "new", seats: 1 },
  ];
  const market = {
    rumours: [{ kind: "enter" as const, year: YEAR, afterRace: 2, teamId: "new" }],
    entries: [{ year: YEAR, afterRace: 4, teamId: "new" }],
    folds: [{ year: YEAR, afterRace: 5, teamId: "b" }],
    carCuts: [{ year: YEAR, afterRace: 6, teamId: "a", seats: 1 }],
  };
  const at = (racesRun: number) => gridOf(racesRun, market, { nextTeams });
  const ids = (racesRun: number) => at(racesRun).teams.map((team) => team.teamId);

  it("shows a new team as talk, then on the grid once it says so", () => {
    expect(at(1).joining).toEqual([]);
    expect(at(3).joining).toEqual([{ teamId: "new", since: 2 }]);
    expect(ids(3)).toEqual(["a", "b"]);
    expect(at(4).joining).toEqual([]);
    expect(teamIn(at(4), "new")).toMatchObject({
      isNew: true,
      seats: [{ state: "open", was: null }],
    });
  });

  it("keeps a folding team until it says so, then lists it as leaving", () => {
    expect(at(4).leaving).toEqual([]);
    expect(teamIn(at(4), "b").seats).toHaveLength(2);
    expect(at(5).leaving).toEqual(["b"]);
    expect(ids(5)).not.toContain("b");
  });

  it("keeps this season's cars until a team says it is cutting one", () => {
    expect(teamIn(at(5), "a")).toMatchObject({ carCut: false });
    expect(teamIn(at(5), "a").seats).toHaveLength(2);
    expect(teamIn(at(6), "a")).toMatchObject({ carCut: true });
    expect(teamIn(at(6), "a").seats).toHaveLength(1);
  });

  it("opens an extra car's seat only once the team says so", () => {
    const more = {
      rumours: [{ kind: "extraCar" as const, year: YEAR, afterRace: 3, teamId: "b" }],
      extraCars: [{ year: YEAR, afterRace: 6, teamId: "b", seats: 3 }],
    };
    const b = (racesRun: number) =>
      teamIn(gridOf(racesRun, more, { nextTeams: [{ teamId: "b", seats: 3 }] }), "b");
    expect(b(2)).toMatchObject({ extraCar: false, extraCarTalk: false });
    expect(b(5)).toMatchObject({ extraCar: false, extraCarTalk: true });
    expect(b(5).seats).toHaveLength(2);
    expect(b(6)).toMatchObject({ extraCar: true, extraCarTalk: false });
    expect(b(6).seats).toHaveLength(3);
  });

  it("shows a car the team found no driver for as an open seat, nothing to announce", () => {
    const short = teamIn(
      gridOf(1, {}, { cars: { a: 2, b: 3 }, nextTeams: [{ teamId: "b", seats: 3 }] }),
      "b",
    );
    expect(short.extraCar).toBe(false);
    expect(short.seats.at(-1)).toEqual({ state: "open", was: null });
    expect(short.seats).toHaveLength(3);
  });

  it("marks a team talked about, until the talk is settled", () => {
    const rumours = [
      { kind: "fold" as const, year: YEAR, afterRace: 3, teamId: "b" },
      { kind: "carCut" as const, year: YEAR, afterRace: 3, teamId: "a" },
    ];
    const talk = (racesRun: number) => gridOf(racesRun, { ...market, rumours }, { nextTeams });
    expect(teamIn(talk(2), "b").trouble).toBe(false);
    expect(teamIn(talk(3), "b").trouble).toBe(true);
    expect(teamIn(talk(3), "a").carCutTalk).toBe(true);
    expect(teamIn(talk(6), "a").carCutTalk).toBe(false);
  });
});

describe("nextGridAfter: nothing that has not happened", () => {
  it("reads the same with everything stamped later struck out", () => {
    const market: MarketState = {
      ...emptyMarket(YEAR),
      events: [
        event("renewed", "a2", "a", 3),
        event("signed", "b1", "new", 6),
        event("sacked", "a1", "a", 7),
        event("signed", "b2", "a", 8),
        event("retired", "b1", "b", 9),
      ],
      rumours: [
        { kind: "move", year: YEAR, afterRace: 2, driverId: "b1", teamId: "a" },
        { kind: "sack", year: YEAR, afterRace: 4, driverId: "a1", teamId: "a" },
        { kind: "retire", year: YEAR, afterRace: 4, driverId: "b2" },
        { kind: "enter", year: YEAR, afterRace: 3, teamId: "new" },
        { kind: "fold", year: YEAR, afterRace: 5, teamId: "b" },
      ],
      entries: [{ year: YEAR, afterRace: 5, teamId: "new" }],
      folds: [{ year: YEAR, afterRace: 7, teamId: "b" }],
      favourites: Array.from({ length: ROUNDS - 1 }, (_, index) => ({
        afterRace: index + 1,
        teamId: "b",
        driverIds: [`f${index}`],
        staying: ["b2"],
      })),
    };
    const nextTeams = [
      { teamId: "a", seats: 2 },
      { teamId: "new", seats: 1 },
    ];
    for (let racesRun = 1; racesRun < ROUNDS; racesRun += 1) {
      const until = <T extends { readonly afterRace: number }>(list: readonly T[]) =>
        list.filter((item) => item.afterRace <= racesRun);
      const soFar: MarketState = {
        ...market,
        events: until(market.events),
        rumours: until(market.rumours),
        entries: until(market.entries),
        folds: until(market.folds),
        favourites: until(market.favourites),
      };
      expect(gridOf(racesRun, soFar, { nextTeams }), `after race ${racesRun}`).toEqual(
        gridOf(racesRun, market, { nextTeams }),
      );
    }
  });
});
