import type { Livery } from "@alt-hist/data";
import { memo, useEffect, useRef, useSyncExternalStore } from "react";
import { carModelFor, type ModelWheel } from "../lib/car-models.js";
import { loadCarImages, paintCar } from "../lib/car-sprite.js";
import { carPaint } from "../lib/livery.js";
import { currentTheme, DEFAULT_THEME, onThemeChange } from "../lib/theme.js";
import { carBox, carFrame, project, TILT } from "../lib/track-view.js";
import { TURNING, WheelFace } from "./TeamCar.js";

const rem = (px: number) => `${px / 16}rem`;

/**
 * A car on Home's track: its decade's picture from the track's camera
 * (`lib/car-sprite.ts`), painted in the livery, with the near wheels' faces
 * laid over it in SVG so that they can turn. The far wheels show only their
 * backs, which have nothing to turn.
 *
 * As big as the car itself (`carBox`), the picture's shadow spilling out of
 * it, so whoever places it lays the box, and turning it round mirrors the car
 * where it stands.
 *
 * A picture, and not an SVG like every other car, because the shapes are 3D:
 * the light on them comes from the renderer. The picture is repainted when the
 * theme changes, since day and night light a car differently. Memoised: the
 * track re-renders every frame, and a car's look never changes while it is on.
 */
export const TrackSprite = memo(function TrackSprite({
  livery,
  year,
  scale,
}: {
  livery: Livery;
  year: number;
  /** Screen pixels per CSS pixel at 16px to the rem, as `Track` has it. */
  scale: number;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const theme = useSyncExternalStore(onThemeChange, currentTheme, () => DEFAULT_THEME);
  const box = carBox(year);
  const frame = carFrame(year);
  const width = frame.right - frame.left;
  const height = frame.bottom - frame.top;

  useEffect(() => {
    let left = false;
    loadCarImages(year, theme).then(
      (images) => {
        const element = canvas.current;
        const g = element?.getContext("2d");
        if (left || element === null || g === null || g === undefined) {
          return;
        }
        // Drawn at the screen's own pixels: the browser's smooth shrink here
        // is far better than what it does to a canvas too big for its box.
        const full = document.createElement("canvas");
        full.width = images.width;
        full.height = images.height;
        full
          .getContext("2d")
          ?.putImageData(
            new ImageData(paintCar(images, carPaint(livery)), images.width, images.height),
            0,
            0,
          );
        const density = scale * (window.devicePixelRatio || 1);
        element.width = Math.round(width * density);
        element.height = Math.round(height * density);
        g.imageSmoothingQuality = "high";
        g.drawImage(full, 0, 0, element.width, element.height);
      },
      // The track is decoration: a car whose picture did not arrive is left out.
      () => {},
    );
    return () => {
      left = true;
    };
  }, [livery, year, theme, scale, width, height]);

  const place = {
    left: rem(frame.left - box.left),
    top: rem(frame.top - box.top),
    width: rem(width),
    height: rem(height),
  };
  const { wheels } = carModelFor(year);
  const face = ({ x, radius, halfWidth, z }: ModelWheel) => {
    const at = project([x, radius, z + halfWidth]);
    return (
      // Seen from above, a wheel is as wide as ever and a little less tall.
      <g key={x} transform={`translate(${at.x} ${at.y}) scale(1 ${Math.cos(TILT)})`}>
        <g className={TURNING}>
          <WheelFace
            kind={wheels.kind}
            bright={wheels.bright}
            rim={project([radius * wheels.rim, 0, 0]).x}
          />
        </g>
      </g>
    );
  };
  return (
    <div
      className="relative"
      style={{ width: rem(box.right - box.left), height: rem(box.bottom - box.top) }}
    >
      <canvas ref={canvas} className="absolute max-w-none" style={place} />
      <svg
        aria-hidden="true"
        className="absolute max-w-none"
        style={place}
        viewBox={`${frame.left} ${frame.top} ${width} ${height}`}
      >
        {face(wheels.rear)}
        {face(wheels.front)}
      </svg>
    </div>
  );
});
