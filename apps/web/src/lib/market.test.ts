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
import { contractedLineup, openingReputations, ownerSeats, reputationSeason } from "./market.js";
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

  it("pairs team-mates once, in id order, over the races both started", () => {
    const keys = figures.teammates.map((pair) => `${pair.teamId}:${pair.drivers.join(":")}`);
    expect(new Set(keys).size).toBe(keys.length);
    for (const pair of figures.teammates) {
      const [a, b] = pair.drivers;
      expect(a < b).toBe(true);
      expect(pair.races).toBeGreaterThan(0);
      expect(pair.races).toBeLessThanOrEqual(world.season.races.length);
      for (const [index, driverId] of pair.drivers.entries()) {
        expect(pair.points[index]).toBeLessThanOrEqual(figures.drivers[driverId]?.points ?? 0);
      }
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
