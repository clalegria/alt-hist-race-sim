/**
 * What the market's reputation tables read from the app's data: a newcomer's
 * skill, the year each competitor first appeared, and the rows themselves.
 * Shared by `pnpm market` and `pnpm reputations`, so both tables mean the same.
 */

import { careerYears } from "@alt-hist/data";
import {
  newcomer,
  newTeam,
  type Reputations,
  type Standing,
  type StandingConstants,
  scaledStanding,
} from "@alt-hist/engine";
import { marketSkill } from "@alt-hist/web/src/lib/market.js";
import { ERA_RATING_MODE } from "@alt-hist/web/src/store/season.js";
import type { StandingRow } from "./report.js";

// A newcomer's skill, as the market reads it once: the app's own rule.
export const skill = marketSkill(ERA_RATING_MODE);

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

/** The first grid of all, whose teams alone start from their cars' skill (`newTeam`). */
const FIRST_GRID = Math.min(...FIRST.teams.values());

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
    const standing: Standing =
      opening[kind][id] ??
      (kind === "teams"
        ? newTeam(opening.teams, () => skillOf(id, year), constants)
        : newcomer(skillOf(id, year), constants));
    return {
      name: name(id),
      standing,
      scaled: scaledStanding(standing, constants),
      arrived: when,
      skill: atArrival,
      headStart: (kind === "teams" && when > FIRST_GRID
        ? newTeam(opening.teams, () => atArrival, constants)
        : newcomer(atArrival, constants)
      ).results,
      seat: seat(id),
    };
  });
}
