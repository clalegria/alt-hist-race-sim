/**
 * The cars on Home's track as pictures: that painting one adds light as the
 * renderer would, and that the pictures in the repo are those the models and
 * the camera now ask for.
 */

import { readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { CAR_MODELS } from "./car-models.js";
import { carImageUrl, paintCar } from "./car-sprite.js";
import type { Paint } from "./livery.js";
import type { Theme } from "./theme.js";
import {
  CAR_IMAGE_SCALE,
  carFrame,
  LIGHT_RANGE,
  PX_PER_M,
  SCENE_HEIGHT_PX,
  SCENE_IMAGE_SCALE,
  SCENE_LENGTH_M,
  VERGE_HEIGHT_PX,
} from "./track-view.js";

const THEMES: readonly Theme[] = ["dark", "light"];
const PAINT: Paint = { P: "#ff0000", "1": "#00ff00", "2": "#0000ff" };

/** The byte that light is stored as when it lights a white car just fully. */
const FULL = Math.round(255 * (1.055 * (1 / LIGHT_RANGE) ** (1 / 2.4) - 0.055));

/** One pixel, painted. */
function paintPixel(base: number[], light: number[], paint = PAINT): number[] {
  return [
    ...paintCar({ base: new Uint8ClampedArray(base), light: new Uint8ClampedArray(light) }, paint),
  ];
}

describe("painting a car", () => {
  it("leaves what no paint covers alone", () => {
    expect(paintPixel([12, 34, 56, 78], [0, 0, 0, 255])).toEqual([12, 34, 56, 78]);
  });

  it("gives each channel of light its own colour", () => {
    for (const [channel, expected] of [
      [0, [255, 0, 0]],
      [1, [0, 255, 0]],
      [2, [0, 0, 255]],
    ] as const) {
      const light = [0, 0, 0, 255];
      light[channel] = FULL;
      const painted = paintPixel([0, 0, 0, 255], light);
      expected.forEach((byte, c) => {
        expect(Math.abs((painted[c] ?? 0) - byte)).toBeLessThanOrEqual(2);
      });
    }
  });

  it("adds paint to the shine already there, and stops at white", () => {
    const [red = 0, green = 0] = paintPixel([120, 120, 120, 255], [90, 0, 0, 255]);
    expect(red).toBeGreaterThan(120);
    expect(green).toBe(120);
    expect(paintPixel([200, 200, 200, 255], [255, 255, 255, 255])).toEqual([255, 255, 255, 255]);
  });

  it("keeps the picture's own transparency, and the picture itself", () => {
    const base = new Uint8ClampedArray([10, 10, 10, 40]);
    const painted = paintCar({ base, light: new Uint8ClampedArray([80, 80, 80, 255]) }, PAINT);
    expect(painted[3]).toBe(40);
    expect([...base]).toEqual([10, 10, 10, 40]);
  });
});

const ASSETS = fileURLToPath(new URL("../assets/track/", import.meta.url));

/** A WebP file's size in pixels, from its header. */
function sizeOf(name: string): [number, number] {
  const file = readFileSync(`${ASSETS}${name}.webp`);
  switch (file.toString("latin1", 12, 16)) {
    case "VP8X":
      return [file.readUIntLE(24, 3) + 1, file.readUIntLE(27, 3) + 1];
    case "VP8L": {
      const bits = file.readUInt32LE(21);
      return [(bits & 0x3fff) + 1, ((bits >>> 14) & 0x3fff) + 1];
    }
    default:
      return [file.readUInt16LE(26) & 0x3fff, file.readUInt16LE(28) & 0x3fff];
  }
}

describe("the pictures in the repo (if one fails, run `pnpm cars`)", () => {
  it("are there for every decade in both themes, the size the page lays them out at", () => {
    for (const { decade } of CAR_MODELS) {
      const frame = carFrame(decade);
      const size = [
        (frame.right - frame.left) * CAR_IMAGE_SCALE,
        (frame.bottom - frame.top) * CAR_IMAGE_SCALE,
      ];
      for (const theme of THEMES) {
        for (const part of ["base", "light"] as const) {
          expect(carImageUrl(decade, theme, part)).toContain(`${decade}-${theme}-${part}`);
          expect(sizeOf(`${decade}-${theme}-${part}`)).toEqual(size);
        }
      }
    }
  });

  it("show the length of road and grass the stylesheet repeats", () => {
    const css = readFileSync(fileURLToPath(new URL("../index.css", import.meta.url)), "utf-8");
    const width = SCENE_LENGTH_M * PX_PER_M;
    for (const [part, height] of [
      ["road", SCENE_HEIGHT_PX],
      ["verge", VERGE_HEIGHT_PX],
    ] as const) {
      for (const theme of THEMES) {
        expect(sizeOf(`${part}-${theme}`)).toEqual([
          width * SCENE_IMAGE_SCALE,
          height * SCENE_IMAGE_SCALE,
        ]);
        expect(css).toContain(`./assets/track/${part}-${theme}.webp`);
      }
      expect(css).toContain(`${width / 16}rem ${height / 16}rem repeat-x`);
    }
  });

  it("are all used: none is left behind by a model that is gone", () => {
    const used = THEMES.flatMap((theme) => [
      `road-${theme}.webp`,
      `verge-${theme}.webp`,
      ...CAR_MODELS.flatMap(({ decade }) => [
        `${decade}-${theme}-base.webp`,
        `${decade}-${theme}-light.webp`,
      ]),
    ]);
    expect(readdirSync(ASSETS).sort()).toEqual(used.sort());
  });
});
