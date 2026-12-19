/**
 * One JSON file per year in a folder, discovered rather than listed: the
 * seasons (`seasons/index.ts`) and the real career figures
 * (`careers/index.ts`) are both found this way.
 *
 * Two environments have to agree on what is in a folder, and they read it
 * differently:
 *
 *  - **Node** (`tsx` for the CLI tools, Vitest for the suites) reads the
 *    directory with `fs`, reached through `process.getBuiltinModule` so no
 *    `node:` import statement exists for a bundler to trip over.
 *  - **The browser** has no filesystem, so Vite's `import.meta.glob` inlines
 *    the same files at build time. Bundled, no I/O, same result.
 *
 * `process.getBuiltinModule` is the discriminator: present in Node and in
 * Vitest under either environment, absent in a real browser.
 *
 * The glob itself stays in each folder's module: Vite resolves its pattern
 * against the file the call is written in.
 */

/**
 * Vite's `import.meta.glob`, typed by hand rather than by pulling in
 * `vite/client`: this package has no Vite dependency and must not grow one —
 * `tsx` and Vitest consume it too. A cast rather than a global declaration
 * because `apps/web` type-checks this same source with `vite/client` loaded,
 * and two declarations of `glob` collide. TypeScript erases the cast before
 * Vite looks for the call, so the glob is still inlined at build time.
 */
export type Globber = {
  glob(pattern: string, options: { eager: true }): Record<string, unknown>;
};

/** `<year>.json`, and nothing else in the folder. */
const YEAR_FILE = /^(\d{4})\.json$/;

interface NodeFs {
  readdirSync(path: string): string[];
  readFileSync(path: string, encoding: "utf8"): string;
}

interface NodeUrl {
  fileURLToPath(url: URL): string;
}

/** Node's escape hatch, or `undefined` in a browser. */
const getBuiltinModule = (globalThis as { process?: { getBuiltinModule?: <T>(id: string) => T } })
  .process?.getBuiltinModule;

/**
 * Every `<year>.json` beside the module whose `import.meta.url` is `self`, in
 * no particular order.
 *
 * `self` arrives through a variable on purpose: written literally inside
 * `new URL(...)`, Vite's asset plugin would treat the caller as a static asset
 * and emit a copy of it into `dist/`.
 */
export function yearFiles<T>(self: string, bundled: () => Record<string, unknown>): readonly T[] {
  if (getBuiltinModule === undefined) {
    const modules = bundled() as Record<string, { default: T }>;
    return Object.entries(modules)
      .filter(([path]) => YEAR_FILE.test(path.replace("./", "")))
      .map(([, module]) => module.default);
  }
  const read = getBuiltinModule.bind(globalThis);
  const fs = read<NodeFs>("node:fs");
  const url = read<NodeUrl>("node:url");
  const folder = url.fileURLToPath(new URL(".", self));
  return fs
    .readdirSync(folder)
    .filter((file) => YEAR_FILE.test(file))
    .map((file) => JSON.parse(fs.readFileSync(`${folder}/${file}`, "utf8")) as T);
}
