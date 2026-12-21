---
paths:
  - "packages/engine/src/market/seasonMarket.ts"
  - "packages/data/src/teams.json"
  - "apps/web/src/lib/market.ts"
---

# Market leans

The nationality lean and junior partnerships in the driver market (`market.md`).

- **Every lean is a term of a team's score** (`scorer`), so a signing, a renewal, a
  buy-out and the end's fill all read it; it is never a bar, and the driver's side has none.
- **A team's nationality is its base next season** (`teamIdentityIn`), never its engine's:
  Ford is GB, so every Cosworth customer would lean British. Engine-backed drivers wait for
  the engine market.
- **A partnership is authored on the junior** (`Team.juniorOf`), a span with no `to`
  while it runs; `"loose": true`, else full. Only Toro Rosso under Red Bull (full) and
  Haas under Ferrari (loose): the author's call, not a gap to fill by research.
- **A loose partnership is every lean at `looseShare`**, the youth and rookie-age waiver
  and the rookie lengths blended too; demotion and call-ups are full only.
- **"The junior's driver" is whom it races this season** (`ownTeam`), never a contract
  signed for next.
- **A call-up is a tick's signing only, never at the end's fill**, where the junior's turn
  may have passed and its seat would go empty. It needs no driver bar and no buy-out
  draw, and logs `promoted` before the `signed`; he races this season out for the junior.
- **Young is in his first `youngSeasons`**, read off `seasonsRaced` (this season
  counted), never an age: a 1950s rookie was thirty.
