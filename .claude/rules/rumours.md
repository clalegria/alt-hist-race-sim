---
paths:
  - "packages/engine/src/market/rumours.ts"
  - "packages/engine/src/market/folds.ts"
  - "tools/market/src/report.ts"
---

# Rumours

The paddock's talk about next season in an advanced era (`seasonRumours`, `seasonFolds`).

- **The market reads only fold talk** (the author's call): a driver adds `folds.reluctance`
  to his bar for a team it names, from its race on. Fold talk is drawn with the folds before
  the market, on `foldRng(seed)`; every other rumour on `rumourRng(seed)` after it, read by
  nothing, so it changes no outcome. More weight is a design change for the author.
- **Talk is read off what the paddock can see**: turned-down offers, likelier the nearer his
  bar (`talkRange`), top teams' approaches, by their buy-out odds (`TickLog.refusals`,
  `approaches`), age against the era's youngest retirement age, next season's new teams. A
  retirement nobody saw coming lands unrumoured.
- **Fold talk knows the season files**: a team missing next season is talked of at
  `rumourOdds`, before it announces; false talk runs at the era's real folds a season
  (`falseRumours`), shared out from the least prestigious team up (`falloff`).
- **Stored, that year's only** (`MarketState.rumours`, `folds`, cleared by `signGrid`); whether
  one came true and when is derived on read (`rumourOutcome`), never stored.
- **Never talk about a driver who signs at that tick** (the author's call): it's news, so the
  pair draws nothing.
- **Draws in a fixed order**: folds, each folding team's announcement then its talk, then false
  talk, in id order; after the market, talks in tick order, once a driver and team a season,
  then retirements and entries, each in id order, stamped early (`earlyShare`).
