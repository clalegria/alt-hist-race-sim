/**
 * What the news page reads off next season's grid besides what it holds: which
 * seats changed since the race before, how many stand settled, and where each
 * of this season's drivers will be. Pure, over data the gate has already cut.
 */

import type { NextSeat, NextTeam } from "@alt-hist/engine";
import type { NextGridView } from "./market.js";
import type { MarketSoFar } from "./reveal.js";

/**
 * What a seat is, for telling whether it changed. Talk about its driver and
 * who is the favourite for it move without the seat itself doing so.
 */
function standing(seat: NextSeat): string {
  switch (seat.state) {
    case "signed":
      return `signed ${seat.driverId} ${seat.how} ${seat.until}`;
    case "undecided":
      return `undecided ${seat.driverId}`;
    case "open":
      return `open ${seat.was?.driverId ?? ""}`;
  }
}

/** Which of each team's seats were not so in `before`, by team, in the order its seats come. */
export function changedSeats(
  teams: readonly NextTeam[],
  before: readonly NextTeam[],
): Record<string, readonly boolean[]> {
  const were = new Map(before.map(({ teamId, seats }) => [teamId, seats.map(standing)]));
  return Object.fromEntries(
    teams.map(({ teamId, seats }) => {
      const left = [...(were.get(teamId) ?? [])];
      return [
        teamId,
        seats.map((seat) => {
          const at = left.indexOf(standing(seat));
          if (at !== -1) {
            // Struck off, so two seats alike are matched one to one.
            left.splice(at, 1);
          }
          return at === -1;
        }),
      ];
    }),
  );
}

/** How many of next season's seats stand each way. */
export function seatTally(teams: readonly NextTeam[]): Readonly<Record<NextSeat["state"], number>> {
  const tally = { signed: 0, undecided: 0, open: 0 };
  for (const { state } of teams.flatMap((team) => team.seats)) {
    tally[state] += 1;
  }
  return tally;
}

/** Where a driver of this season's grid will be next season, as far as anyone knows. */
export type NextMove =
  | { readonly kind: "stays"; readonly until: number }
  | { readonly kind: "joins"; readonly teamId: string }
  | { readonly kind: "retires" }
  /** Let go, and signed by nobody since. */
  | { readonly kind: "leaves" };

/** A driver's next move, or null while there is none to tell: under contract, or undecided. */
export function nextMove(
  driverId: string,
  teamId: string,
  grid: Pick<NextGridView, "teams">,
  { events }: Pick<MarketSoFar, "events">,
): NextMove | null {
  for (const team of grid.teams) {
    for (const seat of team.seats) {
      if (seat.state === "signed" && seat.driverId === driverId) {
        if (team.teamId !== teamId) {
          return { kind: "joins", teamId: team.teamId };
        }
        return seat.how === "contract" ? null : { kind: "stays", until: seat.until };
      }
    }
  }
  const last = events.filter((event) => event.driverId === driverId && event.afterRace > 0).at(-1);
  switch (last?.kind) {
    case "retired":
      return { kind: "retires" };
    case "sacked":
    case "paidOff":
    case "released":
      return { kind: "leaves" };
    default:
      return null;
  }
}
