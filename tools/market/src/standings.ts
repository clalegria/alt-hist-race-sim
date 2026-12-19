/**
 * What the market's reputation tables read from the app's data: a newcomer's
 * skill, the year each competitor first appeared, and the rows themselves.
 * Shared by `pnpm market` and `pnpm reputations`, so both tables mean the same.
 */

import {
  careerYears,
  carOverall,
  driverOverall,
  driverRatingsFor,
  driversById,
  engineSpecOf,
  seasonSeed,
} from "@alt-hist/data";
import {
  newcomer,
  type Reputations,
  type SkillOf,
  type Standing,
  type StandingConstants,
  scaledStanding,
} from "@alt-hist/engine";
import { ERA_RATING_MODE } from "@alt-hist/web/src/store/season.js";
import type { StandingRow } from "./report.js";

const drivers = driversById();

// A newcomer's skill, as the market reads it once: a driver's aged overall,
// a team's car overall, in the year they arrive.
export const skill: SkillOf = {
  driver: (id, inYear) => {
    const driver = drivers.get(id);
    if (driver === undefined) {
      throw new Error(`No driver ${id}`);
    }
    return driverOverall(driverRatingsFor(driver, inYear, ERA_RATING_MODE));
  },
  team: (id, inYear) => {
    const season = seasonSeed(inYear);
    const entry = season.entries.find((candidate) => candidate.teamId === id);
    if (entry === undefined) {
      throw new Error(`${inYear} has figures for ${id} but no entry for it`);
    }
    return carOverall(entry.chassis, engineSpecOf(season, entry.engineId));
  },
};

/** Each competitor's first real season, by id. */
function firstSeasons(kind: "drivers" | "teams"): ReadonlyMap<string, number> {
  const first = new Map<string, number>();
  for (const season of [...careerYears].sort((a, b) => a.year - b.year)) {
    for (const id of Object.keys(season[kind])) {
      if (!first.has(id)) {
        first.set(id, season.year);
      }
    }
  }
  return first;
}
const FIRST = { drivers: firstSeasons("drivers"), teams: firstSeasons("teams") };

/** What a table needs to know about the competitors it lists. */
export interface RowsOf {
  readonly kind: "drivers" | "teams";
  readonly constants: StandingConstants;
  readonly name: (id: string) => string;
  /** Where they race in `year`; empty for a driver without a drive. */
  readonly seat: (id: string) => string;
}

/**
 * The rows for `ids` at the start of `year`, from `opening`, the standings
 * after every season before it. Anyone with no standing yet is a newcomer
 * that year.
 */
export function standingRows(
  year: number,
  opening: Reputations,
  ids: readonly string[],
  { kind, constants, name, seat }: RowsOf,
): StandingRow[] {
  const skillOf = kind === "drivers" ? skill.driver : skill.team;
  return ids.map((id) => {
    const first = FIRST[kind].get(id);
    const when = first !== undefined && first < year ? first : year;
    const atArrival = skillOf(id, when);
    const standing: Standing = opening[kind][id] ?? newcomer(skillOf(id, year), constants);
    return {
      name: name(id),
      standing,
      scaled: scaledStanding(standing, constants),
      arrived: when,
      skill: atArrival,
      headStart: newcomer(atArrival, constants).results,
      seat: seat(id),
    };
  });
}
