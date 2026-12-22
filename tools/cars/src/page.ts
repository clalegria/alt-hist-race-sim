/**
 * The half of the tool that runs in the browser: draws each picture and hands it
 * back as a data URL. `main.ts` opens this page and saves what it returns.
 *
 * **A car is stored unpainted, as two images**, so one pair serves every livery:
 * `base` is everything the livery does not change (tyres, metal, shine and
 * shadow), and `light` is how much light falls on paint, its red, green and blue
 * standing for the primary colour, stripe 1 and stripe 2. The app adds them up
 * (`lib/car-sprite.ts`), which is exact because light adds: a car painted all
 * black gives the base, and one with a single role in white, less that base,
 * gives that role's light.
 */

import { type CarModel, carExtent, carModelFor } from "@alt-hist/web/src/lib/car-models.js";
import type { Paint } from "@alt-hist/web/src/lib/livery.js";
import {
  CAR_IMAGE_SCALE,
  carFrame,
  LIGHT_RANGE,
  PX_PER_M,
  ROAD_MIDDLE_PX,
  SCENE_HEIGHT_PX,
  SCENE_IMAGE_SCALE,
  SCENE_LENGTH_M,
  VERGE_HEIGHT_PX,
} from "@alt-hist/web/src/lib/track-view.js";
import * as THREE from "three";
import { buildCar } from "./build-car.js";
import { addRoad, addShadows, litScene, type Theme, trackCamera } from "./scene.js";

/** Samples per image pixel each way: the smooth edges. */
const SAMPLES = 4;

/** Lossless: `light` is numbers, not a picture, and a lossy file would smear its channels. */
const LOSSLESS = 1;
const SCENE_QUALITY = 0.85;

const renderer = new THREE.WebGLRenderer({ alpha: true });
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.setClearColor(0, 0);

/** A drawing in linear light, colour already multiplied by alpha, top row first. */
interface Shot {
  readonly width: number;
  readonly height: number;
  readonly data: Float32Array;
}

function shoot(scene: THREE.Scene, camera: THREE.Camera, width: number, height: number): Shot {
  const [w, h] = [width * SAMPLES, height * SAMPLES];
  const target = new THREE.WebGLRenderTarget(w, h, { type: THREE.FloatType });
  renderer.setRenderTarget(target);
  renderer.clear();
  renderer.render(scene, camera);
  const raw = new Float32Array(w * h * 4);
  renderer.readRenderTargetPixels(target, 0, 0, w, h, raw);
  renderer.setRenderTarget(null);
  target.dispose();
  const data = new Float32Array(width * height * 4);
  for (let y = 0; y < h; y++) {
    // The graphics card's rows run from the bottom up.
    const row = Math.floor((h - 1 - y) / SAMPLES) * width;
    for (let x = 0; x < w; x++) {
      const to = (row + Math.floor(x / SAMPLES)) * 4;
      const from = (y * w + x) * 4;
      for (let c = 0; c < 4; c++) {
        data[to + c] = (data[to + c] ?? 0) + (raw[from + c] ?? 0) / SAMPLES ** 2;
      }
    }
  }
  return { width, height, data };
}

/** Linear light to an sRGB byte. */
function encode(value: number): number {
  const v = Math.min(1, Math.max(0, value));
  return Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055));
}

async function save(
  { width, height }: Shot,
  pixel: (i: number) => readonly [number, number, number, number],
  quality: number,
): Promise<string> {
  const image = new ImageData(width, height);
  for (let i = 0; i < width * height; i++) {
    image.data.set(pixel(i * 4), i * 4);
  }
  const canvas = new OffscreenCanvas(width, height);
  canvas.getContext("2d")?.putImageData(image, 0, 0);
  const blob = await canvas.convertToBlob({ type: "image/webp", quality });
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

/** A shot as an ordinary picture. */
function savePicture(shot: Shot, quality: number): Promise<string> {
  const at = (i: number) => shot.data[i] ?? 0;
  return save(
    shot,
    (i) => {
      const alpha = Math.min(1, at(i + 3));
      const colour = (c: number) => (alpha === 0 ? 0 : encode(at(i + c) / alpha));
      return [colour(0), colour(1), colour(2), Math.round(alpha * 255)];
    },
    quality,
  );
}

const BLACK: Paint = { P: "#000", "1": "#000", "2": "#000" };

async function carImages(year: number, theme: Theme): Promise<{ base: string; light: string }> {
  const model: CarModel = carModelFor(year);
  const frame = carFrame(year);
  const [width, height] = [frame.right - frame.left, frame.bottom - frame.top];
  const camera = trackCamera(width, height, { x: -frame.left, y: -frame.top });
  const scene = litScene(renderer, theme);
  addShadows(scene, theme, ...carExtent(model));
  const painted = (paint: Paint) => {
    const car = buildCar(model, paint);
    scene.add(car);
    const shot = shoot(scene, camera, width * CAR_IMAGE_SCALE, height * CAR_IMAGE_SCALE);
    car.removeFromParent();
    return shot;
  };
  const base = painted(BLACK);
  const roles = (["P", "1", "2"] as const).map((role) => painted({ ...BLACK, [role]: "#fff" }));
  let brightest = 0;
  const light = await save(
    base,
    (i) => {
      const alpha = base.data[i + 3] ?? 0;
      const [p = 0, one = 0, two = 0] = roles.map((shot) => {
        const added = Math.max(0, (shot.data[i] ?? 0) - (base.data[i] ?? 0));
        const value = alpha === 0 ? 0 : added / alpha;
        brightest = Math.max(brightest, value);
        return encode(value / LIGHT_RANGE);
      });
      return [p, one, two, 255];
    },
    LOSSLESS,
  );
  if (brightest > LIGHT_RANGE) {
    throw new Error(`The ${model.decade} car's light reaches ${brightest}: raise LIGHT_RANGE.`);
  }
  return { base: await savePicture(base, LOSSLESS), light };
}

/** The strip, or the grass that carries on from its foot, under Home's footer. */
function roadImage(theme: Theme, part: "road" | "verge"): Promise<string> {
  const width = SCENE_LENGTH_M * PX_PER_M;
  const [top, height] = part === "road" ? [0, SCENE_HEIGHT_PX] : [SCENE_HEIGHT_PX, VERGE_HEIGHT_PX];
  const camera = trackCamera(width, height, { x: width / 2, y: ROAD_MIDDLE_PX - top });
  const scene = litScene(renderer, theme);
  addRoad(scene, theme);
  const scale = SCENE_IMAGE_SCALE;
  return savePicture(shoot(scene, camera, width * scale, height * scale), SCENE_QUALITY);
}

const tool = { carImages, roadImage };
export type CarTool = typeof tool;

Object.assign(window, { carTool: tool });
