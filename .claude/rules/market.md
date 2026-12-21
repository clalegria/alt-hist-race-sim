---
paths:
  - "packages/engine/src/market/**"
  - "apps/web/src/lib/market.ts"
  - "tools/market/**"
---

# The driver market

The advanced era's market on each `World`; the unbuilt rest is `docs/design/era-advanced.md`.

- **The market is the mode, never a run setting**: `EraInputs.advanced`, recorded as
  `world.market !== null`; every rebuild passes it on; *Who drives where* is off under it.
- **Stored** (`world.market`): contracts, events, `lastTeams`, `since`, `stints`, `formerTeams` (the
  first year's real: `openingStints`, `openingFormerTeams`), `rumours` and `folds` (`rumours.md`),
  `retired`, `retirementAges`, rolled `careers`. **Derived**: `reputations`, `marketSeats`.
- **Market dice are `marketRng(seed)`, retirement's `retirementRng(seed)`**, never the
  race stream. Every draw is made in id order: nudges (kept all season), renewal draws, patience,
  new challenges, buy-outs and held-back retirements up front, then lengths as signed; ages
  rolled, then give-ups. A chance of 0 draws nothing. A stamp, `afterRace`, counts races before it.
- **A year's market is `yearMarket`, called once by `createWorld` and once by the report**,
  both through `marketInputsOf` (which also passes `marketFrom`, `reputationsFrom` on):
  `signGrid`, then `seasonMarket` read after each race (`MarketTick`). Assemble once.
- **A signing during the season clears both bars**: what each side expects (the n-th best-reputed
  free driver, the n-th most prestigious open seat, re-ranked per signing) plus a falling
  `premium`, a driver's clock run by his patience; a team's premium never lifts its bar past the
  best score free to join it. A team scores a never-started driver young for his era lower
  (`rookiePenalty`); a driver asks more of a former team (`returnReluctance`). One released at a
  tick waits for the next. Owners settle at the first tick, retirements at the first past
  `retirementShare` (held back: after the last race), then late folds, sackings, the barless fill.
- **Poaching is a tick's signing too**: by the top `topTeams` only, never from one another,
  from a `gap` below, if the driver's one draw a season is under the `buyoutOdds` of his lead
  over the best free driver; else an `Approach`. **A new challenge** reads tenure off
  `stints`; his own team never signs him, here or at the end.
- **The year after is seated by contract** (`contractedLineup`, in `baselineSeason`); an
  unsigned seat races a car short, never history's grid.
- **Next season's teams and car counts** are its season file's, or under *Teams: The first
  season's teams* the first year's (`nextSeasonTeams`), whose fill rule never applies here.
  **A team missing from them folds** (`seasonFolds`, `foldRng`, before the market): it signs as
  usual until it announces, then its next-season contracts are released. Fold talk raises bars.
- **Who can race is `canRace`**: the pool's ages, in F1 that real year or not, less *Retirement*
  (`whyOut`); a contracted driver outside it retires for good. **Owners** (`Team.owners`) hold
  their own seat a season at a time, freed elsewhere.
- **The turn order, renewal bonus and bars are 1-100 points** on scaled totals, never on a
  part. A shortfall is a constructors' place minus the place in the opening prestige order.
- **Reputation and prestige are one rule a season** (`reputation.ts`), real
  (`openingReputations`) or the run's (`reputationSeason`): `seasonReputations`, never a
  second. A run's pairings add head-to-heads over every weekend both entered, scoreless or
  not (`pairingShare`, `stakeOf`); a real one has points only. The parts (results, titles,
  duels) fade apart in raw points; only their total goes on 1-100 (`scaledStanding`). A
  rookie is read from `Standing.seasons`; his lift scales results and duels, never titles.
  Mid-season a team's results part runs on `teamConfidence`, the rest on `seasonConfidence`.
- **Disappointment** (`disappointments`, read off `reputationSoFar`, a preview, never a
  checkpoint, until the last round) is 1-100 points: a duel under what the opening reputations
  predicted, plus `Contract.signedAt` (recorded at signing) over its `seasonReadings`.
- **A sacking's odds are full only for an upgrade**, the ranking giving the team a better-reputed
  driver for the seat (`replacementFor`), else `fedUpShare` of them. Drawn only above 0; the
  team never re-signs whom it sacked, and never sacks an owner from his own.
- **Skill is read once, for a newcomer's head start** (`marketSkill`): teams judge what they see.
- **`tools/market` runs the app's own era** (`createWorld`, `nextEraWorld`), never its own loop.
