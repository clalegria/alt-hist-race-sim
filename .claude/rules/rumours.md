---
paths:
  - "packages/engine/src/market/rumours.ts"
  - "packages/engine/src/market/folds.ts"
  - "packages/engine/src/market/entries.ts"
  - "tools/market/src/report.ts"
---

# Rumours

The paddock's talk about next season in an advanced era (`seasonRumours`, `seasonFolds`,
`seasonCarCuts`, `seasonExtraCars`, `seasonEntries`, `sackTalk`, `longShots`).

- **The market reads only fold talk** (the author's call): a driver counts a team it
  names `folds.reluctance` less, from its race on, so it loses him only to a comparable seat.
  Fold talk is drawn with the folds before the market, on `foldRng(seed)`; every other rumour
  is read by nothing, on a stream of its own per kind, so it changes no outcome. More weight is a
  design change for the author.
- **Talk is read off what the paddock can see**: turned-down offers, likelier the nearer his
  bar (`talkRange`), top teams' approaches, by their buy-out odds, a team sounding him out
  before it signs anyone (`TickLog.refusals`, `approaches`, `soundings`), a driver's age,
  likelier the older in his era's retirement ages, a retired star who could come back,
  likelier if he is looking for a drive. A retirement nobody saw coming lands unrumoured.
- **Talk of a sacking is loud, most of it false** (the author's call): one draw a season for each
  driver held into next year, never an owner, surfacing at the first race his
  `disappointments` so far pass it.
- **Long shots are the exception, made up on purpose** (the author's call: no boring silly
  season), a few a season. `longShot` is for the report; never tell the reader.
- **A new team announces before its first signing**, on a race drawn once the market has run,
  so it moves nothing; an owner-driver's team announces with his signing. Nobody is linked
  with it before it is talked of or announced (`heardOf`).
- **Fold talk knows the season files**: a team missing next season is talked of at
  `rumourOdds`, before it announces; false talk runs at the era's real folds a season
  (`falseRumours`), shared out from the least prestigious team up (`falloff`). **Car cuts**
  and **extra cars** share the rule (`announcements`), with no false talk once two cars are
  mandatory; that of an extra car names only teams running fewer than the biggest.
- **Stored, that year's only** (`MarketState.rumours`, `folds`, `entries`, `carCuts`, `extraCars`, cleared by
  `signGrid`); whether
  one came true and when is derived on read (`rumourOutcome`), never stored.
- **Never talk about a driver who signs at that tick** (the author's call): it's news, so the
  pair draws nothing.
- **Draws in a fixed order**: folds, each folding team's announcement then its talk, then false
  talk, in id order; after the market, talks in tick order, once a driver and team a season,
  then retirements and comebacks, each in id order, stamped early (`earlyShare`).
