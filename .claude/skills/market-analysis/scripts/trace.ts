// Replay a `pnpm market` run to one season and print what the market decided there.
// Run from tools/market so the workspace imports resolve, then delete the copy:
//   cp .claude/skills/market-analysis/scripts/trace.ts tools/market/src/_trace.ts
//   cd tools/market && npx tsx src/_trace.ts <start> <year> [--seed N] [--driver "Name"] [--team id] [--ratings "Name;Name"]
//   rm src/_trace.ts
// Settings are the report's defaults (seed 1, random retirement, adaptability careers,
// real peak timing); pass the same --seed the report used. Check the replay against the
// report (the same signing at the same race) before trusting anything it prints.
// Prints: new challenges and late retirements; every pick to the season's end, with
// prestige, both bars and whom the team passed over; refusals, approaches and soundings for the
// driver or team; cars' overall and drivers' aged overall that year.
import { parseArgs } from "node:util";
import {
  carOverall,
  driverOverall,
  driverRatingsFor,
  drivers,
  engineSpecOf,
  seasonSeed,
} from "@alt-hist/data";
import { DEFAULT_RANDOMNESS_LEVEL } from "@alt-hist/engine";
import { yearMarket } from "@alt-hist/web/src/lib/market.js";
import {
  DEFAULT_CAREER_EVENTS,
  DEFAULT_RETIREMENT,
  HISTORICAL_SETTINGS,
} from "@alt-hist/web/src/lib/run-settings.js";
import { nextEraYear } from "@alt-hist/web/src/lib/seasons.js";
import {
  createWorld,
  ERA_RATING_MODE,
  marketInputsOf,
  nextEraWorld,
  type World,
} from "@alt-hist/web/src/store/season.js";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    seed: { type: "string", default: "1" },
    driver: { type: "string" },
    team: { type: "string" },
    ratings: { type: "string" },
  },
});
const [start, target] = positionals.map(Number);
if (!start || !target || target < start)
  throw new Error(
    "Usage: _trace.ts <start> <year> [--seed N] [--driver Name] [--team id] [--ratings 'A;B']",
  );
const byId = new Map(drivers.map((d) => [d.id, d]));
const name = (id: string | null | undefined) => (id ? (byId.get(id)?.name ?? id) : "-");
const idOf = (n: string) => drivers.find((d) => d.name === n)?.id;
const f = (x: number | null | undefined) => (x === null || x === undefined ? "-" : x.toFixed(1));

let world: World = createWorld(
  Number(values.seed),
  start,
  ERA_RATING_MODE,
  null,
  null,
  DEFAULT_RANDOMNESS_LEVEL,
  null,
  {
    ...HISTORICAL_SETTINGS,
    retirement: DEFAULT_RETIREMENT,
    careerEvents: DEFAULT_CAREER_EVENTS,
    peakTiming: "real",
  },
  { advanced: true },
);
while (world.year < target) {
  const next = nextEraYear(world.year);
  if (next === null) throw new Error(`The run ends before ${target}`);
  world = nextEraWorld(world, next);
}
if (world.reputations === null) throw new Error(`${target} has no reputations`);
const turns = yearMarket(marketInputsOf({ ...world, reputations: world.reputations })).turns;
if (turns === null) throw new Error(`${target} has no market turns`);

const driverId = values.driver ? idOf(values.driver) : undefined;
const team = values.team;
console.log(
  `${target}, seed ${world.seed}. New challenges: ${turns.newChallenges.map(name).join(", ") || "none"}; late retirements: ${turns.lateRetirements.map(name).join(", ") || "none"}`,
);
console.log(
  "Turn order at the end:",
  turns.order
    .map((t) => `${t.teamId} ${f(t.prestige)}${t.nudge >= 0 ? "+" : ""}${f(t.nudge)}`)
    .join(" | "),
);
console.log(
  "\nPicks (after race, team, driver, reputation, team prestige, team bar, driver bar, passed over, bought from):",
);
for (const p of turns.picks)
  console.log(
    `  ${String(p.afterRace).padStart(2)} ${p.teamId.padEnd(14)} ${name(p.driverId).padEnd(24)} rep ${f(p.reputation)}  prestige ${f(p.prestige)}  teamBar ${f(p.teamBar)}  driverBar ${f(p.driverBar)}  passed over ${name(p.passedOver)}${p.poachedFrom ? `  from ${p.poachedFrom}` : ""}${p.bonus ? `  bonus ${f(p.bonus)}` : ""}${p.penalty ? `  penalty ${f(p.penalty)}` : ""}${p.youth ? `  youth ${f(p.youth)}` : ""}${p.memory ? `  let go ${f(p.memory)}` : ""}${p.numberOne ? `  second no. 1 ${f(p.numberOne)}` : ""}`,
  );
console.log(
  "\nStarted to sign:",
  turns.openings.map((o) => `${o.teamId} ${o.afterRace}`).join(", "),
);
console.log(
  "\nTicks (premiums; refusals, approaches and soundings for --driver/--team, else all):",
);
for (const k of turns.ticks) {
  const hit = (d: string, t: string) => (!driverId && !team) || d === driverId || t === team;
  const refusals = k.refusals
    .filter((r) => hit(r.driverId, r.teamId))
    .map((r) => `${name(r.driverId)} refused ${r.teamId} ${f(r.prestige)} (his bar ${f(r.bar)})`);
  const approaches = k.approaches
    .filter((a) => hit(a.driverId, a.teamId))
    .map((a) => `${a.teamId} approached ${name(a.driverId)}`);
  const soundings = k.soundings
    .filter((s) => hit(s.driverId, s.teamId))
    .map((s) => `${s.teamId} sounded out ${name(s.driverId)}`);
  if (refusals.length || approaches.length || soundings.length)
    console.log(
      `  after ${k.afterRace} (team premium ${f(k.teamPremium)}, driver ${f(k.driverPremium)}, unsigned ${k.unsigned}): ${[...refusals, ...approaches, ...soundings].join("; ")}`,
    );
}
console.log(
  "\nSackings:",
  turns.sackings
    .map(
      (s) =>
        `${name(s.driverId)} by ${s.teamId} (${f(s.disappointment)}, odds ${f(s.odds)}${s.fedUp ? ", fed up" : ""}${s.pushedOutBy === null ? "" : `, pushed out by ${name(s.replacement)} +${f(s.pushedOutBy)}`})`,
    )
    .join("; ") || "none",
);

const season = seasonSeed(target);
const cars = season.entries
  .map((e) => [e.teamId, carOverall(e.chassis, engineSpecOf(season, e.engineId))] as const)
  .sort((a, b) => b[1] - a[1]);
console.log(`\n${target} cars (authored overall):`, cars.map(([t, o]) => `${t} ${o}`).join(" | "));
if (values.ratings)
  for (const n of values.ratings.split(";")) {
    const d = drivers.find((x) => x.name === n);
    console.log(
      `  ${n}: ${d ? driverOverall(driverRatingsFor(d, target, "aged")) : "not found"} aged in ${target} (authored career; the run rolls its own)`,
    );
  }
