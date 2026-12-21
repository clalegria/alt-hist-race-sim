---
paths:
  - "packages/engine/src/market/rumours.ts"
  - "tools/market/src/report.ts"
---

# Rumours

The paddock's talk about next season in an advanced era (`seasonRumours`), for the reader.

- **Never read by the market**: no signing, sacking or retirement looks at a rumour. Their
  dice are `rumourRng(seed)`, apart from the market's, so rumours change no outcome. Giving
  them weight is a design change for the author (game mode), not a tweak.
- **Read off what the paddock can see, never what will happen**: turned-down offers and top
  teams' approaches (`TickLog.refusals`, `approaches`), age against the era's youngest
  retirement age, the least prestigious teams, next season's new teams. A real fold or
  retirement nobody saw coming is meant to land unrumoured.
- **Stored, that year's only** (`MarketState.rumours`, cleared by `signGrid`); whether one
  came true and when is derived on read (`rumourOutcome`), never stored.
- **Never talk about a driver who signs at that tick** (the author's call): it's news, so the
  pair draws nothing.
- **Draws in a fixed order**: talks in tick order, once a driver and team a season; then
  retirements, folds and entries, each in id order, stamped early (`earlyShare`).
