/**
 * The team cars as models: one per decade, in metres.
 *
 * Both pictures of a car are made from these numbers, so they cannot drift
 * apart: the side view everywhere in the app (`car-drawings.ts`), and the 3D
 * one on Home's track, rendered to images ahead of time (`pnpm cars`). After a
 * change here, run `pnpm cars`, or the track keeps the old shape.
 *
 * `x` runs forward along the car, `y` up from the road, `z` out toward the
 * viewer; the car drives to the right. `x = 0` is roughly the driver's back.
 *
 * Display only: nothing here reaches the engine.
 */

/**
 * What a part is painted in: `P` the primary colour, `1` and `2` the two
 * stripes (which colours they take follows the badge), `c` carbon, `x` dark
 * metal, `m` bright metal, `w` white, `k` an opening, `r` the rain light, `s`
 * the driver's overalls, `g` the windscreen.
 */
export type CarRole = "P" | "1" | "2" | "c" | "x" | "m" | "w" | "k" | "r" | "s" | "g";

/** A cross-section of the bodywork: x, half its width, its bottom and its top. */
export type LoftStation = readonly [x: number, halfWidth: number, bottom: number, top: number];

/** A cross-section of a sidepod, which runs into the body on its inner side. */
export type PodStation = readonly [
  x: number,
  /** How far out it reaches at its top edge, and at the floor. */
  outerTop: number,
  outerFloor: number,
  floor: number,
  /** The height of its outer top edge, and of its deck where it meets the body. */
  edge: number,
  deck: number,
  topRadius: number,
  floorRadius: number,
  /** How far its side is scooped in between floor and edge. */
  undercut: number,
];

/** Where the stripes run: shares of the length and of the height. */
export interface CarLivery {
  readonly from: number;
  readonly to: number;
  /** The bottom of stripe 2 and the top of stripe 1; they meet halfway. */
  readonly bands: readonly [number, number];
  /** Where along the length the white number roundel sits. */
  readonly roundel?: number;
  /** Where the bonnet's louvres start and end. */
  readonly louvres?: readonly [number, number];
  /** Stripe 1 also runs down the middle of the nose, seen from above. */
  readonly spine?: boolean;
}

/** Bodywork drawn through its cross-sections. */
export interface Loft {
  readonly stations: readonly LoftStation[];
  /** How square its cross-section is: 2 is an ellipse, higher is boxier. */
  readonly square: number;
  readonly layer: number;
  /** Open at the front: an airbox's intake. */
  readonly mouth?: boolean;
  readonly livery?: CarLivery;
}

export interface Pods {
  readonly stations: readonly PodStation[];
  /** The bottom and top of the intake, as shares of the front face. */
  readonly inlet: readonly [number, number];
  /** How far out the body's own side is at the intake. */
  readonly bodySide: number;
  /** How far the front face leans back, per metre outward and per metre up. */
  readonly sweep: readonly [number, number];
  /** Cut off square at the back, the radiators showing. */
  readonly openTail?: boolean;
  readonly livery?: CarLivery;
}

export type Point3 = readonly [x: number, y: number, z: number];

/** `layer` is the side view's order, back to front; `mirror` adds the far side's twin. */
interface Part {
  readonly role: CarRole;
  readonly layer: number;
  readonly mirror?: boolean;
}

export interface Box extends Part {
  readonly centre: Point3;
  readonly size: Point3;
}

export interface Tube extends Part {
  readonly points: readonly Point3[];
  readonly radius: number;
}

export interface Wing extends Part {
  readonly x: number;
  readonly y: number;
  readonly halfSpan: number;
  readonly chord: number;
  readonly angle: number;
  /** How far its tips are set back, and raised. */
  readonly sweep?: number;
  readonly rise?: number;
}

/** A flat upright panel, one on each side: an endplate or a bargeboard. */
export interface Plate extends Part {
  readonly points: readonly (readonly [x: number, y: number])[];
  readonly z: number;
}

export interface ModelWheel {
  readonly x: number;
  readonly radius: number;
  readonly halfWidth: number;
  /** How far out its middle is. */
  readonly z: number;
}

export interface Wheels {
  readonly front: ModelWheel;
  readonly rear: ModelWheel;
  /** Thin wire spokes, a five-spoke casting, or a many-spoked cover. */
  readonly kind: "wire" | "cast" | "cover";
  /** How far out the rim reaches, as a share of the radius; the rest is tyre. */
  readonly rim: number;
  /** Bright metal rather than dark. */
  readonly bright: boolean;
  /** The colour of the band on the tyre's wall. */
  readonly band?: string;
  readonly grooves?: boolean;
}

export interface CarModel {
  /** The decade it stands for, e.g. 1970. */
  readonly decade: number;
  readonly wheels: Wheels;
  /** The bodywork, back to front. */
  readonly lofts: readonly Loft[];
  readonly pods?: Pods;
  /** The nose's opening: x, y, half its height and half its width. */
  readonly grille?: readonly [number, number, number, number];
  /** x, y, half its length and half its width. */
  readonly cockpit: readonly [number, number, number, number];
  /** x, y and radius; the driver's shoulders the same. */
  readonly helmet: readonly [number, number, number];
  readonly torso?: readonly [number, number, number];
  /** x, y, height and half its width. */
  readonly screen?: readonly [number, number, number, number];
  /** The engine's intakes, standing up in pairs. */
  readonly trumpets?: {
    readonly x: readonly number[];
    readonly y: number;
    readonly z: number;
    readonly h: number;
  };
  readonly boxes: readonly Box[];
  readonly tubes: readonly Tube[];
  readonly wings: readonly Wing[];
  readonly plates: readonly Plate[];
  /** A solid axle, or wishbones. */
  readonly axle: "beam" | "wishbone";
}

// Front-engined cigar: tall wire wheels, a long bonnet, the exhausts down the side.
const FIFTIES: CarModel = {
  decade: 1950,
  wheels: {
    front: { x: 1.2, radius: 0.33, halfWidth: 0.075, z: 0.66 },
    rear: { x: -1.12, radius: 0.35, halfWidth: 0.095, z: 0.65 },
    kind: "wire",
    rim: 0.74,
    bright: true,
  },
  lofts: [
    {
      stations: [
        [-1.62, 0.03, 0.7, 0.76],
        [-1.35, 0.12, 0.66, 0.92],
        [-1, 0.17, 0.66, 1.02],
        [-0.8, 0.17, 0.66, 1.03],
        [-0.74, 0.12, 0.7, 0.98],
      ],
      square: 2.2,
      layer: 1,
    },
    {
      stations: [
        [-2.05, 0.03, 0.45, 0.5],
        [-1.92, 0.15, 0.34, 0.62],
        [-1.55, 0.27, 0.24, 0.77],
        [-1, 0.34, 0.2, 0.86],
        [-0.5, 0.37, 0.19, 0.85],
        [0, 0.36, 0.19, 0.83],
        [0.6, 0.33, 0.2, 0.8],
        [1.2, 0.29, 0.23, 0.76],
        [1.65, 0.23, 0.28, 0.69],
        [1.9, 0.17, 0.34, 0.62],
        [1.96, 0.13, 0.38, 0.58],
      ],
      square: 2.3,
      layer: 3,
      livery: { from: 0.04, to: 0.97, bands: [0.46, 0.6], louvres: [0.56, 0.78], roundel: 0.42 },
    },
  ],
  grille: [1.965, 0.48, 0.11, 0.095],
  cockpit: [-0.46, 0.845, 0.3, 0.2],
  helmet: [-0.56, 1.03, 0.125],
  torso: [-0.52, 0.84, 0.17],
  screen: [-0.14, 0.82, 0.17, 0.2],
  boxes: [],
  tubes: [
    {
      points: [
        [0.85, 0.52, 0.32],
        [0.62, 0.42, 0.4],
        [0.2, 0.36, 0.42],
        [-1, 0.34, 0.42],
        [-2, 0.36, 0.4],
      ],
      radius: 0.034,
      role: "m",
      layer: 7,
    },
    {
      points: [
        [0.65, 0.52, 0.33],
        [0.45, 0.43, 0.41],
        [0.1, 0.42, 0.43],
        [-1, 0.41, 0.43],
        [-1.95, 0.43, 0.41],
      ],
      radius: 0.034,
      role: "m",
      layer: 7,
    },
  ],
  wings: [],
  plates: [],
  axle: "beam",
};

// Rear-engined and slim, the engine bare behind the driver. Shorter than its neighbours.
const SIXTIES: CarModel = {
  decade: 1960,
  wheels: {
    front: { x: 1.17, radius: 0.3, halfWidth: 0.1, z: 0.69 },
    rear: { x: -1.13, radius: 0.33, halfWidth: 0.14, z: 0.67 },
    kind: "wire",
    rim: 0.66,
    bright: true,
  },
  lofts: [
    {
      stations: [
        [-1.5, 0.12, 0.24, 0.42],
        [-1.3, 0.2, 0.2, 0.46],
        [-0.75, 0.3, 0.16, 0.52],
        [-0.42, 0.34, 0.15, 0.68],
        [0, 0.34, 0.14, 0.65],
        [0.6, 0.3, 0.15, 0.58],
        [1.2, 0.24, 0.18, 0.51],
        [1.65, 0.155, 0.23, 0.44],
        [1.84, 0.07, 0.28, 0.38],
      ],
      square: 2.3,
      layer: 3,
      livery: { from: 0.3, to: 0.99, bands: [0.5, 0.64], spine: true, roundel: 0.62 },
    },
  ],
  grille: [1.845, 0.33, 0.055, 0.04],
  cockpit: [-0.22, 0.665, 0.3, 0.19],
  helmet: [-0.36, 0.83, 0.125],
  torso: [-0.3, 0.64, 0.16],
  screen: [0.02, 0.63, 0.17, 0.2],
  trumpets: { x: [-1.1, -0.98, -0.86, -0.74], y: 0.64, z: 0.07, h: 0.15 },
  boxes: [
    { centre: [-0.92, 0.56, 0], size: [0.52, 0.2, 0.34], role: "x", layer: 2 },
    { centre: [-0.92, 0.6, 0.15], size: [0.5, 0.09, 0.12], role: "m", layer: 2, mirror: true },
    { centre: [-1.42, 0.4, 0], size: [0.4, 0.2, 0.2], role: "x", layer: 2 },
  ],
  tubes: [
    {
      points: [
        [-0.75, 0.6, 0.05],
        [-1.05, 0.72, 0.1],
        [-1.4, 0.68, 0.12],
        [-2.02, 0.6, 0.12],
      ],
      radius: 0.042,
      role: "m",
      layer: 4,
      mirror: true,
    },
    {
      points: [
        [-0.55, 0.6, 0.12],
        [-0.56, 0.98, 0.09],
        [-0.56, 0.98, -0.09],
        [-0.55, 0.6, -0.12],
      ],
      radius: 0.014,
      role: "m",
      layer: 1,
    },
  ],
  wings: [],
  plates: [],
  axle: "wishbone",
};

// The wedge: huge rear tyres, small fronts, low boxes along the body and a tall airbox.
const SEVENTIES: CarModel = {
  decade: 1970,
  wheels: {
    front: { x: 1.28, radius: 0.27, halfWidth: 0.14, z: 0.68 },
    rear: { x: -1.18, radius: 0.36, halfWidth: 0.215, z: 0.62 },
    kind: "cast",
    rim: 0.56,
    bright: true,
  },
  lofts: [
    {
      stations: [
        [-1.12, 0.1, 0.66, 0.98],
        [-0.95, 0.15, 0.6, 1.18],
        [-0.65, 0.17, 0.5, 1.27],
        [-0.38, 0.16, 0.5, 1.28],
        [-0.27, 0.14, 0.56, 1.25],
      ],
      square: 3,
      layer: 1,
      mouth: true,
    },
    {
      stations: [
        [-1.15, 0.24, 0.15, 0.4],
        [-0.7, 0.38, 0.09, 0.6],
        [-0.3, 0.42, 0.08, 0.66],
        [0.1, 0.41, 0.08, 0.6],
        [0.6, 0.34, 0.09, 0.5],
        [1.15, 0.28, 0.1, 0.38],
        [1.7, 0.24, 0.1, 0.25],
        [2.05, 0.22, 0.11, 0.16],
      ],
      square: 7,
      layer: 3,
      livery: { from: 0.1, to: 0.96, bands: [0.5, 0.68], spine: true, roundel: 0.8 },
    },
  ],
  pods: {
    stations: [
      [-0.79, 0.56, 0.56, 0.1, 0.46, 0.55, 0.035, 0.02, 0],
      [-0.45, 0.61, 0.61, 0.09, 0.48, 0.57, 0.035, 0.02, 0],
      [0.1, 0.59, 0.59, 0.09, 0.46, 0.53, 0.035, 0.02, 0],
      [0.55, 0.52, 0.52, 0.1, 0.42, 0.46, 0.035, 0.02, 0],
    ],
    inlet: [0.16, 0.88],
    bodySide: 0.36,
    sweep: [-0.08, 0],
    openTail: true,
  },
  cockpit: [0.08, 0.605, 0.3, 0.24],
  helmet: [-0.08, 0.78, 0.13],
  screen: [0.34, 0.55, 0.2, 0.17],
  boxes: [
    { centre: [-1.15, 0.44, 0], size: [0.75, 0.26, 0.36], role: "x", layer: 0 },
    { centre: [-1.05, 0.58, 0.16], size: [0.5, 0.1, 0.12], role: "m", layer: 0, mirror: true },
    { centre: [-1.78, 0.62, 0], size: [0.09, 0.62, 0.05], role: "x", layer: 0 },
  ],
  tubes: [
    {
      points: [
        [-0.9, 0.5, 0.24],
        [-1.2, 0.36, 0.28],
        [-1.6, 0.42, 0.18],
        [-2.1, 0.46, 0.17],
      ],
      radius: 0.05,
      role: "m",
      layer: 1,
      mirror: true,
    },
  ],
  wings: [
    { x: -1.88, y: 0.95, halfSpan: 0.62, chord: 0.52, angle: -0.16, role: "P", layer: 6 },
    { x: 1.92, y: 0.17, halfSpan: 0.74, chord: 0.42, angle: -0.1, role: "1", layer: 6 },
  ],
  plates: [
    {
      points: [
        [-2.2, 0.8],
        [-1.58, 0.8],
        [-1.58, 1.02],
        [-2.2, 1.08],
      ],
      z: 0.63,
      role: "1",
      layer: 7,
    },
    {
      points: [
        [1.66, 0.06],
        [2.14, 0.06],
        [2.14, 0.2],
        [1.66, 0.25],
      ],
      z: 0.75,
      role: "1",
      layer: 7,
    },
  ],
  axle: "wishbone",
};

// Long flat-topped slab sidepods sealed to the road, and a low nose.
const EIGHTIES: CarModel = {
  decade: 1980,
  wheels: {
    front: { x: 1.42, radius: 0.32, halfWidth: 0.145, z: 0.75 },
    rear: { x: -1.35, radius: 0.33, halfWidth: 0.2, z: 0.67 },
    kind: "cast",
    rim: 0.56,
    bright: true,
  },
  lofts: [
    {
      stations: [
        [-1.55, 0.08, 0.34, 0.52],
        [-1.1, 0.17, 0.26, 0.68],
        [-0.7, 0.21, 0.26, 0.82],
        [-0.42, 0.2, 0.3, 0.9],
        [-0.33, 0.13, 0.4, 0.84],
      ],
      square: 2.6,
      layer: 1,
    },
    {
      stations: [
        [-1.7, 0.12, 0.2, 0.44],
        [-1.1, 0.24, 0.1, 0.56],
        [-0.5, 0.31, 0.07, 0.63],
        [0, 0.32, 0.07, 0.58],
        [0.6, 0.29, 0.08, 0.51],
        [1.2, 0.23, 0.11, 0.42],
        [1.8, 0.16, 0.15, 0.31],
        [2.16, 0.1, 0.18, 0.24],
      ],
      square: 6,
      layer: 3,
      livery: { from: 0.1, to: 0.97, bands: [0.5, 0.68], spine: true },
    },
  ],
  pods: {
    stations: [
      [-0.98, 0.6, 0.6, 0.05, 0.36, 0.52, 0.04, 0.015, 0],
      [-0.5, 0.67, 0.67, 0.05, 0.41, 0.56, 0.04, 0.015, 0],
      [0.3, 0.68, 0.68, 0.05, 0.43, 0.5, 0.04, 0.015, 0],
      [0.74, 0.66, 0.66, 0.05, 0.42, 0.45, 0.04, 0.015, 0],
    ],
    inlet: [0.14, 0.9],
    bodySide: 0.31,
    sweep: [-0.1, 0],
    openTail: true,
    livery: { from: 0.02, to: 0.98, bands: [0.5, 0.72] },
  },
  cockpit: [0.12, 0.6, 0.32, 0.21],
  helmet: [-0.04, 0.74, 0.13],
  screen: [0.38, 0.55, 0.16, 0.12],
  boxes: [
    { centre: [-1.55, 0.36, 0], size: [0.5, 0.2, 0.2], role: "x", layer: 0 },
    { centre: [-1.82, 0.56, 0], size: [0.08, 0.5, 0.05], role: "c", layer: 0 },
  ],
  tubes: [],
  wings: [
    { x: -1.92, y: 0.86, halfSpan: 0.5, chord: 0.46, angle: -0.2, role: "P", layer: 6 },
    { x: -2.16, y: 0.98, halfSpan: 0.5, chord: 0.17, angle: -0.55, role: "1", layer: 6 },
    { x: 1.98, y: 0.13, halfSpan: 0.72, chord: 0.36, angle: -0.08, role: "P", layer: 6 },
    { x: 1.76, y: 0.19, halfSpan: 0.72, chord: 0.14, angle: -0.4, role: "1", layer: 6 },
  ],
  plates: [
    {
      points: [
        [-2.28, 0.52],
        [-1.66, 0.56],
        [-1.62, 0.94],
        [-2.28, 1.04],
      ],
      z: 0.51,
      role: "P",
      layer: 7,
    },
    {
      points: [
        [1.62, 0.05],
        [2.2, 0.05],
        [2.2, 0.18],
        [1.62, 0.28],
      ],
      z: 0.73,
      role: "1",
      layer: 7,
    },
  ],
  axle: "wishbone",
};

// The raised nose, tall square intakes and a flat deck narrowing to the rear.
const NINETIES: CarModel = {
  decade: 1990,
  wheels: {
    front: { x: 1.48, radius: 0.32, halfWidth: 0.145, z: 0.72 },
    rear: { x: -1.42, radius: 0.33, halfWidth: 0.19, z: 0.65 },
    kind: "cast",
    rim: 0.56,
    bright: false,
  },
  lofts: [
    {
      stations: [
        [-1.75, 0.05, 0.4, 0.5],
        [-1.2, 0.1, 0.34, 0.72],
        [-0.8, 0.14, 0.34, 0.92],
        [-0.5, 0.15, 0.4, 1],
        [-0.33, 0.12, 0.62, 0.99],
      ],
      square: 2.4,
      layer: 1,
      mouth: true,
    },
    {
      stations: [
        [-1.8, 0.1, 0.2, 0.42],
        [-1.2, 0.22, 0.1, 0.56],
        [-0.6, 0.29, 0.07, 0.68],
        [0, 0.3, 0.07, 0.66],
        [0.5, 0.27, 0.1, 0.62],
        [1.1, 0.21, 0.19, 0.55],
        [1.7, 0.15, 0.27, 0.44],
        [2.2, 0.08, 0.31, 0.36],
      ],
      square: 5,
      layer: 3,
      livery: { from: 0.12, to: 0.97, bands: [0.44, 0.64], spine: true },
    },
  ],
  pods: {
    stations: [
      [-1.78, 0.15, 0.15, 0.1, 0.24, 0.34, 0.05, 0.02, 0],
      [-1.12, 0.37, 0.37, 0.06, 0.38, 0.55, 0.07, 0.02, 0],
      [-0.75, 0.55, 0.56, 0.05, 0.46, 0.62, 0.08, 0.02, 0],
      [-0.25, 0.66, 0.67, 0.05, 0.52, 0.64, 0.085, 0.02, 0],
      [0.2, 0.68, 0.69, 0.05, 0.54, 0.62, 0.08, 0.02, 0],
      [0.52, 0.67, 0.68, 0.06, 0.54, 0.6, 0.075, 0.02, 0],
    ],
    inlet: [0.14, 0.9],
    bodySide: 0.3,
    sweep: [-0.08, 0],
    livery: { from: 0.22, to: 0.98, bands: [0.5, 0.74] },
  },
  cockpit: [0.12, 0.67, 0.32, 0.2],
  helmet: [-0.06, 0.77, 0.13],
  boxes: [
    { centre: [-1.65, 0.36, 0], size: [0.45, 0.2, 0.18], role: "x", layer: 0 },
    { centre: [-0.35, 0.05, 0], size: [2.3, 0.03, 1.3], role: "c", layer: 2 },
    { centre: [1.95, 0.24, 0.09], size: [0.22, 0.18, 0.02], role: "P", layer: 2, mirror: true },
  ],
  tubes: [],
  wings: [
    { x: -1.98, y: 0.84, halfSpan: 0.49, chord: 0.4, angle: -0.2, role: "P", layer: 6 },
    { x: -2.2, y: 0.96, halfSpan: 0.49, chord: 0.18, angle: -0.6, role: "1", layer: 6 },
    { x: -2.02, y: 0.45, halfSpan: 0.49, chord: 0.22, angle: -0.2, role: "c", layer: 6 },
    { x: 2.05, y: 0.12, halfSpan: 0.7, chord: 0.36, angle: -0.1, role: "P", layer: 6 },
    { x: 1.83, y: 0.19, halfSpan: 0.7, chord: 0.15, angle: -0.45, role: "1", layer: 6 },
  ],
  plates: [
    {
      points: [
        [-2.34, 0.34],
        [-1.86, 0.34],
        [-1.72, 0.6],
        [-1.72, 0.93],
        [-2.34, 1.03],
      ],
      z: 0.5,
      role: "P",
      layer: 7,
    },
    {
      points: [
        [1.7, 0.05],
        [2.28, 0.05],
        [2.28, 0.2],
        [1.7, 0.3],
      ],
      z: 0.71,
      role: "1",
      layer: 7,
    },
  ],
  axle: "wishbone",
};

// High needle nose, undercut sidepods with a tight waist, grooved tyres, bargeboards.
const NOUGHTIES: CarModel = {
  decade: 2000,
  wheels: {
    front: { x: 1.62, radius: 0.33, halfWidth: 0.165, z: 0.72 },
    rear: { x: -1.5, radius: 0.33, halfWidth: 0.185, z: 0.65 },
    kind: "cast",
    rim: 0.56,
    bright: false,
    grooves: true,
  },
  lofts: [
    {
      stations: [
        [-1.95, 0.04, 0.4, 0.5],
        [-1.4, 0.08, 0.34, 0.68],
        [-0.95, 0.13, 0.34, 0.88],
        [-0.58, 0.15, 0.4, 0.99],
        [-0.38, 0.12, 0.66, 0.98],
      ],
      square: 2.3,
      layer: 1,
      mouth: true,
    },
    {
      stations: [
        [-1.95, 0.08, 0.22, 0.4],
        [-1.3, 0.18, 0.12, 0.54],
        [-0.6, 0.27, 0.07, 0.7],
        [0, 0.28, 0.08, 0.7],
        [0.5, 0.25, 0.14, 0.68],
        [1.1, 0.2, 0.26, 0.6],
        [1.75, 0.14, 0.33, 0.49],
        [2.2, 0.1, 0.33, 0.42],
        [2.32, 0.06, 0.34, 0.39],
      ],
      square: 4.2,
      layer: 3,
      livery: { from: 0.12, to: 0.97, bands: [0.42, 0.64], spine: true },
    },
  ],
  pods: {
    stations: [
      [-1.85, 0.09, 0.09, 0.1, 0.2, 0.3, 0.05, 0.02, 0],
      [-1.2, 0.3, 0.27, 0.06, 0.34, 0.54, 0.08, 0.02, 0.01],
      [-0.75, 0.49, 0.41, 0.06, 0.45, 0.65, 0.1, 0.03, 0.02],
      [-0.25, 0.63, 0.49, 0.06, 0.55, 0.68, 0.11, 0.03, 0.04],
      [0.15, 0.67, 0.5, 0.08, 0.59, 0.67, 0.1, 0.03, 0.05],
      [0.46, 0.66, 0.49, 0.12, 0.6, 0.66, 0.085, 0.03, 0.05],
    ],
    inlet: [0.34, 0.92],
    bodySide: 0.27,
    sweep: [-0.12, 0.05],
    livery: { from: 0.28, to: 0.98, bands: [0.55, 0.78] },
  },
  cockpit: [0.14, 0.71, 0.32, 0.19],
  helmet: [-0.08, 0.8, 0.13],
  boxes: [
    { centre: [-1.75, 0.36, 0], size: [0.4, 0.18, 0.16], role: "x", layer: 0 },
    { centre: [-0.35, 0.05, 0], size: [2.4, 0.03, 1.3], role: "c", layer: 2 },
    { centre: [2.05, 0.27, 0.09], size: [0.24, 0.2, 0.02], role: "P", layer: 2, mirror: true },
    { centre: [-2.24, 0.4, 0], size: [0.05, 0.12, 0.09], role: "r", layer: 1 },
  ],
  tubes: [],
  wings: [
    { x: -2.05, y: 0.86, halfSpan: 0.49, chord: 0.38, angle: -0.24, role: "P", layer: 6 },
    { x: -2.26, y: 0.99, halfSpan: 0.49, chord: 0.18, angle: -0.7, role: "1", layer: 6 },
    { x: -2.08, y: 0.43, halfSpan: 0.49, chord: 0.22, angle: -0.2, role: "c", layer: 6 },
    { x: 2.2, y: 0.14, halfSpan: 0.7, chord: 0.34, angle: -0.1, role: "P", layer: 6 },
    { x: 2, y: 0.21, halfSpan: 0.7, chord: 0.16, angle: -0.5, role: "1", layer: 6 },
  ],
  plates: [
    {
      points: [
        [-2.4, 0.3],
        [-1.95, 0.3],
        [-1.8, 0.6],
        [-1.8, 0.98],
        [-2.4, 1.05],
      ],
      z: 0.5,
      role: "P",
      layer: 7,
    },
    {
      points: [
        [1.86, 0.05],
        [2.42, 0.05],
        [2.42, 0.22],
        [1.86, 0.32],
      ],
      z: 0.71,
      role: "1",
      layer: 7,
    },
    {
      points: [
        [0.62, 0.1],
        [1.05, 0.1],
        [1.1, 0.42],
        [0.7, 0.48],
      ],
      z: 0.42,
      role: "c",
      layer: 4,
    },
  ],
  axle: "wishbone",
};

// A low nose and a wide front wing, slim pods sloping away, a narrow rear wing.
const TENS: CarModel = {
  decade: 2010,
  wheels: {
    front: { x: 1.75, radius: 0.33, halfWidth: 0.155, z: 0.75 },
    rear: { x: -1.65, radius: 0.33, halfWidth: 0.2, z: 0.7 },
    kind: "cast",
    rim: 0.56,
    bright: false,
    band: "#d9dcdf",
  },
  lofts: [
    {
      stations: [
        [-2.1, 0.03, 0.4, 0.52],
        [-1.5, 0.06, 0.34, 0.72],
        [-0.95, 0.12, 0.34, 0.9],
        [-0.55, 0.15, 0.42, 0.98],
        [-0.34, 0.13, 0.68, 0.97],
      ],
      square: 2.3,
      layer: 1,
      mouth: true,
    },
    {
      stations: [
        [-2.1, 0.07, 0.22, 0.38],
        [-1.4, 0.16, 0.12, 0.5],
        [-0.6, 0.27, 0.07, 0.68],
        [0, 0.28, 0.08, 0.7],
        [0.55, 0.26, 0.13, 0.68],
        [1.2, 0.2, 0.22, 0.58],
        [1.8, 0.14, 0.24, 0.42],
        [2.25, 0.08, 0.2, 0.3],
        [2.4, 0.05, 0.2, 0.26],
      ],
      square: 4.6,
      layer: 3,
      livery: { from: 0.12, to: 0.96, bands: [0.42, 0.64], spine: true },
    },
  ],
  pods: {
    stations: [
      [-1.98, 0.07, 0.07, 0.1, 0.18, 0.28, 0.04, 0.02, 0],
      [-1.35, 0.26, 0.22, 0.06, 0.29, 0.48, 0.08, 0.02, 0.01],
      [-0.85, 0.46, 0.36, 0.06, 0.42, 0.62, 0.11, 0.03, 0.03],
      [-0.3, 0.61, 0.44, 0.07, 0.55, 0.68, 0.12, 0.03, 0.05],
      [0.1, 0.65, 0.46, 0.09, 0.61, 0.68, 0.1, 0.03, 0.06],
      [0.42, 0.63, 0.44, 0.15, 0.62, 0.67, 0.08, 0.03, 0.06],
    ],
    inlet: [0.44, 0.92],
    bodySide: 0.27,
    sweep: [-0.14, 0.06],
    livery: { from: 0.3, to: 0.98, bands: [0.56, 0.78] },
  },
  cockpit: [0.16, 0.71, 0.33, 0.19],
  helmet: [-0.06, 0.8, 0.13],
  boxes: [
    { centre: [-1.9, 0.34, 0], size: [0.4, 0.16, 0.14], role: "x", layer: 0 },
    { centre: [-0.4, 0.05, 0], size: [2.6, 0.03, 1.34], role: "c", layer: 2 },
    { centre: [2.12, 0.2, 0.08], size: [0.24, 0.1, 0.02], role: "P", layer: 2, mirror: true },
    { centre: [-2.4, 0.42, 0], size: [0.05, 0.12, 0.09], role: "r", layer: 1 },
  ],
  tubes: [],
  wings: [
    { x: -2.2, y: 0.84, halfSpan: 0.38, chord: 0.36, angle: -0.16, role: "P", layer: 6 },
    { x: -2.4, y: 0.94, halfSpan: 0.38, chord: 0.18, angle: -0.6, role: "1", layer: 6 },
    { x: 2.35, y: 0.12, halfSpan: 0.88, chord: 0.32, angle: -0.08, role: "P", layer: 6 },
    { x: 2.14, y: 0.17, halfSpan: 0.88, chord: 0.16, angle: -0.35, role: "1", layer: 6 },
    { x: 2, y: 0.24, halfSpan: 0.86, chord: 0.13, angle: -0.55, role: "c", layer: 6 },
  ],
  plates: [
    {
      points: [
        [-2.55, 0.32],
        [-2.15, 0.32],
        [-1.98, 0.6],
        [-1.98, 0.96],
        [-2.55, 1],
      ],
      z: 0.39,
      role: "P",
      layer: 7,
    },
    {
      points: [
        [1.94, 0.05],
        [2.54, 0.05],
        [2.54, 0.17],
        [2.05, 0.31],
        [1.94, 0.31],
      ],
      z: 0.89,
      role: "1",
      layer: 7,
    },
    {
      points: [
        [0.66, 0.08],
        [1, 0.08],
        [1.02, 0.44],
        [0.72, 0.5],
      ],
      z: 0.5,
      role: "c",
      layer: 4,
    },
  ],
  axle: "wishbone",
};

// The long ground-effect car: covered wheels, a halo, a swept front wing.
const TWENTIES: CarModel = {
  decade: 2020,
  wheels: {
    front: { x: 1.8, radius: 0.36, halfWidth: 0.155, z: 0.8 },
    rear: { x: -1.78, radius: 0.36, halfWidth: 0.2, z: 0.76 },
    kind: "cover",
    rim: 0.7,
    bright: false,
    band: "#e8c300",
  },
  lofts: [
    {
      stations: [
        [-2.3, 0.02, 0.44, 0.62],
        [-1.6, 0.04, 0.38, 0.84],
        [-1, 0.1, 0.36, 0.93],
        [-0.55, 0.14, 0.44, 0.99],
        [-0.36, 0.13, 0.7, 0.98],
      ],
      square: 2.2,
      layer: 1,
      mouth: true,
    },
    {
      stations: [
        [-2.3, 0.06, 0.24, 0.42],
        [-1.5, 0.16, 0.14, 0.54],
        [-0.6, 0.27, 0.09, 0.68],
        [0, 0.28, 0.1, 0.7],
        [0.6, 0.27, 0.16, 0.68],
        [1.3, 0.21, 0.24, 0.57],
        [2, 0.15, 0.22, 0.4],
        [2.5, 0.1, 0.17, 0.27],
        [2.66, 0.07, 0.16, 0.22],
      ],
      square: 4.4,
      layer: 3,
      livery: { from: 0.14, to: 0.96, bands: [0.42, 0.64], spine: true },
    },
  ],
  pods: {
    stations: [
      [-1.72, 0.26, 0.24, 0.1, 0.16, 0.32, 0.03, 0.02, 0],
      [-1.3, 0.46, 0.41, 0.1, 0.21, 0.48, 0.05, 0.02, 0],
      [-0.8, 0.67, 0.53, 0.1, 0.36, 0.62, 0.09, 0.03, 0.02],
      [-0.3, 0.76, 0.52, 0.11, 0.53, 0.68, 0.1, 0.03, 0.05],
      [0.1, 0.77, 0.5, 0.15, 0.61, 0.69, 0.085, 0.03, 0.07],
      [0.5, 0.74, 0.47, 0.24, 0.64, 0.68, 0.06, 0.03, 0.06],
    ],
    inlet: [0.45, 0.9],
    bodySide: 0.28,
    sweep: [-0.1, 0.05],
    livery: { from: 0.34, to: 0.98, bands: [0.56, 0.78] },
  },
  cockpit: [0.18, 0.71, 0.36, 0.2],
  helmet: [-0.04, 0.79, 0.13],
  boxes: [
    { centre: [-2.05, 0.34, 0], size: [0.4, 0.16, 0.12], role: "x", layer: 0 },
    { centre: [-0.4, 0.07, 0], size: [2.9, 0.04, 1.5], role: "c", layer: 2 },
    { centre: [-2.62, 0.45, 0], size: [0.05, 0.14, 0.09], role: "r", layer: 1 },
  ],
  tubes: [
    {
      points: [
        [-0.42, 0.84, 0.23],
        [-0.1, 0.96, 0.25],
        [0.25, 0.97, 0.2],
        [0.48, 0.95, 0],
        [0.25, 0.97, -0.2],
        [-0.1, 0.96, -0.25],
        [-0.42, 0.84, -0.23],
      ],
      radius: 0.026,
      role: "c",
      layer: 8,
    },
    {
      points: [
        [0.48, 0.95, 0],
        [0.56, 0.84, 0],
        [0.7, 0.66, 0],
      ],
      radius: 0.022,
      role: "c",
      layer: 8,
    },
  ],
  wings: [
    {
      x: -2.4,
      y: 0.84,
      halfSpan: 0.46,
      chord: 0.4,
      angle: -0.12,
      rise: -0.06,
      role: "P",
      layer: 6,
    },
    { x: -2.6, y: 0.95, halfSpan: 0.46, chord: 0.2, angle: -0.5, rise: -0.04, role: "1", layer: 6 },
    {
      x: 2.5,
      y: 0.12,
      halfSpan: 0.92,
      chord: 0.36,
      angle: -0.06,
      sweep: -0.28,
      rise: 0.05,
      role: "P",
      layer: 6,
    },
    {
      x: 2.3,
      y: 0.18,
      halfSpan: 0.92,
      chord: 0.18,
      angle: -0.28,
      sweep: -0.2,
      rise: 0.1,
      role: "1",
      layer: 6,
    },
  ],
  plates: [
    {
      points: [
        [-2.74, 0.36],
        [-2.36, 0.36],
        [-2.2, 0.6],
        [-2.2, 0.9],
        [-2.32, 0.97],
        [-2.74, 1],
      ],
      z: 0.47,
      role: "P",
      layer: 7,
    },
    {
      points: [
        [1.94, 0.06],
        [2.44, 0.06],
        [2.36, 0.24],
        [2.04, 0.36],
        [1.94, 0.36],
      ],
      z: 0.92,
      role: "1",
      layer: 7,
    },
    {
      points: [
        [0.3, 0.08],
        [0.95, 0.08],
        [0.95, 0.24],
        [0.5, 0.3],
        [0.3, 0.2],
      ],
      z: 0.62,
      role: "c",
      layer: 4,
    },
  ],
  axle: "wishbone",
};

/** Oldest first; `carModelFor` relies on the order. */
export const CAR_MODELS: readonly CarModel[] = [
  FIFTIES,
  SIXTIES,
  SEVENTIES,
  EIGHTIES,
  NINETIES,
  NOUGHTIES,
  TENS,
  TWENTIES,
];

/**
 * The car for a season: its decade's, clamped to the ones modelled, so a run that
 * simulates past the last decade keeps the newest car rather than drawing none.
 */
export function carModelFor(year: number): CarModel {
  let found = FIFTIES;
  for (const model of CAR_MODELS) {
    if (model.decade <= year) {
      found = model;
    }
  }
  return found;
}

/** The back and front of a car, wings and exhausts included, in metres. */
export function carExtent(model: CarModel): readonly [back: number, front: number] {
  const xs = [
    ...model.lofts.flatMap((loft) => loft.stations.map(([x]) => x)),
    ...model.plates.flatMap((plate) => plate.points.map(([x]) => x)),
    ...model.tubes.flatMap((tube) => tube.points.map(([x]) => x)),
  ];
  return [Math.min(...xs), Math.max(...xs)];
}

/**
 * The cross-section anywhere along a list of them, as a station itself.
 *
 * A monotone cubic through each number in turn, so a body is smooth but never
 * bulges past the stations either side.
 */
export function sampler<S extends readonly number[]>(stations: readonly S[]): (x: number) => S {
  const at = (i: number, k: number) => stations[i]?.[k] ?? 0;
  const last = stations.length - 1;
  const slope = (i: number, k: number) => (at(i + 1, k) - at(i, k)) / (at(i + 1, 0) - at(i, 0));
  const tangent = (i: number, k: number) => {
    if (i === 0) {
      return slope(0, k);
    }
    const before = slope(i - 1, k);
    if (i === last) {
      return before;
    }
    const after = slope(i, k);
    return before * after <= 0 ? 0 : (2 * before * after) / (before + after);
  };
  return (x) => {
    let i = 0;
    while (i < last - 1 && x > at(i + 1, 0)) {
      i++;
    }
    const h = at(i + 1, 0) - at(i, 0);
    const t = Math.min(1, Math.max(0, (x - at(i, 0)) / h));
    const t2 = t * t;
    const t3 = t2 * t;
    const numbers = (stations[0] ?? []).map((_, k) =>
      k === 0
        ? x
        : (2 * t3 - 3 * t2 + 1) * at(i, k) +
          (t3 - 2 * t2 + t) * h * tangent(i, k) +
          (3 * t2 - 2 * t3) * at(i + 1, k) +
          (t3 - t2) * h * tangent(i + 1, k),
    );
    return numbers as unknown as S;
  };
}
