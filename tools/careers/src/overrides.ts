/**
 * The hand-written corrections, each one a case the rules in `match.ts` and
 * `attribute.ts` get wrong. Keep every entry explained by its key alone, and
 * add one only after reading the generator's review lists.
 */

import type { TeamOverrides } from "./attribute.js";

/** Pool driver id to the source's driver ref, where name and birth year do not match. */
export const DRIVER_OVERRIDES: Readonly<Record<string, string>> = {
  // The pool's birth year differs from the record's.
  gould: "gould",
  brooks: "brooks",
  gardner_f: "gardner",
  van_de_poele: "poele",
  belmondo: "belmondo",
  lavaggi: "lavaggi",
};

/** Pool drivers the real record has no driver for. */
export const NO_RECORD: readonly string[] = ["jaussaud", "bandini_x", "taramazzo"];

/**
 * `year:driverRef` where the stored standings, not the total worked out from
 * the results, are the record's points: a dropped-score quirk the rule misses.
 */
export const STANDINGS_ARE_THE_RECORD: readonly string[] = ["1956:fangio"];

/**
 * `year:round` to the source's driver ref, where the car on grid 1 was shared
 * and the record cannot say who qualified it. Must be one of that race's
 * grid-1 rows.
 */
export const POLE_OVERRIDES: Readonly<Record<string, string>> = {
  "1951:4": "fangio",
  "1952:8": "ascari",
  "1953:7": "ascari",
  "1953:8": "fangio",
  "1955:1": "gonzalez",
  "1956:2": "fangio",
  "1956:8": "fangio",
  "1957:5": "moss",
  "1964:9": "clark",
};

/**
 * `year:constructor:driverId` or `year:constructor` to a team id, for cars the
 * rules put in the wrong entry; `year:constructor:title` for a constructors'
 * title whose works team the names do not settle.
 */
export const TEAM_OVERRIDES: TeamOverrides = {
  // A driver listed elsewhere, in a privateer's car of a make the works team also raced.
  "1958:cooper:moss": "rob_walker",
  // An entrant's odd chassis, or a team's mid-season name in the record.
  "1961:ferguson": "rob_walker",
  "1962:enb": "enb",
  "2006:spyker_mf1": "jordan",
  // The season file seats Stewart at March; his Tyrrell-built cars stay with him.
  "1970:tyrrell": "march",
};
