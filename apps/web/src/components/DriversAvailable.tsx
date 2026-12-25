import { useState } from "react";
import type { AvailableDriver, NextGridView } from "../lib/market.js";
import { cn, MONO_LABEL } from "../lib/utils.js";
import { useTeamNameIn } from "./EntryNames.js";
import { MarketDriver, Reputation, Tag } from "./MarketMarks.js";
import { ShowAllButton } from "./ShowAllButton.js";
import { Card, CardBand } from "./ui/card.js";

/** How many of each list show before it is opened: the best reputed. */
const COLLAPSED_ROWS = 5;

/** One list of drivers looking for a drive, best reputed first. */
function Available({
  title,
  year,
  drivers,
}: {
  title: string;
  year: number;
  drivers: readonly AvailableDriver[];
}) {
  const teamIn = useTeamNameIn();
  const [expanded, setExpanded] = useState(false);
  if (drivers.length === 0) {
    return null;
  }
  return (
    <section className="border-border border-t first:border-t-0">
      <h3 className={cn(MONO_LABEL, "bg-row-alt px-3 py-2")}>
        {title} <span className="tabular-nums">{drivers.length}</span>
      </h3>
      <ul className="striped text-sm">
        {(expanded ? drivers : drivers.slice(0, COLLAPSED_ROWS)).map(
          ({ driverId, reputation, age, racingFor }) => (
            <li key={driverId} className="flex items-center gap-2.5 px-3 py-1 sm:py-1.5">
              <span className="flex min-w-0 flex-1 flex-wrap items-center gap-x-2 gap-y-0.5">
                <MarketDriver driverId={driverId} />
                {racingFor === null ? null : <Tag>still racing for {teamIn(racingFor, year)}</Tag>}
              </span>
              <span className="text-muted-foreground text-xs tabular-nums" title="Age">
                {age}
              </span>
              <Reputation standing={{ opened: reputation, now: reputation }} />
            </li>
          ),
        )}
      </ul>
      {drivers.length <= COLLAPSED_ROWS ? null : (
        <ShowAllButton
          expanded={expanded}
          onToggle={() => {
            setExpanded(!expanded);
          }}
          total={drivers.length}
          collapsed={COLLAPSED_ROWS}
        />
      )}
    </section>
  );
}

/** Who can still be signed for next season: those who have raced, and the junior series. */
export function DriversAvailable({
  year,
  available,
  className,
}: {
  /** The season running. */
  year: number;
  available: NextGridView["available"];
  className?: string;
}) {
  return available.raced.length + available.juniors.length === 0 ? null : (
    <Card {...(className === undefined ? {} : { className })}>
      <CardBand title="Drivers available" />
      <Available title="Without a drive" year={year} drivers={available.raced} />
      <Available title="Junior series" year={year} drivers={available.juniors} />
    </Card>
  );
}
