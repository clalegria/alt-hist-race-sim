---
name: market-artifact
description: Run `pnpm market <year>` and put its report on a plain claude.ai page the author can browse on a phone, one season at a time, republishing the same page on every rerun. Use this whenever the author asks for a market run "as an artifact", "on my phone", "a page I can browse", "the market output somewhere I can read it", or to rerun the market and see it remotely, even if they don't say "artifact".
---

# A market run as a phone page

The author often works remotely from a phone and reads market runs there. Keep the page
plain text: no charts or styling beyond legibility (the author's call).

## Steps
1. **Run it** as asked: `pnpm market <year> [--seed N] [--seasons K]`. It writes
   `tools/market/out/<year>.txt` (gitignored, never committed). The author asking for this
   is the go-ahead; it is a report, not a calibration check.
2. **Account for the whole file before publishing** (the publish tool's rule for files
   Claude did not write):
   `node .claude/skills/market-artifact/scripts/vocab.mjs . tools/market/out/<year>.txt`.
   It lists every word not in the repo's driver, team and engine data or `tools/market`'s
   source. Expect only Grand Prix and place names, no characters outside the expected
   set, 0 links or emails. Read the lines holding anything else before going on.
3. **One artifact per run recipe, republished**, so the author's link stays the same and
   versions keep the earlier runs. Title: `Market run <year>`, then `, seed N` if
   `--seed` was given and `, K seasons` if `--seasons` was.
   - `list_artifacts` with that title as `query`. If it is there, `list_files` on it, then
     `publish_files` with its `slug` and `base_version` (and `shared_live` unless `read` is
     `owner`).
   - Else `publish_files` with the title and icon `report`.
   - Either way the files are `index.html` ← `.claude/skills/market-artifact/viewer.html`
     and `report.txt` ← the out file, and `label` is the seed and years the report covers.
4. **Reply** with the link and one line on what changed since the last version, if
   anything stood out. Never paste the report into the reply.

## The viewer
- `viewer.html` is generic: it fetches `report.txt` and splits it on the report's layout:
  parts on two blank lines, a year's part opening `==== <year> (seed N) ====`, the summary
  `==== The run`, sections on one blank line, and a block starting with a space or `#` (a
  table header) joining the section above. If `tools/market/src/report.ts` changes that
  layout, fix the parser here, as for `market-analysis`'s `parse.mjs`.
- It opens on the run summary; the year is in the hash (`#y1979`), and which sections are
  open is remembered across years in the viewer's browser.
