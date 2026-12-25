/**
 * The run's timeline: the ordered beats a reader steps through, and where any
 * one of them sits relative to another.
 *
 * The whole year is simulated the moment a seed is drawn — one continuous RNG
 * stream through every round, which is what makes a season reproducible. The
 * cursor therefore *reveals* a season that already exists rather than driving
 * the simulation. Continue is a promise about what the reader sees next, not
 * about when the dice are rolled.
 *
 * ```
 * grid → qualifying 1 → race 1 → … → summary → (era) review → next year's grid
 * ```
 *
 * An advanced era's market adds its own: pre-season testing after the grid, the
 * news after each race but the last, and the final moves after the summary.
 *
 * Each beat kind is one page (`run-places.ts`) and one line in the run bar
 * (`describeBeat`), so a new kind — a market event, a decision — is a row added
 * here rather than a screen redesigned. Pure, so all of it is tested without a
 * store or a DOM.
 */

/**
 * A beat the season screen draws: the grid, one session, or the summary, and
 * in an advanced era pre-season testing, the news after a race and the final moves.
 *
 * `round` is a zero-based index into `world.season.races`.
 */
export type View =
  | { readonly kind: "grid" }
  | { readonly kind: "qualifying"; readonly round: number }
  | { readonly kind: "race"; readonly round: number }
  | { readonly kind: "summary" }
  | { readonly kind: "testing" }
  | { readonly kind: "news"; readonly round: number }
  | { readonly kind: "finalMoves" };

/**
 * One step of a run. `review` is the era's roll of honour after a year has
 * been crowned; a one-year run never reaches it.
 */
export type Beat = View | { readonly kind: "review" };

/** A beat somewhere in the run: which year, and which beat of it. */
export interface Place {
  readonly year: number;
  readonly beat: Beat;
}

/**
 * The next beat within the same season — qualifying, then that race, then the
 * next qualifying, and the summary once the last race has been seen. The
 * summary is as far as one season goes; what follows it is the run's business
 * (`nextBeat`).
 *
 * `stops` says at which rounds' news to stop (`newsStops`), null in a run
 * without any: a round passed by is still reached, and can be browsed back to.
 */
export function advance(view: View, rounds: number, stops: readonly boolean[] | null = null): View {
  const qualifying = (round: number): View =>
    round < rounds ? { kind: "qualifying", round } : { kind: "summary" };
  switch (view.kind) {
    case "grid":
      return stops === null ? qualifying(0) : { kind: "testing" };
    case "testing":
      return qualifying(0);
    case "qualifying":
      return { kind: "race", round: view.round };
    case "race":
      return view.round + 1 < rounds && stops?.[view.round] === true
        ? { kind: "news", round: view.round }
        : qualifying(view.round + 1);
    case "news":
      return qualifying(view.round + 1);
    case "summary":
      return stops === null ? view : { kind: "finalMoves" };
    case "finalMoves":
      return view;
  }
}

/**
 * What Continue reveals after `beat`, or null where the run has nowhere further
 * to go: a one-year run's summary, or an era's review once the data runs out.
 *
 * After a review the answer is a grid — the *next year's*, which the store
 * builds on the way there.
 */
export function nextBeat(
  beat: Beat,
  rounds: number,
  inEra: boolean,
  hasNextYear: boolean,
  stops: readonly boolean[] | null = null,
): Beat | null {
  switch (beat.kind) {
    case "review":
      return hasNextYear ? { kind: "grid" } : null;
    case "summary":
    case "finalMoves": {
      const view = advance(beat, rounds, stops);
      return view.kind !== beat.kind ? view : inEra ? { kind: "review" } : null;
    }
    default:
      return advance(beat, rounds, stops);
  }
}

/**
 * Where a beat sorts within its year, as `[stage, step]`. Sessions interleave
 * by round, qualifying before its race, its news after. No round count is needed, so two
 * places compare without either season to hand.
 */
function rank(beat: Beat): readonly [number, number] {
  switch (beat.kind) {
    case "grid":
      return [0, 0];
    case "testing":
      return [1, 0];
    case "qualifying":
      return [2, 3 * beat.round];
    case "race":
      return [2, 3 * beat.round + 1];
    case "news":
      return [2, 3 * beat.round + 2];
    case "summary":
      return [3, 0];
    case "finalMoves":
      return [4, 0];
    case "review":
      return [5, 0];
  }
}

/** Negative if `a` comes before `b` in the run, zero if they are the same beat. */
export function comparePlaces(a: Place, b: Place): number {
  const [aStage, aStep] = rank(a.beat);
  const [bStage, bStep] = rank(b.beat);
  return a.year - b.year || aStage - bStage || aStep - bStep;
}

/** Whether the reader has got as far as `place`: it is the cursor, or behind it. */
export function isReached(cursor: Place, place: Place): boolean {
  return comparePlaces(place, cursor) <= 0;
}

/**
 * Where in the season a beat is, short enough for the run bar. A review with
 * no year after it is the end of the era rather than a pause between two.
 */
export function describeBeat(beat: Beat, rounds: number, hasNextYear: boolean): string {
  switch (beat.kind) {
    case "grid":
      return "Grid";
    case "qualifying":
      return `Round ${beat.round + 1} of ${rounds} · Qualifying`;
    case "race":
      return `Round ${beat.round + 1} of ${rounds} · Race`;
    case "testing":
      return "Pre-season testing";
    case "news":
      return `Round ${beat.round + 1} of ${rounds} · News`;
    case "summary":
      return "End of the season";
    case "finalMoves":
      return "Final moves";
    case "review":
      return hasNextYear ? "Between seasons" : "End of the era";
  }
}
