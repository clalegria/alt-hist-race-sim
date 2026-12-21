// Baseline checks of a parsed market run against real history.
// Usage: node analyse.mjs <run.json> <repo root> [section ...]
// Sections: rookies gaps returns prestige moves rumours opportunities (default: all).
// Real baselines come from packages/data (drivers.json, seasons/*.json); market
// odds from packages/engine/src/market/constants.ts, read at run time.
import { readdirSync, readFileSync } from "node:fs";

const [, , runPath, root, ...wanted] = process.argv;
if (!runPath || !root) {
  console.error("Usage: node analyse.mjs <run.json> <repo root> [section ...]");
  process.exit(1);
}
const want = (s) => wanted.length === 0 || wanted.includes(s);
const run = JSON.parse(readFileSync(runPath, "utf8"));
const data = `${root}/packages/data/src`;
const people = JSON.parse(readFileSync(`${data}/drivers.json`, "utf8"));
const byName = Object.fromEntries(people.map((d) => [d.name, d]));
const decade = (y) => `${Math.floor(y / 10) * 10}s`;
const median = (a) => {
  const s = [...a].sort((x, y) => x - y);
  return s.length ? s[s.length >> 1] : NaN;
};
const mean = (a) => (a.length ? (a.reduce((x, y) => x + y, 0) / a.length).toFixed(1) : "-");
const pct = (a, f) => (a.length ? Math.round((100 * a.filter(f).length) / a.length) : 0);
const first = run[0].year,
  last = run.at(-1).nextGrid?.year ?? run.at(-1).year;

// The run's grids: year -> Map(driver name -> {team, age, flag}). The first year from its standings.
const sim = {
  [first]: new Map(run[0].drivers.map((d) => [d.driver, { team: d.team, age: null, flag: "" }])),
};
for (const s of run)
  if (s.nextGrid) {
    const m = new Map();
    for (const t of s.nextGrid.teams)
      for (const d of t.drivers) m.set(d.name, { team: t.team, age: d.age, flag: d.flag });
    sim[s.nextGrid.year] = m;
  }
// The real grids over the same years, by driver id and team id.
const real = {};
for (const f of readdirSync(`${data}/seasons`).filter((f) => /^\d{4}\.json$/.test(f))) {
  const s = JSON.parse(readFileSync(`${data}/seasons/${f}`, "utf8"));
  if (s.year < first || s.year > last) continue;
  const m = new Map();
  for (const e of s.entries)
    for (const id of e.drivers) if (!m.has(id)) m.set(id, { team: e.teamId });
  real[s.year] = m;
}
/** Append `value` to the list at `obj[key]`, starting one if missing. */
const push = (obj, key, value) => {
  if (!(key in obj)) obj[key] = [];
  obj[key].push(value);
};
const careersOf = (grids) => {
  const c = {};
  for (const [y, m] of Object.entries(grids)) for (const n of m.keys()) push(c, n, +y);
  for (const ys of Object.values(c)) ys.sort((a, b) => a - b);
  return c;
};
const simCareers = careersOf(sim);
const head = (t) => console.log(`\n== ${t} ==`);

if (want("rookies")) {
  head("Rookie ages by decade: the run's ROOKIE flags against real debut ages");
  const simAges = {},
    realAges = {},
    early = {};
  for (const [y, m] of Object.entries(sim))
    for (const [n, v] of m)
      if (v.flag.includes("ROOKIE")) {
        push(simAges, decade(+y), v.age);
        if (byName[n]) push(early, decade(+y), byName[n].debutSeason - +y);
      }
  for (const d of people)
    if (d.debutSeason > first && d.debutSeason <= last)
      push(realAges, decade(d.debutSeason), d.debutSeason - d.birthYear);
  const bands = [
    [0, 20],
    [21, 21],
    [22, 22],
    [23, 23],
    [24, 25],
    [26, 28],
    [29, 99],
  ];
  const label = ([a, b]) =>
    a === 0 ? `<=${b}` : b === 99 ? `${a}+` : a === b ? `${a}` : `${a}-${b}`;
  console.log(
    "decade  side  n    mean  med  " +
      bands.map((b) => label(b).padStart(6)).join("") +
      "   (% of rookies)",
  );
  for (const k of Object.keys(simAges).sort())
    for (const [side, a] of [
      ["run", simAges[k]],
      ["real", realAges[k] || []],
    ]) {
      const row = bands
        .map(([lo, hi]) => `${pct(a, (x) => x >= lo && x <= hi)}%`.padStart(6))
        .join("");
      console.log(
        `${(side === "run" ? k : "").padEnd(7)} ${side.padEnd(5)} ${String(a.length).padEnd(4)} ${String(mean(a)).padEnd(5)} ${String(median(a)).padEnd(4)} ${row}`,
      );
    }
  console.log("Run rookies' debut, years before their real one (median, share 3+ early):");
  for (const k of Object.keys(early).sort())
    console.log(`  ${k}: ${median(early[k])}, ${pct(early[k], (x) => x >= 3)}%`);
}

if (want("gaps")) {
  head("On / off / on: careers with a season or more off the grid");
  let gapped = 0;
  const examples = [];
  const grp = { early: [0, 0], onTime: [0, 0] };
  for (const [n, ys] of Object.entries(simCareers)) {
    const gap = ys.findIndex((y, i) => i > 0 && y - ys[i - 1] > 1);
    const d = byName[n];
    if (d && ys[0] !== first) {
      const g = d.debutSeason - ys[0] >= 3 ? "early" : "onTime";
      grp[g][0]++;
      if (gap > 0) grp[g][1]++;
    }
    if (gap < 0) continue;
    gapped++;
    if (d && ys[0] < d.debutSeason)
      examples.push(
        `${n}: first ${ys[0]} at ${ys[0] - d.birthYear} (real debut ${d.debutSeason}), out after ${ys[gap - 1]}, back ${ys[gap]}`,
      );
  }
  console.log(`${gapped}/${Object.keys(simCareers).length} careers have a gap`);
  console.log(
    `gap rate [careers, with a gap]: debut 3+ years before the real one ${JSON.stringify(grp.early)}, otherwise ${JSON.stringify(grp.onTime)}`,
  );
  console.log(examples.slice(0, 30).join("\n"));
}

if (want("returns")) {
  head("Returns to a former team, against the real grids");
  const champ = Object.fromEntries(
    run.map((s) => [s.year, `${s.drivers[0].driver}|${s.drivers[0].team}`]),
  );
  const moves = (grids, titles) => {
    const hist = {};
    let mv = 0,
      back = 0,
      backTitle = 0,
      pingPong = 0;
    const list = [];
    for (const y of Object.keys(grids)
      .map(Number)
      .sort((a, b) => a - b))
      for (const [n, v] of grids[y]) {
        if (!(n in hist)) hist[n] = [];
        const h = hist[n];
        const prev = h.at(-1);
        if (prev && prev.team !== v.team && prev.year === y - 1) {
          mv++;
          if (h.some((x) => x.team === v.team)) {
            back++;
            if (h.at(-2)?.team === v.team && h.at(-2).year === y - 2) pingPong++;
            const won =
              titles && h.some((x) => x.team === v.team && titles[x.year] === `${n}|${v.team}`);
            if (won) backTitle++;
            list.push(`${y} ${n} -> ${v.team}${won ? " (won a title there)" : ""}`);
          }
        }
        h.push({ year: y, team: v.team });
      }
    return { mv, back, backTitle, pingPong, list };
  };
  const r = moves(sim, champ),
    b = moves(real, null);
  console.log(
    `run:  ${r.back}/${r.mv} moves (${Math.round((100 * r.back) / r.mv)}%) back to a former team; A->B->A in two seasons ${r.pingPong}; to a team he won a title with ${r.backTitle}`,
  );
  console.log(
    `real: ${b.back}/${b.mv} (${Math.round((100 * b.back) / b.mv)}%); A->B->A ${b.pingPong} (team ids, so a rename is no move). Real title-team returns: count by hand.`,
  );
  console.log(r.list.join("\n"));
}

if (want("prestige")) {
  head("Prestige against results: each season's top 3 constructors and the prestige #1");
  let agree = 0;
  for (const s of run)
    if (s.pecking && s.teams) {
      const order = [...s.pecking].sort((a, b) => b.prestige - a.prestige).map((t) => t.team);
      const cons = s.teams.map((t) => t.team);
      if (order[0] === cons[0]) agree++;
      const rank = (t) => (order.includes(t) ? `#${order.indexOf(t) + 1}` : "gone");
      console.log(
        `${s.year}  ${cons
          .slice(0, 3)
          .map((t) => `${t} (prestige ${rank(t)})`)
          .join(
            ", ",
          )};  prestige #1 ${order[0]} ${s.pecking.find((p) => p.team === order[0]).prestige} (constructors #${cons.indexOf(order[0]) + 1})`,
      );
    }
  console.log(
    `Constructors' champion is prestige #1 in ${agree} of ${run.filter((s) => s.pecking).length} seasons`,
  );
}

if (want("moves")) {
  head("Where the drivers' top 6 go when they change team (C = constructors' place that season)");
  for (const s of run)
    if (s.nextGrid) {
      const cons = s.teams.map((t) => t.team),
        nx = sim[s.nextGrid.year];
      for (const d of s.drivers.slice(0, 6)) {
        const to = nx.get(d.driver);
        if (to && to.team !== d.team)
          console.log(
            `${s.year} P${d.pos} ${d.driver}: ${d.team} (C${cons.indexOf(d.team) + 1}) -> ${to.team} (${cons.includes(to.team) ? `C${cons.indexOf(to.team) + 1}` : "new"})`,
          );
      }
    }
}

if (want("rumours")) {
  head("Rumours: how each kind ended");
  const kinds = {};
  const held = (s, who) =>
    (s.contracts || []).some((c) => c.driver === who && c.until > s.year && c.from === null);
  for (const s of run)
    for (const r of s.rumours || []) {
      let k = r.said.replace(/ in \d{4}$/, "").replace(/ (with|at) .+$/, " $1 X");
      // A link for a driver contracted beyond this season is a top team's approach; else a turned-down offer.
      if (k === "linked with X")
        k += held(s, r.who) ? " (approach: under contract)" : " (turned-down offer)";
      const o = r.ended.startsWith("came true")
        ? "true"
        : r.ended.startsWith("fizzled")
          ? "fizzled"
          : r.ended;
      if (!(k in kinds)) kinds[k] = { true: 0, fizzled: 0 };
      kinds[k][o] = (kinds[k][o] || 0) + 1;
    }
  for (const [k, v] of Object.entries(kinds))
    console.log(
      `${k.padEnd(48)} true ${String(v.true).padStart(4)}  fizzled ${String(v.fizzled).padStart(4)}  (${Math.round((100 * v.true) / (v.true + v.fizzled))}% true)`,
    );
}

if (want("opportunities")) {
  head("Buy-outs and new challenges: chances against what happened");
  const src = readFileSync(`${root}/packages/engine/src/market/constants.ts`, "utf8");
  const obj = (key) =>
    Object.fromEntries(
      [
        ...(src.match(new RegExp(`${key}: \\{([^}]*)\\}`))?.[1] ?? "").matchAll(/(\w+): ([\d.]+)/g),
      ].map((m) => [m[1], +m[2]]),
    );
  const nc = obj("newChallenge"),
    po = obj("poaching");
  console.log(`constants: newChallenge ${JSON.stringify(nc)}, poaching ${JSON.stringify(po)}`);
  const tenure = (n, y) => {
    const t = sim[y]?.get(n)?.team;
    let k = 0;
    while (t && sim[y - k]?.get(n)?.team === t) k++;
    return k;
  };
  let cand = 0,
    expected = 0,
    buyable = 0;
  const list = [];
  for (const s of run) {
    for (const c of s.contracts || [])
      if (c.until === s.year && c.from === null) {
        const t = tenure(c.driver, s.year);
        if (t >= nc.from) {
          cand++;
          expected += nc.odds + nc.perSeason * (t - nc.from);
          list.push(`${s.year} ${c.driver} ${c.team} ${t}y`);
        }
      }
    const order = [...(s.pecking || [])].sort((a, b) => b.prestige - a.prestige);
    const cut = (order[po.topTeams - 1]?.prestige ?? 0) - po.gap,
      of = Object.fromEntries(order.map((p) => [p.team, p.prestige]));
    for (const c of s.contracts || [])
      if (c.until > s.year && c.from === null && of[c.team] !== undefined && of[c.team] <= cut)
        buyable++;
  }
  const actual = (k) => run.reduce((n, s) => n + (s[k]?.length ?? 0), 0);
  console.log(
    `new challenge: ${cand} contract-ending seasons at ${nc.from}+ years' tenure, ~${expected.toFixed(1)} expected, ${actual("challenges")} happened`,
  );
  console.log(`  ${list.join("; ")}`);
  console.log(
    `buy-out: ${buyable} driver-seasons under contract at a team ${po.gap}+ below the top ${po.topTeams} (end-of-season prestige), at most ~${Math.round(buyable * po.odds)} buyable at the top odds (they rise with his lead over the free drivers), ${actual("buyouts")} happened`,
  );
}
