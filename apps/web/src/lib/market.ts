/**
 * What the driver market's state says about a year, derived on read: the
 * market stores contracts and events only (`docs/design/era-advanced.md` §2).
 */

import { drivers, matchesFilters, signingFilters } from "@alt-hist/data";
import { unsigned } from "@alt-hist/engine";
import type { World } from "../store/season.js";

/**
 * The drivers without a drive in a world's year, by id, in the order the
 * data lists them: everyone in the run's signing pool (*Drivers who can be
 * signed*, on their real age that year) who holds no contract in force. Empty
 * outside an advanced era, which has no market.
 */
export function unemployedPool(world: World): string[] {
  if (world.market === null) {
    return [];
  }
  const filters = signingFilters(world.settings.driverPool);
  const eligible = drivers
    .filter((driver) => matchesFilters(driver, world.year, filters, "aged"))
    .map((driver) => driver.id);
  return unsigned(eligible, world.market.contracts, world.year);
}
