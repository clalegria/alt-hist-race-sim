/** The 3D shapes a car is built from, each made from the model's numbers. */

import {
  type Loft,
  type Plate,
  type PodStation,
  type Pods,
  type Point3,
  sampler,
  type Wing,
} from "@alt-hist/web/src/lib/car-models.js";
import * as THREE from "three";

/** How finely bodywork is cut: rings along it, and points round each. */
const ALONG = 56;
const AROUND = 40;

/** How far a pod's inner edge is buried in the body, from the car's middle. */
const POD_ROOT_M = 0.06;
/** The width of the lip round a pod's intake. */
const LIP_M = 0.028;
/** How far back from its front a pod's lean fades out. */
const SWEEP_REACH_M = 0.5;

function geometry(positions: number[], uvs: number[] | null, index: number[]) {
  const made = new THREE.BufferGeometry();
  made.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  if (uvs !== null) {
    made.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  }
  made.setIndex(index);
  made.computeVertexNormals();
  return made;
}

/**
 * Bodywork through its cross-sections, closed at both ends. Unwrapped for its
 * paint: along the car across the picture, and round it, from the floor up the
 * near side and over, up it.
 */
export function loftShape({ stations, square }: Loft): THREE.BufferGeometry {
  const section = sampler(stations);
  const x0 = stations[0]?.[0] ?? 0;
  const x1 = stations.at(-1)?.[0] ?? 0;
  const power = 2 / square;
  const curve = (value: number) => Math.sign(value) * Math.abs(value) ** power;
  const rings = ALONG + 3;
  const positions: number[] = [];
  const uvs: number[] = [];
  const index: number[] = [];
  for (let i = 0; i < rings; i++) {
    const u = Math.min(1, Math.max(0, (i - 1) / ALONG));
    const x = x0 + (x1 - x0) * u;
    const [, halfWidth, bottom, top] = section(x);
    // The first and last rings are drawn in to a point, which caps the ends.
    const size = i === 0 || i === rings - 1 ? 0.001 : 1;
    for (let j = 0; j <= AROUND; j++) {
      const angle = (j / AROUND) * 2 * Math.PI;
      positions.push(
        x,
        (bottom + top) / 2 + curve(-Math.cos(angle)) * ((top - bottom) / 2) * size,
        curve(Math.sin(angle)) * halfWidth * size,
      );
      uvs.push(u, j / AROUND);
    }
  }
  const width = AROUND + 1;
  for (let i = 0; i < rings - 1; i++) {
    for (let j = 0; j < AROUND; j++) {
      const a = i * width + j;
      const b = a + width;
      index.push(a, b, a + 1, b, b + 1, a + 1);
    }
  }
  const made = geometry(positions, uvs, index);
  // The seam along the floor has two sets of points: give both the same normal.
  const normals = made.getAttribute("normal");
  for (let i = 0; i < rings; i++) {
    const a = i * width;
    const b = a + AROUND;
    const normal = new THREE.Vector3(
      normals.getX(a) + normals.getX(b),
      normals.getY(a) + normals.getY(b),
      normals.getZ(a) + normals.getZ(b),
    ).normalize();
    normals.setXYZ(a, normal.x, normal.y, normal.z);
    normals.setXYZ(b, normal.x, normal.y, normal.z);
  }
  return made;
}

/** Where a pod's paint runs from its floor to its top edge, up the picture. */
export const POD_SIDE = { bottom: 0.1, top: 0.4 } as const;

interface RingPoint {
  z: number;
  y: number;
  v: number;
}

/** How many of a ring's points are under the floor, and on the deck. */
const FLOOR_POINTS = 3;
const DECK = [0.05, 0.3, 0.6, 0.9, 1] as const;

/** A pod's outline at one station: out along the floor, up its side, back over the deck. */
function podRing(station: PodStation): RingPoint[] {
  const [, outerTop, outerFloor, floor, edge, deck, topRadius, floorRadius, undercut] = station;
  const ring: RingPoint[] = [];
  const side = (y: number) => {
    const share = Math.min(1, Math.max(0, (y - floor) / (edge - floor)));
    return POD_SIDE.bottom + (POD_SIDE.top - POD_SIDE.bottom) * share;
  };
  for (const k of [0, 0.5, 0.95]) {
    const z = POD_ROOT_M + (outerFloor - floorRadius - POD_ROOT_M) * k;
    ring.push({ z, y: floor, v: POD_SIDE.bottom * 0.8 * k });
  }
  for (let i = 0; i <= 4; i++) {
    const angle = ((i / 4) * Math.PI) / 2;
    const y = floor + floorRadius - Math.cos(angle) * floorRadius;
    ring.push({ z: outerFloor - floorRadius + Math.sin(angle) * floorRadius, y, v: side(y) });
  }
  for (let i = 1; i <= 11; i++) {
    const k = i / 12;
    const scoop = undercut * Math.sin(Math.PI * Math.min(1, k * 1.25));
    const y = floor + floorRadius + (edge - topRadius - floor - floorRadius) * k;
    ring.push({ z: outerFloor + (outerTop - outerFloor) * k ** 0.8 - scoop, y, v: side(y) });
  }
  const shoulder = outerTop - topRadius;
  const slope = Math.atan2(deck - edge, shoulder - POD_ROOT_M);
  for (let i = 0; i <= 8; i++) {
    const angle = (i / 8) * (Math.PI / 2 + slope);
    const y = edge - topRadius + Math.sin(angle) * topRadius;
    ring.push({ z: shoulder + Math.cos(angle) * topRadius, y, v: side(y) });
  }
  for (const k of DECK) {
    ring.push({
      z: shoulder - Math.sin(slope) * topRadius + (POD_ROOT_M - shoulder) * k,
      y: edge + (deck - edge) * k,
      v: POD_SIDE.top + 0.5 * k,
    });
  }
  return ring;
}

/** A point's x once the pod's front leans back as its model says. */
function swept(pod: Pods, x: number, { z, y }: Pick<RingPoint, "z" | "y">): number {
  const front = pod.stations.at(-1);
  const [x1, floor] = [front?.[0] ?? 0, front?.[3] ?? 0];
  const near = Math.min(1, Math.max(0, 1 - (x1 - x) / SWEEP_REACH_M));
  return x + near * near * (pod.sweep[0] * (z - pod.bodySide) + pod.sweep[1] * (y - floor));
}

/** One side's sidepod (`side` 1 near, -1 far), open at both ends. */
export function podShape(pod: Pods, side: 1 | -1): THREE.BufferGeometry {
  const section = sampler(pod.stations);
  const x0 = pod.stations[0]?.[0] ?? 0;
  const x1 = pod.stations.at(-1)?.[0] ?? 0;
  const positions: number[] = [];
  const uvs: number[] = [];
  const index: number[] = [];
  let width = 0;
  for (let i = 0; i <= ALONG; i++) {
    const u = i / ALONG;
    const x = x0 + (x1 - x0) * u;
    const ring = podRing(section(x));
    width = ring.length;
    for (const point of ring) {
      positions.push(swept(pod, x, point), point.y, point.z * side);
      uvs.push(u, point.v);
    }
  }
  for (let i = 0; i < ALONG; i++) {
    for (let j = 0; j < width - 1; j++) {
      const a = i * width + j;
      const b = a + width;
      if (side > 0) {
        index.push(a, b, a + 1, b, b + 1, a + 1);
      } else {
        index.push(a, a + 1, b, b, a + 1, b + 1);
      }
    }
  }
  return geometry(positions, uvs, index);
}

type Outline = readonly { z: number; y: number }[];

/** The intake's edge: a lip's width inside the pod's own outline, down to the body. */
function intakeOutline(pod: Pods, front: PodStation): Outline {
  const [, outerTop, , floor, edge] = front;
  const ring = podRing(front);
  const [low, high] = pod.inlet.map((share) => floor + (edge - floor) * share) as [number, number];
  const radius = Math.min(0.045, (high - low) * 0.3);
  const inner = pod.bodySide + 0.015;
  const outer = (y: number) => {
    let z = outerTop;
    const sides = ring.slice(FLOOR_POINTS, -DECK.length);
    for (const [i, from] of sides.entries()) {
      const to = sides[i + 1];
      if (to !== undefined && from.y <= y && to.y >= y && to.y > from.y) {
        z = from.z + ((to.z - from.z) * (y - from.y)) / (to.y - from.y);
      }
    }
    return z - LIP_M;
  };
  const outline = [{ z: inner, y: low }];
  const [bottom, top] = [outer(low + radius), outer(high - radius)];
  const corner = Array.from({ length: 5 }, (_, i) => ((i / 4) * Math.PI) / 2);
  for (const angle of corner) {
    outline.push({
      z: bottom - radius + Math.sin(angle) * radius,
      y: low + radius - Math.cos(angle) * radius,
    });
  }
  for (let i = 1; i < 5; i++) {
    const y = low + radius + (high - low - 2 * radius) * (i / 5);
    outline.push({ z: outer(y), y });
  }
  for (const angle of corner) {
    outline.push({
      z: top - radius + Math.cos(angle) * radius,
      y: high - radius + Math.sin(angle) * radius,
    });
  }
  outline.push({ z: inner, y: high });
  return outline;
}

/** The flat end of a pod: its front, its cut-off tail, or the dark intake set in the front. */
export function podEnd(
  pod: Pods,
  side: 1 | -1,
  end: "front" | "tail" | "intake",
): THREE.BufferGeometry {
  const station = (end === "tail" ? pod.stations[0] : pod.stations.at(-1)) as PodStation;
  const x = station[0];
  const outline = end === "intake" ? intakeOutline(pod, station) : podRing(station);
  const triangles = THREE.ShapeUtils.triangulateShape(
    outline.map(({ z, y }) => new THREE.Vector2(z, y)),
    [],
  );
  // The intake stands just proud of the face it is set in, so it is not lost in it.
  const proud = end === "intake" ? 0.004 : 0;
  const positions = outline.flatMap(({ z, y }) => [
    (end === "tail" ? x : swept(pod, x, { z, y })) + proud,
    y,
    z * side,
  ]);
  // Every point on the picture's top edge, clear of the stripes: plain paint.
  const uvs = outline.flatMap(() => [0, 0.99]);
  const made = geometry(positions, uvs, triangles.flat());
  const facing = end === "tail" ? -1 : 1;
  if (Math.sign(made.getAttribute("normal").getX(2)) === facing) {
    return made;
  }
  return geometry(
    positions,
    uvs,
    triangles.flatMap(([a = 0, b = 0, c = 0]) => [a, c, b]),
  );
}

/** A blade's cross-section, in shares of its chord. */
const BLADE = [
  [-0.5, 0],
  [-0.2, 0.05],
  [0.2, 0.08],
  [0.45, 0.05],
  [0.5, 0],
  [0.2, -0.01],
  [-0.2, -0.02],
] as const;

/** A cambered blade, swept and raised toward its tips. */
export function wingShape(wing: Wing): THREE.BufferGeometry {
  const { x, y, halfSpan, chord, angle, sweep = 0, rise = 0 } = wing;
  const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
  const steps = 14;
  const positions: number[] = [];
  const index: number[] = [];
  for (let i = 0; i <= steps; i++) {
    const across = (i / steps) * 2 - 1;
    const tip = Math.abs(across) ** 2.2;
    for (const [along, up] of BLADE) {
      positions.push(
        x + sweep * tip + (along * cos - up * sin) * chord,
        y + rise * tip + (along * sin + up * cos) * chord,
        across * halfSpan,
      );
    }
  }
  const width = BLADE.length;
  for (let i = 0; i < steps; i++) {
    for (let j = 0; j < width; j++) {
      const a = i * width + j;
      const b = i * width + ((j + 1) % width);
      index.push(a, a + width, b, b, a + width, b + width);
    }
  }
  return geometry(positions, null, index);
}

const PLATE_THICKNESS_M = 0.018;

export function plateShape({ points }: Plate, z: number): THREE.BufferGeometry {
  const outline = new THREE.Shape(points.map(([x, y]) => new THREE.Vector2(x, y)));
  const made = new THREE.ExtrudeGeometry(outline, {
    depth: PLATE_THICKNESS_M,
    bevelEnabled: false,
  });
  return made.translate(0, 0, z - PLATE_THICKNESS_M / 2);
}

export function tubeShape(points: readonly Point3[], radius: number): THREE.BufferGeometry {
  const line = new THREE.CatmullRomCurve3(
    points.map((point) => new THREE.Vector3(...point)),
    false,
    "catmullrom",
    0.3,
  );
  return new THREE.TubeGeometry(line, 28, radius, 8);
}

export function rodShape(from: Point3, to: Point3, radius: number): THREE.BufferGeometry {
  const line = new THREE.LineCurve3(new THREE.Vector3(...from), new THREE.Vector3(...to));
  return new THREE.TubeGeometry(line, 1, radius, 6);
}

/** A tyre with rounded shoulders, its axle along z. */
export function tyreShape(
  radius: number,
  halfWidth: number,
  rim: number,
  grooves: boolean,
): THREE.BufferGeometry {
  const wall = radius * 0.975;
  const profile: [number, number][] = [
    [rim, -1],
    [radius * 0.9, -1],
    [wall, -0.88],
    [radius, -0.7],
  ];
  for (const at of grooves ? [-0.42, 0, 0.42] : []) {
    profile.push([radius, at - 0.07], [wall, at - 0.06], [wall, at + 0.06], [radius, at + 0.07]);
  }
  profile.push([radius, 0.7], [wall, 0.88], [radius * 0.9, 1], [rim, 1]);
  profile.push([rim * 0.97, 0.5], [rim * 0.97, -0.5], [rim, -1]);
  const made = new THREE.LatheGeometry(
    profile.map(([r, across]) => new THREE.Vector2(r, across * halfWidth)),
    44,
  );
  made.rotateX(Math.PI / 2);
  // A lathe winds the way its profile runs, which here is inside out.
  made.index?.array.reverse();
  made.computeVertexNormals();
  return made;
}
