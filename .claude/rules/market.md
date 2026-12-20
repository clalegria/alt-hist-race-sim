---
paths:
  - "packages/engine/src/market/**"
  - "apps/web/src/lib/market.ts"
  - "tools/market/**"
---

# The driver market

The advanced era's market (`packages/engine/src/market`), carried on each `World`.
The unbuilt rest is `docs/design/era-advanced.md`.

- **The market is the mode, never a run setting**: on in an advanced era (`EraInputs.advanced`),
  recorded as `world.market !== null` and the recipe's `advanced`. Every rebuild of a year
  passes it on, and *Who drives where* does not apply (`settingsUnderMarket`).
- **Stored: contracts and events** (`world.market`). **Derived on every rebuild**, never
  in the recipe: the standings after the season (`reputations`) and the grid the contracts
  give the year (`marketSeats`). `marketFrom` and `reputationsFrom`, the year before's, are
  inputs every in-place rebuild passes on. Who is without a drive is `unemployedPool`.
- **Market dice are `marketRng(seed)` only**, never the race stream: the market never
  moves a race. Every draw is made in id order, so none depends on how a list is ordered.
- **An event's stamp is `afterRace`**, the races run before it (0 is before race 1). The
  end of season stamps its moves with the year's race count, on the year that ends.
- **A year's market is `yearMarket`, called once by `createWorld` and once by the report**,
  both through `marketInputsOf`: `signGrid` (the first year's grid as raced, random
  lengths), then `endOfSeason` for the next season. Never assemble its inputs twice.
- **The year after is seated by contract** (`contractedLineup`, best-reputed first): the
  last step of `baselineSeason`. Null, racing the grid as entered, only when a team's
  contracts don't fill it. The run's first year is history's grid.
- **Next season's teams and car counts** are its season file's, or under *Teams: The first
  season's teams* the first year's (`nextSeasonTeams`); that setting's fill rule never
  applies under the market.
- **Who can race next season is the signing pool** (`canRace`): a contracted driver outside
  it retires. **Owner-drivers** (`Team.owners` in `teams.json`) keep their own team's seat,
  one season at a time, and are released elsewhere to take it.
- **The turn order and the renewal bonus are 1-100 points**, added to scaled totals:
  comparing or nudging a whole total on the scale is fine, a part never is. A team's
  shortfall is its constructors' place minus its place in the prestige order it opened with.
- **Reputation and prestige are one rule a season** (`reputation.ts`): the real seasons
  before a run (`openingReputations`) and the run's own (`reputationSeason`, the careers
  files' shape) go through `seasonReputations`, never a second formula. A run's pairings
  also carry head-to-heads, the real ones points only: `pairingShare` reads what is there.
  A run's pairing spans every weekend both entered and counts in full, scoreless or not
  (`stakeOf`); a real one's points stake stays, so the opening standings never move.
  Its parts (results, titles, duels) stay apart, each fading at its own speed.
  The parts are raw points; only their total goes on the 1-100 scale (`scaledStanding`).
  A rookie is read from `Standing.seasons` (seasons with a start), never from a stored flag;
  their lift scales the season's change to results and duels, never the titles.
- **Reputation so far is `reputationSoFar`**: the races so far through `seasonReputations`
  at `seasonConfidence`, each leader holding a `provisionalTitle`. A preview, never a
  checkpoint; after the last round it is the checkpoint, so the two can never disagree.
- **Disappointment** (`disappointments`, built in `yearMarket`) is 1-100 points: a duel
  under what the opening reputations predicted, plus `Contract.signedAt` over the season's
  `seasonReadings`. `signedAt` is recorded at signing, never rebuilt from old standings.
- **A sacking is drawn only when its odds are above 0**, so a mild disappointment moves no
  other draw. The team never re-signs whoever it sacked; an owner is never sacked from his own.
- **Skill is read once, for the head start**, in the year a driver or team first appears
  (aged overall, authored car overall), through `marketSkill`. Never read a rating anywhere
  else in the market: teams judge only what they can see.
- **`tools/market` runs the app's own era** (`createWorld`, then `nextEraWorld`), never a
  loop of its own. Its standings tables (`market`, `reputations`) share `standings.ts`.
