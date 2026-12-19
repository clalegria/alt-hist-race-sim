/**
 * Which of the season's teams a real car belongs to.
 *
 * The record names a car's constructor; the pools' teams are entrants, so a
 * Rob Walker Lotus is `rob_walker`, not `lotus`. A constructor is tied to the
 * entry whose name that year is the constructor's (the works team), to an
 * entry two of whose listed drivers raced it (Larrousse's Lolas), and to a
 * privateer whose listed driver raced it most that year. One driver's other
 * cars never tie a works team: Surtees left Ferrari for Cooper in 1966, and his
 * Cooper win is not Ferrari's. Then a car goes to, in order:
 *
 *  1. the override for that year, constructor and driver, or year and constructor;
 *  2. the privateer that lists its driver: an entrant whose name is none of
 *     the constructors its drivers raced (Rob Walker, Centro Sud), which ran
 *     whatever chassis it bought, so every car of its drivers is its own;
 *  3. the entry that lists its driver, if that entry is tied to the constructor;
 *  4. the only entry tied to the constructor, or among several the one whose
 *     name that year is the constructor's;
 *  5. nobody: the driver keeps the result, no team gets it.
 *
 * The record names no entrants, so a customer car whose driver the season file
 * does not list goes to the make's works team by name: an approximation.
 *
 * A listed driver in a constructor no entry is tied to is usually a driver
 * who raced for a team the season file leaves out, so it goes nowhere; an
 * entrant that ran an odd chassis is an override.
 */

import { normalName } from "./match.js";

/** One car of the year as attribution sees it: a pool driver id or null, and its constructor. */
export interface Car {
  readonly driverId: string | null;
  readonly constructor: string;
}

export interface SeasonTeams {
  readonly year: number;
  /** The season file's entries: team id and its listed drivers. */
  readonly entries: readonly { readonly teamId: string; readonly drivers: readonly string[] }[];
  /** A team's name in this year. */
  readonly teamName: (teamId: string) => string;
  /** A constructor's display name. */
  readonly constructorName: (ref: string) => string;
}

/** `year:constructor:driverId` or `year:constructor`, to a team id. */
export type TeamOverrides = Readonly<Record<string, string>>;

export type Attribution =
  | {
      readonly teamId: string;
      readonly via: "override" | "privateer" | "listed" | "tied" | "named";
    }
  | { readonly teamId: null; readonly via: "none" };

/** Same name, or one inside the other ("Team Lotus" and "Lotus"). */
export function namesMatch(a: string, b: string): boolean {
  const x = normalName(a);
  const y = normalName(b);
  return x !== "" && y !== "" && (x === y || x.includes(y) || y.includes(x));
}

/** Each driver's most-raced constructor: ties go to the one raced first. */
function modalConstructors(cars: readonly Car[]): Map<string, string> {
  const counts = new Map<string, Map<string, number>>();
  for (const car of cars) {
    if (car.driverId === null) {
      continue;
    }
    const byConstructor = counts.get(car.driverId) ?? new Map<string, number>();
    byConstructor.set(car.constructor, (byConstructor.get(car.constructor) ?? 0) + 1);
    counts.set(car.driverId, byConstructor);
  }
  const modal = new Map<string, string>();
  for (const [driverId, byConstructor] of counts) {
    let best: [string, number] | undefined;
    for (const pair of byConstructor) {
      if (best === undefined || pair[1] > best[1]) {
        best = pair;
      }
    }
    if (best !== undefined) {
      modal.set(driverId, best[0]);
    }
  }
  return modal;
}

export interface TeamResolver {
  /** The team a car belongs to. */
  car(car: Car): Attribution;
  /** The team a constructors' title goes to: its works team. */
  works(maker: string): string | null;
}

/** `cars` is every car of the year, started or not, in race order. */
export function teamResolver(
  season: SeasonTeams,
  cars: readonly Car[],
  overrides: TeamOverrides,
): TeamResolver {
  const modal = modalConstructors(cars);
  const ownConstructors = new Map<string, Set<string>>();
  for (const car of cars) {
    if (car.driverId !== null) {
      const raced = ownConstructors.get(car.driverId) ?? new Set<string>();
      raced.add(car.constructor);
      ownConstructors.set(car.driverId, raced);
    }
  }
  const privateers = new Set(
    season.entries
      .filter((entry) =>
        entry.drivers.every((driverId) =>
          [...(ownConstructors.get(driverId) ?? [])].every(
            (maker) => !namesMatch(season.teamName(entry.teamId), season.constructorName(maker)),
          ),
        ),
      )
      .map((entry) => entry.teamId),
  );
  const listed = new Map<string, string[]>();
  const tied = new Map<string, Set<string>>();
  const tie = (maker: string, teamId: string) => {
    const teams = tied.get(maker) ?? new Set<string>();
    teams.add(teamId);
    tied.set(maker, teams);
  };
  for (const entry of season.entries) {
    for (const driverId of entry.drivers) {
      listed.set(driverId, [...(listed.get(driverId) ?? []), entry.teamId]);
      const maker = modal.get(driverId);
      if (maker !== undefined && privateers.has(entry.teamId)) {
        tie(maker, entry.teamId);
      }
    }
    // A chassis two of its own drivers raced is the team's, whatever the record calls it.
    const raced = new Map<string, number>();
    for (const driverId of entry.drivers) {
      for (const maker of ownConstructors.get(driverId) ?? []) {
        raced.set(maker, (raced.get(maker) ?? 0) + 1);
      }
    }
    for (const [maker, drivers] of raced) {
      if (drivers >= 2) {
        tie(maker, entry.teamId);
      }
    }
  }
  const constructors = new Set(cars.map((car) => car.constructor));
  for (const maker of constructors) {
    for (const entry of season.entries) {
      if (namesMatch(season.teamName(entry.teamId), season.constructorName(maker))) {
        tie(maker, entry.teamId);
      }
    }
  }

  const named = (maker: string, teamIds: readonly string[]): string | null => {
    if (teamIds.length === 1) {
      return teamIds[0] ?? null;
    }
    const matching = teamIds.filter((teamId) =>
      namesMatch(season.teamName(teamId), season.constructorName(maker)),
    );
    return matching.length === 1 ? (matching[0] ?? null) : null;
  };

  return {
    car({ driverId, constructor: maker }) {
      const override =
        (driverId === null ? undefined : overrides[`${season.year}:${maker}:${driverId}`]) ??
        overrides[`${season.year}:${maker}`];
      if (override !== undefined) {
        return { teamId: override, via: "override" };
      }
      const candidates = [...(tied.get(maker) ?? [])];
      const ownTeams = driverId === null ? [] : (listed.get(driverId) ?? []);
      const privateer = ownTeams.filter((teamId) => privateers.has(teamId));
      if (privateer.length === 1 && privateer[0] !== undefined) {
        return { teamId: privateer[0], via: "privateer" };
      }
      const own = ownTeams.filter((teamId) => candidates.includes(teamId));
      if (own.length > 0) {
        const teamId = named(maker, own);
        if (teamId !== null) {
          return { teamId, via: "listed" };
        }
      }
      if (candidates.length > 0) {
        const teamId = named(maker, candidates);
        if (teamId !== null) {
          return { teamId, via: candidates.length === 1 ? "tied" : "named" };
        }
      }
      return { teamId: null, via: "none" };
    },
    works(maker) {
      const override = overrides[`${season.year}:${maker}:title`];
      if (override !== undefined) {
        return override;
      }
      const candidates = [...(tied.get(maker) ?? [])];
      const matching = candidates.filter((teamId) =>
        namesMatch(season.teamName(teamId), season.constructorName(maker)),
      );
      return matching.length === 1 ? (matching[0] ?? null) : named(maker, candidates);
    },
  };
}
