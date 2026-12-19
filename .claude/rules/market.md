---
paths:
  - "packages/engine/src/market/**"
  - "apps/web/src/lib/market.ts"
  - "tools/market/**"
---

# The driver market

The advanced era's market state (`packages/engine/src/market`), carried on each `World`.
The unbuilt rest is `docs/design/era-advanced.md`.

- **The market is the mode, never a run setting**: on in an advanced era (`EraInputs.advanced`),
  recorded as `world.market !== null` and the recipe's `advanced`. Every rebuild of a year
  passes it on, and *Who drives where* does not apply (`settingsUnderMarket`).
- **Stored: contracts and events** (`world.market`), plus `marketFrom`, the year before's, as
  an input. **Derived: who is without a drive** (`unemployedPool`). Never store a pool or a
  counter.
- **Market dice are `marketRng(seed)` only**, never the race stream: the market never
  moves a race. Drivers are signed in id order, so the draws don't depend on grid order.
- **An event's stamp is `afterRace`**, the races run before it (0 is before race 1). There
  are no phase fields: the market's moves are spread across the rounds.
- **`signGrid` is a stand-in** until the end-of-season market: the grid is still history's,
  so a contract can disagree with where its driver raced. The report shows each conflict.
- **Reputation and prestige are one rule a season** (`reputation.ts`): the real seasons
  before a run and the run's own go through `seasonReputations`, never a second formula.
  Its parts (results, titles, duels) stay apart, each fading at its own speed.
  The parts are raw points; only their total goes on the 1-100 scale (`scaledStanding`),
  so never add or compare scaled values part by part.
  A rookie is read from `Standing.seasons` (seasons with a start), never from a stored flag;
  their lift scales the season's change to results and duels, never the titles.
- **Skill is read once, for the head start**, in the year a driver or team first appears
  (aged overall, car overall), through the caller's `SkillOf`. Never read a rating anywhere
  else in the market: teams judge only what they can see.
- **The engine takes plain figures** (`ReputationSeason`), which a careers file already is;
  the caller passes them in. A run's seasons must reach it in the same shape.
- **`tools/market` runs the app's own era** (`createWorld`, then `nextEraWorld`), never a
  loop of its own. Its standings tables (`market`, `reputations`) share `standings.ts`.
