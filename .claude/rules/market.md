---
paths:
  - "packages/engine/src/market/**"
  - "apps/web/src/lib/market.ts"
  - "tools/market/**"
---

# The driver market

The advanced era's market (`packages/engine/src/market`) on each `World`; the unbuilt rest
is `docs/design/era-advanced.md`.

- **The market is the mode, never a run setting**: on in an advanced era (`EraInputs.advanced`),
  recorded as `world.market !== null` and the recipe's `advanced`. Every rebuild of a year
  passes it on, and *Who drives where* does not apply (`settingsUnderMarket`).
- **Stored: contracts and events** (`world.market`). **Derived on every rebuild**, never
  in the recipe: the standings after the season (`reputations`) and the grid the contracts
  give the year (`marketSeats`). `marketFrom` and `reputationsFrom`, the year before's, are
  inputs every in-place rebuild passes on. Who is without a drive is `unemployedPool`.
- **Market dice are `marketRng(seed)` only**, never the race stream: the market never
  moves a race. Every draw is made in id order, so none depends on how a list is ordered:
  nudges (kept all season), renewal draws and patience up front, then lengths as signed.
- **An event's stamp is `afterRace`**, the races run before it (0 is before race 1), on the
  year it happened in: a tick's moves carry the tick's, the end's the year's race count.
- **A year's market is `yearMarket`, called once by `createWorld` and once by the report**,
  both through `marketInputsOf`: `signGrid` (the first year's grid as raced), then
  `seasonMarket`, read after each race (`MarketTick`, the last as the end). Assemble once.
- **A signing during the season clears both bars**: what each side expects (the n-th
  best-reputed free driver, the n-th most prestigious open seat, re-ranked per signing) plus a
  `premium` falling through the season, a driver's clock run by his patience. Owners settle
  at the first tick, retirements at the first past `retirementShare`; folds, sackings (on
  purpose: with no mid-season changes a dropped driver would race on) and the barless forced
  fill follow the last race.
- **The year after is seated by contract** (`contractedLineup`, best-reputed first): the
  last step of `baselineSeason`. Null, racing the grid as entered, only when a team's
  contracts don't fill it. The run's first year is history's grid.
- **Next season's teams and car counts** are its season file's, or under *Teams: The first
  season's teams* the first year's (`nextSeasonTeams`); that setting's fill rule never
  applies under the market.
- **Who can race next season is the signing pool** (`canRace`); a contracted driver outside
  it retires. **Owners** (`Team.owners`) hold their own seat a season at a time, freed elsewhere.
- **The turn order, renewal bonus and bars are 1-100 points** on scaled totals, never on a
  part. A shortfall is a constructors' place minus the place in the opening prestige order.
- **Reputation and prestige are one rule a season** (`reputation.ts`): the real seasons
  (`openingReputations`) and the run's (`reputationSeason`) go through `seasonReputations`,
  never a second formula. A run's pairings add head-to-heads over every weekend both entered,
  in full, scoreless or not (`pairingShare`, `stakeOf`); a real one has points only. The
  parts (results, titles, duels) stay apart in raw points, each fading at its own speed;
  only their total goes on 1-100 (`scaledStanding`). A rookie is read from
  `Standing.seasons`, never a stored flag; his lift scales results and duels, never titles.
- **Disappointment** (`disappointments`, read off `reputationSoFar`, a preview, never a
  checkpoint, until the last round) is 1-100 points: a duel under what the opening reputations
  predicted, plus `Contract.signedAt` (recorded at signing) over its `seasonReadings`.
- **A sacking's odds are full only for an upgrade**, the ranking giving the team a better-reputed
  driver for the seat (`replacementFor`), else `fedUpShare` of them. Drawn only above 0; the
  team never re-signs whom it sacked, and never sacks an owner from his own.
- **Skill is read once, for the head start** (`marketSkill`), the year a driver or team
  first appears. Never read a rating elsewhere in the market: teams judge what they see.
- **`tools/market` runs the app's own era** (`createWorld`, then `nextEraWorld`), never a
  loop of its own. Its standings tables (`market`, `reputations`) share `standings.ts`.
