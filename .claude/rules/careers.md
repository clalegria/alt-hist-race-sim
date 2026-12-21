---
paths:
  - "packages/engine/src/market/careers.ts"
  - "apps/web/src/lib/careers.ts"
---

# Rolled careers

An advanced era's *Driver career events: By adaptability* and *Peak timing: Random*.

- **Rolls laid on the pool, never dice in the ageing curve**: `driverPoolOf(settings,
  careers)` puts each driver's rolled peak and events on him (`withCareers`), and
  `ratingsForSeason` reads them as it reads an authored career.
- **Advanced only**: `settingsInForce` drops `peakTiming` and turns *By adaptability* back
  into the authored events; `settingsUnderMarket` keeps both.
- **Rolled once, kept on `MarketState.careers`, never re-rolled.** Peaks at the run's start
  for everyone whose real career had not ended; a year's events before its first race: the
  first year's in `createWorld` (`openingCareers`), every later year's by the market the
  year before, once its contracts are signed (`withNextCareers`).
- **Two streams**, `careersRng(seed, "opening" | "next")`: the first year rolls on both,
  and one key would give its two sets of rolls the same dice. Five draws a driver, id order.
- **A roll reads the season without its own events**: the age, and the aged adaptability
  off the careers so far. The report's `careersBefore` shows the same value.
- **A mover** races for a team other than the one he last raced for in the run
  (`lastTeams`): a return counts, a rookie never, and nobody in the first year.
- **Settling in is one more off season**, in off seasons' units, kept apart in
  `RolledEvents.settling` so the report can tell the two apart.
- **The author's calls**: retirement ages never read the rolled peak, and adaptability
  keeps no weight in the overall.
- **A newcomer's head start** (`marketSkill`) is his overall that season, never his peak, on
  the run's pool inside the run; `openingReputations` (real seasons) keep the authored one.
