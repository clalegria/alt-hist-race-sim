/**
 * The camera over Home's track, and what it sees: the numbers shared by the
 * page, which moves the cars (`track.ts`), and the tool that photographs them
 * (`tools/cars`). After a change here, run `pnpm cars`.
 *
 * A parallel camera, raised and leaning a little ahead of the cars, so a car
 * looks the same wherever it is on the track: one picture of each is enough. A
 * point `z` metres nearer the viewer is lower on the screen and further back.
 *
 * Pixels here are CSS pixels at 16px to the rem.
 */

import { type CarModel, carModelFor, type Point3 } from "./car-models.js";

export const PX_PER_M = 27;

/** How far the camera looks down, in radians. */
export const TILT = (28 * Math.PI) / 180;

/** Metres across the screen per metre toward the viewer: what shows a car's nose. */
export const LEAN = -0.32;

/** The strip's height: guard rail, verge, kerb, road, kerb, verge. */
export const SCENE_HEIGHT_PX = 166;

/** How far the grass is pictured on below the strip: the footer that stands on it is never taller. */
export const VERGE_HEIGHT_PX = 200;

/** Where the middle of the road is, down from the strip's top. */
export const ROAD_MIDDLE_PX = 97.8;

/** The road's width, and how far each lane's middle is from the road's, in metres. */
export const ROAD_DEPTH_M = 8.2;
export const LANE_OFFSET_M = 2;

/** The scenery repeats: one picture this long is laid end to end. */
export const SCENE_LENGTH_M = 26;

/** Image pixels per CSS pixel: the cars', and the scenery's. */
export const CAR_IMAGE_SCALE = 3;
export const SCENE_IMAGE_SCALE = 2;

/** Room around a car in its picture for the shadow it throws, in CSS pixels. */
export const SHADOW_ROOM_PX = 24;

/** Light on a white car runs past what an image can hold, so it is stored divided by this. */
export const LIGHT_RANGE = 2;

/** A point in metres, in px right of and down from the point on the road at the origin. */
export function project([x, y, z]: Point3): { x: number; y: number } {
  return {
    x: (x + LEAN * z) * PX_PER_M,
    y: (z * Math.sin(TILT) - y * Math.cos(TILT)) * PX_PER_M,
  };
}

/** What a car covers on the screen, in px from the point on the road under its origin. */
export interface CarBox {
  readonly left: number;
  readonly right: number;
  readonly top: number;
  readonly bottom: number;
}

/** The far points of everything on a car. */
function pointsOf(model: CarModel): Point3[] {
  const points: Point3[] = [];
  const both = (x: number, y: number, z: number) => points.push([x, y, z], [x, y, -z]);
  for (const { x, radius, halfWidth, z } of [model.wheels.front, model.wheels.rear]) {
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * 2 * Math.PI;
      both(x + radius * Math.cos(a), radius * (1 + Math.sin(a)), z + halfWidth);
    }
  }
  for (const loft of model.lofts) {
    for (const [x, , bottom, top] of loft.stations) {
      both(x, bottom, 0);
      both(x, top, 0);
    }
  }
  for (const [x, outerTop, , floor, edge] of model.pods?.stations ?? []) {
    both(x, floor, outerTop);
    both(x, edge, outerTop);
  }
  for (const wing of model.wings) {
    for (const end of [-0.5, 0.5]) {
      const x = wing.x + (wing.sweep ?? 0) + end * wing.chord * Math.cos(wing.angle);
      both(x, wing.y + (wing.rise ?? 0) + end * wing.chord * Math.sin(wing.angle), wing.halfSpan);
      both(wing.x + end * wing.chord, wing.y, 0);
    }
  }
  for (const plate of model.plates) {
    for (const [x, y] of plate.points) {
      both(x, y, plate.z);
    }
  }
  for (const tube of model.tubes) {
    for (const [x, y, z] of tube.points) {
      points.push([x, y, z]);
    }
  }
  const [x, y, r] = model.helmet;
  points.push([x, y + r, 0]);
  return points;
}

function boxOf(model: CarModel): CarBox {
  const seen = pointsOf(model).map(project);
  const xs = seen.map((p) => p.x);
  const ys = seen.map((p) => p.y);
  return {
    left: Math.min(...xs),
    right: Math.max(...xs),
    top: Math.min(...ys),
    bottom: Math.max(...ys),
  };
}

const boxes = new Map<number, CarBox>();

/** The box around a season's car. Cars keep their true sizes, so an old one is shorter. */
export function carBox(year: number): CarBox {
  const model = carModelFor(year);
  let box = boxes.get(model.decade);
  if (box === undefined) {
    box = boxOf(model);
    boxes.set(model.decade, box);
  }
  return box;
}

/** The picture of a car: its box with room for the shadow, in whole px so it stays sharp. */
export function carFrame(year: number): CarBox {
  const box = carBox(year);
  return {
    left: Math.floor(box.left - SHADOW_ROOM_PX),
    right: Math.ceil(box.right + SHADOW_ROOM_PX),
    top: Math.floor(box.top - SHADOW_ROOM_PX),
    bottom: Math.ceil(box.bottom + SHADOW_ROOM_PX / 2),
  };
}
