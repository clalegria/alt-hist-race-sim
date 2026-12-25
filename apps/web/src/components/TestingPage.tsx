import type { PreseasonTest } from "@alt-hist/engine";
import { useId, useMemo, useState } from "react";
import { formatSeconds } from "../lib/format.js";
import { mediaLine } from "../lib/news-lines.js";
import { type WeekBest, weekBests } from "../lib/testing-times.js";
import { cn } from "../lib/utils.js";
import { DriverName } from "./DriverName.js";
import { useTeamNameIn } from "./EntryNames.js";
import { NewsList } from "./NewsList.js";
import { PageHeading } from "./PageHeading.js";
import { DriverHistory, HISTORY_FILL } from "./SeasonHistory.js";
import { Tabs, tabIds } from "./Tabs.js";
import { TeamCar } from "./TeamCar.js";
import { Card, CardBand } from "./ui/card.js";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TablePosition,
  TableRow,
} from "./ui/table.js";

/** Pre-season testing: what the media made of it, then the times. */
export function TestingPage({
  year,
  rounds,
  test,
}: {
  year: number;
  rounds: number;
  test: PreseasonTest;
}) {
  const teamIn = useTeamNameIn();
  return (
    <div className="flex flex-col gap-6">
      <header>
        <PageHeading title={`${year} testing`} sub={`Before round 1 of ${rounds}`} />
      </header>
      <NewsList
        title="Media reports"
        items={test.reports.map((report) => ({
          text: mediaLine(report, year, teamIn),
          teamId: report.teamId,
        }))}
        none="Nothing stood out."
      />
      <TestTimes test={test} />
    </div>
  );
}

/**
 * The timesheets, one at a time so the names fit: everyone's best of the week,
 * then each day. Every panel is rendered and the ones not chosen are `hidden`,
 * so each tab always has the panel it names.
 */
function TestTimes({ test }: { test: PreseasonTest }) {
  const idPrefix = useId();
  const [selected, setSelected] = useState("best");
  const bests = useMemo(() => weekBests(test), [test]);
  const sheets = [
    { key: "best", label: "Best times", table: <TimesTable rows={bests} /> },
    ...test.days.map((day, index) => ({
      key: `day-${index + 1}`,
      label: `Day ${index + 1}`,
      table: <TimesTable rows={day.runs} />,
    })),
  ];
  return (
    <Card>
      <CardBand title="Times">
        <Tabs label="Times" panels={{ items: sheets, selected, idPrefix, onPick: setSelected }} />
      </CardBand>
      {sheets.map(({ key, table }) => {
        const ids = tabIds(idPrefix, key);
        return (
          <div
            key={key}
            role="tabpanel"
            id={ids.panel}
            aria-labelledby={ids.tab}
            hidden={key !== selected}
          >
            {table}
          </div>
        );
      })}
    </Card>
  );
}

/** One row of a timesheet; `day` only on the week's bests, which say when each was set. */
type TimesRow = Pick<WeekBest, "driverId" | "teamId" | "gap" | "laps"> & {
  readonly day?: number | null;
};

const CELL = "px-1.5 sm:px-3";
/** The position block, a step narrower on a phone, where every pixel goes to the name. */
const POSITION = "w-8 min-w-8 sm:w-10 sm:min-w-10";
/** The day a best was set, which a phone drops for the name: each day has its own tab. */
const DAY = "hidden sm:table-cell";
const FIGURE = cn(CELL, "text-right tabular-nums");

/** A timesheet: fastest first, then whoever set no time. */
function TimesTable({ rows }: { rows: readonly TimesRow[] }) {
  const withDay = rows.some(({ day }) => day !== undefined);
  return (
    <Table>
      <TableHeader>
        <TableRow className="hover:bg-transparent">
          <TableHead className={cn(POSITION, "px-0 text-center")}>Pos</TableHead>
          <TableHead className={CELL}>Driver</TableHead>
          <TableHead className="hidden sm:table-cell" />
          <TableHead className={cn(CELL, "text-right")}>Gap</TableHead>
          {withDay ? <TableHead className={cn(CELL, DAY, "text-right")}>Day</TableHead> : null}
          <TableHead className={cn(CELL, "text-right")}>Laps</TableHead>
        </TableRow>
      </TableHeader>
      <TableBody>
        {rows.map(({ driverId, teamId, gap, laps, day }, place) => (
          <TableRow key={driverId}>
            <TablePosition className={cn(POSITION, gap === null && "text-muted-foreground")}>
              {gap === null ? "—" : place + 1}
            </TablePosition>
            {/* The name takes the slack and shortens to fit it. */}
            <TableCell className={cn(CELL, "w-full max-w-0")}>
              <span className="flex min-w-0">
                <DriverHistory driverId={driverId} className={HISTORY_FILL}>
                  <DriverName driverId={driverId} teamId={teamId} badge tight />
                </DriverHistory>
              </span>
            </TableCell>
            <TableCell className="hidden sm:table-cell">
              <TeamCar teamId={teamId} />
            </TableCell>
            <TableCell className={cn(FIGURE, gap === null && "text-muted-foreground")}>
              {gap === null ? "No time" : place === 0 ? "Fastest" : formatSeconds(gap)}
            </TableCell>
            {withDay ? <TableCell className={cn(FIGURE, DAY)}>{day ?? "—"}</TableCell> : null}
            <TableCell className={FIGURE}>{laps}</TableCell>
          </TableRow>
        ))}
      </TableBody>
    </Table>
  );
}
