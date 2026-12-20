/**
 * What the app hands the driver market: a run's season in the shape the
 * careers files have, the grid the contracts give a season, and the
 * owner-drivers' seats. No assertion reads an authored number or what a
 * seed produced.
 */

import { FIRST_AUTHORED_SEASON, FIRST_CONSTRUCTORS_TITLE, teams } from "@alt-hist/data";
import { championshipStandings, type MarketState } from "@alt-hist/engine";
import { describe, expect, it } from "vitest";
import { createWorld, ERA_RATING_MODE } from "../store/season.js";
import {
  contractedLineup,
  openingReputations,
  ownerSeats,
  reputationSeason,
  reputationSoFar,
} from "./market.js";
import { HISTORICAL_SETTINGS } from "./run-settings.js";
import { seasonSeed } from "./seasons.js";

const world = createWorld(7, FIRST_AUTHORED_SEASON, ERA_RATING_MODE);

describe("reputationSeason", () => {
  const figures = reputationSeason(world.year, world.season, world.points);

  it("gives the drivers' champion the one title, and everyone their starts", () => {
    const table = championshipStandings(world.season, world.points);
    const champion = table[0]?.driverId ?? "";
    for (const [driverId, row] of Object.entries(figures.drivers)) {
      expect(row.titles).toBe(driverId === champion ? 1 : 0);
    }
    const starts = world.season.races.flatMap((race) => race.entries.filter((e) => e.started));
    const counted = Object.values(figures.drivers).reduce((sum, row) => sum + row.starts, 0);
    expect(counted).toBe(starts.length);
  });

  it("crowns a constructors' champion only from the first constructors' title", () => {
    const before = reputationSeason(FIRST_CONSTRUCTORS_TITLE - 1, world.season, world.points);
    const from = reputationSeason(FIRST_CONSTRUCTORS_TITLE, world.season, world.points);
    const titles = (season: typeof before) =>
      Object.values(season.teams).reduce((sum, row) => sum + row.titles, 0);
    expect(titles(before)).toBe(0);
    expect(titles(from)).toBe(1);
  });

  it("pairs team-mates once, in id order, over the weekends both entered", () => {
    const keys = figures.teammates.map((pair) => `${pair.teamId}:${pair.drivers.join(":")}`);
    expect(new Set(keys).size).toBe(keys.length);
    for (const pair of figures.teammates) {
      const [a, b] = pair.drivers;
      expect(a < b).toBe(true);
      const [qa, qb] = pair.headToHead?.qualifying ?? [0, 0];
      expect(qa + qb).toBeGreaterThan(0);
      expect(qa + qb).toBeLessThanOrEqual(world.season.races.length);
      expect(pair.races).toBeLessThanOrEqual(qa + qb);
      for (const [index, driverId] of pair.drivers.entries()) {
        expect(pair.points[index]).toBeLessThanOrEqual(figures.drivers[driverId]?.points ?? 0);
      }
    }
  });
});

describe("reputationSeason: head-to-heads", () => {
  const figures = reputationSeason(world.year, world.season, world.points);

  it("counts a finishing duel only in the races both started", () => {
    for (const pair of figures.teammates) {
      const [ra, rb] = pair.headToHead?.races ?? [0, 0];
      expect(ra + rb).toBeLessThanOrEqual(pair.races);
    }
  });

  it("gives the qualifying duel to the team-mate who started over one who did not qualify", () => {
    const race = world.season.races[0];
    const counts = new Map<string, number>();
    for (const entry of race?.entries ?? []) {
      counts.set(entry.teamId, (counts.get(entry.teamId) ?? 0) + 1);
    }
    const teamId = [...counts].find(([, cars]) => cars === 2)?.[0];
    if (race === undefined || teamId === undefined) {
      throw new Error("The fixture's first race has no two-car team");
    }
    const [first, second] = race.entries.filter((entry) => entry.teamId === teamId);
    const nonQualifier = first?.driverId ?? "";
    const entries = race.entries.map((entry) =>
      entry.driverId === nonQualifier
        ? {
            ...entry,
            started: false,
            finishPosition: null,
            retired: false,
            dnfCause: null,
            raceScore: null,
            gridPosition: race.entries.length + 1,
          }
        : entry,
    );
    const pair = reputationSeason(
      world.year,
      { ...world.season, races: [{ ...race, entries }] },
      world.points,
    ).teammates.find((p) => p.teamId === teamId);
    const loser = pair?.drivers.indexOf(nonQualifier) ?? -1;
    expect(second).toBeDefined();
    expect(pair?.races).toBe(0);
    expect(pair?.headToHead?.qualifying[loser]).toBe(0);
    expect(pair?.headToHead?.qualifying[1 - loser]).toBe(1);
  });
});

describe("reputationSeason: a season still running", () => {
  const rounds = world.season.races.length;
  const cut = { ...world.season, races: world.season.races.slice(0, Math.ceil(rounds / 2)) };
  const figures = reputationSeason(world.year, cut, world.points, rounds);

  it("gives its leader only part of a title, and nobody else any", () => {
    const leader = championshipStandings(cut, world.points)[0]?.driverId ?? "";
    for (const [driverId, row] of Object.entries(figures.drivers)) {
      if (driverId === leader) {
        expect(row.titles).toBeGreaterThan(0);
        expect(row.titles).toBeLessThan(1);
      } else {
        expect(row.titles).toBe(0);
      }
    }
  });
});

describe("reputationSoFar", () => {
  const advanced = createWorld(
    7,
    FIRST_AUTHORED_SEASON,
    ERA_RATING_MODE,
    null,
    null,
    undefined,
    null,
    HISTORICAL_SETTINGS,
    { advanced: true },
  );
  const rounds = advanced.season.races.length;
  const before = openingReputations(advanced.year, ERA_RATING_MODE);
  const at = (run: number) =>
    reputationSoFar(
      advanced.year,
      { ...advanced.season, races: advanced.season.races.slice(0, run) },
      rounds,
      advanced.points,
      before,
      ERA_RATING_MODE,
    );

  it("is the season's own standings once every round has run", () => {
    expect(at(rounds)).toEqual(advanced.reputations);
  });

  it("leaves everyone with a standing where they were before the first race", () => {
    const start = at(0);
    for (const [id, standing] of Object.entries(before.drivers)) {
      expect(start.drivers[id]?.results).toBeCloseTo(standing.results);
      expect(start.drivers[id]?.duels).toBeCloseTo(standing.duels);
    }
  });
});

describe("contractedLineup", () => {
  const season = seasonSeed(FIRST_AUTHORED_SEASON);
  const standings = openingReputations(FIRST_AUTHORED_SEASON, ERA_RATING_MODE);
  const signed: MarketState = {
    contracts: season.entries.flatMap((entry) =>
      entry.drivers.map((driverId) => ({
        driverId,
        teamId: entry.teamId,
        firstSeason: season.year,
        lastSeason: season.year,
        signedAt: 50,
      })),
    ),
    events: [],
  };

  it("seats each team's contracted drivers", () => {
    const lineup = contractedLineup(season, signed, standings);
    for (const entry of season.entries) {
      expect([...(lineup?.[entry.teamId] ?? [])].sort()).toEqual([...entry.drivers].sort());
    }
  });

  it("gives up when a team's contracts do not fill its seats", () => {
    const short = { ...signed, contracts: signed.contracts.slice(1) };
    expect(contractedLineup(season, short, standings)).toBeNull();
    const ended = {
      ...signed,
      contracts: signed.contracts.map((c) => ({ ...c, lastSeason: season.year - 1 })),
    };
    expect(contractedLineup(season, ended, standings)).toBeNull();
  });
});

describe("ownerSeats", () => {
  it("holds each owner-driver to their team over their seasons, and only then", () => {
    for (const team of teams) {
      for (const owner of team.owners ?? []) {
        const seat = { driverId: owner.driverId, teamId: team.id };
        expect(ownerSeats(owner.from)).toContainEqual(seat);
        expect(ownerSeats(owner.to)).toContainEqual(seat);
        expect(ownerSeats(owner.from - 1)).not.toContainEqual(seat);
        expect(ownerSeats(owner.to + 1)).not.toContainEqual(seat);
      }
    }
  });
});
