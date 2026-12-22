/**
 * The team cars from the side: each decade's model (`car-models.ts`) as SVG
 * shapes, nose to the right, with light on them.
 *
 * **Each shape names a *role* rather than a colour**: `P` is "the team's
 * primary colour", not red, so one drawing serves every team and the livery is
 * applied when it is rendered (`TeamCar.tsx`). Light and shade are gradients of
 * black and white laid over the colour (`Shine`), so they suit any livery.
 *
 * Every drawing fills the width of the same canvas, so the cars line up in a
 * table; only Home's track shows their true sizes.
 *
 * Display only, like `livery.ts`: nothing here reaches the engine.
 */

import {
  CAR_MODELS,
  type CarLivery,
  type CarModel,
  type CarRole,
  carExtent,
  carModelFor,
  type LoftStation,
  type ModelWheel,
  sampler,
} from "./car-models.js";

/** The canvas every car is drawn on, in canvas units. */
export const CANVAS_WIDTH = 240;
export const CANVAS_HEIGHT = 70;

/** Where every tyre touches the road, so cars side by side stand level. */
export const GROUND = 69;

/** Kept clear at each end of the canvas, in canvas units. */
const END_ROOM = 2;

/** The light laid over a shape: bodywork, dull parts, bright metal, a round pipe. */
export type Shine = "lit" | "dull" | "chrome" | "pipe";

export interface CarShape {
  /** An SVG path on the canvas. */
  readonly d: string;
  /** None: the shape is only light, laid over what is already drawn. */
  readonly role?: CarRole;
  readonly shine?: Shine;
  /** A stroke width in canvas units: the shape is a line, not a filled one. */
  readonly line?: number;
  readonly opacity?: number;
  /** Too small to see in a table row, so left out there. */
  readonly fine?: boolean;
}

export interface Wheel {
  /** Centre on the canvas. */
  readonly cx: number;
  readonly cy: number;
  readonly r: number;
}

export interface CarDrawing {
  /** The decade it stands for, e.g. 1970. */
  readonly decade: number;
  /** Everything behind the helmet, back to front. */
  readonly behind: readonly CarShape[];
  readonly helmet: { readonly cx: number; readonly cy: number; readonly r: number };
  /** Everything between the helmet and the wheels, back to front. */
  readonly front: readonly CarShape[];
  readonly wheels: readonly Wheel[];
  /** Everything in front of the wheels: endplates and the halo. */
  readonly over: readonly CarShape[];
  /** Every filled shape's edge as one path: the car's silhouette, for the outline. */
  readonly silhouette: string;
}

/** The side view's layers the helmet and the wheels are drawn at. */
const HELMET_LAYER = 2;
const WHEEL_LAYER = 6.5;
/** A sidepod's deck, behind its side. */
const DECK_LAYER = 4.4;
const POD_LAYER = 5;

/** A circle as a path, so it can sit in a shape list or an outline. */
export function circlePath(cx: number, cy: number, r: number): string {
  return ellipsePath(cx, cy, r, r);
}

const n = (value: number) => String(Math.round(value * 100) / 100);

function ellipsePath(cx: number, cy: number, rx: number, ry: number): string {
  const radii = `${n(rx)},${n(ry)}`;
  return `M${n(cx - rx)},${n(cy)}a${radii} 0 1,0 ${n(2 * rx)},0a${radii} 0 1,0 ${n(-2 * rx)},0Z`;
}

/** The step a slope is measured over, in metres. */
const SLOPE_STEP = 1e-4;

function drawingOf(model: CarModel): CarDrawing {
  const [back, front] = carExtent(model);
  const heights = [
    model.helmet[1] + model.helmet[2],
    ...model.lofts.flatMap((loft) => loft.stations.map(([, , , top]) => top)),
    ...model.plates.flatMap((plate) => plate.points.map(([, y]) => y)),
  ];
  // Canvas units to the metre: as wide as the canvas, unless too tall for it.
  const scale = Math.min(
    (CANVAS_WIDTH - 2 * END_ROOM) / (front - back),
    (GROUND - 1) / Math.max(...heights),
  );
  const X = (x: number) => CANVAS_WIDTH / 2 + (x - (back + front) / 2) * scale;
  const Y = (y: number) => GROUND - y * scale;
  const at = (x: number, y: number) => `${n(X(x))},${n(Y(y))}`;
  const polygon = (points: readonly (readonly [number, number])[]) =>
    `M${points.map(([x, y]) => at(x, y)).join("L")}Z`;

  const layers: { layer: number; shape: CarShape }[] = [];
  const put = (layer: number, shape: CarShape) => layers.push({ layer, shape });
  const edges: string[] = [];
  const solid = (layer: number, shape: CarShape) => {
    put(layer, shape);
    edges.push(shape.d);
  };

  // --- bodywork: strips along a body, between two shares of its height ---
  const bodywork = (
    stations: readonly LoftStation[],
    { layer, livery }: { layer: number; livery?: CarLivery | undefined },
  ) => {
    const section = sampler(stations);
    const xs = stations.map(([x]) => x);
    const x0 = Math.min(...xs);
    const x1 = Math.max(...xs);
    const along = (share: number) => x0 + (x1 - x0) * share;
    const height = (x: number, share: number) => {
      const [, , bottom, top] = section(x);
      return bottom + (top - bottom) * share;
    };
    // The sections are joined by cubics, so each stretch is one Bézier exactly.
    const edge = (points: readonly number[], share: number) =>
      points
        .slice(1)
        .map((to, i) => {
          const from = points[i] ?? to;
          const third = (to - from) / 3;
          const inward = Math.sign(third) * SLOPE_STEP;
          const y = (x: number) => height(x, share);
          const leaving = (y(from + inward) - y(from)) / inward;
          const arriving = (y(to) - y(to - inward)) / inward;
          return `C${at(from + third, y(from) + leaving * third)} ${at(to - third, y(to) - arriving * third)} ${at(to, y(to))}`;
        })
        .join("");
    const strip = (low: number, high: number, from = 0, to = 1) => {
      const ends = [along(from), along(to)] as const;
      const points = [ends[0], ...xs.filter((x) => x > ends[0] && x < ends[1]), ends[1]];
      const reversed = points.toReversed();
      return `M${at(ends[0], height(ends[0], high))}${edge(points, high)}L${at(ends[1], height(ends[1], low))}${edge(reversed, low)}Z`;
    };
    solid(layer, { d: strip(0, 1), role: "P" });
    if (livery !== undefined) {
      const { from, to, bands } = livery;
      const middle = (bands[0] + bands[1]) / 2;
      put(layer, { d: strip(middle, bands[1], from, to), role: "1" });
      put(layer, { d: strip(bands[0], middle, from, to), role: "2" });
      if (livery.roundel !== undefined) {
        const x = along(livery.roundel);
        const r = (height(x, 1) - height(x, 0)) * 0.33 * scale;
        put(layer, { d: circlePath(X(x), Y(height(x, 0.5)), r), role: "w" });
      }
      if (livery.louvres !== undefined) {
        const [first, last] = livery.louvres;
        const slats = Array.from({ length: 9 }, (_, i) => along(first + ((last - first) * i) / 8));
        const d = slats.map((x) => `M${at(x, 0.68)}L${at(x - 0.03, 0.59)}`).join("");
        put(layer, { d, role: "k", line: 0.02 * scale, opacity: 0.45, fine: true });
      }
    }
    // Light: the shade over the whole side, the sky along its shoulder, the road under it.
    put(layer, { d: strip(0, 1), shine: "lit" });
    put(layer, { d: strip(0.8, 0.93, 0.03, 0.97), role: "w", opacity: 0.34 });
    put(layer, { d: strip(0.02, 0.1, 0.05, 0.95), role: "w", opacity: 0.1, fine: true });
  };
  for (const loft of model.lofts) {
    bodywork(loft.stations, { layer: loft.layer, livery: loft.livery });
    const nose = loft.stations.at(-1);
    if (loft.mouth && nose !== undefined) {
      const [x, , bottom, top] = nose;
      const tall = top - bottom;
      put(loft.layer, {
        d: ellipsePath(X(x - 0.035), Y(bottom + tall * 0.72), 0.03 * scale, tall * 0.24 * scale),
        role: "k",
      });
    }
  }
  if (model.pods !== undefined) {
    const { stations, inlet, livery } = model.pods;
    // From the side a pod is its flank, with the deck rising behind it to the engine cover.
    bodywork(
      stations.map(([x, out, , , edge, deck]) => [x, out, edge - 0.03, deck]),
      { layer: DECK_LAYER },
    );
    bodywork(
      stations.map(([x, out, , floor, edge]) => [x, out, floor, edge]),
      { layer: POD_LAYER, livery },
    );
    const face = stations.at(-1);
    if (face !== undefined) {
      const [x, , , floor, edge] = face;
      const [low, high] = inlet.map((share) => floor + (edge - floor) * share) as [number, number];
      put(POD_LAYER, {
        d: polygon([
          [x - 0.045, high],
          [x, high],
          [x, low],
          [x - 0.06, low],
        ]),
        role: "k",
      });
    }
  }

  // --- everything bolted to it ---
  for (const { centre, size, role, layer } of model.boxes) {
    const [x, y] = centre;
    const [long, tall] = [size[0] / 2, size[1] / 2];
    solid(layer, {
      d: polygon([
        [x - long, y + tall],
        [x + long, y + tall],
        [x + long, y - tall],
        [x - long, y - tall],
      ]),
      role,
      shine: role === "m" ? "chrome" : role === "P" ? "lit" : "dull",
    });
  }
  for (const { x, y, chord, angle, role, layer } of model.wings) {
    const [dx, dy] = [(chord / 2) * Math.cos(angle), (chord / 2) * Math.sin(angle)];
    put(layer, { d: `M${at(x - dx, y - dy)}L${at(x + dx, y + dy)}`, role, line: 0.05 * scale });
  }
  for (const { points, role, layer } of model.plates) {
    solid(layer, { d: polygon(points), role, shine: role === "c" ? "dull" : "lit" });
  }
  for (const { points, radius, role, layer } of model.tubes) {
    // A tube that crosses the car shows only its near half.
    const near = points.filter(([, , z], i) => z >= 0 || i === 0);
    const d = `M${near.map(([x, y]) => at(x, y)).join("L")}`;
    const line = 2 * radius * scale;
    put(layer, { d, role: "k", line: line + 0.8 });
    put(layer, { d, role, line });
    put(layer, { d, role: "w", line: line / 4, opacity: role === "m" ? 0.6 : 0.3, fine: true });
  }
  if (model.trumpets !== undefined) {
    const { x: xs, y, h } = model.trumpets;
    for (const x of xs) {
      solid(HELMET_LAYER, {
        d: polygon([
          [x - 0.025, y],
          [x - 0.045, y + h],
          [x + 0.045, y + h],
          [x + 0.025, y],
        ]),
        role: "m",
        shine: "pipe",
      });
    }
  }
  if (model.screen !== undefined) {
    const [x, y, h] = model.screen;
    put(4, {
      d: polygon([
        [x + 0.04, y - 0.03],
        [x - 0.05, y + h],
        [x - 0.01, y + h],
        [x + 0.13, y - 0.04],
      ]),
      role: "g",
    });
  }
  if (model.torso !== undefined) {
    const [x, y, r] = model.torso;
    put(HELMET_LAYER, {
      d: ellipsePath(X(x), Y(y), r * 0.96 * scale, r * 0.9 * scale),
      role: "s",
    });
  }

  const wheel = ({ x, radius }: ModelWheel): Wheel => ({
    cx: X(x),
    cy: GROUND - radius * scale,
    r: radius * scale,
  });
  const wheels = [wheel(model.wheels.rear), wheel(model.wheels.front)];
  // The far side's tyres, a sliver past the near ones.
  for (const { cx, cy, r } of wheels) {
    put(-1, { d: circlePath(cx + 0.07 * scale, cy - 0.05 * scale, r * 0.97), role: "k" });
  }
  const [hx, hy, hr] = model.helmet;
  const helmet = { cx: X(hx), cy: Y(hy), r: hr * scale };

  layers.sort((a, b) => a.layer - b.layer);
  const between = (from: number, to: number) =>
    layers.filter(({ layer }) => layer > from && layer <= to).map(({ shape }) => shape);
  return {
    decade: model.decade,
    behind: between(Number.NEGATIVE_INFINITY, HELMET_LAYER),
    helmet,
    front: between(HELMET_LAYER, WHEEL_LAYER),
    wheels,
    over: between(WHEEL_LAYER, Number.POSITIVE_INFINITY),
    silhouette: [
      ...edges,
      circlePath(helmet.cx, helmet.cy, helmet.r),
      ...wheels.map(({ cx, cy, r }) => circlePath(cx, cy, r)),
    ].join(""),
  };
}

/** Oldest first, one for every model. */
export const CAR_DRAWINGS: readonly CarDrawing[] = CAR_MODELS.map(drawingOf);

/** The drawing for a season's car (`carModelFor`). */
export function carDrawingFor(year: number): CarDrawing {
  return CAR_DRAWINGS[CAR_MODELS.indexOf(carModelFor(year))] as CarDrawing;
}
