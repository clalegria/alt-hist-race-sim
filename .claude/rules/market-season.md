---
paths:
  - "packages/engine/src/market/seasonMarket.ts"
  - "packages/engine/src/market/constants.ts"
  - "tools/market/**"
---

# The season's signings

How next season's seats are signed, race by race and after the last one (`seasonMarket`; `market.md`).

- **A team signs nobody before its opening** (`openingShare`): early for the top of the
  prestige order, late for the bottom, with a spread wide enough that a top team is sometimes
  late and a lesser one early (the author's call). Until then it only sounds out whom it would
  sign (`TickLog.soundings`); its renewals, pay-offs and call-ups wait too; owners, an
  answer and a new challenge (below) don't. An
  opening past the last tick is the end's fill.
- **A signing clears both bars, each what that side could really get**: the team's, its own
  value (`scorer`, without the renewal bonus) of the n-th best free driver who would join it;
  the driver's, the prestige of the n-th best open seat he could take, less his reluctance
  toward that team (`returnReluctance`, fold talk), more his nationality's lean (`market-leans.md`). Re-ranked per signing. A partner either
  side could not sign must never set a bar: its seat would stay open for him.
- **A falling `premium` tops both bars, capped at the best partner there is**, so the best
  driver and best seat agree at once and the openings, not the premiums, set the timing. A
  driver's clock runs by his patience.
- **A driver's own team answers an offer** (`answering`) as a rival is about to sign him, open or
  not, if it wants him most: he stays when its prestige, lifted by its championship place now
  (`MarketTeam.place`, `answer`), matches the rival's. Prestige alone lags a season going well.
- **A top driver at a top team signs on `starDeals` lengths**, never the opening contracts.
- **One released at a tick waits for the next.** Owners settle at the first tick, retirements
  at the first past `retirementShare` (held back: after the last race).
- **Poaching is a tick's signing too**: by the top `topTeams` only, never from one another,
  from a `gap` below, if the driver's one draw a season is under the `buyoutOdds` of his lead
  over the best free driver; else an `Approach`. **A pay-off** (`payOffWeakest`) is a full top
  team's: its weakest held driver for a far better free one, scored so and better reputed
  (`leadFrom`), as only its own driver's score carries disappointment. Poaching compares
  scores alone. **A takeover** (`takeOverWeakest`) is a full senior's pay-off for its junior's
  best driver, contracted there or not, at any prestige, its odds on reputation alone
  (`takeoverOdds`), on the same draw; a newcomer not yet racing for the senior is safe.
- **A new challenge** (tenure off `stints`) is only for the grid's `topShare` by reputation, sure
  of a seat, never an owner, and never at a team he has won a title with. He moves early: any team
  may sign him from `movesFrom`; unsigned at `givesUp`, he drops it (all the author's calls).
- **`willJoin` bars a team from whom it let go this season** and who wants out, here or at
  the end; in later seasons it is a mark-down (`memory`, `market-leans.md`).
- **After the last race, in order**: late folds and retirements, sackings for disappointment,
  the top teams' open seats, pushing out, the barless fill.
- **A top team's late vacancy raids**: targets best first, each on the draw he had all season;
  if all fail, the last one `clearLead` over the best free driver comes anyway. The team
  raided has the barless fill to replace him.
- **A sacking's odds are full only for an upgrade**, the ranking giving the team a better-reputed
  driver for the seat, one it is sure to buy out included (`replacementFor`), else
  `fedUpShare`, and none for the best-reputed driver who raced for it; never an owner from his own team.
- **Pushing out** (`pushOutOdds`, on top of the `sackOdds`): a free driver whose every open
  seat is at a lesser team takes the seat of one far below him, disappointing or not, just
  renewed or not, but **never one newly hired from another team** (the author's call). The
  team signs him in the same move. Sackings share one draw a driver, so asking again after
  each push-out never re-rolls.
