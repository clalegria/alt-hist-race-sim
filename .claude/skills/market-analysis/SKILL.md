---
name: market-analysis
description: Analyse a `pnpm market` run report (tools/market/out/<year>.txt) — check what the author flags as odd against real history across the whole run, trace each one back to the market rule that produced it, and replay a season to see the bars, picks and refusals behind a single signing. Use this whenever the author points at a market run, a market output or report, asks why a driver signed somewhere, why a rumour, buy-out, sacking or title happened, whether the market is realistic or balanced, or wants an advanced-era run "looked at", even if they don't say "analyse".
---

# Analyse a market run and trace its oddities

The author flags what looks wrong; a flag is a lead, never a verdict. Test each against
the whole run and against real history, find the rule behind it, then report. Nothing
here changes code or numbers: the fix is the author's decision (`CLAUDE.md`).

## 1. Locate and parse
- The report the author names or has open, else the newest in `tools/market/out/`. Its
  first `==== <year> (seed N)` block's seed is the run's `--seed`. Don't regenerate it
  unless asked.
- Parse into JSON in the scratchpad (never in the repo), then run the baseline checks:
  ```
  node .claude/skills/market-analysis/scripts/parse.mjs tools/market/out/<year>.txt <scratch>/run.json
  node .claude/skills/market-analysis/scripts/analyse.mjs <scratch>/run.json . [section ...]
  ```
  Sections: `rookies` (age spread per decade against real debuts), `gaps` (on/off/on
  careers), `returns` (former and title teams against the real grids), `prestige` (against
  the constructors' order), `moves` (where the top 6 go), `rumours` (outcome by kind and
  source), `opportunities` (buy-outs and new challenges against their odds, read off
  `constants.ts`), `stacking` (two top-5 drivers at a top-4 team, hired or already
  together; the real side reads `pnpm reputations`' file:
  rerun it if the reputation rules changed since), `timing` (when seats are settled,
  by prestige), `late` (top seats opening after the last race), `retirements` (by
  championship place).

## 2. Each flag: is it real?
- Count it across every season and set it beside the real baseline from `packages/data`
  (`drivers.json`, `seasons/*.json`). "It happened once" is not a finding; "N against a
  real M" is. Judge spreads, not one cutoff (rookie ages over every age band).
- Say plainly when the data does not bear a flag out (it did not for "returns" overall),
  and what part of it does (title-team returns).

## 3. Trace it to the rule
- Read the report's section for the season (`grep -n "^==== <year>"`), its events,
  contracts, rumours and pecking order, then the engine module behind it
  (`packages/engine/src/market/`, `apps/web/src/lib/market.ts`) and the constants, with
  file:line. `.claude/rules/market.md`, `market-season.md`, `market-leans.md` and `rumours.md` say how
  the pieces fit.
- For one signing, replay the season. `trace.ts` prints every pick with both bars, the
  prestige at signing and who was passed over, plus refusals and approaches per tick and
  the year's car and driver ratings:
  ```
  cp .claude/skills/market-analysis/scripts/trace.ts tools/market/src/_trace.ts
  cd tools/market && npx tsx src/_trace.ts <start> <year> --seed N --driver "Name" --team <id> --ratings "A;B"
  rm src/_trace.ts
  ```
  First check the replay matches the report (the same signing after the same race). It
  replays to explain a case, never to check what a constant should be.
- Ratings it prints are the authored careers; the run rolls its own, so quote them as
  approximate.

## 4. Report
Per flag, in the author's order: a verdict (borne out / partly / not), the run's figure
against the real one, the mechanism in a sentence or two with file:line, a named case,
and what would change it, each option marked as a number change or a new rule for the
author to choose. Group shared mechanisms first when several flags share them. Leave the
scratchpad paths of the full output. Delete any temporary file in the repo.

## Known mechanisms
Check these first; remove one when a change retires it, add one when a trace finds it.
- **Idle reputation**: unraced drivers are priced at this year's skill; raced ones without a
  drive keep their results while titles and won duels fade (`duelsKept`), and one below a
  newcomer's start for his skill climbs `recovery` of the way back to it a season (`recovered`),
  so a good one may return after a few years.
- **Age shows only before a debut**: a team scores a never-started driver young for his
  era lower (`rookiePenalty`, the `youth` on a pick); once he has raced, age is invisible.
- **Prestige runs on a faster clock** mid-season (`teamConfidence`), results only: titles
  still weigh heavily and fade slowly.
- **Returns**: a driver counts a former team's seat for less (`returnReluctance`), a title
  team's less still, fading the longer away; a team marks down one it let go (`memoryPenalty`,
  *Let go* in the report). `formerTeams` is the memory of both.
- **Nationality leans both ways** (`nationality.ts`, *Home* and *His* in the report): a team
  toward its own or its engine's, a driver toward a team of his. Weaker the more of the grid
  shares it, and stronger before 1990. The end's fill and buy-outs never ask the driver.
- **Buy-outs follow quality**: a season's one draw, under the `buyoutOdds` of his lead over
  the best free driver; a top team also needs an open seat at that tick.
- **New challenges**: only the best reputed of the grid (`topShare`) want one, and sign before
  the openings (`movesFrom`); one nobody has signed by `givesUp` stays on the market as usual.
- **New and returning teams** start at, or fade to, the weakest teams' prestige (`newTeam`,
  `afterAway`), however good the car.
- **Comebacks**: a star retired a few seasons may look for a drive again (`seekComebacks`, the
  report's *Looked to come out of retirement*); one nobody signs stays retired.
- **Pay-offs**: one of the top teams, full, may drop its weakest held driver at a tick for a
  far better free one who would come (`payOffWeakest`, the report's *Paid off for a better
  driver*). The gap counts his disappointment, which the newcomer has none of, so the man
  coming in must be better reputed as well (`leadFrom`). A full junior's driver takes his
  senior team's weakest seat the same way, under contract or not (`takeOverWeakest`).
- **Kept from a rival** (the report's section): a team answers an offer for its own driver, its
  championship place lifting its prestige (`answering`); a full senior claims its junior's
  (`claimOn`). A star leaving the leaders means the rival's prestige still beat that.
- **Folds**: a team missing next season signs as usual until it announces (`seasonFolds`,
  the report's *Teams folding*), then its contracts for next season are released; fold
  talk, true or false, makes a driver count its seat for `folds.reluctance` less. A driver released at a
  tick, by a fold or otherwise, is off the market until the next one.
- **Rumour sources**: links come from refusals, likelier the nearer his bar, approaches, by
  their buy-out odds, or a waiting team sounding a driver out; *(long shot)* ones are made up.
- **A real car cut or extra car** (*Teams cutting a car*, *Teams adding a car*) can change
  signings: the team signs for the cars it has until it says so. *The <year> grid after race N* and its favourites change none.
- **Both premiums are capped** at the best partner there is, so the best open seat and the
  best free driver agree at once: when a seat is signed is its team's opening (*When teams
  start signing*), hardly the premiums. Many bottom teams sign only in the end's fill.
- **A top seat open after the last race** is raided for (the forced fill's *bought out of*); a
  star left with lesser seats only may push a driver out (*pushed out*, in *sacked* and the
  forced fill).
- **A second top-5 driver at a top-4 team** is marked down (*No. 1*), more the better
  the lesser one is, yet still signs when the next best is further behind than the mark.
- **Lead, untraced**: a champion team's prestige so far can sag mid-season (McLaren 1985
  at race 7 well under its opening and end figures).

## Keep improving
When an analysis needs code the scripts lack, add it to `analyse.mjs` as a section or to
`trace.ts`, not as a one-off. If the report's layout changes, fix `parse.mjs`.
