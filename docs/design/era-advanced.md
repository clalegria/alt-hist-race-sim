# Design: the advanced era

The driver and engine market, in-season events, and the run settings behind the
`era-advanced` mode (`apps/web/src/lib/modes.ts`), plus notes for game mode, which sits on
top of it. Design intent, not a description of code: as parts are built they move to rule
files. Where it sits in the build order is *driver market* in `docs/ROADMAP.md`.

- **DECIDED** — the author's decision.
- **PROPOSED** — a suggested design. Confirm with the author before building on it.
- **OPEN** — unresolved; needs the author before or during implementation.

---

## 1. Scope, modes and how it is built

- **DECIDED** — Two modes share one market:
  - **Simulate an era (advanced)**, an observer mode and built first. No player; the goal
    is a market that produces plausible, legible, interesting narratives.
  - **Game mode**, far future. The player runs one team; it needs mini-games beyond
    contract signing (§10).
- **PROPOSED** — Narrative *emerges* from agents with sane preferences and is never
  scripted (no forced parity, no scripted comebacks). Scripted behaviour becomes
  exploitable or immersion-breaking once a human is inside the market.
- **DECIDED** — **On a branch.** The work lives on the `era-advanced` git branch and
  reaches `main`, which is the live site, in one merge once the whole mode works, UI
  included. Merge `main` into the branch now and then so the two don't drift apart.
- **DECIDED** — **A report before a UI.** Until the UI step of the build order the
  market's output, each year's events in order, the contracts and next season's grid,
  goes to a plain text or bare HTML file, with no thought to the app's pages or look.
  Run settings (§3) are the report's flags until the UI step puts them in the dialog.
- **DECIDED** — The report is `pnpm market <year> [--seed N] [--seasons K]` in
  `tools/market`, writing to a gitignored `tools/market/out/` (`.claude/rules/market.md`);
  `pnpm reputations` writes every season's opening standings there, in one file.

## 2. Architecture

The engine invariants in `CLAUDE.md` apply unchanged: market logic is pure engine code, its
tunable numbers live in `packages/engine/src/market/constants.ts` and are the author's.

- **PROPOSED** — **Separate PRNG substreams.** Market draws (scouting noise, rumours,
  holdouts, poaching, "new challenge" moves, retirements) come from their own streams,
  `deriveSeed(seed, key)` off the year's seed, apart from race noise and DNF rolls;
  otherwise adding one market roll shifts every race after it. Each year's seed is
  already derived from the year before's (`nextSeed`), never from where its races
  stopped.
- **PROPOSED** — **Deterministic event ordering**: pending events and signing turns are
  processed in a fixed, seeded order, or one seed stops reproducing one grid.
- **PROPOSED** — **What is stored and what is derived.** *Stored*, as the record of what
  happened: contracts, signings, sackings, retirements, and values rolled once (contract
  lengths, random retirement ages), never re-rolled on read. *Derived* from result rows
  plus the real career records, per "results are the source of truth": form,
  reservation value.
- **DECIDED** — **Reputation and prestige are per-season checkpoints**: each season's
  from the one before plus that season's results, held on the season's world, never in
  the saved recipe, always rebuildable from results and never edited in place.
- **PROPOSED** — **One decision function per team** ("whom do I pursue, accept, sack,
  renew?"), reading only *visible* information. Game mode replaces the player team's
  function with UI input. Protect this seam; it is the bridge between the two modes.
- **Timing differs between the modes.** Drivers never change mid-season (§4), so in the
  observer mode the market cannot affect the season it runs in: the whole year, market
  events included, can still be simulated up front, each event stamped with its round and
  revealed as *Continue* passes it. Game mode breaks that — a player's round-5 choice
  changes round 6 — so its seasons simulate round by round and a save becomes the seed
  plus the player's decision log.

## 3. Run settings

Chosen before the run starts, like the randomness level, and part of the run's recipe
(`.claude/rules/web-store.md`). The *historical* options read season files after the run has diverged, so they
depend on *what a saved or shared run replays against* (`docs/DECISIONS.md`).

**The first season's teams, the reseat, career events on or off, and random car
development are built first in `era-basic`** as run settings (`.claude/rules/web-run-settings.md`); this mode inherits them.
What follows is only what stays advanced.

- **DECIDED** — **Randomness** keeps its meaning: how chaotic the *races* are. It does not
  touch the market.
- **DECIDED** — **Careers** are built (`.claude/rules/careers.md`) as two advanced-only
  answers: *Driver career events: By adaptability*, the answer the dialog opens on, rolls off seasons and step downs on adaptability instead of the authored ones, and
  a driver at a team other than last season's races his first season below his ratings by
  a random share adaptability caps; *Peak timing*, *Real* (the default) or *Random*, moves
  each peak season and plateau. Their numbers are starting values for the author to judge.
- **DECIDED** — **Retirement** is built (`.claude/rules/market.md`): *random*, the answer
  the dialog opens on, or *historical*. Its numbers are starting values for the
  author to judge in the report.
- **DECIDED** — **Teams**: *Historical*, *The first season's teams* (both built,
  `.claude/rules/teams-and-seats.md`), or an *intermediate* hybrid. Built on team lineage
  (`.claude/rules/team-eras.md`): a team's id is permanent across its names.
- **DECIDED** — **The market is the mode** (`.claude/rules/market.md`): an advanced era
  always starts from the real grid, *Who drives where* is not offered, and there are no
  scenarios on its setup page for now.
- **DECIDED** — **Settings during a run** stay open to read, and only what *Continue* does
  after a race without news can change (`.claude/rules/web-run-settings.md`). More may
  become changeable later.
- **DECIDED** — **Car development**: *historical* or *random* — each year's car a random
  change from the last, built as *Chassis performance* from *previous season's chassis*
  (`.claude/rules/car-performance.md`). Game mode goes much deeper (§10).
- **OPEN** — The intermediate grid mode; which of a season file's data (car and engine
  ratings, calendar, points) still applies once a team or engine pairing no longer
  matches history.

## 4. Information model

- **DECIDED** — Teams never see a driver's true ratings, only (one exception: skill sets
  a new driver's head start, built, `.claude/rules/market.md`):
  - **Reputation** — slow, career-integrated.
  - **Form** — two things, both built (`.claude/rules/market.md`): *reputation so far*,
    reputation building through the season rather than jumping at its end, and
    *disappointment*, losing to the team-mate or falling short of the reputation a
    driver was signed at, which gets a driver dropped.
- **DECIDED** — Form is deliberately car-confounded: a great driver in a bad car beating a
  weak team-mate looks like a mediocre one beating a worse one. The misjudgment is a
  feature.
- **DECIDED** — No car adjustment in reputation or prestige: success in a great car
  counts in full.
- **DECIDED** — Built: a driver without a drive gets over a bad name, a share of the way each
  season back up to what a newcomer of his skill would start at, so one bad year is not the end.
- **DECIDED** — Built: a new team starts level with the weakest backmarkers, however good
  its car, and a team away from the sport fades to that level over 10 years.

## 5. Contracts

- **DECIDED** — At the start, each driver holds a contract of 1–3 seasons, assigned at
  random.
- **DECIDED** — No mid-season driver changes: a driver runs the whole season for the team
  they started it with.
- **DECIDED** — At expiry the team renews or hires someone else.
- **DECIDED** — Contracts can be broken. Observer mode: rarely, and only a clearly bigger
  team poaching from a clearly smaller one. Game mode: a buyout, a budget decision rather
  than a dice roll.
- **DECIDED** — Built (`.claude/rules/market.md`): poaching is an in-season signing like any
  other, much rarer, and only by the top few teams from a clearly smaller one, never from
  one another. Its numbers are starting values for the author to judge in the report.

## 6. The season timeline: the market runs during the season

- **DECIDED** — Next season's grid forms *during* this one. The UI always shows it, with
  open seats for expiring contracts, and events fire as signings happen.

| Phase | What happens (DECIDED) |
|---|---|
| **Early season** | Rumours: teams may enter or fold, drivers may retire. Nothing binding. |
| **Mid-season** | Some rumours come true, some fizzle. First renewals, sackings and retirements. |
| **Mid-late season** | The frenzy. Dominant teams pick first; freed seats cascade down the grid. Power sits with teams; drivers rarely accept less than the best available (long-tenured drivers wanting a new challenge are the exception). |
| **End of season** | Late twists — surprise sackings, retirements, folds — then **everything resolves**. Game mode: several negotiation turns; a player still short of a driver when everyone else is done signs from the unemployed pool. |

- **DECIDED** — Built (`.claude/rules/market-season.md`): no script per phase, only the
  pecking order, a point in the season before which each team signs nobody (top teams first)
  and a **reservation value** on both sides. A driver expects the seat his rank among the
  unsigned gives him, a team the driver its rank among the open seats gives it; each asks a
  premium on top, never past the best partner there is, that falls along an S-curve over the
  share of the season run, below 0 late on; each driver's patience, one draw a season, runs
  his clock fast or slow. The market ticks after every race, so short and long calendars
  follow one curve.
  Retirements and most folds are announced mid-season, so their seats and drivers join the
  cascade; a fold voids the team's contracts for next season. Its numbers are starting
  values for the author to judge in the report.
- **DECIDED** — Sackings stay after the last race while drivers never change mid-season:
  dropping a driver with years left on his contract, then letting him race on, makes no
  sense. A star left with only lesser seats may push one out then. Revisit if mid-season driver changes come.
- **DECIDED** — Built (`.claude/rules/rumours.md`, `.claude/rules/market.md`): rumours of
  moves, retirements, comebacks, folds and new teams; only fold talk, true or false, moves the market
  (drivers shy away), the rest is for the reader; late retirement announcements and
  poaching as the shocks; a long-tenured driver's "new challenge", tenure counting real
  seasons before the run, only for one reputed enough to be sure of a seat, who moves early.
  Numbers: starting values.

## 7. Unemployment and talent supply

- **PROPOSED** — **Rookie supply is its own subsystem**; the market only consumes a list of
  available drivers. Heavy divergence, or a run past 2026, drains the real pool, so
  generated rookies with hidden potential will be needed.
- **DECIDED** — Extra drivers will be added so there is always somebody to hire; until then
  the pool is enough up to 2026, and a team left a driver short races on without him.
- **OPEN** — Where rookies come from (real debutants at their real debut season,
  generated drivers, or both) and how generated ones get ratings and career shapes. Whether form or reputation shift a random retirement.

## 8. Teams and engines

- **DECIDED** — Teams sign contracts with engine manufacturers and can switch, like
  drivers.
- **DECIDED** — A works team is tied to its own engine and never enters the engine market.
- **PROPOSED** — The engine market uses the same pecking order and cascade; a works team is
  a permanently contracted seat.
- **OPEN** — Supply capacity (customer teams per engine), manufacturer preferences
  (prestige, payment, the drivers they back: Honda's Nakajima at Lotus), manufacturers
  entering and leaving across eras. Whether a works team stays inferred from matching
  names, as today, or gets an authored field.
- **DECIDED** — Built (`.claude/rules/market-leans.md`): a team leans toward drivers of
  its own nationality, its base, hiring and renewing, less toward its engine's (never both),
  and a driver toward a team of his. Each is weaker the more of the grid's teams and engines
  share the nationality, and weakens over the years until 1990, then stays.
  Junior partnerships, authored per span: Toro Rosso under Red Bull and Super Aguri
  under Honda (full), Haas under Ferrari (loose, every lean weaker). The junior leans
  toward drivers in their first two seasons, waives the rookie-age penalty and signs
  rookies longer; a full one marks veterans down. Its full senior calls drivers up out of
  their contracts during the season, for next, dropping its weakest for a better-reputed
  one if it has no seat, and keeps the rest from other teams while still interested; the
  junior takes back whom it lets go; other top teams lean away.
  Numbers: starting values.

## 9. Pre-season testing

- **DECIDED** — Built (`.claude/rules/preseason.md`): three days of timesheets before round
  1, the same in every era, and the 6 to 10 strongest media reports on them, at most two a
  team. Only for the reader: no market decision reads them. The reports go by the
  timesheets for speed, reliability and form, and by a blurred look at the real cars for
  long runs, tyre wear and handling, so they are sometimes wrong. Numbers: starting values.
- **DECIDED** — On screen it is a step of its own (§12).

## 10. Game mode (far future, notes only)

- **DECIDED** — It comes after the observer market produces compelling narratives.
- **PROPOSED** — Mini-games are knobs on numbers the engine already reads, not side
  activities: R&D points across chassis racing, qualifying and reliability (and engine,
  for a works team), this season against next; an engine-mode gamble, pace up and
  reliability down; a setup gamble widening or narrowing performance noise; driver pairing,
  rivals or a clear number one; finances as the spine, prize money into R&D into results,
  which also gives smaller teams a lane in the market.
- **OPEN** — Whether the player sees their drivers' true ratings. Truth against the AI's
  reputation and form is a permanent scouting edge; suggested instead: a sharper estimate,
  with better scouting costing money.

## 11. Runaway dominance

- **PROPOSED** — The core failure of decades-long sports sims: best car, best results,
  best drivers, better car, forever. The pecking order amplifies the top on purpose, so
  the dampers are chosen, not discovered: contract locks and ageing (decided), regression
  to the mean in random car development (built: the walk's pull,
  `.claude/rules/car-performance.md`), budget and salary limits (later), divergence
  noise.
- **OPEN** — Which dampers, and how to check them: a multi-season harness in
  `tools/calibrate` reporting dynasty length and how concentrated titles are across teams
  and drivers over thirty-plus seasons.

## 12. UI

- **DECIDED** — **The beats of a year** are built (`.claude/rules/web-routing.md`,
  `.claude/rules/next-grid.md`): testing, the news after each race and the final moves.
- **DECIDED** — **The last authored season has news and a next grid too**, though the run
  cannot go on to it yet: one day a run goes on past the real seasons, with generated
  drivers. Until then that next season keeps the last one's teams, cars and engines.
- **DECIDED** — **Testing** is built (`.claude/rules/preseason.md`): the media reports, then
  the times, nothing of the market.
- **DECIDED** — **News and rumours** shows what is new since the last race, confirmed moves
  and rumours apart, and next season's grid as it stands. A seat is *signed* (green: someone
  holds a contract for next year, staying or arriving), *undecided* (yellow: its driver's
  contract is ending) or *open* (grey: he has signed elsewhere, retired or been let go),
  each with a mark and a word, never colour alone. A season's news stays readable afterwards,
  each page as it stood after its race; only a rumour settled since carries a subtle, muted
  note of how it ended.
- **DECIDED** — **Reputations move with the news page**, after every race. The qualifying, race
  and championship pages show none and do not change.
- **DECIDED** — **Contracts are known from the opening**, but the grid page before the first
  race stays as it is until ratings are hidden (14l).
- **DECIDED** — Built, as data (`.claude/rules/next-grid.md`, `.claude/rules/rumours.md`):
  next season's grid after each race, up to three names for a team's unsettled seats
  (rumours, then *favourites*), talk of a sacking, a new team announcing itself before it
  signs anyone, and a team cutting or adding a car, rumoured and announced as a fold is.
- **DECIDED** — **The silly season must not be boring**: favourites need not be strictly
  plausible, and a few rumours a season are outlandish, most of them false. How many is
  to be balanced once the pages can be read.
- **DECIDED** — A team's own driver who is its first choice is marked *favourite to stay*. A
  driver whose seat for next year has gone is listed without a drive, marked as still racing.
- **DECIDED** — **Reputation is a 1-100 number with a bar**, as driver ratings are drawn, for
  drivers and teams. Later step: a run shows only reputations, and ratings only under a
  *show spoilers* setting.
- **DECIDED** — Hiding ratings covers this mode only; the season and basic era modes have no
  reputations to show instead.
- **OPEN** — What the grid's car and engine ratings become while ratings are hidden.
- **DECIDED** — **Drivers without a drive** are two lists, best reputed first: those who have
  raced, in real life before the run or in it, and the *junior series*. Only those who can
  be signed: not retired, and of an age to be (`canRace`). The app never names the real
  championship.
- **DECIDED** — **Nothing on the grid is edited by hand** in this mode, in any season
  (built): drivers, cars or engines.
- **DECIDED** — **Next season's engines** show from the first race, from the real entry
  lists, until the engine market (§14) exists.
- **DECIDED** — **The page's look**: `docs/style/news-and-rumours.md` and its mockup, a
  starting point to adjust once built.
- **DECIDED** — The new numbers (sacking talk, long shots, favourites, announcements) are
  starting values for the author to judge in the report.
- **PROPOSED** — In game mode a **decision** beat blocks Continue until answered, the button
  turning into "Respond to …"; its top nav entries (Inbox, Market, My team) are rows in
  `lib/areas.ts`, each with an optional unread count.

## 13. Market balance: what is left

- **DECIDED** — Rumours of a new team always come true; that waits for a livelier team
  market.
- **OPEN** — Whether weak drivers still stay too long at one team now that top teams sign
  first and bottom teams last.

## 14. Build order

1. *Historical career records* (`docs/design/career-records.md`): the real figures per
   season and the balance they sum to; the report (§1) starts here, printing it. Built.
2. Market state: contracts, the unemployed pool, stored events; the market substream; the
   report printing them; random 1–3 season contracts at the start. Built.
3. Career records into initial reputation and prestige. Built.
4. An end-of-season-only market: pecking order plus forced resolution, the simplest loop
   that proves the cascade. Built.
5. Form from season results: reputation so far, disappointment, end-of-season sackings.
   Built.
6. Reservation value and its decay; signings spread across the season's phases. Built.
7. The retirement setting and involuntary retirement. Built.
8. The careers setting and `adaptability`. Built.
9. Rumours and late-season shocks. Built.
10. Market balance: the top seat, buy-outs by quality, rookie ages, returns, prestige
    following the car, rumours from close talks. Built.
11. Market balance, part two: the nationality lean and junior partnerships (§8). Built.
12. Pre-season testing, its media reports in the report. Built.
13. Market balance, part three: who signs when, late vacancies, stars without a seat, the
    memory of a sacking, two number ones, champions racing on. Built.
14. The UI (§12), each part a step of its own:
    - 14a. The news page's mockup (`docs/style/news-and-rumours.md`). Built.
    - 14b. New market events, printed in the report: new teams' announcements, car cuts,
      talk of a sacking, long shots. Built.
    - 14c. Next season's grid after each race, as data, printed in the report. Built.
    - 14d. The gate: `revealed()` cuts the market, reputations and test at the cursor, so
      no page can show what has not happened yet; extra cars announced. Built.
    - 14e. The beats: testing, news after each race and the final moves join the timeline,
      with their addresses, *Continue* and the run bar; the pages plain for now. Built.
    - 14f. Starting a run: `era-advanced` turned on in `lib/modes.ts`, its settings in the
      run settings dialog, nothing on the grid editable by hand. Built.
    - 14g. The testing page: the three days' times and the media reports. Built.
    - 14h. The news page's two halves: the news, earlier news, and next season's grid.
    - 14i. The rest of the news page: this season's grid and the standings as views, the
      drivers without a drive, the tabs on a narrow screen.
    - 14j. The end of a season: the page of final moves, then the next grid.
    - 14k. The career records on the existing screens (the era's champions, `era-basic`
      included).
    - 14l. Reputations in place of ratings on every page of a run but the result pages,
      ratings behind *show spoilers*.
15. The engine market and works-team locks.
16. The intermediate grid mode.
17. Rookie supply.
18. The multi-season dominance harness.
19. The branch merges into `main`.
