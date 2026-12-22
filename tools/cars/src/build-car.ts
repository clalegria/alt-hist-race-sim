/** A car as a 3D model, painted: `car-models.ts` made solid. */

import type {
  CarLivery,
  CarModel,
  CarRole,
  Loft,
  ModelWheel,
} from "@alt-hist/web/src/lib/car-models.js";
import type { Paint } from "@alt-hist/web/src/lib/livery.js";
import * as THREE from "three";
import {
  loftShape,
  POD_SIDE,
  plateShape,
  podEnd,
  podShape,
  rodShape,
  tubeShape,
  tyreShape,
  wingShape,
} from "./shapes.js";

const SIDES = [1, -1] as const;

/** The bodywork's paint as a picture, in px. */
const PAINT_WIDTH = 1024;
const PAINT_HEIGHT = 512;

/** Where stripe 1 runs along the top of the nose: round the body, and along it. */
const SPINE = { from: 0.64, low: 0.475, high: 0.5 } as const;

/** Where the panel gaps are, along the main body. */
const PANEL_GAPS = [0.42, 0.72, 0.93] as const;

/** Paint for a loft or, with no `loft`, a sidepod, unwrapped as `shapes.ts` unwraps them. */
function paintwork(livery: CarLivery | undefined, paint: Paint, loft?: Loft) {
  const canvas = new OffscreenCanvas(PAINT_WIDTH, PAINT_HEIGHT);
  const g = canvas.getContext("2d");
  if (g === null) {
    throw new Error("No 2D canvas to paint on.");
  }
  g.fillStyle = paint.P;
  g.fillRect(0, 0, PAINT_WIDTH, PAINT_HEIGHT);
  // How far round the bodywork a share of its height is.
  const round = (share: number) => {
    if (loft === undefined) {
      return POD_SIDE.bottom + (POD_SIDE.top - POD_SIDE.bottom) * share;
    }
    const y = 2 * share - 1;
    return Math.acos(-Math.sign(y) * Math.abs(y) ** (loft.square / 2)) / (2 * Math.PI);
  };
  const strip = (low: number, high: number, from: number, to: number, colour: string) => {
    g.fillStyle = colour;
    // Both sides of a body; a pod's picture is one side already.
    const sides =
      loft === undefined
        ? [[low, high] as const]
        : [[low, high] as const, [1 - high, 1 - low] as const];
    for (const [a, b] of sides) {
      g.fillRect(
        from * PAINT_WIDTH,
        (1 - b) * PAINT_HEIGHT,
        (to - from) * PAINT_WIDTH,
        (b - a) * PAINT_HEIGHT,
      );
    }
  };
  if (livery !== undefined) {
    const { from, to, bands, roundel, louvres, spine } = livery;
    const middle = (bands[0] + bands[1]) / 2;
    strip(round(middle), round(bands[1]), from, to, paint[1]);
    strip(round(bands[0]), round(middle), from, to, paint[2]);
    if (spine) {
      strip(SPINE.low, SPINE.high, SPINE.from, 1, paint[1]);
    }
    if (roundel !== undefined && loft !== undefined) {
      const length = (loft.stations.at(-1)?.[0] ?? 0) - (loft.stations[0]?.[0] ?? 0);
      const flat = loft.square > 4;
      // On both flanks of a round body, or once on the flat top of a wedge.
      for (const v of flat ? [0.5] : [0.27, 0.73]) {
        g.fillStyle = "#f4f3ef";
        g.beginPath();
        g.ellipse(
          roundel * PAINT_WIDTH,
          (1 - v) * PAINT_HEIGHT,
          (0.19 / length) * PAINT_WIDTH,
          (flat ? 0.109 : 0.1) * PAINT_HEIGHT,
          0,
          0,
          2 * Math.PI,
        );
        g.fill();
      }
    }
    if (louvres !== undefined) {
      g.strokeStyle = "rgba(0,0,0,.55)";
      g.lineWidth = 4;
      for (let i = 0; i < 10; i++) {
        const x = (louvres[0] + ((louvres[1] - louvres[0]) * i) / 9) * PAINT_WIDTH;
        for (const v of [0.34, 0.66]) {
          g.beginPath();
          g.moveTo(x, (1 - v) * PAINT_HEIGHT - 16);
          g.lineTo(x, (1 - v) * PAINT_HEIGHT + 16);
          g.stroke();
        }
      }
    }
  }
  if (loft?.livery !== undefined) {
    g.strokeStyle = "rgba(0,0,0,.32)";
    g.lineWidth = 1.5;
    for (const u of PANEL_GAPS) {
      g.beginPath();
      g.moveTo(u * PAINT_WIDTH, 0);
      g.lineTo(u * PAINT_WIDTH, PAINT_HEIGHT);
      g.stroke();
    }
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}

/** Glossy paint: its shine is the same whatever its colour, which `page.ts` relies on. */
function gloss(options: THREE.MeshPhysicalMaterialParameters) {
  return new THREE.MeshPhysicalMaterial({
    ...options,
    roughness: 0.5,
    specularIntensity: 0.25,
    clearcoat: 0.5,
    clearcoatRoughness: 0.07,
  });
}

const matt = (color: string, options: THREE.MeshStandardMaterialParameters = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness: 0.9, ...options });

/** Materials that are the same on every car. */
function fixedMaterials() {
  return {
    m: matt("#c9ced3", { metalness: 0.9, roughness: 0.28 }),
    x: matt("#3c4045", { metalness: 0.6, roughness: 0.5 }),
    c: matt("#1d1f22", { metalness: 0.2, roughness: 0.42, side: THREE.DoubleSide }),
    w: matt("#f4f3ef"),
    // Seen from behind too, inside the far wheels.
    k: matt("#08090a", { side: THREE.DoubleSide }),
    s: matt("#3a4252"),
    r: matt("#ff2a1f", { emissive: "#ff1808", emissiveIntensity: 2.4 }),
    g: matt("#cfe3ee", {
      transparent: true,
      opacity: 0.45,
      roughness: 0.05,
      side: THREE.DoubleSide,
    }),
    tyre: matt("#17181a"),
    rim: matt("#5d646b", { metalness: 0.75, roughness: 0.35 }),
    helmet: gloss({ color: "#e6e9eb" }),
    visor: matt("#0e1622", { metalness: 0.4, roughness: 0.1 }),
  };
}

export function buildCar(model: CarModel, paint: Paint): THREE.Group {
  const car = new THREE.Group();
  const materials: Record<CarRole | "tyre" | "rim" | "helmet" | "visor", THREE.Material> = {
    ...fixedMaterials(),
    P: gloss({ color: paint.P }),
    "1": gloss({ color: paint[1] }),
    "2": gloss({ color: paint[2] }),
  };
  const add = (
    shape: THREE.BufferGeometry,
    material: THREE.Material,
    parent: THREE.Object3D = car,
  ) => {
    const mesh = new THREE.Mesh(shape, material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };
  const ball = new THREE.SphereGeometry(1, 24, 16);
  const blob = (
    material: THREE.Material,
    at: readonly [number, number],
    size: readonly [number, number, number],
  ) => {
    const mesh = add(ball, material);
    mesh.position.set(at[0], at[1], 0);
    mesh.scale.set(...size);
  };

  for (const loft of model.lofts) {
    add(loftShape(loft), gloss({ map: paintwork(loft.livery, paint, loft) }));
    const nose = loft.stations.at(-1);
    if (loft.mouth && nose !== undefined) {
      const [x, halfWidth, bottom, top] = nose;
      const tall = top - bottom;
      blob(materials.k, [x, top - tall * 0.36], [0.02, tall * 0.26, halfWidth * 0.82]);
    }
  }
  if (model.pods !== undefined) {
    const { pods } = model;
    const skin = gloss({ map: paintwork(pods.livery, paint) });
    for (const side of SIDES) {
      add(podShape(pods, side), skin);
      add(podEnd(pods, side, "front"), skin);
      add(podEnd(pods, side, "intake"), materials.k);
      if (pods.openTail) {
        add(podEnd(pods, side, "tail"), materials.x);
      }
    }
  }
  if (model.grille !== undefined) {
    const [x, y, halfHeight, halfWidth] = model.grille;
    blob(materials.k, [x, y], [0.02, halfHeight, halfWidth]);
  }
  {
    const [x, y, halfLength, halfWidth] = model.cockpit;
    blob(materials.k, [x, y], [halfLength, 0.035, halfWidth]);
  }
  if (model.torso !== undefined) {
    const [x, y, r] = model.torso;
    blob(materials.s, [x, y], [r, r * 0.8, r * 1.15]);
  }
  {
    const [x, y, r] = model.helmet;
    blob(materials.helmet, [x, y], [r, r * 1.04, r * 0.95]);
    const { PI } = Math;
    const visor = add(
      new THREE.SphereGeometry(1, 24, 8, PI * 0.62, PI * 0.76, PI * 0.36, PI * 0.22),
      materials.visor,
    );
    visor.scale.set(r * 1.04, r * 1.08, r);
    visor.position.set(x, y, 0);
  }
  if (model.screen !== undefined) {
    const [x, y, height, halfWidth] = model.screen;
    const { PI } = Math;
    const screen = add(
      new THREE.CylinderGeometry(
        halfWidth * 0.86,
        halfWidth,
        height,
        20,
        1,
        true,
        PI * 0.1,
        PI * 0.8,
      ),
      materials.g,
    );
    screen.position.set(x - halfWidth * 0.7, y + height / 2, 0);
    screen.castShadow = false;
  }
  for (const { centre, size, role, mirror } of model.boxes) {
    for (const side of mirror ? SIDES : [1]) {
      add(new THREE.BoxGeometry(...size), materials[role]).position.set(
        centre[0],
        centre[1],
        centre[2] * side,
      );
    }
  }
  for (const wing of model.wings) {
    add(wingShape(wing), materials[wing.role]);
  }
  for (const plate of model.plates) {
    for (const side of SIDES) {
      add(plateShape(plate, plate.z * side), materials[plate.role]);
    }
  }
  for (const { points, radius, role, mirror } of model.tubes) {
    for (const side of mirror ? SIDES : [1]) {
      const line = points.map(([x, y, z]) => [x, y, z * side] as const);
      add(tubeShape(line, radius), materials[role]);
    }
  }
  if (model.trumpets !== undefined) {
    const { x: xs, y, z, h } = model.trumpets;
    for (const x of xs) {
      for (const side of SIDES) {
        add(new THREE.CylinderGeometry(0.045, 0.024, h, 14), materials.m).position.set(
          x,
          y + h / 2,
          z * side,
        );
      }
    }
  }
  addWheels(car, model, materials, add);
  return car;
}

/** Each wishbone: how far along its body end is, and both ends' heights in wheel radii. */
const WISHBONES = [
  [0.24, 0.62, 1.3],
  [-0.24, 0.62, 1.3],
  [0.2, 1.35, 1.5],
  [-0.2, 1.35, 1.5],
] as const;

/**
 * The wheels and what holds them. The faces are left without spokes: the page
 * lays the turning part of the near ones over the picture (`TrackSprite.tsx`),
 * and the far ones show only their backs.
 */
function addWheels(
  car: THREE.Group,
  model: CarModel,
  materials: Record<"tyre" | "rim" | "m" | "k" | "c" | "x", THREE.Material>,
  add: (
    shape: THREE.BufferGeometry,
    material: THREE.Material,
    parent?: THREE.Object3D,
  ) => THREE.Mesh,
) {
  const { wheels } = model;
  const metal = wheels.bright ? materials.m : materials.rim;
  const wheel = ({ x, radius, halfWidth, z }: ModelWheel, side: 1 | -1) => {
    const rim = radius * wheels.rim;
    const hub = new THREE.Group();
    hub.position.set(x, radius, z * side);
    hub.rotation.y = side > 0 ? 0 : Math.PI;
    add(tyreShape(radius, halfWidth, rim, wheels.grooves ?? false), materials.tyre, hub);
    if (wheels.band !== undefined) {
      const middle = (radius + rim) / 2;
      const band = new THREE.RingGeometry(middle - 0.006, middle + 0.014, 44);
      add(band.translate(0, 0, halfWidth + 0.003), matt(wheels.band), hub).castShadow = false;
    }
    const lip = new THREE.TorusGeometry(rim * 0.97, 0.013, 8, 44);
    add(lip.translate(0, 0, halfWidth * 0.96), metal, hub);
    const covered = wheels.kind === "cover";
    const back = new THREE.CircleGeometry(rim * 0.98, 32);
    add(
      back.translate(0, 0, halfWidth * (covered ? 0.8 : 0.25)),
      covered ? materials.c : materials.k,
      hub,
    );
    const inner = (z - halfWidth * 0.6) * side;
    const arm = model.decade < 1980 ? materials.m : materials.c;
    car.add(hub);
    if (model.axle === "beam") {
      add(rodShape([x, radius, 0], [x, radius, inner], 0.032), materials.x);
    } else {
      for (const [along, outer, body] of WISHBONES) {
        add(
          rodShape([x + along, radius * body, 0.16 * side], [x, radius * outer, inner], 0.017),
          arm,
        );
      }
    }
  };
  for (const side of SIDES) {
    wheel(wheels.front, side);
    wheel(wheels.rear, side);
  }
}
