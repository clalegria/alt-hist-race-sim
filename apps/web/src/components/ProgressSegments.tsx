import { cn } from "../lib/utils.js";

/** The most steps drawn with the wider gap: more than any season has races. */
const CROWDED = 30;

/**
 * A season as one segment per step, done or to come: how far a run has got,
 * at a glance. The numbers are `runBarFor`'s (`steps`, `stepsDone`).
 *
 * Hidden from screen readers: it always sits beside the cursor line, which
 * says the same in words. A segment's state is a `data-done` attribute, which
 * the fill reads through Tailwind's `data-` variant.
 */
export function ProgressSegments({ steps, done }: { steps: number; done: number }) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        "grid w-full max-w-[260px]",
        // An advanced era's news doubles the segments: closer, so each is still a bar.
        steps > CROWDED ? "gap-px" : "gap-[3px]",
      )}
      // The count is data, so the columns are too.
      style={{ gridTemplateColumns: `repeat(${steps}, minmax(0, 1fr))` }}
    >
      {Array.from({ length: steps }, (_, step) => (
        <span
          // biome-ignore lint/suspicious/noArrayIndexKey: a step is its position.
          key={step}
          {...(step < done ? { "data-done": "" } : {})}
          className="bg-border data-[done]:bg-primary h-1.5"
        />
      ))}
    </div>
  );
}
