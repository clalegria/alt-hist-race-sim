/**
 * The track along the foot of Home and the parade lapping it: where each car
 * is, how fast it goes, when it pulls out to pass, and who comes on when one
 * leaves.
 *
 * A small simulation stepped once a frame (`stepField`) rather than a CSS
 * animation per car, because the cars react to one another: a faster car
 * closes on a slower one, pulls into the other lane if it is clear, and waits
 * behind if not. Plain data in, plain data out, so the tests step it without a
 * browser. Like the picks (`parade.ts`), it never reads the world and takes
 * its random source as a parameter.
 *
 * Positions are in px on the strip: `x` is the left edge of a car's box
 * (`carBox`) from the strip's left, `y` the middle of its lane, where the car
 * stands, from the strip's top. A car's picture faces right; driving right to
 * left, it is drawn mirrored in the same box. Cars keep their true sizes, so
 * every gap is measured with each car's own width.
 */

import { CAR_MODELS } from "./car-models.js";
import { below, type ParadeCar, pickCars } from "./parade.js";
import { PLAYABLE_SEASONS } from "./seasons.js";
import { carBox, LANE_OFFSET_M, project, ROAD_MIDDLE_PX } from "./track-view.js";

export type Lane = 0 | 1;

/** How far a season's car runs along the track, in px. */
export function carWidth(year: number): number {
  const { left, right } = carBox(year);
  return right - left;
}

const BOXES = CAR_MODELS.map(({ decade }) => carBox(decade));

/** The longest car's width in px. */
const LONGEST_PX = Math.max(...BOXES.map(({ left, right }) => right - left));

/** How far apart two cars must stand across the road for neither to touch the other, in px. */
export const CLEARANCE_PX =
  Math.max(...BOXES.map(({ bottom }) => bottom)) - Math.min(...BOXES.map(({ top }) => top));

/** The middle of each lane from the middle of the road, in px: the camera leans, so across too. */
const LANE_MIDDLES = [project([0, 0, -LANE_OFFSET_M]), project([0, 0, LANE_OFFSET_M])] as const;

/** Where cars in each lane stand, in px down the strip: the far lane, then the near. */
export const LANE_Y: readonly [number, number] = [
  ROAD_MIDDLE_PX + LANE_MIDDLES[0].y,
  ROAD_MIDDLE_PX + LANE_MIDDLES[1].y,
];

/** Where the start/finish line crosses the middle of the road, as a share of the track's width. */
export const START_LINE = 0.22;

/** How much of the road the start/finish line covers, in px. */
export const START_LINE_WIDTH_PX = 27;

/** How far short of the start/finish line a car on the grid stops, in px. */
export const START_GAP_PX = 8;

/** Where the front of the grid is in a lane, on a track this wide: the line slants with the camera. */
export function gridFront(lane: Lane, width: number): number {
  return START_LINE * width + LANE_MIDDLES[lane].x - START_LINE_WIDTH_PX / 2 - START_GAP_PX;
}

/** How much of the track's width each car on it has, in px, and the fewest and most cars. */
export const PX_PER_CAR = 250;
export const MIN_CARS = 3;
export const MAX_CARS = 6;

/**
 * A car's pace in px/s: from the oldest season's to the newest's by its year,
 * so the newer cars come through, give or take `PACE_SPREAD` of it either way.
 * A speed rather than a lap time, so a phone and a wide monitor see the same cars.
 */
export const PACE_OLDEST_PX_PER_S = 170;
export const PACE_NEWEST_PX_PER_S = 320;
export const PACE_SPREAD = 0.1;

/** How fast a car picks up speed off the grid or out of a queue, in px/s². */
export const ACCELERATION_PX_PER_S2 = 160;

/** The gap a car keeps to the car ahead in its lane, in px. */
export const FOLLOW_GAP_PX = 20;

/** How hard a car closes up to that gap: px/s faster than the car ahead per px of gap beyond it. */
export const FOLLOW_GAIN = 2;

/** How close behind a slower car a faster one pulls out to pass, in px. */
export const PASS_LOOK_PX = 80;

/** How fast a car moves across into the other lane, in px/s. */
export const LANE_CHANGE_PX_PER_S = 90;

/** The gap between two cars in a lane on the grid, in px. */
export const GRID_GAP_PX = 16;

/** Kept clear either side of where a new car comes on, in px. */
export const ENTRY_GAP_PX = 40;

/** The longest step taken at once, in s: a tab left in the background does not jump the field. */
export const MAX_STEP_S = 0.05;

/** How the field lines up behind the start/finish line: in one lane, or in alternate lanes. */
export type Formation = "file" | "staggered";

export const FORMATIONS: readonly Formation[] = ["file", "staggered"];

/** One car on the track. */
export interface TrackCar extends ParadeCar {
  /** Unique on the field over a whole visit, so React keeps each car's element. */
  id: number;
  /** The lane it is in, or moving into. */
  lane: Lane;
  x: number;
  y: number;
  /** The speed it runs at in clear air, in px/s. */
  pace: number;
  /** Its speed now, in px/s. */
  speed: number;
}

/** Every car on the track. */
export interface Field {
  cars: readonly TrackCar[];
  /** The next car's `id`. */
  nextId: number;
}

/** How many cars run on a track this wide. */
export function carsFor(width: number): number {
  return Math.min(MAX_CARS, Math.max(MIN_CARS, Math.round(width / PX_PER_CAR)));
}

/** A car's pace by its year, newer faster, with a little of its own either way. */
export function paceFor(year: number, random: () => number): number {
  const first = PLAYABLE_SEASONS[0] ?? year;
  const last = PLAYABLE_SEASONS.at(-1) ?? year;
  const share = last > first ? Math.min(1, Math.max(0, (year - first) / (last - first))) : 1;
  const pace = PACE_OLDEST_PX_PER_S + share * (PACE_NEWEST_PX_PER_S - PACE_OLDEST_PX_PER_S);
  return pace * (1 + PACE_SPREAD * (2 * random() - 1));
}

/** A field of freshly picked cars at rest, each placed by its index and its width. */
function fieldOf(
  random: () => number,
  count: number,
  place: (index: number, carWidth: number) => { lane: Lane; x: number },
): Field {
  const cars = pickCars(random, count).map((car, id): TrackCar => {
    const { lane, x } = place(id, carWidth(car.year));
    return { ...car, id, lane, x, y: LANE_Y[lane], pace: paceFor(car.year, random), speed: 0 };
  });
  return { cars, nextId: cars.length };
}

/**
 * The field on the grid, standing behind the start/finish line in `formation`:
 * nose to tail in one lane, or each car half a length behind the one before,
 * in the other lane. The grid runs back off the left of a narrow track.
 */
export function gridField(random: () => number, width: number, formation: Formation): Field {
  const first: Lane = random() < 0.5 ? 0 : 1;
  // Where the next car's nose goes in a file.
  let nose = gridFront(first, width);
  return fieldOf(random, carsFor(width), (i, length) => {
    if (formation === "file") {
      const x = nose - length;
      nose = x - GRID_GAP_PX;
      return { lane: first, x };
    }
    const lane = ((first + i) % 2) as Lane;
    return { lane, x: gridFront(lane, width) - i * (LONGEST_PX / 2 + GRID_GAP_PX) - length };
  });
}

/** The field on the grid in either formation, as the track first shows it. */
export function startField(random: () => number, width: number): Field {
  return gridField(random, width, FORMATIONS[below(FORMATIONS.length, random)] ?? "file");
}

/** The field standing still, spread evenly along the track in alternate lanes: for reduced motion. */
export function spreadField(random: () => number, width: number): Field {
  const count = carsFor(width);
  return fieldOf(random, count, (i, length) => ({
    lane: (i % 2) as Lane,
    x: ((i + 0.5) * width) / count - length / 2,
  }));
}

/** Whether a car takes up any of a lane: in it, moving into it, or still partly across it. */
function occupies(car: TrackCar, lane: Lane): boolean {
  return car.lane === lane || Math.abs(car.y - LANE_Y[lane]) < CLEARANCE_PX;
}

const LANES: readonly Lane[] = [0, 1];

/**
 * Advance the field by `dt` seconds, driving `direction` (1 rightwards, -1
 * leftwards). A car that has left the far side is gone; while the track holds
 * fewer cars than `carsFor(width)`, a new pick comes on at the near side, in a
 * lane clear of the cars there.
 */
export function stepField(
  field: Field,
  {
    dt,
    width,
    direction,
    random,
  }: { dt: number; width: number; direction: 1 | -1; random: () => number },
): Field {
  const step = Math.min(Math.max(0, dt), MAX_STEP_S);
  // Distances along the direction of travel: a car's rear, measured so that
  // ahead is always larger, whichever way the field is driving.
  const rear = (car: TrackCar) => (direction === 1 ? car.x : -(car.x + carWidth(car.year)));
  const nose = (car: TrackCar) => rear(car) + carWidth(car.year);
  const now = new Map(field.cars.map((car) => [car.id, car]));
  const others = (car: TrackCar) => [...now.values()].filter((other) => other.id !== car.id);
  // The nearest car ahead taking up any of these lanes, with the gap to it.
  const leader = (car: TrackCar, among: readonly Lane[]) => {
    let nearest: { car: TrackCar; gap: number } | undefined;
    for (const other of others(car)) {
      const gap = rear(other) - nose(car);
      if (
        rear(other) > rear(car) &&
        among.some((lane) => occupies(other, lane)) &&
        (nearest === undefined || gap < nearest.gap)
      ) {
        nearest = { car: other, gap };
      }
    }
    return nearest;
  };
  // The car at the front of the queue `car` is in: the car ahead, the car ahead
  // of that, and so on while each is close behind the next in its lane.
  const head = (car: TrackCar) => {
    let front = car;
    for (let n = 0; n < field.cars.length; n++) {
      const next = leader(front, [front.lane]);
      if (next === undefined || next.gap >= PASS_LOOK_PX) {
        break;
      }
      front = next.car;
    }
    return front;
  };
  // Whether no other car takes up any of `lane` between these two points.
  const clear = (car: TrackCar, lane: Lane, from: number, to: number) =>
    others(car).every(
      (other) => !occupies(other, lane) || nose(other) <= from || rear(other) >= to,
    );

  // Front first, so each car sees the cars ahead where they have just moved to.
  // A car pulls out only when the queue ahead of it is led by a car at its own
  // pace, so a file leaves the grid as a file and breaks up once it is moving.
  const order = [...field.cars].sort((a, b) => rear(b) - rear(a));
  for (const start of order) {
    let car = start;
    const across = car.y !== LANE_Y[car.lane];
    const ahead = leader(car, [car.lane]);
    if (
      !across &&
      ahead !== undefined &&
      ahead.gap < PASS_LOOK_PX &&
      ahead.car.speed < car.pace &&
      head(car).speed >= head(car).pace &&
      clear(
        car,
        car.lane === 0 ? 1 : 0,
        rear(car) - LONGEST_PX - FOLLOW_GAP_PX,
        nose(car) + LONGEST_PX + PASS_LOOK_PX,
      )
    ) {
      car = { ...car, lane: car.lane === 0 ? 1 : 0 };
    }
    // Whatever is ahead in any lane the car takes up, so it never runs into a car mid-move.
    const queue = leader(
      car,
      LANES.filter((lane) => occupies(car, lane)),
    );
    const limit =
      queue === undefined
        ? car.pace
        : Math.min(car.pace, queue.car.speed + (queue.gap - FOLLOW_GAP_PX) * FOLLOW_GAIN);
    const target = Math.max(0, limit);
    const speed =
      target < car.speed ? target : Math.min(target, car.speed + ACCELERATION_PX_PER_S2 * step);
    const laneY = LANE_Y[car.lane];
    const y =
      car.y < laneY
        ? Math.min(laneY, car.y + LANE_CHANGE_PX_PER_S * step)
        : Math.max(laneY, car.y - LANE_CHANGE_PX_PER_S * step);
    now.set(car.id, { ...car, speed, y, x: car.x + direction * speed * step });
  }

  const cars = [...now.values()].filter((car) =>
    direction === 1 ? car.x < width : car.x + carWidth(car.year) > 0,
  );
  let nextId = field.nextId;
  if (cars.length < carsFor(width)) {
    // Just off the near side, with room for the longest car.
    const entry = direction === 1 ? -LONGEST_PX : width;
    const open = LANES.filter((lane) =>
      cars.every(
        (car) =>
          !occupies(car, lane) ||
          car.x + carWidth(car.year) + ENTRY_GAP_PX <= entry ||
          car.x >= entry + LONGEST_PX + ENTRY_GAP_PX,
      ),
    );
    const lane = open[below(open.length, random)];
    const [pick] =
      lane === undefined
        ? []
        : pickCars(
            random,
            1,
            cars.map((car) => car.teamId),
          );
    if (lane !== undefined && pick !== undefined) {
      const pace = paceFor(pick.year, random);
      cars.push({
        ...pick,
        id: nextId,
        lane,
        x: direction === 1 ? -carWidth(pick.year) : width,
        y: LANE_Y[lane],
        pace,
        speed: pace,
      });
      nextId += 1;
    }
  }
  return { cars, nextId };
}

/**
 * The car under a point on the strip (px from its top left), if any: of two
 * overlapping, the nearer one, which is drawn on top.
 */
export function carAt(field: Field, point: { x: number; y: number }): TrackCar | undefined {
  let hit: TrackCar | undefined;
  for (const car of field.cars) {
    const { top, bottom } = carBox(car.year);
    if (
      point.x >= car.x &&
      point.x <= car.x + carWidth(car.year) &&
      point.y >= car.y + top &&
      point.y <= car.y + bottom &&
      (hit === undefined || car.y > hit.y)
    ) {
      hit = car;
    }
  }
  return hit;
}
