/** What an advanced era's pre-season test reads of its run (`preseasonTest`). */

import {
  type Careers,
  MARKET_CONSTANTS,
  type MarketState,
  newTeam,
  type PreseasonInputs,
  type RaceEntrant,
  type Reputations,
  type SkillOf,
  scaledStanding,
} from "@alt-hist/engine";
import { openingFormerTeams } from "./market.js";

/** The year as its first race finds it. */
export interface PreseasonYear {
  readonly year: number;
  readonly field: readonly RaceEntrant[];
  readonly rounds: number;
  /** The standings the year opened with. */
  readonly before: Reputations;
  readonly skill: SkillOf;
  readonly careers: Careers;
  /** The market the year before left; null in the run's first year. */
  readonly marketFrom: MarketState | null;
}

/**
 * The test's inputs. A new signing is a driver whose latest former team, real
 * or the run's, isn't the one he drives for; a rookie has none.
 */
export function preseasonInputs({
  year,
  field,
  rounds,
  before,
  skill,
  careers,
  marketFrom,
}: PreseasonYear): PreseasonInputs {
  const { prestige } = MARKET_CONSTANTS;
  const formerTeams = marketFrom?.formerTeams ?? openingFormerTeams(year);
  const isNew = ({ driverId, teamId }: RaceEntrant) => {
    const former = Object.values(formerTeams[driverId] ?? {});
    const latest = Math.max(...former.map(({ last }) => last));
    return former.length > 0 && formerTeams[driverId]?.[teamId]?.last !== latest;
  };
  const dipOf = (driverId: string) => {
    const events = careers.events[driverId];
    return [...(events?.settling ?? []), ...(events?.offSeasons ?? [])]
      .filter((dip) => dip.season === year)
      .reduce((sum, dip) => sum + dip.severity, 0);
  };
  return {
    field,
    rounds,
    prestige: Object.fromEntries(
      field.map(({ teamId }) => [
        teamId,
        scaledStanding(
          before.teams[teamId] ?? newTeam(before.teams, () => skill.team(teamId, year), prestige),
          prestige,
        ),
      ]),
    ),
    newSignings: field.filter(isNew).map(({ driverId }) => driverId),
    dips: Object.fromEntries(
      field.flatMap(({ driverId }) => {
        const dip = dipOf(driverId);
        return dip > 0 ? [[driverId, dip]] : [];
      }),
    ),
  };
}
