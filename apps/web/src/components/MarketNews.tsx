import type { NextSeat } from "@alt-hist/engine";
import type { NextGridView } from "../lib/market.js";
import { driverName } from "../lib/names.js";
import { newsLines } from "../lib/news-lines.js";
import type { RaceNews } from "../lib/reveal.js";
import { cn, MONO_LABEL } from "../lib/utils.js";
import { useTeamNameIn } from "./EntryNames.js";
import { NewsList } from "./NewsList.js";
import { Card, CardBand } from "./ui/card.js";

/**
 * The driver market after a race, or after the last one, the final moves:
 * what is new, and next season's grid as it stands. Plain lists for now; how
 * it will look is `docs/style/news-and-rumours.md`.
 */
export function MarketNews({ year, news }: { year: number; news: RaceNews }) {
  const teamIn = useTeamNameIn();
  const { confirmed, rumours } = newsLines(news.market, year, teamIn);
  const items = (lines: readonly string[]) => lines.map((text) => ({ text }));
  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:items-start">
      <div className="flex flex-col gap-6">
        <NewsList title="Confirmed" items={items(confirmed)} none="Nothing new." />
        <NewsList title="Rumours" items={items(rumours)} none="Nothing new." />
      </div>
      <NextGrid grid={news.nextGrid} />
    </div>
  );
}

/** How a seat stands, after its driver's name. */
function seatLine(seat: NextSeat): string {
  switch (seat.state) {
    case "signed":
      return `${driverName(seat.driverId)}, until ${seat.until}`;
    case "undecided":
      return `${driverName(seat.driverId)}, undecided`;
    case "open":
      return "Open";
  }
}

/** Next season's grid: each team's seats, who else is in the running, and who has no drive. */
function NextGrid({ grid }: { grid: NextGridView }) {
  const teamIn = useTeamNameIn();
  const names = (driverIds: readonly string[]) => driverIds.map(driverName).join(", ");
  const { raced, juniors } = grid.available;
  const facts: readonly (readonly [string, string])[] = [
    ["Might join", grid.joining.map(({ teamId }) => teamIn(teamId, grid.year)).join(", ")],
    ["Will not race", grid.leaving.map((teamId) => teamIn(teamId, grid.year - 1)).join(", ")],
    ["Without a drive", names(raced.map(({ driverId }) => driverId))],
    ["Junior series", names(juniors.map(({ driverId }) => driverId))],
  ];
  return (
    <Card>
      <CardBand title={`${grid.year} grid`} label="As it stands" />
      <ul className="divide-border divide-y text-sm">
        {grid.teams.map((team) => (
          <li key={team.teamId} className="grid gap-x-3 px-3 py-2 sm:grid-cols-[10rem_1fr]">
            <span className="font-semibold">{teamIn(team.teamId, grid.year)}</span>
            <div>
              {team.seats.map((seat, index) => (
                <p
                  // biome-ignore lint/suspicious/noArrayIndexKey: a seat is its position.
                  key={index}
                  className={cn(seat.state !== "signed" && "text-muted-foreground")}
                >
                  {seatLine(seat)}
                </p>
              ))}
              {team.names.length === 0 ? null : (
                <p className="text-muted-foreground text-xs">
                  In the running: {names(team.names.map(({ driverId }) => driverId))}
                </p>
              )}
            </div>
          </li>
        ))}
      </ul>
      <dl className="border-border flex flex-col gap-2 border-t px-3 py-2.5 text-sm">
        {facts
          .filter(([, value]) => value !== "")
          .map(([name, value]) => (
            <div key={name}>
              <dt className={MONO_LABEL}>{name}</dt>
              <dd className="text-muted-foreground">{value}</dd>
            </div>
          ))}
      </dl>
    </Card>
  );
}
