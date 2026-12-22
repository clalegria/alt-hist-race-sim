/**
 * The track along the foot of Home as drawn: the band a screen reader skips,
 * every car of the field at its true size with its near wheels turning, and the
 * field turned round and held as the hidden game says.
 */

import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { carLabel } from "../lib/parade.js";
import { spreadField } from "../lib/track.js";
import { carBox, SCENE_HEIGHT_PX } from "../lib/track-view.js";
import { randomSource } from "../test-support.js";
import { HomeTrack, Track } from "./HomeTrack.js";

const field = spreadField(randomSource(1), 1280);

describe("the track", () => {
  it("is hidden from screen readers, and marks its start/finish line", () => {
    const html = renderToStaticMarkup(<Track field={null} />);
    expect(html).toMatch(/^<div aria-hidden="true"/);
    expect(html).toContain("track-start");
    expect(html).toContain("S/F");
  });

  it("draws every car of the field at its own size, its two near wheels turning", () => {
    const html = renderToStaticMarkup(<Track field={field} />);
    expect(html.split("<canvas").length - 1).toBe(field.cars.length);
    expect(html.split("motion-safe:animate-wheel").length - 1).toBe(2 * field.cars.length);
    expect(html).not.toMatch(/(?<!motion-safe:)animate-wheel/);
    for (const { year } of field.cars) {
      const { left, right } = carBox(year);
      expect(html).toContain(`width:${(right - left) / 16}rem`);
    }
  });

  it("is as tall as the road's picture, whatever the window crops", () => {
    const html = renderToStaticMarkup(<Track field={null} />);
    expect(html).toMatch(new RegExp(`class="track-strip [^"]*\\bh-${SCENE_HEIGHT_PX / 4}\\b`));
  });

  it("puts each car where the field has it, in whole px", () => {
    const html = renderToStaticMarkup(<Track field={field} />);
    for (const car of field.cars) {
      const top = car.y + carBox(car.year).top;
      expect(html).toContain(`translate(${Math.round(car.x)}px, ${Math.round(top)}px)`);
    }
  });

  it("draws the cars the right way round until the game turns them", () => {
    const ahead = renderToStaticMarkup(<Track field={field} />);
    const turned = renderToStaticMarkup(
      <Track field={field} game={{ pressed: false, reversed: true }} />,
    );
    expect(ahead).not.toContain("-scale-x-100");
    expect(turned.split("-scale-x-100").length - 1).toBe(field.cars.length);
  });

  it("stops every wheel while a car is held", () => {
    const PAUSED = "[animation-play-state:paused]";
    expect(renderToStaticMarkup(<Track field={field} />)).not.toContain(PAUSED);
    expect(
      renderToStaticMarkup(<Track field={field} game={{ pressed: true, reversed: false }} />),
    ).toContain(PAUSED);
  });

  it("draws the band and no cars before the page has measured it, and no tooltip", () => {
    const html = renderToStaticMarkup(<HomeTrack />);
    expect(html).toContain("track-strip");
    expect(html).not.toContain("<canvas");
    for (const car of field.cars) {
      expect(html).not.toContain(carLabel(car));
    }
  });

  it("has its colours defined in the stylesheet for both themes", () => {
    const css = readFileSync(fileURLToPath(new URL("../index.css", import.meta.url)), "utf-8");
    for (const part of ["track-strip", "track-start", "track-label", "track-verge"]) {
      expect(css).toContain(`.${part}`);
    }
    for (const token of ["--track-road:", "--track-verge:", "--track-tarmac:", "--track-line:"]) {
      expect(css.split(token).length - 1).toBe(2);
    }
  });
});
