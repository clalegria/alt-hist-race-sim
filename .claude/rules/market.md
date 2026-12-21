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
- **Stored** (`world.market`): contracts, events, `lastTeams`, `since`, `stints` (the first
  year's real ones from `openingStints`), `rumours` (`rumours.md`), retirement's `retired`
  and `retirementAges`, the rolled `careers` (`careers.md`). **Derived on every rebuild**:
  the standings (`reputations`) and the contracted grid (`marketSeats`).
- **Market dice are `marketRng(seed)`, retirement's `retirementRng(seed)`**, never the
  race stream. Every draw is made in id order: nudges (kept all season), renewal draws,
  patience, new challenges, buy-outs and held-back retirements up front, then lengths as
  signed; ages rolled, then give-ups after the fill. A chance of 0 draws nothing.
- **An event's stamp is `afterRace`**, races run before it (0 before race 1): a tick's, or the race count.
- **A year's market is `yearMarket`, called once by `createWorld` and once by the report**,
  both through `marketInputsOf` (which also passes `marketFrom`, `reputationsFrom` on):
  `signGrid`, then `seasonMarket` read after each race (`MarketTick`). Assemble once.
- **A signing during the season clears both bars**: what each side expects (the n-th
  best-reputed free driver, the n-th most prestigious open seat, re-ranked per signing) plus a
  `premium` falling through the season, a driver's clock run by his patience. Owners settle
  at the first tick, retirements at the first past `retirementShare` (a held-back one after
  the last race); folds, sackings (with no mid-season changes a dropped driver would race on)
  and the barless forced fill follow the last race.
- **Poaching is a tick's signing too**, only by the top `topTeams` at that tick, never from
  one another, a `gap` below, and only if the driver's one draw a season makes him
  buyable; else it is an `Approach`. **A new challenge** reads tenure off `stints`; the
  driver's own team never signs him, here or at the end.
- **The year after is seated by contract** (`contractedLineup`, best-reputed first), the
  last step of `baselineSeason`; an unsigned seat races a car short, never history's grid.
- **Next season's teams and car counts** are its season file's, or under *Teams: The first
  season's teams* the first year's (`nextSeasonTeams`), whose fill rule never applies here.
- **Who can race is `canRace`**: the pool's ages, in F1 that real year or not, less
  *Retirement* (`whyOut`); a contracted driver outside it retires, never to return.
  **Owners** (`Team.owners`) hold their own seat a season at a time, freed elsewhere.
- **The turn order, renewal bonus and bars are 1-100 points** on scaled totals, never on a
  part. A shortfall is a constructors' place minus the place in the opening prestige order.
- **Reputation and prestige are one rule a season** (`reputation.ts`), real
  (`openingReputations`) or the run's (`reputationSeason`): `seasonReputations`, never a
  second. A run's pairings add head-to-heads over every weekend both entered, in full,
  scoreless or not (`pairingShare`, `stakeOf`); a real one has points only. The parts
  (results, titles, duels) stay apart in raw points, each fading at its own speed; only
  their total goes on 1-100 (`scaledStanding`). A rookie is read from `Standing.seasons`,
  never a stored flag; his lift scales results and duels, never titles.
- **Disappointment** (`disappointments`, read off `reputationSoFar`, a preview, never a
  checkpoint, until the last round) is 1-100 points: a duel under what the opening reputations
  predicted, plus `Contract.signedAt` (recorded at signing) over its `seasonReadings`.
- **A sacking's odds are full only for an upgrade**, the ranking giving the team a better-reputed
  driver for the seat (`replacementFor`), else `fedUpShare` of them. Drawn only above 0; the
  team never re-signs whom it sacked, and never sacks an owner from his own.
- **Skill is read once, for the head start** (`marketSkill`), the year a driver or team
  first appears. Never read a rating elsewhere in the market: teams judge what they see.
- **`tools/market` runs the app's own era** (`createWorld`, `nextEraWorld`), never its own loop.
