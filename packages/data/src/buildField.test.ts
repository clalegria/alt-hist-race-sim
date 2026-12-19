import { peakWindow, ratingsForSeason } from "@alt-hist/engine";
import { describe, expect, it } from "vitest";
import {
  buildField,
  DEFAULT_RATING_MODE,
  type Driver,
  driverCareer,
  driverRatingsFor,
  drivers,
  driversById,
  driversWithoutCareerEvents,
  FIRST_AUTHORED_SEASON,
  seasonSeed,
  seasons,
  teamIdentityIn,
  teamsById,
  validateSeedData,
  withoutCareerEvents,
} from "./index.js";

const byId = driversById();

function driver(id: string): Driver {
  const found = byId.get(id);
  if (found === undefined) {
    throw new Error(`no driver "${id}" in the pool`);
  }
  return found;
}

/**
 * The first driver in the pool matching a condition.
 *
 * Every test below that needs "a driver who has not peaked yet" or "one with a
 * step down" goes through this rather than naming one: the authored careers
 * are tuned continuously, and a test pinned to Prost's 1987 peak fails the day
 * that number moves. See the testing rule in `CLAUDE.md`.
 */
function someDriver(matches: (record: Driver) => boolean, what: string): Driver {
  const found = drivers.find(matches);
  if (found === undefined) {
    throw new Error(`the pool has no ${what}`);
  }
  return found;
}

/** One authored season as a fixture, and the year it runs in. */
const SEED = seasonSeed(FIRST_AUTHORED_SEASON);
const SEASON = SEED.year;

describe("the authored careers", () => {
  it("gives every driver a plateau and an end", () => {
    for (const record of drivers) {
      expect(record.peakSeasons, record.id).toBeGreaterThanOrEqual(1);
      expect(record.finalSeason, record.id).toBeGreaterThanOrEqual(record.debutSeason);
      // Against the birth year, not the debut: a driver may arrive here already
      // past a peak he reached elsewhere. See `DriverPeak.season`.
      expect(record.peak.season, record.id).toBeGreaterThanOrEqual(record.birthYear);
    }
  });

  it("centres every plateau on the authored peak, spanning the authored length", () => {
    // The relationship, not the values: whatever a career is retuned to, its
    // window must still be `peakSeasons` long and sit around `peak.season`.
    // What is authored is what is used — no scaling in between.
    for (const record of drivers) {
      const window = peakWindow(driverCareer(record));
      expect(window.end - window.start + 1, record.id).toBe(record.peakSeasons);
      expect(window.start, record.id).toBeLessThanOrEqual(record.peak.season);
      expect(window.end, record.id).toBeGreaterThanOrEqual(record.peak.season);
    }
  });

  it("carries authored career events through to the engine's career shape", () => {
    const declining = someDriver(
      (record) => record.stepDown !== undefined,
      "driver with a step down",
    );
    expect(driverCareer(declining).stepDown).toEqual(declining.stepDown);

    const dipped = someDriver(
      (record) => record.offSeasons !== undefined,
      "driver with an off season",
    );
    expect(driverCareer(dipped).offSeasons).toEqual(dipped.offSeasons);

    // A driver with neither keeps the fields absent rather than null, which is
    // what the engine's optional handling is written against.
    const steady = someDriver(
      (record) => record.stepDown === undefined && record.offSeasons === undefined,
      "driver with an uneventful career",
    );
    expect(driverCareer(steady).stepDown).toBeUndefined();
    expect(driverCareer(steady).offSeasons).toBeUndefined();
  });
});

describe("validating career shape", () => {
  const base = drivers[0];
  if (base === undefined) {
    throw new Error("the pool is empty");
  }
  const broken = (overrides: Partial<Driver>): Driver[] => [{ ...base, ...overrides }];

  it("rejects a plateau that is not a whole season count of at least one", () => {
    for (const peakSeasons of [0, -2, 2.5]) {
      expect(() => {
        validateSeedData(broken({ peakSeasons }), undefined, [{ ...SEED, entries: [] }]);
      }, `${peakSeasons}`).toThrow("peakSeasons");
    }
  });

  it("rejects a driver who retires before they debut", () => {
    const before = base.debutSeason - 1;
    expect(() => {
      validateSeedData(broken({ finalSeason: before }), undefined, [{ ...SEED, entries: [] }]);
    }).toThrow(`retires in ${before}`);
  });

  it("rejects a driver who peaks before they are born", () => {
    const before = base.birthYear - 1;
    expect(() => {
      validateSeedData(broken({ peak: { ...base.peak, season: before } }), undefined, [
        {
          ...SEED,
          entries: [],
        },
      ]);
    }).toThrow(`peaks in ${before}`);
  });

  it("accepts a driver who peaks before they debut, which is a career and not a typo", () => {
    // Someone at his best in another series who arrives here past it. The rule
    // this replaced rejected that shape; the curve has never needed it to.
    const before = base.debutSeason - 1;
    expect(before).toBeGreaterThan(base.birthYear);
    expect(() => {
      validateSeedData(
        broken({ peak: { ...base.peak, season: before } }),
        [],
        [
          {
            ...SEED,
            entries: [],
          },
        ],
        undefined,
        [],
      );
    }).not.toThrow();
  });

  // No teams and no career figures: both name drivers this one-driver pool lacks.
  const check = (overrides: Partial<Driver>) => () => {
    validateSeedData(broken(overrides), [], [{ ...SEED, entries: [] }], undefined, []);
  };

  it("rejects a step down outside 0-1, which is the scale it persists on", () => {
    for (const severity of [-0.1, 1.4]) {
      expect(check({ stepDown: { season: 1990, severity } }), `${severity}`).toThrow("severity");
    }
  });

  it("lets an off season go past 1, and rejects only what means nothing", () => {
    // Uncapped on purpose: an off season lasts one year, so how bad the worst
    // year anyone ever had was is a judgement the seed data is allowed to make.
    for (const severity of [0, 1, 2.5, 40]) {
      expect(check({ offSeasons: [{ season: 1990, severity }] }), `${severity}`).not.toThrow();
    }
    for (const severity of [-0.1, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(check({ offSeasons: [{ season: 1990, severity }] }), `${severity}`).toThrow(
        "severity",
      );
    }
  });

  it("accepts the seed data as authored", () => {
    expect(() => {
      validateSeedData();
    }).not.toThrow();
  });
});

describe("building a field", () => {
  it("defaults to aged, each driver as they were that year", () => {
    expect(DEFAULT_RATING_MODE).toBe("aged");
    expect(buildField(SEED)).toEqual(buildField(SEED, drivers, "aged"));
  });

  it("builds a field for every authored season", () => {
    // The check that a new season is playable at all: every seat resolves to a
    // driver in the pool, and to that team's chassis.
    expect(seasons.size).toBeGreaterThan(0);
    for (const season of seasons.values()) {
      const field = buildField(season);
      const seats = season.entries.flatMap((entry) => entry.drivers);
      expect(
        field.map((entrant) => entrant.driverId),
        `${season.year}`,
      ).toEqual(seats);
      for (const entrant of field) {
        expect(entrant.driver.racing, `${season.year} ${entrant.driverId}`).toBeGreaterThan(0);
        expect(entrant.chassis.racing, `${season.year} ${entrant.teamId}`).toBeGreaterThan(0);
      }
    }
  });

  it("carries the driver's nationality and the team's base onto every entrant", () => {
    // How the engine's home advantage knows who is racing at home, without the
    // engine ever reading this package: identity travels with the entrant.
    const teams = teamsById();
    for (const season of seasons.values()) {
      for (const entrant of buildField(season)) {
        expect(entrant.driverCountry, `${season.year} ${entrant.driverId}`).toBe(
          driver(entrant.driverId).nationality,
        );
        const team = teams.get(entrant.teamId);
        expect(entrant.teamCountry, `${season.year} ${entrant.teamId}`).toBe(
          team === undefined ? undefined : teamIdentityIn(team, season.year).base,
        );
      }
    }
  });

  it("bases a team where it was in its first season of the run, under kept names", () => {
    // The base moves with the name, so a run that keeps the first name keeps
    // the first base — and with it, where the team is at home. Found by search:
    // a team whose base differs between two seasons it entered.
    const teams = teamsById();
    const years = [...seasons.keys()];
    const found = years
      .flatMap((from) => years.filter((year) => year > from).map((year) => ({ from, year })))
      .flatMap(({ from, year }) =>
        (seasons.get(from)?.entries ?? [])
          .filter((entry) => seasons.get(year)?.entries.some((e) => e.teamId === entry.teamId))
          .map((entry) => ({ from, year, team: teams.get(entry.teamId) })),
      )
      .find(
        ({ from, year, team }) =>
          team !== undefined && teamIdentityIn(team, from).base !== teamIdentityIn(team, year).base,
      );
    expect(found, "a team that moved base between two seasons it entered").toBeDefined();
    if (found?.team === undefined) {
      return;
    }
    const { from, year, team } = found;
    const field = buildField(seasonSeed(year), drivers, "peak", undefined, undefined, from);
    const entrant = field.find((each) => each.teamId === team.id);
    expect(entrant?.teamCountry).toBe(teamIdentityIn(team, from).base);
    const historical = buildField(seasonSeed(year)).find((each) => each.teamId === team.id);
    expect(historical?.teamCountry).toBe(teamIdentityIn(team, year).base);
  });

  it("carries a car's development trend onto both its entrants, and nothing else's", () => {
    // The trend is a fact about the car, so both sides of the garage get it —
    // and a team without one carries no key at all, which is what keeps a
    // trend-free field byte-identical to the field this built before trends
    // existed.
    for (const season of seasons.values()) {
      const authored = new Map(
        season.entries.map((entry) => [entry.teamId, entry.developmentTrend]),
      );
      for (const entrant of buildField(season)) {
        const trend = authored.get(entrant.teamId);
        expect(entrant.developmentTrend, `${season.year} ${entrant.teamId}`).toBe(
          trend === undefined || trend === 0 ? undefined : trend,
        );
      }
    }
  });

  it("enters a team it has never heard of as a permanent visitor", () => {
    // A team missing from the pool is a data problem `validateSeedData` catches;
    // the field builder still has to produce something, and "never at home" is
    // the honest answer rather than a guess or a crash.
    const field = buildField(SEED, drivers, "peak", []);
    for (const entrant of field) {
      expect(entrant.teamCountry, entrant.teamId).toBeUndefined();
      expect(entrant.driverCountry, entrant.driverId).toBe(driver(entrant.driverId).nationality);
    }
  });

  it("feeds authored peaks in unchanged in peak mode", () => {
    // Every seat, so it cannot pass by finding one driver who happens to agree.
    for (const entrant of buildField(SEED, drivers, "peak")) {
      expect(entrant.driver, entrant.driverId).toEqual(driverCareer(driver(entrant.driverId)).peak);
    }
  });

  it("puts a driver at exactly their peak in their peak season", () => {
    // The anchor: whatever the curve does either side, the season the author
    // named is the one where the authored numbers come out unchanged.
    //
    // One exclusion, real curve behaviour rather than a tolerance: an authored
    // setback is allowed to bite in the peak season itself. A driver whose peak
    // season *is* their debut season is checked like anyone else — the rookie
    // penalty's fade is capped at `peakSeason - debutSeason`, so it is spent by
    // the peak season and costs him nothing there.
    let checked = 0;
    for (const record of drivers) {
      if (record.stepDown !== undefined || record.offSeasons !== undefined) {
        continue;
      }
      const career = driverCareer(record);
      expect(ratingsForSeason(career, record.peak.season), record.id).toEqual(career.peak);
      checked += 1;
    }
    expect(checked, "no driver in the pool peaks clear of a setback").toBeGreaterThan(0);
  });

  it("never rates an aged driver above their peak, and cuts those past the plateau", () => {
    const aged = buildField(SEED, drivers, "aged");
    expect(aged.length).toBeGreaterThan(0);

    for (const entrant of aged) {
      const career = driverCareer(driver(entrant.driverId));
      const window = peakWindow(career);
      for (const [key, value] of Object.entries(entrant.driver)) {
        const at = career.peak[key as keyof typeof career.peak];
        expect(value, `${entrant.driverId} ${key}`).toBeLessThanOrEqual(at);
      }
      if (SEASON < window.start || SEASON > window.end) {
        // Still climbing, or falling away: either way short of the peak.
        expect(entrant.driver.racing, entrant.driverId).toBeLessThan(career.peak.racing);
      }
    }
  });

  it("agrees with the engine curve it delegates to", () => {
    // Not a re-implementation: the same call, so a change in either lands here.
    const aged = buildField(SEED, drivers, "aged");
    for (const entrant of aged) {
      expect(entrant.driver, entrant.driverId).toEqual(
        ratingsForSeason(driverCareer(driver(entrant.driverId)), SEASON),
      );
    }
  });

  it("keeps every aged rating on the 1-100 scale", () => {
    for (const entrant of buildField(SEED, drivers, "aged")) {
      for (const [key, value] of Object.entries(entrant.driver)) {
        expect(value, `${entrant.driverId} ${key}`).toBeGreaterThanOrEqual(1);
        expect(value, `${entrant.driverId} ${key}`).toBeLessThanOrEqual(100);
      }
    }
  });

  it("fields the same seats either way", () => {
    // The mode changes how good drivers are, never who is on the grid.
    const seats = (mode: "peak" | "aged"): string[] =>
      buildField(SEED, drivers, mode).map((entrant) => entrant.driverId);
    expect(seats("aged")).toEqual(seats("peak"));
    expect(seats("aged")).toHaveLength(
      SEED.entries.flatMap((entry: { drivers: readonly string[] }) => entry.drivers).length,
    );
  });
});

describe("without career events", () => {
  const steady = someDriver(
    (record) => record.stepDown === undefined && record.offSeasons === undefined,
    "driver with no career events",
  );
  // Both events on a career that had none, at its peak, so the only thing that
  // can tell the two apart is the events themselves.
  const eventful: Driver = {
    ...steady,
    stepDown: { season: steady.peak.season, severity: 0.5 },
    offSeasons: [{ season: steady.peak.season, severity: 0.5 }],
  };

  it("drops both events and nothing else", () => {
    expect(withoutCareerEvents(eventful)).toEqual(steady);
    expect(withoutCareerEvents(steady)).toEqual(steady);
  });

  it("ages the driver on the plain curve", () => {
    const year = steady.peak.season;
    expect(driverRatingsFor(eventful, year, "aged")).not.toEqual(
      driverRatingsFor(steady, year, "aged"),
    );
    expect(driverRatingsFor(withoutCareerEvents(eventful), year, "aged")).toEqual(
      driverRatingsFor(steady, year, "aged"),
    );
  });

  it("is the whole pool, in order, as one array", () => {
    const pool = driversWithoutCareerEvents();
    expect(pool.map((record) => record.id)).toEqual(drivers.map((record) => record.id));
    expect(pool.some((record) => record.stepDown !== undefined)).toBe(false);
    expect(pool.some((record) => record.offSeasons !== undefined)).toBe(false);
    expect(driversWithoutCareerEvents()).toBe(pool);
  });
});
