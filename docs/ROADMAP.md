# Roadmap

What is left, in order; the order matters because items create work for each other.
Finished items are deleted. Refer to items by name, not number. Each item's design lives in
the doc it links; the unbuilt modes in `lib/modes.ts` are turned on by the item named for them.

## The authoring pass

The author's own work and the top priority: re-checking all seventy-seven seasons
(`packages/data/src/seasons/`), every rating a first draft. Touch these numbers only when
asked for that era by name.

- Going backwards from 2026; down to 2005 is done. The far ends (the fifties and sixties,
  the most recent years) are the least trustworthy.
- Livery colours per team era (`teams.json`, `team-eras.md`) ride along with whichever era
  is being tuned; most teams still have one set for their whole life.
- *Seasonal factors* and *circuit character* add fields to the same files: a second visit,
  settled together.

---

## 1. The in-app ratings editor

Turns on `edit-ratings`: a player changes a rating and runs their own what-if; export in
the seed format. `docs/design/ratings-editor.md`.

## 2. Historical career records

Every driver's and team's real figures per season are generated and summed into the balance
a run opens with. What is left is reading it: reputations, then the screens, last, on the
`era-advanced` branch with the *driver market*. `docs/design/career-records.md`.

## 3. Seasonal factors

The cosmetic qualifying and race gaps, per season instead of one scale. Display only. This
item authorises setting that number per year, and no other.

## 4. Circuit character

Circuit attributes in `RoundContext`: engine vs downforce weighting, how hard it is to
overtake, the chance of rain (`wetChance` is the unused seam). Changes what a rating means;
adds a block to every round of every season.

## 5. Driver market

Transfers between seasons; turns on `era-advanced`. Leans on *historical career records*.
Built on the `era-advanced` branch, merged when whole. `docs/design/era-advanced.md`,
which owns its open questions.

## 6. Game mode

Run one team (`game`): *era-advanced* from inside a team, so after it. Notes in
`docs/design/era-advanced.md`.

## Someday: the Share link

A link that rebuilds a run on another machine. Unscheduled. `docs/design/ratings-editor.md`.

## Someday: deploy only what passes CI

Cloudflare deploys every push to `main`, checks or not. Deploy from GitHub Actions with
`wrangler` after the checks instead (a Cloudflare API token as a GitHub secret).

## Someday: check the career records' edge cases

For the author, by hand: go through `tools/careers/review.txt` (starts one off, birth years,
hand overrides, customer cars) and say which to fix in the generator or `drivers.json`.
