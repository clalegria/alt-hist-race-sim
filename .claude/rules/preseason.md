---
paths:
  - "packages/engine/src/preseason/**"
  - "apps/web/src/lib/preseason.ts"
  - "apps/web/src/lib/testing-times.ts"
  - "apps/web/src/components/TestingPage.tsx"
---

# Pre-season testing

The advanced era's test before round 1 (`World.preseason`): timesheets and media reports.

- **Only for the reader**: on its own stream (`preseasonRng`), and no race, signing or
  sacking may read it.
- **A day is `simulateRace`**, dry, at round 1's progress: its qualifying score is the pace
  and its mechanical failures are the trouble. Never a second pace or breakdown formula.
- **The same in every era**: `preseasonConstants` swaps the season's retirement factor for
  the neutral one. The *Breakdowns* setting still applies.
- **The whole field is simulated every day, with a fixed number of draws a car**, and those
  sitting out are dropped after, so who runs changes nobody else's day.
- **The handicap is part the team's plan for the week, part each car's day** (`planShare`).
  A crawl adds to it, and so may pass its most.
- **A crawl is known by its laps** (`crawlLaps`, which must stay below `laps.min`): its time
  is on the sheet, but no report reads it for pace.
- **Times are gaps**, to the day's best, and that to the week's: the model has no lap times.
- **What a report goes by**: the timesheets for pace, laps and form; the blurred real
  ratings (`media.blur`) only for what a timesheet can't show (long runs, tyre wear,
  handling). A driver's form is his times against his team-mate's plus this year's dips.
- **Reports compete on one scale**, standard deviations from the grid, with one story a
  topic for a team, so two never contradict each other.
- **A report is a fact** (`MediaReport`: a kind and whom it is about); whoever shows it words
  it, and never shows the truth beside it.
- **The page is the reports, then one timesheet at a time**: everyone's best of the week
  (`weekBests`, derived on read), then each day. It always opens on the best times.
- **A breakdown is never named on screen**: a car shows few laps, or *No time*.
- **It is browsed like any session**: the rounds menu, the calendar (a row above round 1,
  never counted as a round) and the steps to the years either side.
- **A new signing** is read off `formerTeams`: his latest team is another one. A rookie is
  never one.
