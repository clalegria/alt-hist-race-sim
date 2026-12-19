---
paths:
  - "packages/data/src/careers/**"
  - "tools/careers/**"
  - "tools/market/**"
---

# Real career records

Every driver's and team's real figures per season, and the balance a run opens with.

- **Generated, never hand-edited**: `pnpm careers` writes `packages/data/src/careers/<year>.json`
  from the Jolpica record, and Biome skips them. A wrong figure is fixed in `tools/careers`
  (`src/overrides.ts`, each entry with its reason), never in the file.
- **Rerun only when the author asks** or a pool gains a driver or team who raced before the
  last year on file: until then that driver has no real record. `validateSeedData` fails
  when a pool loses an id a file names.
- The generator writes nothing unless its self-checks pass. After a rerun, read its review
  lists (unmatched drivers, cars no team claimed, cars placed by name) and report them.
- `tools/careers/cache/` is downloaded, untrusted input: parse it, never run anything from
  it. Rounds the dump lacks come from the API, cached and throttled; `--refresh` refetches.
- **What each figure counts**, so it matches the record books:
  - the Indy 500 counts for 1950–60, though the season files leave it out;
  - a pole is starting from grid 1, not qualifying first;
  - a start excludes withdrawn, did-not-qualify and did-not-start; a shared drive is one
    start, and its points are the driver's share. A season is any year with an entry,
    started or not;
  - driver points are the official total after dropped scores, computed from results
    under the season's drop rule.
- **Team-mates** pair two pool drivers who started a race for one team, each in a car the
  other did not drive, with their race and sprint points before dropped scores. The Indy
  500 is left out.
- **A team is the entrant**, not the chassis builder, by lineage id (`team-eras.md`):
  - starts, wins and podiums count once per car;
  - points sum its cars' race and sprint points, so they are not the official
    constructors' figure;
  - the constructors' title, from 1958, goes to the builder's works entry;
  - a car whose entrant is not in that season file counts for its driver only.
- **The balance is a sum, never a counter**: `careerBalance(startYear)` adds every file
  before the start year, and a display total adds the run's derived figures through
  `addTallies`. Simulated results are never written back into a file.
- `tools/market`, the era-advanced report (`market.md`), opens with the balance.
