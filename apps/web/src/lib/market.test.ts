/**
 * What the app hands the driver market: a run's season in the shape the
 * careers files have, the grid the contracts give a season, and the
 * owner-drivers' seats. No assertion reads an authored number or what a
 * seed produced.
 */

import {
  authoredSeasons,
  careerYears,
  type Driver,
  drivers,
  FIRST_AUTHORED_SEASON,
  FIRST_CONSTRUCTORS_TITLE,
  hasSeason,
  ratedAge,
  type SigningPool,
  teams,
} from "@alt-hist/data";
import {
  championshipStandings,
  emptyMarket,
  MARKET_CONSTANTS,
  type MarketState,
  type Seat,
} from "@alt-hist/engine";
import { describe, expect, it } from "vitest";
import { createWorld, ERA_RATING_MODE, nextEraWorld, type World } from "../store/season.js";
import {
  canRace,
  contractedLineup,
  type Eligibility,
  openingFormerTeams,
  openingReputations,
  openingStints,
  ownerSeats,
  partnershipsIn,
  reputationSeason,
  reputationSoFar,
} from "./market.js";
import { driverPoolOf, HISTORICAL_SETTINGS } from "./run-settings.js";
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
      driverPoolOf(advanced.settings, advanced.market?.careers),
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
    ...emptyMarket(season.year),
    contracts: season.entries.flatMap((entry) =>
      entry.drivers.map((driverId) => ({
        driverId,
        teamId: entry.teamId,
        firstSeason: season.year,
        lastSeason: season.year,
        signedAt: 50,
      })),
    ),
  };

  it("seats each team's contracted drivers", () => {
    const lineup = contractedLineup(season, signed, standings);
    for (const entry of season.entries) {
      expect([...(lineup?.[entry.teamId] ?? [])].sort()).toEqual([...entry.drivers].sort());
    }
  });

  it("leaves a seat nobody signed empty, and keeps every other team's", () => {
    const [missing] = signed.contracts;
    const short = { ...signed, contracts: signed.contracts.slice(1) };
    const lineup = contractedLineup(season, short, standings);
    for (const entry of season.entries) {
      const seats = lineup[entry.teamId] ?? [];
      expect(seats).toHaveLength(entry.drivers.length);
      const empty = seats.filter((seat) => seat === null).length;
      expect(empty).toBe(entry.teamId === missing?.teamId ? 1 : 0);
    }
    const ended = {
      ...signed,
      contracts: signed.contracts.map((c) => ({ ...c, lastSeason: season.year - 1 })),
    };
    const none = contractedLineup(season, ended, standings);
    expect(
      Object.values(none)
        .flat()
        .every((seat) => seat === null),
    ).toBe(true);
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

describe("partnershipsIn", () => {
  it("pairs each junior team with its senior over its seasons, and only then", () => {
    for (const team of teams) {
      for (const span of team.juniorOf ?? []) {
        const pair = {
          seniorId: span.teamId,
          juniorId: team.id,
          kind: span.loose === true ? "loose" : "full",
        };
        expect(partnershipsIn(span.from)).toContainEqual(pair);
        expect(partnershipsIn(span.from - 1)).not.toContainEqual(pair);
        if (span.to !== undefined) {
          expect(partnershipsIn(span.to)).toContainEqual(pair);
          expect(partnershipsIn(span.to + 1)).not.toContainEqual(pair);
        }
      }
    }
  });
});

describe("canRace", () => {
  const pool: SigningPool = { minAge: 18, maxAge: 42, activeOnly: true };
  const since = FIRST_AUTHORED_SEASON;
  const years = Array.from({ length: 2026 - since + 1 }, (_, i) => since + i);
  const ageIn = (driver: Driver, year: number) => ratedAge(driver, year, "aged");
  const eligibility = (
    retirement: Eligibility["retirement"],
    market: Partial<MarketState> = {},
  ): Eligibility => ({ pool, retirement, market: { ...emptyMarket(since), ...market } });
  const raceable = (year: number, e: Eligibility) => new Set(canRace(year, e));

  /** A driver and year satisfying `ok`, found in the data rather than named. */
  function find(ok: (driver: Driver, year: number) => boolean) {
    for (const year of years) {
      const driver = drivers.find((d) => ok(d, year));
      if (driver !== undefined) {
        return { driver, year };
      }
    }
    throw new Error("no such driver in the data");
  }
  const inAges = (d: Driver, y: number) => ageIn(d, y) >= pool.minAge && ageIn(d, y) <= pool.maxAge;

  it("never lets anyone under the pool's youngest age race, under either retirement", () => {
    for (const retirement of [null, "random"] as const) {
      const { driver, year } = find((d, y) => ageIn(d, y) < pool.minAge);
      expect(raceable(year, eligibility(retirement)).has(driver.id)).toBe(false);
    }
  });

  it("keeps out anyone the run has retired, and anyone whose real career ended before it began", () => {
    const { driver, year } = find(
      (d, y) => inAges(d, y) && y >= d.debutSeason && y <= d.finalSeason,
    );
    for (const retirement of [null, "random"] as const) {
      expect(raceable(year, eligibility(retirement)).has(driver.id)).toBe(true);
      const retired = eligibility(retirement, { retired: { [driver.id]: year - 1 } });
      expect(raceable(year, retired).has(driver.id)).toBe(false);
    }
    const ended = find((d, y) => inAges(d, y) && d.finalSeason < y && d.finalSeason >= since);
    const later = eligibility("random", { since: ended.driver.finalSeason + 1 });
    expect(raceable(ended.year, later).has(ended.driver.id)).toBe(false);
  });

  it("opens the pool to a driver not in F1 that year under random, but not after his real career under historical", () => {
    const { driver, year } = find(
      (d, y) => inAges(d, y) && d.finalSeason < y && d.finalSeason >= since,
    );
    expect(raceable(year, eligibility("random")).has(driver.id)).toBe(true);
    expect(raceable(year, eligibility(null)).has(driver.id)).toBe(false);
    const early = find((d, y) => inAges(d, y) && d.debutSeason > y);
    expect(raceable(early.year, eligibility("random")).has(early.driver.id)).toBe(true);
  });

  it("lets a historical driver race past the oldest age while his real career runs, and a random one without a rolled age not", () => {
    const { driver, year } = find(
      (d, y) => ageIn(d, y) > pool.maxAge && d.debutSeason <= y && y <= d.finalSeason,
    );
    expect(raceable(year, eligibility(null)).has(driver.id)).toBe(true);
    expect(raceable(year, eligibility("random")).has(driver.id)).toBe(false);
  });

  it("keeps a driver signed out of retirement off the grid until the season he comes back for", () => {
    const { driver, year } = find((d, y) => inAges(d, y) && inAges(d, y + 1));
    const back = eligibility("random", { comebacks: { [driver.id]: year + 1 } });
    expect(raceable(year, back).has(driver.id)).toBe(false);
    expect(raceable(year + 1, back).has(driver.id)).toBe(true);
  });

  it("stops a random driver after his rolled age, and never before it", () => {
    const { driver, year } = find((d, y) => inAges(d, y) && ageIn(d, y) > pool.minAge);
    const age = ageIn(driver, year);
    const at = (rolled: number) =>
      raceable(year, eligibility("random", { retirementAges: { [driver.id]: rolled } }));
    expect(at(age).has(driver.id)).toBe(true);
    expect(at(age - 1).has(driver.id)).toBe(false);
  });

  it("lets a random driver race past the oldest age up to his rolled one, and no further", () => {
    const { driver, year } = find((d, y) => ageIn(d, y) === pool.maxAge + 1);
    const market = { retirementAges: { [driver.id]: pool.maxAge + 2 } };
    const e = eligibility("random", market);
    expect(raceable(year, e).has(driver.id)).toBe(true);
    expect(raceable(year + 1, e).has(driver.id)).toBe(true);
    expect(raceable(year + 2, e).has(driver.id)).toBe(false);
  });
});

describe("an advanced era across several years", () => {
  const YEARS = 4;

  /** The drivers in a world's field, by id. */
  const fieldOf = (w: World) =>
    new Set(w.season.races.flatMap((race) => race.entries.map((entry) => entry.driverId)));

  function run(retirement: "random" | null): World[] {
    const settings = { ...HISTORICAL_SETTINGS, retirement };
    let current = createWorld(
      11,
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

  for (const retirement of [null, "random"] as const) {
    describe(retirement ?? "historical", () => {
      const worlds = run(retirement);

      it("never races a driver the market had retired, in any later year", () => {
        worlds.forEach((earlier, i) => {
          for (const id of Object.keys(earlier.market?.retired ?? {})) {
            for (const later of worlds.slice(i + 1)) {
              expect(fieldOf(later).has(id), `${id} in ${later.year}`).toBe(false);
            }
          }
        });
      });

      it("rolls a retirement age for everyone who raced, however old, under random only", () => {
        for (const w of worlds) {
          for (const id of fieldOf(w)) {
            expect(id in (w.market?.retirementAges ?? {}), `${id} in ${w.year}`).toBe(
              retirement === "random",
            );
          }
        }
      });

      it("lets a driver due to stop race on under random only, from his place at mid-season", () => {
        const { retirement: ages, reservation } = MARKET_CONSTANTS;
        let racedOn = 0;
        for (const w of worlds) {
          const run = Math.ceil(reservation.retirementShare * w.season.races.length);
          const sofar = { ...w.season, races: w.season.races.slice(0, run) };
          const places = championshipStandings(sofar, w.points).map((row) => row.driverId);
          for (const [id, seasons] of Object.entries(w.market?.racedOn ?? {})) {
            if (seasons.at(-1) !== w.year) {
              continue;
            }
            racedOn += 1;
            const driver = drivers.find((d) => d.id === id);
            const age = driver === undefined ? 0 : ratedAge(driver, w.year, "aged");
            expect(w.market?.retirementAges[id], id).toBe(age + 1);
            expect(places.indexOf(id), id).toBeGreaterThanOrEqual(0);
            expect(places.indexOf(id) + 1, id).toBeLessThan(ages.raceOn.until);
          }
        }
        // The seed's own years hold one, or the checks above are vacuous.
        expect(racedOn > 0).toBe(retirement === "random");
      });

      it("keeps only its own year's rumours, stamped within the season", () => {
        for (const w of worlds) {
          const rounds = seasonSeed(w.year).calendar.length;
          for (const rumour of w.market?.rumours ?? []) {
            expect(rumour.year).toBe(w.year);
            expect(rumour.afterRace).toBeGreaterThanOrEqual(0);
            expect(rumour.afterRace).toBeLessThanOrEqual(rounds);
          }
        }
      });

      it("stores the year's rumours on the market, for some seed", () => {
        // A search for a seed whose first year talked, so the checks above are not vacuous.
        const talked = Array.from({ length: 20 }, (_, i) =>
          createWorld(
            i + 1,
            FIRST_AUTHORED_SEASON,
            ERA_RATING_MODE,
            null,
            null,
            undefined,
            null,
            {
              ...HISTORICAL_SETTINGS,
              retirement,
            },
            { advanced: true },
          ),
        ).some((w) => (w.market?.rumours.length ?? 0) > 0);
        expect(talked).toBe(true);
      });

      it("keeps a stint for every driver he seated, ending in the year he last raced", () => {
        for (const w of worlds.slice(1)) {
          for (const id of fieldOf(w)) {
            const stint = w.market?.stints[id];
            expect(stint, id).toBeDefined();
            expect(stint?.last, id).toBeLessThanOrEqual(w.year);
            expect(stint?.from, id).toBeLessThanOrEqual(stint?.last ?? 0);
          }
        }
      });

      it("races each later year on the market's contracts, not history's grid", () => {
        for (const w of worlds.slice(1)) {
          const contracted = new Set(
            (w.market?.contracts ?? [])
              .filter((c) => c.firstSeason <= w.year && w.year <= c.lastSeason)
              .map((c) => c.driverId),
          );
          for (const id of fieldOf(w)) {
            expect(contracted.has(id), `${id} in ${w.year}`).toBe(true);
          }
        }
      });
    });
  }
});

describe("openingStints", () => {
  /** Whether the season file has `driverId` at `teamId`. */
  const raced = (year: number, driverId: string, teamId: string) =>
    hasSeason(year) &&
    seasonSeed(year).entries.some(
      (entry) => entry.teamId === teamId && entry.drivers.includes(driverId),
    );
  const seatsOf = (year: number): Seat[] =>
    seasonSeed(year).entries.flatMap((entry) =>
      entry.drivers.map((driverId) => ({ driverId, teamId: entry.teamId })),
    );
  const years = authoredSeasons.filter((year) => hasSeason(year - 1));

  it("gives each driver the unbroken run of real seasons at his team before the year, no more", () => {
    let withStint = 0;
    for (const year of years) {
      const stints = openingStints(year, seatsOf(year));
      for (const { driverId, teamId } of seatsOf(year)) {
        const stint = stints[driverId];
        if (stint === undefined) {
          expect(raced(year - 1, driverId, teamId)).toBe(false);
          continue;
        }
        withStint += 1;
        expect(stint.teamId).toBe(teamId);
        expect(stint.last).toBe(year - 1);
        expect(stint.from).toBeLessThanOrEqual(stint.last);
        for (let season = stint.from; season <= stint.last; season += 1) {
          expect(raced(season, driverId, teamId)).toBe(true);
        }
        expect(raced(stint.from - 1, driverId, teamId)).toBe(false);
      }
    }
    // The property above is vacuous unless the files give some driver a run.
    expect(withStint).toBeGreaterThan(0);
  });

  it("gives a driver at a team he never raced for no stint", () => {
    const year = years[0] ?? FIRST_AUTHORED_SEASON + 1;
    const [seat] = seatsOf(year);
    expect(seat).toBeDefined();
    const stints = openingStints(year, [
      { driverId: seat?.driverId ?? "", teamId: "no-such-team" },
    ]);
    expect(stints).toEqual({});
  });

  it("gives no stints in the first season there is, with nothing before it", () => {
    const first = FIRST_AUTHORED_SEASON;
    expect(hasSeason(first - 1)).toBe(false);
    expect(openingStints(first, seatsOf(first))).toEqual({});
  });

  it("breaks a run at a season the driver sat out or raced elsewhere", () => {
    // Search the files for a driver who raced for a team, left it, and came back.
    let found = false;
    for (const year of years) {
      for (const { driverId, teamId } of seatsOf(year)) {
        const stint = openingStints(year, [{ driverId, teamId }])[driverId];
        if (stint !== undefined && hasSeason(stint.from - 1)) {
          // The season before the run has him elsewhere or absent, never at this team.
          expect(raced(stint.from - 1, driverId, teamId)).toBe(false);
          const earlier = authoredSeasons.some(
            (season) => season < stint.from - 1 && raced(season, driverId, teamId),
          );
          found ||= earlier;
        }
      }
    }
    expect(found).toBe(true);
  });
});

describe("openingFormerTeams", () => {
  const seatsOf = (year: number) =>
    seasonSeed(year).entries.flatMap((entry) =>
      entry.drivers.map((driverId) => ({ driverId, teamId: entry.teamId })),
    );
  const titlesIn = (year: number, driverId: string) =>
    (careerYears.find((record) => record.year === year)?.drivers[driverId]?.titles ?? 0) > 0
      ? 1
      : 0;
  const years = authoredSeasons.filter((year) => hasSeason(year - 1));
  const last = years.at(-1) ?? FIRST_AUTHORED_SEASON + 1;

  it("is empty for the first authored season, with nothing before it", () => {
    expect(openingFormerTeams(FIRST_AUTHORED_SEASON)).toEqual({});
  });

  it("lists every team a driver raced for before the year, last season within the files", () => {
    let listed = 0;
    for (const year of years) {
      const former = openingFormerTeams(year);
      for (let season = FIRST_AUTHORED_SEASON; season < year; season += 1) {
        for (const { driverId, teamId } of seatsOf(season)) {
          const record = former[driverId]?.[teamId];
          expect(record).toBeDefined();
          expect(record?.last).toBeGreaterThanOrEqual(season);
          expect(record?.last).toBeLessThan(year);
          listed += 1;
        }
      }
    }
    expect(listed).toBeGreaterThan(0);
  });

  it("gives as last season the latest the driver raced for the team before the year", () => {
    const former = openingFormerTeams(last);
    for (const [driverId, byTeam] of Object.entries(former)) {
      for (const [teamId, record] of Object.entries(byTeam)) {
        const seasons = authoredSeasons.filter(
          (season) =>
            season < last &&
            seatsOf(season).some((s) => s.driverId === driverId && s.teamId === teamId),
        );
        expect(record.last).toBe(Math.max(...seasons));
      }
    }
  });

  it("lists no team a driver never raced for before the year", () => {
    const year = last;
    const former = openingFormerTeams(year);
    for (const [driverId, byTeam] of Object.entries(former)) {
      for (const teamId of Object.keys(byTeam)) {
        const raced = authoredSeasons.some(
          (season) =>
            season < year &&
            seatsOf(season).some((s) => s.driverId === driverId && s.teamId === teamId),
        );
        expect(raced).toBe(true);
      }
    }
  });

  it("counts a title for the driver and team of each season the career records give it", () => {
    const year = last;
    const former = openingFormerTeams(year);
    for (const [driverId, byTeam] of Object.entries(former)) {
      for (const [teamId, record] of Object.entries(byTeam)) {
        const expected = authoredSeasons
          .filter((season) => season < year)
          .filter((season) =>
            seatsOf(season).some((s) => s.driverId === driverId && s.teamId === teamId),
          )
          .reduce((sum, season) => sum + titlesIn(season, driverId), 0);
        expect(record.titles).toBe(expected);
      }
    }
  });

  it("only ever adds as the year moves on: more teams, later last seasons, more titles", () => {
    for (const year of years.slice(1)) {
      const earlier = openingFormerTeams(year - 1);
      const later = openingFormerTeams(year);
      for (const [driverId, byTeam] of Object.entries(earlier)) {
        for (const [teamId, record] of Object.entries(byTeam)) {
          expect(later[driverId]?.[teamId]?.last).toBeGreaterThanOrEqual(record.last);
          expect(later[driverId]?.[teamId]?.titles).toBeGreaterThanOrEqual(record.titles);
        }
      }
    }
  });
});

describe("a team folding in an advanced era", () => {
  const advanced = (year: number, seed = 5) =>
    createWorld(seed, year, ERA_RATING_MODE, null, null, undefined, null, HISTORICAL_SETTINGS, {
      advanced: true,
    });
  /** The teams racing `year` and not the season after it, from the season files. */
  const missingAfter = (year: number): string[] => {
    const next = new Set(seasonSeed(year + 1).entries.map((entry) => entry.teamId));
    return [...new Set(seasonSeed(year).entries.map((entry) => entry.teamId))]
      .filter((teamId) => !next.has(teamId))
      .sort();
  };
  const years = authoredSeasons.filter((year) => hasSeason(year + 1));
  const folding = years.find((year) => missingAfter(year).length > 0);
  const steady = years.find((year) => missingAfter(year).length === 0);

  it("folds exactly the teams missing next season, announced within the season", () => {
    expect(folding).toBeDefined();
    const year = folding ?? 0;
    const w = advanced(year);
    const rounds = w.season.races.length;
    const folds = w.market?.folds ?? [];
    expect(folds.map((fold) => fold.teamId).sort()).toEqual(missingAfter(year));
    for (const fold of folds) {
      expect(fold.year).toBe(year);
      expect(fold.afterRace).toBeGreaterThanOrEqual(1);
      expect(fold.afterRace).toBeLessThanOrEqual(rounds);
    }
  });

  it("leaves none of its drivers a contract with it for next season", () => {
    const year = folding ?? 0;
    const w = advanced(year);
    for (const fold of w.market?.folds ?? []) {
      const kept = (w.market?.contracts ?? []).filter(
        (c) => c.teamId === fold.teamId && c.lastSeason > year,
      );
      expect(kept, fold.teamId).toEqual([]);
    }
  });

  it("releases each of its drivers at the announcement or earlier and no later", () => {
    const year = folding ?? 0;
    const w = advanced(year);
    const folds = new Map((w.market?.folds ?? []).map((fold) => [fold.teamId, fold.afterRace]));
    const released = (w.market?.events ?? []).filter(
      (e) => e.year === year && e.kind === "released" && folds.has(e.teamId),
    );
    for (const event of released) {
      expect(event.afterRace, event.driverId).toBe(folds.get(event.teamId));
    }
  });

  it("names only teams that race the season, and every fold rumour a team of its year", () => {
    const year = folding ?? 0;
    const w = advanced(year);
    const racing = new Set(w.season.races.flatMap((race) => race.entries.map((e) => e.teamId)));
    for (const rumour of w.market?.rumours ?? []) {
      if (rumour.kind === "fold") {
        expect(racing.has(rumour.teamId), rumour.teamId).toBe(true);
      }
    }
  });

  it("keeps the year's folds only, empty when every team races on", () => {
    expect(steady).toBeDefined();
    expect(advanced(steady ?? 0).market?.folds).toEqual([]);
    const first = advanced(folding ?? 0);
    const later = nextEraWorld(first, (folding ?? 0) + 1);
    for (const fold of later.market?.folds ?? []) {
      expect(fold.year).toBe(later.year);
    }
  });
});
