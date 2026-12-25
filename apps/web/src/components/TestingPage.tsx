import type { PreseasonTest, TestDay } from "@alt-hist/engine";
import { formatSeconds } from "../lib/format.js";
import { mediaLine } from "../lib/news-lines.js";
import { DriverName } from "./DriverName.js";
import { useTeamNameIn } from "./EntryNames.js";
import { NewsList } from "./NewsList.js";
import { PageHeading } from "./PageHeading.js";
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

/** Pre-season testing: what the media made of it, and each day's times. Plain for now. */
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
        lines={test.reports.map((report) => mediaLine(report, year, teamIn))}
        none="Nothing stood out."
      />
      <div className="grid gap-6 lg:grid-cols-3 lg:items-start">
        {test.days.map((day, index) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: a day is its position.
          <DayTimes key={index} number={index + 1} day={day} />
        ))}
      </div>
    </div>
  );
}

/** One day's timesheet: fastest first, then whoever set no time. */
function DayTimes({ number, day }: { number: number; day: TestDay }) {
  return (
    <Card>
      <CardBand title={`Day ${number}`} />
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead className="px-0 text-center">#</TableHead>
            <TableHead>Driver</TableHead>
            <TableHead className="text-right">Gap</TableHead>
            <TableHead className="text-right">Laps</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {day.runs.map(({ driverId, teamId, gap, laps }, place) => (
            <TableRow key={driverId}>
              <TablePosition>{gap === null ? "–" : place + 1}</TablePosition>
              {/* The name takes the slack and shortens to fit it. */}
              <TableCell className="w-full max-w-0">
                <DriverName driverId={driverId} teamId={teamId} tight />
              </TableCell>
              <TableCell className="text-right tabular-nums">
                {gap === null ? "No time" : place === 0 ? "Fastest" : formatSeconds(gap)}
              </TableCell>
              <TableCell className="text-right tabular-nums">{laps}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Card>
  );
}
