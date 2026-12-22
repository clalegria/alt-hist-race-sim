import type { Livery } from "@alt-hist/data";
import { useId } from "react";
import {
  CANVAS_HEIGHT,
  CANVAS_WIDTH,
  type CarShape,
  carDrawingFor,
  circlePath,
  GROUND,
  type Shine,
} from "../lib/car-drawings.js";
import { type CarRole, carModelFor, type Wheels } from "../lib/car-models.js";
import { carPaint } from "../lib/livery.js";
import { cn } from "../lib/utils.js";
import { useLivery, useSeasonYear } from "./Liveries.js";

/**
 * A team's car from the side: its decade's drawing painted in the team's
 * livery, with light on it — a bright shoulder, dark sills, chrome, and a
 * shadow on the road — inside a thin near-black outline.
 *
 * **Two sizes in the app, and only two.** Every row, slot and panel that shows
 * a car uses `small`, so a car is the same size wherever it is met; only the
 * champion cards, the team and driver pages and the podium use `large`, and
 * only the champion cards turn the wheels. The share card's `card` is the one
 * exception: sized by its car band. Home's track draws its own cars, from the
 * same models at their true sizes (`TrackSprite.tsx`).
 *
 * **An inline SVG** rather than an `<img>`, because the colours are the team's
 * and are only known at render time, and because the page's own stylesheet can
 * then animate the wheels — including switching them off for a reader who has
 * asked their system for reduced motion (`motion-safe:`).
 *
 * **The outline is a fixed width on screen, not on the canvas**
 * (`vector-effect: non-scaling-stroke`), set per size: scaled with the drawing
 * it would be a hairline in a row and a slab on a card. It is the car's
 * silhouette stroked under everything else, so it rings the car rather than
 * every part inside it.
 *
 * The livery is used as authored, not pulled toward the theme as a chart's line
 * is (`.claude/rules/web-liveries.md`): this is a picture of the car, and the
 * near-black outline is what keeps a white car visible on the light theme.
 */

/** The colours that do not come from the livery. */
const FIXED = {
  c: "#26282b",
  x: "#4b4f54",
  m: "#c3c8cd",
  w: "#f4f3ef",
  k: "#0b0c0d",
  r: "#ff2a1f",
  s: "#3a4252",
  g: "#cfe3eebf",
} as const;

const INK = "#121416";
/** The helmet is the driver's, not the team's: one neutral colour on every car. */
const HELMET = "#e3e6e8";
const VISOR = "#16202e";
const TYRE = "#1b1c1e";
/** The ring on a tyre's wall, where the model gives it no colour of its own. */
const TYRE_WALL = "#34373a";

/** Each metal's rim, spokes, hub and what shows between the spokes. */
const METAL = {
  bright: { spoke: "#dfe3e6", hub: "#6b7076", behind: "#54595e" },
  dark: { spoke: "#737a81", hub: "#a5abb1", behind: "#15171a" },
} as const;

/**
 * How each kind of wheel is spoked: how many, and as shares of the rim's radius
 * how thick and how big the hub is. Many identical wire spokes give the eye
 * nothing to follow, so a wire wheel also has a knock-off: a bar across its hub.
 */
const SPOKES = {
  wire: { count: 20, width: 0.06, hub: 0.24, knockOff: 0.42 },
  cast: { count: 5, width: 0.25, hub: 0.2, knockOff: 0 },
  cover: { count: 10, width: 0.08, hub: 0.2, knockOff: 0 },
} as const;

/** The light as gradients: offset, black or white, and strength. Laid over any colour. */
const SHINES: Record<Shine | "tyre", readonly (readonly [number, "#fff" | "#000", number])[]> = {
  lit: [
    [0, "#fff", 0.5],
    [0.22, "#fff", 0.1],
    [0.45, "#000", 0],
    [0.62, "#000", 0.2],
    [1, "#000", 0.58],
  ],
  dull: [
    [0, "#fff", 0.22],
    [1, "#000", 0.4],
  ],
  chrome: [
    [0, "#fff", 0.7],
    [0.5, "#000", 0.4],
    [0.6, "#fff", 0.25],
    [1, "#000", 0.5],
  ],
  pipe: [
    [0, "#000", 0.35],
    [0.35, "#fff", 0.8],
    [1, "#000", 0.55],
  ],
  tyre: [
    [0, "#fff", 0.26],
    [0.3, "#fff", 0],
    [0.6, "#000", 0],
    [1, "#000", 0.5],
  ],
};

/**
 * What a car looks like, as a string: its decade's drawing and the colours it
 * is painted. Two years with the same look draw the same picture.
 */
export function carLook(livery: Livery, year: number): string {
  const colours = carPaint(livery);
  return [carDrawingFor(year).decade, colours.P, colours[1], colours[2]].join(" ");
}

function Shape({
  shape: { d, role, shine, line, opacity },
  colours,
  shineUrl,
}: {
  shape: CarShape;
  colours: Record<CarRole, string>;
  shineUrl: (shine: Shine) => string;
}) {
  const colour = role === undefined ? "none" : colours[role];
  if (line !== undefined) {
    return (
      <path
        d={d}
        opacity={opacity}
        strokeLinecap="round"
        strokeLinejoin="round"
        style={{ fill: "none", stroke: colour, strokeWidth: line }}
      />
    );
  }
  return (
    <>
      {role === undefined ? null : <path d={d} opacity={opacity} style={{ fill: colour }} />}
      {shine === undefined ? null : <path d={d} fill={shineUrl(shine)} />}
    </>
  );
}

/**
 * The part of a wheel that turns, centred on the origin: rim, spokes, hub, and
 * on a wire wheel its knock-off. The rim's circle is what keeps the group's box
 * centred, so it turns about its own middle. Home's track lays it over its
 * pictures too.
 */
export function WheelFace({
  kind,
  bright,
  rim,
}: Pick<Wheels, "kind" | "bright"> & {
  /** The rim's radius. */
  rim: number;
}) {
  const { count, width, hub, knockOff } = SPOKES[kind];
  const metal = bright ? METAL.bright : METAL.dark;
  // Every spoke in one path; a wire one leaves the hub at a slant.
  const spokes = Array.from({ length: count }, (_, i) => {
    const angle = (i / count) * 2 * Math.PI;
    const root = kind === "wire" ? angle + (i % 2 === 0 ? -0.5 : 0.5) : angle;
    const point = (a: number, r: number) =>
      `${(Math.cos(a) * r).toFixed(2)},${(Math.sin(a) * r).toFixed(2)}`;
    return `M${point(root, rim * hub)}L${point(angle, rim * 0.96)}`;
  }).join("");
  return (
    <>
      <circle r={rim} style={{ fill: metal.behind }} />
      <path
        d={spokes}
        strokeLinecap="round"
        style={{ fill: "none", stroke: metal.spoke, strokeWidth: rim * width }}
      />
      <circle r={rim} style={{ fill: "none", stroke: metal.spoke, strokeWidth: rim * 0.1 }} />
      <circle r={rim * hub} style={{ fill: kind === "wire" ? metal.spoke : metal.hub }} />
      {knockOff === 0 ? null : (
        <path
          d={`M${-rim * knockOff},0H${rim * knockOff}`}
          strokeLinecap="round"
          style={{ fill: "none", stroke: METAL.dark.spoke, strokeWidth: rim * 0.19 }}
        />
      )}
    </>
  );
}

/** Turns what it is given, for a reader who has not asked for less motion. */
export const TURNING =
  "motion-safe:animate-wheel [transform-box:fill-box] [transform-origin:center]";

/**
 * Width and height at each size, and the outline's width on screen. Exported
 * so tests can tell the sizes apart in a rendered tree.
 */
export const CAR_SIZES = {
  small: "h-3.5 w-12",
  large: "h-10.5 w-36",
  /** The share card's: as wide as its box, the height following the canvas. */
  card: "h-auto w-full",
} as const;

export type CarSize = keyof typeof CAR_SIZES;

/** The large car's width in CSS pixels: its `w-36`. */
const LARGE_WIDTH_PX = 144;

/**
 * The outline's width per size. The app's two are screen pixels, held whatever
 * the drawing's size; the share card's is in canvas units, so it grows with a
 * car drawn as large as its band allows, at the large car's proportion.
 */
const OUTLINE = {
  small: { width: 1.2, scales: false },
  large: { width: 1.6, scales: false },
  card: { width: (1.6 * CANVAS_WIDTH) / LARGE_WIDTH_PX, scales: true },
} as const satisfies Record<CarSize, { width: number; scales: boolean }>;

/**
 * A car drawn from colours the caller already has.
 *
 * `SeasonGrid` resolves liveries from the year it is handed rather than from
 * the `Liveries` context, which is what lets the grid editor preview a draft
 * the world has never seen — the reason `LiveryBadge` exists beside
 * `TeamBadge`, and this beside `TeamCar`.
 */
export function LiveryCar({
  livery,
  year,
  size = "small",
  animated = false,
  className,
}: {
  livery: Livery;
  /** Which decade's car. Outside a season, the newest. */
  year?: number | undefined;
  size?: CarSize;
  /** Turn the wheels. The champion cards only. */
  animated?: boolean;
  className?: string | undefined;
}) {
  // Gradients need ids unique on the page; `useId`'s own characters are not
  // all safe inside `url(#…)`.
  const id = useId().replace(/[^\w-]/g, "");
  const season = year ?? Number.POSITIVE_INFINITY;
  const drawing = carDrawingFor(season);
  const wheels = carModelFor(season).wheels;
  const colours = { ...FIXED, ...carPaint(livery) };
  const { helmet } = drawing;
  const outline = OUTLINE[size];
  const url = (name: string) => `url(#${id}-${name})`;
  const shapes = (list: readonly CarShape[]) =>
    list
      .filter((shape) => size !== "small" || !shape.fine)
      .map((shape, i) => (
        // The list never changes for a decade, and two shapes may share a path.
        // biome-ignore lint/suspicious/noArrayIndexKey: a fixed list
        <Shape key={i} shape={shape} colours={colours} shineUrl={url} />
      ));
  return (
    <svg
      // Decorative: wherever a car appears, the team is named in words beside it.
      aria-hidden="true"
      viewBox={`0 0 ${CANVAS_WIDTH} ${CANVAS_HEIGHT}`}
      // The outline runs a little past the canvas at the wing tips and tyres.
      className={cn("shrink-0 overflow-visible", CAR_SIZES[size], className)}
      style={size === "card" ? { aspectRatio: `${CANVAS_WIDTH} / ${CANVAS_HEIGHT}` } : undefined}
    >
      <defs>
        {Object.entries(SHINES).map(([name, stops]) => (
          <linearGradient
            key={name}
            id={`${id}-${name}`}
            x2={name === "pipe" ? 1 : 0}
            y2={name === "pipe" ? 0 : 1}
          >
            {stops.map(([offset, colour, strength]) => (
              <stop key={offset} offset={offset} stopColor={colour} stopOpacity={strength} />
            ))}
          </linearGradient>
        ))}
        <radialGradient id={`${id}-ball`} cx={0.38} cy={0.25} r={0.85}>
          <stop offset={0} stopColor="#fff" stopOpacity={0.9} />
          <stop offset={0.35} stopColor="#fff" stopOpacity={0} />
          <stop offset={1} stopColor="#000" stopOpacity={0.55} />
        </radialGradient>
        <radialGradient id={`${id}-shadow`}>
          <stop offset={0} stopOpacity={0.75} />
          <stop offset={0.6} stopOpacity={0.5} />
          <stop offset={1} stopOpacity={0} />
        </radialGradient>
      </defs>
      {/* The share card's car is tilted across its livery, on no road to shade. */}
      {size === "card" ? null : (
        <ellipse
          cx={CANVAS_WIDTH / 2}
          cy={GROUND - 1}
          rx={CANVAS_WIDTH * 0.52}
          ry={4}
          fill={url("shadow")}
        />
      )}
      <path
        d={drawing.silhouette}
        vectorEffect={outline.scales ? undefined : "non-scaling-stroke"}
        strokeLinejoin="round"
        style={{ fill: INK, stroke: INK, strokeWidth: `${outline.width}px` }}
      />
      {shapes(drawing.behind)}
      <circle cx={helmet.cx} cy={helmet.cy} r={helmet.r} style={{ fill: HELMET }} />
      <path
        d={`M${helmet.cx + helmet.r * 0.1},${helmet.cy - helmet.r * 0.42}h${helmet.r * 0.8}v${helmet.r * 0.62}h${-helmet.r * 0.66}Z`}
        style={{ fill: VISOR }}
      />
      <circle cx={helmet.cx} cy={helmet.cy} r={helmet.r} fill={url("ball")} />
      {shapes(drawing.front)}
      {drawing.wheels.map(({ cx, cy, r }) => (
        <g key={cx} transform={`translate(${cx} ${cy})`}>
          <circle r={r} style={{ fill: TYRE }} />
          <circle
            r={(r * (1 + wheels.rim)) / 2}
            opacity={0.8}
            style={{
              fill: "none",
              stroke: wheels.band ?? TYRE_WALL,
              strokeWidth: r * (wheels.band === undefined ? 0.4 * (1 - wheels.rim) : 0.06),
            }}
          />
          {/*
            The turning is on an inner group so it pivots about the wheel's
            own centre (`fill-box`) rather than the corner of the canvas.
          */}
          <g className={animated ? TURNING : undefined}>
            <WheelFace kind={wheels.kind} bright={wheels.bright} rim={r * wheels.rim} />
          </g>
          <path d={circlePath(0, 0, r)} fill={url("tyre")} />
        </g>
      ))}
      {shapes(drawing.over)}
    </svg>
  );
}

/** A team's car in the season in scope, from the `Liveries` context. */
export function TeamCar({
  teamId,
  size,
  animated,
  className,
}: {
  teamId: string;
  size?: CarSize;
  animated?: boolean;
  className?: string | undefined;
}) {
  const liveryOf = useLivery();
  const year = useSeasonYear();
  const livery = liveryOf(teamId);
  // Nothing for a team the seed data does not know, as `TeamBadge` does.
  if (livery === undefined) {
    return null;
  }
  return (
    <LiveryCar
      livery={livery}
      year={year}
      size={size ?? "small"}
      animated={animated ?? false}
      className={className}
    />
  );
}
