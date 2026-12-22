---
paths:
  - "packages/engine/src/market/seasonMarket.ts"
  - "packages/data/src/teams.json"
  - "apps/web/src/lib/market.ts"
---

# Market leans

What tilts a team's score of a driver: nationality, junior partnerships, a sacking
remembered, a second number one (`market.md`); and a driver's view of a team, by nationality.

- **Every lean is a term of a team's score** (`scorer`), so a signing, a renewal, a
  buy-out, a pay-off, the team's own bar and the end's fill all read it. The driver's side
  has one, nationality.
- **A team marks down whom it sacked or paid off** (`memoryPenalty`), fading, off
  `FormerTeam.letGo`: `market.events` holds one year only. A driver who left is not marked.
- **No two number ones** (`numberOnes`): a top team holding a top driver for next season marks
  down another, more the better the lesser of the two, however it would sign him. Exempt only if
  both already race for it, or he does for its full junior (the author's calls); a renewal
  beside a new star is marked too.
- **Nationality leans both ways** (`nationality.ts`): a team toward a driver of its own, its
  base next season (`teamIdentityIn`), else of its engine's, never both added; a driver
  toward a team of his own, in prestige points, never toward its engine. His side is in his
  bar and in his own team's answer (`answering`); buy-outs and the end's fill never ask him.
- **No nationality is an exception** (the author's call): each lean shrinks by the share of
  next season's teams and engines, together, that have it (`gridShare`), so Cosworth's
  customers hardly lean British and a lone Japanese engine leans nearly in full.
- **The leans weaken to `early.until` and never change again** (the author's call): the
  constants are their strength from then on. Only the grid's make-up still moves them.
- **Next season's engines follow the run's settings** (`nextSeasonTeams`): suppliers kept, or
  a kept team history no longer has on the engine it races now.
- **A partnership is authored on the junior** (`Team.juniorOf`), a span with no `to`
  while it runs; `"loose": true`, else full. Only Toro Rosso under Red Bull and
  Super Aguri under Honda (full; `tyrrell`, the lineage racing as Honda then, never `honda`)
  and Haas under Ferrari (loose): the author's call, not a gap to fill by research.
- **A loose partnership is every lean at `looseShare`**, the youth and rookie-age waiver
  and the rookie lengths blended too; demotion, call-ups, claims, takeovers
  (`market-season.md`) and the veteran mark are full only.
- **A full junior marks a driver down by the seasons he has raced** (`veteran`), hiring and
  renewing, so it moves its own on; one dropped by its senior is exempt (the author's call).
- **A full senior claims its junior's drivers** (`claimOn`), inside `willJoin`, so no signing,
  buy-out or push-out gets round it: near enough its weakest driver, he is promoted or kept a
  season at a time (`keepClaimed`); past the claim he is on the market like anyone.
- **"The junior's driver" is whom it races this season** (`ownTeam`), never a contract
  signed for next.
- **A call-up is a tick's signing only, never at the end's fill**, where the junior's turn
  may have passed and its seat would go empty. It needs no driver bar and no buy-out
  draw, and logs `promoted` before the `signed`; he races this season out for the junior.
- **Young is in his first `youngSeasons`**, read off `seasonsRaced` (this season
  counted), never an age: a 1950s rookie was thirty.
