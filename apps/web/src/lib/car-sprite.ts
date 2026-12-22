/**
 * The cars on Home's track as pictures: loads the unpainted images `pnpm cars`
 * renders (`tools/cars`) and paints them in a livery.
 *
 * A car comes as two images. `base` is what no livery changes: tyres, metal,
 * shine and shadow. `light` is how much light falls on the paint, its red,
 * green and blue channels standing for the primary colour, stripe 1 and stripe
 * 2. Painted, a pixel is the base plus each channel times its colour: what the
 * 3D renderer itself would have drawn, because light adds. For the same reason
 * the sum is done on light, not on the screen's encoding of it.
 *
 * Each theme has its own pair, since the light at night is not the day's.
 */

import { carModelFor } from "./car-models.js";
import type { Paint } from "./livery.js";
import type { Theme } from "./theme.js";
import { LIGHT_RANGE } from "./track-view.js";

/** Pixels as a canvas gives them: red, green, blue and alpha, a byte each. */
type Pixels = Uint8ClampedArray<ArrayBuffer>;

export interface CarImages {
  readonly width: number;
  readonly height: number;
  readonly base: Pixels;
  readonly light: Pixels;
}

/** What each byte of an sRGB colour is as light, 0 to 1. */
const LIGHT_OF = Float32Array.from({ length: 256 }, (_, byte) => {
  const v = byte / 255;
  return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
});

/** The byte for each step of light: a table, since it is read for every pixel. */
const LIGHT_STEPS = 4095;
const BYTE_OF = Uint8ClampedArray.from({ length: LIGHT_STEPS + 1 }, (_, step) => {
  const v = step / LIGHT_STEPS;
  return 255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
});

/** A `#rrggbb` colour's channels as light. */
function lightOf(colour: string): [number, number, number] {
  const channel = (at: number) => LIGHT_OF[Number.parseInt(colour.slice(at, at + 2), 16)] ?? 0;
  return [channel(1), channel(3), channel(5)];
}

/** A car's pixels, painted. */
export function paintCar({ base, light }: Pick<CarImages, "base" | "light">, paint: Paint): Pixels {
  const colours = [lightOf(paint.P), lightOf(paint[1]), lightOf(paint[2])] as const;
  const painted = new Uint8ClampedArray(base);
  for (let i = 0; i < base.length; i += 4) {
    const p = LIGHT_OF[light[i] ?? 0] ?? 0;
    const one = LIGHT_OF[light[i + 1] ?? 0] ?? 0;
    const two = LIGHT_OF[light[i + 2] ?? 0] ?? 0;
    // Most of a picture is not paint: tyres, shadow and the empty road round it.
    if (p + one + two === 0) {
      continue;
    }
    for (let c = 0; c < 3; c++) {
      const added =
        p * (colours[0][c] ?? 0) + one * (colours[1][c] ?? 0) + two * (colours[2][c] ?? 0);
      const sum = (LIGHT_OF[base[i + c] ?? 0] ?? 0) + added * LIGHT_RANGE;
      painted[i + c] = BYTE_OF[Math.round(Math.min(1, sum) * LIGHT_STEPS)] ?? 0;
    }
  }
  return painted;
}

/** Every image's address, by its file name: Vite gives each a hashed one in a build. */
const URLS = import.meta.glob<string>("../assets/track/*.webp", {
  eager: true,
  query: "?url",
  import: "default",
});

/** The address of one of a decade's two images. */
export function carImageUrl(decade: number, theme: Theme, part: "base" | "light"): string {
  const url = URLS[`../assets/track/${decade}-${theme}-${part}.webp`];
  if (url === undefined) {
    throw new Error(`No ${part} image of the ${decade} car, ${theme}: run \`pnpm cars\`.`);
  }
  return url;
}

async function pixelsOf(url: string): Promise<ImageData> {
  const image = new Image();
  image.src = url;
  await image.decode();
  const canvas = document.createElement("canvas");
  canvas.width = image.naturalWidth;
  canvas.height = image.naturalHeight;
  const g = canvas.getContext("2d", { willReadFrequently: true });
  if (g === null) {
    throw new Error("No 2D canvas to read an image with.");
  }
  g.drawImage(image, 0, 0);
  return g.getImageData(0, 0, canvas.width, canvas.height);
}

const loaded = new Map<string, Promise<CarImages>>();

/** A season's car, unpainted: fetched the first time its decade is met in a theme. */
export function loadCarImages(year: number, theme: Theme): Promise<CarImages> {
  const { decade } = carModelFor(year);
  const key = `${decade}-${theme}`;
  let images = loaded.get(key);
  if (images === undefined) {
    images = Promise.all([
      pixelsOf(carImageUrl(decade, theme, "base")),
      pixelsOf(carImageUrl(decade, theme, "light")),
    ]).then(([base, light]) => ({
      width: base.width,
      height: base.height,
      base: base.data,
      light: light.data,
    }));
    // A failed download is not kept, so the next car of the decade tries again.
    images.catch(() => loaded.delete(key));
    loaded.set(key, images);
  }
  return images;
}
