---
paths:
  - "packages/engine/src/market/**"
  - "apps/web/src/lib/market.ts"
  - "tools/market/**"
---

# The driver market

The advanced era's market on each `World`; how a season's seats are signed is
`market-season.md`, the unbuilt rest `docs/design/era-advanced.md`.

- **The market is the mode, never a run setting**: `EraInputs.advanced`, recorded as
  `world.market !== null`; every rebuild passes it on; *Who drives where* is off under it.
- **Stored** (`world.market`): contracts, events, `lastTeams`, `since`, `stints`, `formerTeams` (the
  first year's real: `openingStints`, `openingFormerTeams`), `rumours`, `folds`, `entries`, `carCuts`, `extraCars` and
  `favourites` (`rumours.md`, `next-grid.md`), `retired`, `retirementAges`, `racedOn`, `comebacks`, rolled `careers`. **Derived**: `reputations`, `marketSeats`.
- **Market dice are `marketRng(seed)`, retirement's `retirementRng(seed)`**, never the
  race stream. Every draw is made in id order: nudges (kept all season), renewal draws, patience,
  new challenges, buy-outs, pay-offs, held-back retirements and openings up front, then lengths
  as signed; ages rolled, then racing on, comebacks, give-ups. A chance of 0 draws nothing. A stamp,
  `afterRace`, counts races before it.
- **A year's market is `yearMarket`, called once by `createWorld` and once by the report**,
  both through `marketInputsOf` (which also passes `marketFrom`, `reputationsFrom` on):
  `signGrid`, then `seasonMarket` read after each race (`MarketTick`). Assemble once.
- **The year after is seated by contract** (`contractedLineup`, in `baselineSeason`); an
  unsigned seat races a car short, never history's grid.
- **Next season's teams and car counts** are its season file's (past the last, that one's), or
  under *Teams: The first season's teams* the first year's (`nextSeasonTeams`), whose fill rule never applies here.
  **A team missing from them folds** (`seasonFolds`, `foldRng`, before the market): it signs as
  usual until it announces, then its next-season contracts are released. **One with fewer cars
  or more** (`seasonCarCuts`, `seasonExtraCars`) signs for this season's (`carsEntered`) until it
  announces, then releases whoever no longer fits or signs for the new seat.
- **Who can race is `canRace`**: the pool's ages, in F1 that real year or not, less *Retirement*
  (`whyOut`): a rolled age decides alone, past the pool's oldest too. A contracted driver outside
  it retires. One due to stop may race on instead (`raceOn`), likelier the nearer the
  front: it raises his stored age, so settle it before anything reads who can race. **Owners**
  (`Team.owners`) hold their own seat a season at a time.
- **A retired star may come back, once** (`seekComebacks`, *random* retirement only): off
  `retired` for the market, so he signs like any free driver, then `settleComebacks` retires
  him again as he was if nobody holds him. Until the season he comes back for, `canRace`
  still says no.
- **The turn order, renewal bonus and bars are 1-100 points** on scaled totals, never on a
  part. A shortfall is a constructors' place minus the place in the opening prestige order.
- **Reputation and prestige are one rule a season** (`reputation.ts`), real
  (`openingReputations`) or the run's (`reputationSeason`): `seasonReputations`, never a
  second. A run's pairings add head-to-heads over every weekend both entered, scoreless or
  not (`pairingShare`, `stakeOf`); a real one has points only. The parts (results, titles,
  duels) fade apart in raw points, and a driver away rises only
  back towards a newcomer's start for his skill now (`recovered`, the author's call); only the
  total goes on 1-100 (`scaledStanding`). **A new team starts level with the weakest** (`newTeam`, the
  `seasonFloor`), whatever its car, and one away fades to that over `forgottenAfter` seasons
  (`afterAway`, `Standing.away`; both the author's call). A rookie (`Standing.seasons`) has results and duels lifted, never titles.
  Mid-season a team's results part runs on `teamConfidence`, the rest on `seasonConfidence`.
- **Disappointment** (`disappointments`, read off `reputationSoFar`, a preview, never a
  checkpoint, until the last round) is 1-100 points: a duel under what the opening reputations
  predicted, plus `Contract.signedAt` (recorded at signing) over its `seasonReadings`.
- **Skill is read once, for a new driver's head start** (`marketSkill`), and the first grid of
  all's teams, which nothing else ranks: teams judge what they see.
- **`tools/market` runs the app's own era** (`createWorld`, `nextEraWorld`), never its own loop.
