/**
 * The careers an advanced era rolls, as the app lays them on its drivers and
 * rolls them through a run. No assertion reads an authored number or what a
 * seed produced.
 */

import {
  type Driver,
  driverOverall,
  driverRatingsFor,
  drivers,
  driversWithoutCareerEvents,
  FIRST_AUTHORED_SEASON,
} from "@alt-hist/data";
import { type Careers, coversSeason, NO_CAREERS } from "@alt-hist/engine";
import { describe, expect, it } from "vitest";
import { createWorld, ERA_RATING_MODE, nextEraWorld, type World } from "../store/season.js";
import { withCareers } from "./careers.js";
import { marketSkill } from "./market.js";
import { driverPoolOf, HISTORICAL_SETTINGS, type RunSettings } from "./run-settings.js";

const someone = drivers.find((driver) => driver.offSeasons !== undefined) as Driver;

describe("withCareers", () => {
  it("hands back the pool itself when nothing is rolled", () => {
    expect(withCareers(drivers, NO_CAREERS)).toBe(drivers);
  });

  it("moves a rolled driver's peak and leaves everyone else as given", () => {
    const careers: Careers = {
      peaks: { [someone.id]: { peakSeason: someone.peak.season + 2, peakSeasons: 1 } },
      events: {},
    };
    const pool = withCareers(drivers, careers);
    const moved = pool.find((driver) => driver.id === someone.id);
    expect(moved?.peak.season).toBe(someone.peak.season + 2);
    expect(moved?.peakSeasons).toBe(1);
    expect(moved?.offSeasons).toEqual(someone.offSeasons);
    expect(pool.filter((driver) => driver.id !== someone.id)).toEqual(
      drivers.filter((driver) => driver.id !== someone.id),
    );
    expect(withCareers(drivers, careers)).toBe(pool);
  });

  it("races rolled events in place of the authored, a settling in as one more off season", () => {
    const year = someone.peak.season;
    const careers: Careers = {
      peaks: {},
      events: {
        [someone.id]: {
          offSeasons: [{ season: year + 1, severity: 0.5 }],
          settling: [{ season: year, severity: 0.5 }],
        },
      },
    };
    const moved = withCareers(drivers, careers).find((driver) => driver.id === someone.id);
    expect(moved?.stepDown).toBeUndefined();
    expect(moved?.offSeasons).toEqual([
      { season: year + 1, severity: 0.5 },
      { season: year, severity: 0.5 },
    ]);
    const plain = driversWithoutCareerEvents().find((driver) => driver.id === someone.id);
    if (moved === undefined || plain === undefined) {
      throw new Error("No driver");
    }
    expect(driverRatingsFor(moved, year, "aged").racing).toBeLessThan(
      driverRatingsFor(plain, year, "aged").racing,
    );
  });
});

describe("a newcomer's head start under rolled careers", () => {
  const year = someone.peak.season;
  const late: Careers = {
    peaks: { [someone.id]: { peakSeason: year + 6, peakSeasons: 1 } },
    events: {},
  };

  it("is his overall that season as the pool has his career, never his peak", () => {
    const pool = withCareers(drivers, late);
    const moved = pool.find((driver) => driver.id === someone.id) as Driver;
    expect(marketSkill(ERA_RATING_MODE, pool).driver(someone.id, year)).toBe(
      driverOverall(driverRatingsFor(moved, year, ERA_RATING_MODE)),
    );
    expect(marketSkill(ERA_RATING_MODE, pool).driver(someone.id, year)).toBeLessThan(
      marketSkill(ERA_RATING_MODE).driver(someone.id, year),
    );
  });
});

describe("an advanced era's careers across several years", () => {
  const YEARS = 4;

  function run(settings: RunSettings): World[] {
    let current = createWorld(
      13,
      FIRST_AUTHORED_SEASON,
      ERA_RATING_MODE,
      null,
      null,
      undefined,
      null,
      settings,
      { advanced: true },
    );
    const worlds = [current];
    for (let i = 1; i < YEARS; i++) {
      current = nextEraWorld(current, current.year + 1);
      worlds.push(current);
    }
    return worlds;
  }

  const seated = (w: World) => [...new Set(w.field.map((entrant) => entrant.driverId))];

  it("rolls nothing on the authored careers", () => {
    for (const w of run(HISTORICAL_SETTINGS)) {
      expect(w.market?.careers).toEqual(NO_CAREERS);
    }
  });

  describe("by adaptability", () => {
    const settings = { ...HISTORICAL_SETTINGS, careerEvents: "adaptability" } as const;
    const worlds = run(settings);

    it("rolls every raced driver's events, and settles in only those who moved", () => {
      worlds.forEach((w, i) => {
        const before = worlds[i - 1];
        for (const driverId of seated(w)) {
          const events = w.market?.careers.events[driverId];
          expect(events, `${driverId} in ${w.year}`).toBeDefined();
          const settled = events?.settling.some((settle) => settle.season === w.year) ?? false;
          const last = before?.market?.lastTeams[driverId];
          const contract = w.market?.contracts.find(
            (c) => c.driverId === driverId && coversSeason(c, w.year),
          );
          const moved = last !== undefined && contract !== undefined && contract.teamId !== last;
          expect(settled, `${driverId} in ${w.year}`).toBe(moved);
        }
      });
    });

    it("races each year on its rolled careers", () => {
      for (const w of worlds) {
        const pool = new Map(
          driverPoolOf(w.settings, w.market?.careers).map((driver) => [driver.id, driver]),
        );
        for (const entrant of w.field) {
          const driver = pool.get(entrant.driverId);
          if (driver === undefined) {
            throw new Error(`No driver ${entrant.driverId}`);
          }
          expect(entrant.driver).toEqual(driverRatingsFor(driver, w.year, ERA_RATING_MODE));
        }
      }
    });

    it("rolls the same careers from the same seeds", () => {
      expect(run(settings).map((w) => w.market?.careers)).toEqual(
        worlds.map((w) => w.market?.careers),
      );
    });
  });

  describe("random peak timing", () => {
    const worlds = run({ ...HISTORICAL_SETTINGS, peakTiming: "random" });

    it("rolls a peak once, at the start, for everyone whose real career had not ended", () => {
      const first = worlds[0]?.market?.careers.peaks ?? {};
      const open = drivers.filter((driver) => driver.finalSeason >= FIRST_AUTHORED_SEASON);
      expect(Object.keys(first).sort()).toEqual(open.map((driver) => driver.id).sort());
      for (const w of worlds) {
        expect(w.market?.careers.peaks).toEqual(first);
        expect(w.market?.careers.events).toEqual({});
      }
    });
  });
});
