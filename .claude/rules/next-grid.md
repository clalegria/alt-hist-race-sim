---
paths:
  - "packages/engine/src/market/nextGrid.ts"
  - "apps/web/src/lib/market.ts"
  - "apps/web/src/lib/reveal.ts"
  - "apps/web/src/lib/news*.ts"
  - "apps/web/src/components/MarketNews.tsx"
  - "tools/market/src/report.ts"
---

# Next season's grid, and what a page may know of the market

How next year's seats stand after each race of an advanced era (`nextGridAfter`, plain data),
and the gate every page reads the market through (`reveal.ts`).

## The gate
- **A page reads `RevealedWorld` for now, `newsAfter(run, year, racesRun)` to look back**, never
  `nextGridAt` or a `World`: neither hands over news the reader has not got to.
- **A race's news belongs to the page after it** (`newsSeen`): the race's own page does not know
  it, reputations included, and the last race's is the final moves, after the summary: its
  round has no news page. A new beat gets its row there.
- **Continue always stops at news with something in it** (`newsStops`, which lists every
  stamped kind: a new one joins `TOLD`); the reader's choice is only about an empty page.
  One passed by still counts as reached, so it can be read later.
- **Every item is worded in `lib/news-lines.ts`**, never on a page.
- **Looking back shows the season as it stood**, but for `KnownRumour.ended`, told once the reader
  has read the news that settled it.
- **Everything of the market is `Withheld` by name**: a new `World` field that knows the future
  joins that list, and `marketSoFar` copies field by field, so retirement ages, next year's
  careers and `longShot` never pass.
- **Finished years are `RacedYear`s**, with no market in the type.

## The grid
- **The gate and the report ask the store's `nextGridAt(world, racesRun)`**; `nextGridOf` adds
  reputations, engines, rookies and the drivers without a drive. Derived on read, never stored.
- **Nothing later than `racesRun` may show**, not even by a gap: the grid is replayed from the
  contracts at the opening (`contractsAtOpening`), as the stored ones already carry their cuts.
  A team that will fold, cut a car or add one reads as racing on, engine and cars, until it says so.
  Known from the first race, on purpose: next season's engines (`era-advanced.md` §12).
- **Favourites are logged by the market** (`TickLog.favourites`, stored on `MarketState`), after
  each tick, drawing nothing, and read by no signing: whom a team scores best among those not
  sure of a clearly better seat (`reach`), each at `teamsPerDriver` teams at most.
- **A team's unsettled seats share one list of names**: its own drivers it has no seat to show
  in, then live rumours, the latest first, then favourites, to `favourites.names` in all.
  A rumour is live until `rumourOutcome` settles it.
- **A comeback is only talk until he signs**: a retired star is never listed without a drive.
