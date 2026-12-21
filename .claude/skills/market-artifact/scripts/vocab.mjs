import { readdirSync, readFileSync } from "node:fs";

const root = process.argv[2],
  report = process.argv[3];
const text = readFileSync(report, "utf8");
const words = (s) => s.match(/[\p{L}][\p{L}'’.-]*/gu) ?? [];
const allowed = new Set();
const add = (s) => {
  for (const w of words(s)) allowed.add(w.toLowerCase());
};
// Every string in the data the report names from, and the report's own source text.
add(readFileSync(`${root}/packages/data/src/drivers.json`, "utf8"));
add(readFileSync(`${root}/packages/data/src/teams.json`, "utf8"));
add(readFileSync(`${root}/packages/data/src/engines.json`, "utf8"));
for (const f of readdirSync(`${root}/tools/market/src`))
  add(readFileSync(`${root}/tools/market/src/${f}`, "utf8"));
const residue = new Map();
for (const w of words(text)) {
  const k = w.toLowerCase();
  if (!allowed.has(k)) residue.set(k, (residue.get(k) ?? 0) + 1);
}
const odd = [...text].filter((c) => !/[\p{L}\p{N}\s.,:;()\-+%#'’/=|*<>!?&[\]"]/u.test(c));
console.log("chars outside the expected set:", JSON.stringify([...new Set(odd)].join("")));
console.log("lines:", text.split("\n").length, "residue words:", residue.size);
console.log(
  [...residue]
    .sort((a, b) => b[1] - a[1])
    .map(([w, n]) => `${w}:${n}`)
    .join(" "),
);
console.log("urls/emails:", (text.match(/https?:|www\.|@/g) ?? []).length);
