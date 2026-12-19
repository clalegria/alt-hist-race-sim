/**
 * Which real driver each pool driver is: by full name and birth year, then by
 * surname and birth year when that is unique, then by a shared id, and last by
 * the hand-written table in `overrides.ts`. One real driver matches at most one
 * pool driver.
 */

import type { Driver } from "@alt-hist/data";
import type { RealDriver } from "./model.js";

/** Lower case, accents and punctuation gone, spaces squeezed out. */
export function normalName(name: string): string {
  return name
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z]/g, "");
}

function birthYear(real: RealDriver): number | null {
  const year = Number.parseInt(real.dateOfBirth.slice(0, 4), 10);
  return Number.isFinite(year) ? year : null;
}

export interface DriverMatch {
  /** Source ref to pool id. */
  readonly byRef: ReadonlyMap<string, string>;
  /** Pool drivers with no real driver. */
  readonly unmatched: readonly Driver[];
}

export function matchDrivers(
  pool: readonly Driver[],
  real: readonly RealDriver[],
  overrides: Readonly<Record<string, string>>,
): DriverMatch {
  const byRef = new Map<string, string>();
  const taken = new Set<string>();
  const left = new Map(pool.map((driver) => [driver.id, driver]));
  const claim = (driver: Driver, ref: string) => {
    byRef.set(ref, driver.id);
    taken.add(ref);
    left.delete(driver.id);
  };

  const refs = new Set(real.map((driver) => driver.ref));
  for (const [id, ref] of Object.entries(overrides)) {
    const driver = left.get(id);
    if (driver === undefined || !refs.has(ref)) {
      throw new Error(`Override ${id} -> ${ref} names a driver that does not exist`);
    }
    if (taken.has(ref)) {
      throw new Error(`Override ${id} -> ${ref} gives a real driver a second pool id`);
    }
    claim(driver, ref);
  }

  const passes: ((driver: Driver, candidate: RealDriver) => boolean)[] = [
    (driver, candidate) =>
      birthYear(candidate) === driver.birthYear &&
      normalName(`${candidate.forename} ${candidate.surname}`) === normalName(driver.name),
    (driver, candidate) =>
      birthYear(candidate) === driver.birthYear &&
      normalName(driver.name).endsWith(normalName(candidate.surname)),
    (driver, candidate) =>
      candidate.ref === driver.id && Math.abs((birthYear(candidate) ?? 0) - driver.birthYear) <= 1,
  ];
  for (const pass of passes) {
    for (const driver of [...left.values()]) {
      const found = real.filter(
        (candidate) => !taken.has(candidate.ref) && pass(driver, candidate),
      );
      const only = found.length === 1 ? found[0] : undefined;
      if (only !== undefined) {
        claim(driver, only.ref);
      }
    }
  }
  return { byRef, unmatched: [...left.values()] };
}
