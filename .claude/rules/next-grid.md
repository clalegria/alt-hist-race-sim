---
paths:
  - "packages/engine/src/market/nextGrid.ts"
  - "apps/web/src/lib/market.ts"
  - "tools/market/src/report.ts"
---

# Next season's grid

How next year's seats stand after each race of an advanced era (`nextGridAfter`, plain data).

- **Pages and the report ask the store's `nextGridAt(world, racesRun)`**; `nextGridOf` adds
  reputations, engines, rookies and the drivers without a drive. Derived on read, never stored.
- **Nothing later than `racesRun` may show**, not even by a gap: the grid is replayed from the
  contracts at the opening (`contractsAtOpening`), as the stored ones already carry their cuts.
  A team that will fold or cut a car reads as racing on, engine and cars, until it says so.
  Known from the first race, on purpose: next season's engines (`era-advanced.md` §12).
- **Favourites are logged by the market** (`TickLog.favourites`, stored on `MarketState`), after
  each tick, drawing nothing, and read by no signing: whom a team scores best among those not
  sure of a clearly better seat (`reach`), each at `teamsPerDriver` teams at most.
- **A team's unsettled seats share one list of names**: its own drivers it has no seat to show
  in, then live rumours, the latest first, then favourites, to `favourites.names` in all.
  A rumour is live until `rumourOutcome` settles it.
- **A comeback is only talk until he signs**: a retired star is never listed without a drive.
