/**
 * `pnpm cars`: renders the cars on Home's track, and the track itself, from the
 * 3D models (`apps/web/src/lib/car-models.ts`) into the images the app ships in
 * `apps/web/src/assets/track/`. Run it after changing a model, the camera
 * (`lib/track-view.ts`) or the light (`scene.ts`), and commit what it writes.
 *
 * The app itself carries no 3D library: the camera never moves, so a picture
 * made once does as well as a model drawn on every visitor's phone.
 *
 * A Vite server hands the page its TypeScript and Playwright's own Chromium
 * draws it, in software, so every machine draws the same pictures.
 */

import { mkdir, readdir, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { CAR_MODELS } from "@alt-hist/web/src/lib/car-models.js";
import { chromium } from "playwright";
import { createServer } from "vite";
import type { CarTool } from "./page.js";
import type { Theme } from "./scene.js";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, "../../..");
const OUT = join(ROOT, "apps/web/src/assets/track");
const THEMES: readonly Theme[] = ["dark", "light"];

type ToolWindow = { carTool?: CarTool };

const server = await createServer({
  configFile: false,
  root: HERE,
  logLevel: "warn",
  optimizeDeps: { exclude: ["@alt-hist/web"] },
  server: { port: 0, fs: { allow: [ROOT] } },
});
const browser = await chromium.launch({
  args: ["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"],
});
try {
  await server.listen();
  const address = server.resolvedUrls?.local[0];
  if (address === undefined) {
    throw new Error("The page's server has no address.");
  }
  // One page per theme, side by side: each has its own graphics context.
  const pages = await Promise.all(
    THEMES.map(async (theme) => {
      const page = await browser.newPage();
      page.on("pageerror", (error) => console.error(error));
      await page.goto(address);
      await page.waitForFunction(() => (window as ToolWindow).carTool !== undefined);
      return { theme, page };
    }),
  );
  const images = new Map<string, string>();
  await Promise.all(
    pages.map(async ({ theme, page }) => {
      for (const part of ["road", "verge"] as const) {
        const picture = await page.evaluate(
          ([t, p]) => (window as ToolWindow).carTool?.roadImage(t, p) ?? "",
          [theme, part] as const,
        );
        images.set(`${part}-${theme}`, picture);
      }
      for (const { decade } of CAR_MODELS) {
        const car = await page.evaluate(
          ([year, t]) => (window as ToolWindow).carTool?.carImages(year, t),
          [decade, theme] as const,
        );
        if (car === undefined) {
          throw new Error(`No picture of the ${decade} car.`);
        }
        images.set(`${decade}-${theme}-base`, car.base);
        images.set(`${decade}-${theme}-light`, car.light);
      }
    }),
  );
  await mkdir(OUT, { recursive: true });
  for (const old of await readdir(OUT)) {
    await rm(join(OUT, old));
  }
  let total = 0;
  for (const [name, url] of images) {
    const bytes = Buffer.from(url.slice(url.indexOf(",") + 1), "base64");
    total += bytes.length;
    await writeFile(join(OUT, `${name}.webp`), bytes);
  }
  console.log(`${images.size} images, ${Math.round(total / 1024)} KB, in ${OUT}`);
} finally {
  await browser.close();
  await server.close();
}
