// Parse a `pnpm market` report (tools/market/out/<year>.txt) into per-season JSON.
// Usage: node parse.mjs <report.txt> <out.json>
// Each season: drivers' and constructors' final standings, contracts, events,
// rumours, folds, teams joining, car cuts, extra cars, buy-outs, new challenges, reputations, sackings,
// pecking order, the end's forced fills, how the next grid stood during the season
// (`standing`, a row a seat), and the next year's grid (ages and NEW/ROOKIE flags). Seasons without standings are dropped.
// If the report's layout changes, fix the matching section here.
import { readFileSync, writeFileSync } from "node:fs";

const [, , inPath, outPath] = process.argv;
if (!inPath || !outPath) {
  console.error("Usage: node parse.mjs <report.txt> <out.json>");
  process.exit(1);
}
const lines = readFileSync(inPath, "utf8").split(/\r?\n/);
const seasons = [];
let cur = { year: null };

const block = (from) => {
  const out = [];
  for (let j = from; j < lines.length && lines[j].trim() !== ""; j++) out.push(lines[j]);
  return out;
};
const cols = (s) => s.trim().split(/\s{2,}/);

for (let i = 0; i < lines.length; i++) {
  const l = lines[i];
  const header = l.match(/^==== (\d{4}) \(seed (\d+)\)/);
  const grid = l.match(/^(\d{4}) grid$/);
  const standing = l.match(/^The \d{4} grid after race (\d+)$/);
  if (header) {
    cur = { year: +header[1], seed: +header[2] };
    seasons.push(cur);
  } else if (l.startsWith("==== The run")) {
    break;
  } else if (l.startsWith("Championship: final drivers' standings")) {
    cur.drivers = block(i + 2).map((r) => {
      const c = cols(r);
      return { pos: +c[0], driver: c[1], team: c[2], points: +c[3], wins: +c[4] };
    });
  } else if (l.startsWith("Championship: final constructors' standings")) {
    cur.teams = block(i + 2).map((r) => {
      const c = cols(r);
      return { pos: +c[0], team: c[1], points: +c[2], wins: +c[3] };
    });
  } else if (/^Contracts \(\d+\)/.test(l)) {
    // "from YYYY": signed this season for later; without it, held during this season.
    cur.contracts = block(i + 2).map((r) => {
      const c = cols(r);
      return { driver: c[0], team: c[1], until: +c[2], from: c[3] ? +c[3].slice(5) : null };
    });
  } else if (/^Without a drive \(\d+\)$/.test(l)) {
    cur.withoutDrive = block(i + 1)
      .join(" ")
      .split(/,\s*/)
      .map((s) => s.trim())
      .filter(Boolean);
  } else if (/^Events \(\d+\)/.test(l)) {
    cur.events = block(i + 1).map((r) => {
      const c = cols(r);
      return { when: c[0], kind: c[1], driver: c[2], team: c[3], detail: c.slice(4).join("  ") };
    });
  } else if (/^Rumours \(\d+\)/.test(l)) {
    cur.rumours = block(i + 3).map((r) => {
      const c = cols(r);
      return { when: c[0], who: c[1], said: c[2], ended: c[3] };
    });
  } else if (/^Teams folding \(\d+\)/.test(l)) {
    cur.folds = block(i + 2)
      .filter((r) => r !== "None")
      .map((r) => {
        const c = cols(r);
        return { when: c[0], team: c[1], talk: c[2], freed: c[3] };
      });
  } else if (/^Teams joining \(\d+\)/.test(l)) {
    cur.joins = block(i + 2)
      .filter((r) => r !== "None")
      .map((r) => {
        const c = cols(r);
        return { when: c[0], team: c[1], talk: c[2], first: c[3] };
      });
  } else if (/^Teams cutting a car \(\d+\)/.test(l)) {
    cur.carCuts = block(i + 2)
      .filter((r) => r !== "None")
      .map((r) => {
        const c = cols(r);
        return { when: c[0], team: c[1], talk: c[2], cars: c[3], released: c[4] };
      });
  } else if (/^Teams adding a car \(\d+\)/.test(l)) {
    cur.extraCars = block(i + 2)
      .filter((r) => r !== "None")
      .map((r) => {
        const c = cols(r);
        return { when: c[0], team: c[1], talk: c[2], cars: c[3], signed: c[4] };
      });
  } else if (standing) {
    // A row a seat; "names" and "team" rows carry the names in the running and the team's marks.
    cur.standing ??= [];
    cur.standing.push({
      afterRace: +standing[1],
      rows: block(i + 1)
        .map(cols)
        .filter((c) => c.length > 2)
        .map((c) => ({ team: c[0], state: c[1], driver: c[2], detail: c[3] ?? "" })),
    });
  } else if (/^Bought out of a contract \(\d+\)/.test(l)) {
    cur.buyouts = block(i + 2).filter((r) => r !== "None");
  } else if (/^Paid off for a better driver \(\d+\)/.test(l)) {
    cur.payoffs = block(i + 2).filter((r) => r !== "None");
  } else if (/^Wanted a new challenge \(\d+\)/.test(l)) {
    cur.challenges = block(i + 2).filter((r) => r !== "None");
  } else if (l.startsWith("Reputation so far")) {
    cur.reputations = block(i + 3).map((r) => {
      const c = cols(r);
      return { driver: c[0], team: c[1], open: +c[2], end: +c.at(-1) };
    });
  } else if (l.startsWith("End of season: forced fill")) {
    cur.fills = block(i + 3)
      .filter((r) => r !== "None")
      .map((r) => {
        const c = cols(r);
        const via = c.at(-1).match(/^(bought out of|pushed out) .+$/);
        return { team: c[0], driver: c[1], reputation: +c[2], via: via ? via[0] : "" };
      });
  } else if (l.startsWith("End of season: sacked")) {
    cur.sacked = block(i + 2).filter((r) => r !== "None");
  } else if (l.startsWith("End of season: pecking order")) {
    cur.pecking = block(i + 3).map((r) => {
      const c = cols(r);
      return { rank: +c[0], team: c[1], prestige: +c[2], nudge: +c[3], order: +c[4] };
    });
  } else if (grid) {
    cur.nextGrid = { year: +grid[1], teams: [] };
    for (const r of block(i + 2)) {
      const c = r.match(/^(.+?)\s{2,}(.*)$/);
      if (!c) continue;
      const drivers = c[2].split(/,\s*(?=[^,]*?\d)/).map((d) => {
        const dm = d.trim().match(/^(.+?) (\d+)(?: \(([^)]*)\))?$/);
        return dm
          ? { name: dm[1], age: +dm[2], flag: dm[3] || "" }
          : { name: d.trim(), age: null, flag: "" };
      });
      cur.nextGrid.teams.push({ team: c[1].trim(), drivers });
    }
  }
}
const kept = seasons.filter((s) => s.drivers);
writeFileSync(outPath, JSON.stringify(kept, null, 1));
console.log(
  `${kept.length} seasons (${kept[0]?.year}-${kept.at(-1)?.year}), ${kept.filter((s) => s.nextGrid).length} grids`,
);
