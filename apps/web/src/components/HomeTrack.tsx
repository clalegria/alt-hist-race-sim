import { useEffect, useRef, useState } from "react";
import {
  carLabel,
  nextGame,
  PARADE_START,
  type ParadeCar,
  type ParadeGame,
} from "../lib/parade.js";
import {
  carAt,
  type Field,
  START_LINE,
  START_LINE_WIDTH_PX,
  spreadField,
  startField,
  stepField,
} from "../lib/track.js";
import { carBox } from "../lib/track-view.js";
import { cn } from "../lib/utils.js";
import { CarTooltip, type Point } from "./CarTooltip.js";
import { TrackSprite } from "./TrackSprite.js";

/**
 * The track as drawn: a strip of guard rail, verge, kerbs and road seen from a
 * raised camera (`lib/track-view.ts`), its picture laid end to end, with the
 * start/finish line across it and the field where `field` puts it. A screen
 * reader skips the whole strip: it is decoration.
 *
 * A short window crops the strip to the road and its kerbs, so the page above
 * keeps the room; the field on it is none the wiser.
 *
 * Props-driven, so it renders without a DOM; `HomeTrack` drives it.
 */
export function Track({
  field,
  game = PARADE_START,
  strip,
  scale = 1,
}: {
  field: Field | null;
  game?: ParadeGame;
  strip?: React.Ref<HTMLDivElement>;
  /** Screen pixels per field pixel: the page's rem over 16px (`pageScale`). */
  scale?: number;
}) {
  return (
    <div
      aria-hidden="true"
      className="border-border short:h-33 relative h-41.5 overflow-hidden border-t select-none"
    >
      <div
        ref={strip}
        className={cn(
          // `SCENE_HEIGHT_PX` at 16px to the rem, whatever the window crops.
          "track-strip short:-top-8.5 absolute inset-x-0 top-0 h-41.5",
          // A held car stops the whole field, wheels too.
          game.pressed && "[&_*]:[animation-play-state:paused]",
        )}
      >
        <span
          className="track-start absolute -translate-x-1/2"
          style={{ left: `${START_LINE * 100}%`, width: `${START_LINE_WIDTH_PX / 16}rem` }}
        />
        {/* 10.5px: a map label tucked in a thin band; the scale has no size this small. */}
        <span
          className="track-label absolute top-13 font-mono text-[10.5px] tracking-widest"
          // Clear of the line's far end, which leans this way.
          style={{ left: `calc(${START_LINE * 100}% + 3.5rem)` }}
        >
          S/F
        </span>
        {field?.cars.map((car) => (
          <div
            key={car.id}
            className="absolute top-0 left-0"
            // Whole px, so the pictures stay sharp; the near lane drawn over the far.
            style={{
              transform: `translate(${Math.round(car.x * scale)}px, ${Math.round((car.y + carBox(car.year).top) * scale)}px)`,
              zIndex: Math.round(car.y) + 1,
            }}
          >
            <div className={cn(game.reversed && "-scale-x-100")}>
              <TrackSprite livery={car.livery} year={car.year} scale={scale} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/**
 * How much larger than 16px the page's rem is: a wide window's root size, or
 * the reader's own browser text size. The field is modelled at 16px to the rem,
 * so the strip is measured into the model's pixels and the cars drawn back out
 * of them; otherwise the sprites, sized in rem, outgrow the gaps the model
 * keeps between them.
 */
function pageScale(): number {
  return Number.parseFloat(getComputedStyle(document.documentElement).fontSize) / 16 || 1;
}

/**
 * The track along the foot of Home, with the parade lapping it (`lib/track.ts`
 * moves the field, `lib/parade.ts` picks the cars).
 *
 * The field is stepped once a frame by `requestAnimationFrame` and handed to
 * `Track` as state: a few cars re-rendering at the display's rate is cheap, and
 * the sprites themselves are memoised. The field leaves the grid in formation
 * on opening. For a reader who has asked for reduced motion it stands still,
 * spread along the track.
 *
 * **The hidden game** (`ParadeGame`): pointing at a car names it; pressing one
 * stops the field and pins the name where it was pressed; letting go turns the
 * cars round. The cars move under a still pointer, so what is under it is
 * checked every frame, not only when it moves. The pointer counts as on a car
 * only where the strip is the top thing there, so an open dialog keeps it.
 */
export function HomeTrack() {
  const strip = useRef<HTMLDivElement>(null);
  const [field, setField] = useState<Field | null>(null);
  const [game, setGame] = useState<ParadeGame>(PARADE_START);
  const [tooltip, setTooltip] = useState<{ car: ParadeCar; at: Point } | null>(null);
  const [scale, setScale] = useState(1);

  useEffect(() => {
    const element = strip.current;
    if (element === null) {
      return;
    }
    // Re-read on resize, since a wide window's root size steps at a breakpoint.
    let ratio = pageScale();
    setScale(ratio);
    const resize = () => {
      ratio = pageScale();
      setScale(ratio);
    };
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let current = (still ? spreadField : startField)(Math.random, element.clientWidth / ratio);
    setField(current);
    let state = PARADE_START;
    // The pointer's last place in the window, or null when it has left it (or a finger lifted).
    let pointer: Point | null = null;
    // Where a press pinned the tooltip, and on which car.
    let pinned: { car: ParadeCar; at: Point } | null = null;
    let last = performance.now();
    let frame = 0;

    // The car under a point in the window, if the strip is what is there.
    const under = (at: Point, target: Element | null) => {
      if (target === null || !element.contains(target)) {
        return undefined;
      }
      const box = element.getBoundingClientRect();
      return carAt(current, { x: (at.x - box.left) / ratio, y: (at.y - box.top) / ratio });
    };
    // The tooltip, kept the same object while nothing about it changes so React skips the render.
    let shown: { car: ParadeCar; at: Point } | null = null;
    const show = (next: { car: ParadeCar; at: Point } | null) => {
      if (next?.car !== shown?.car || next?.at !== shown?.at) {
        shown = next;
        setTooltip(next);
      }
    };

    const tick = (time: number) => {
      const dt = (time - last) / 1000;
      last = time;
      if (!still && !state.pressed) {
        current = stepField(current, {
          dt,
          width: element.clientWidth / ratio,
          direction: state.reversed ? -1 : 1,
          random: Math.random,
        });
        setField(current);
      }
      const car =
        pointer === null
          ? undefined
          : under(pointer, document.elementFromPoint(pointer.x, pointer.y));
      show(pinned ?? (car === undefined || pointer === null ? null : { car, at: pointer }));
      frame = requestAnimationFrame(tick);
    };

    const move = (event: PointerEvent) => {
      pointer = { x: event.clientX, y: event.clientY };
    };
    const leave = () => {
      pointer = null;
    };
    const press = (event: PointerEvent) => {
      const at = { x: event.clientX, y: event.clientY };
      const car =
        event.isPrimary && event.button === 0 && !state.pressed
          ? under(at, event.target instanceof Element ? event.target : null)
          : undefined;
      if (car === undefined) {
        return;
      }
      event.preventDefault();
      state = nextGame(state, "press");
      pinned = { car, at };
      setGame(state);
    };
    const end = (event: "release" | "cancel") => {
      const next = nextGame(state, event);
      if (next !== state) {
        state = next;
        pinned = null;
        setGame(state);
      }
    };
    const release = (event: PointerEvent) => {
      end("release");
      // A finger lifted is no longer anywhere; a mouse still is.
      if (event.pointerType !== "mouse") {
        pointer = null;
      }
    };
    const cancel = () => {
      end("cancel");
      pointer = null;
    };
    // Pressing and holding must not start a text selection across the page.
    const noSelecting = (event: Event) => {
      if (state.pressed) {
        event.preventDefault();
      }
    };

    frame = requestAnimationFrame(tick);
    const root = document.documentElement;
    window.addEventListener("resize", resize);
    window.addEventListener("pointermove", move);
    root.addEventListener("pointerleave", leave);
    window.addEventListener("pointerdown", press);
    window.addEventListener("pointerup", release);
    window.addEventListener("pointercancel", cancel);
    window.addEventListener("blur", cancel);
    document.addEventListener("selectstart", noSelecting);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", resize);
      window.removeEventListener("pointermove", move);
      root.removeEventListener("pointerleave", leave);
      window.removeEventListener("pointerdown", press);
      window.removeEventListener("pointerup", release);
      window.removeEventListener("pointercancel", cancel);
      window.removeEventListener("blur", cancel);
      document.removeEventListener("selectstart", noSelecting);
    };
  }, []);

  return (
    <>
      <Track field={field} game={game} strip={strip} scale={scale} />
      {tooltip === null ? null : <CarTooltip line={carLabel(tooltip.car)} at={tooltip.at} />}
    </>
  );
}
