/**
 * The small marks the news page and its grids share: a person as the driver
 * market names him, a reputation, a tag and the icons
 * (`docs/style/news-and-rumours.md`).
 */

import { createContext, useContext } from "react";
import type { StandingSince } from "../lib/market.js";
import { driverCountry, driverName } from "../lib/names.js";
import { cn } from "../lib/utils.js";
import { SplitName } from "./FittedName.js";
import { Flag } from "./Flag.js";
import { DriverHistory } from "./SeasonHistory.js";

/** Who is racing this season, whose names open their career, and who has never raced. */
interface MarketPeople {
  readonly racing: ReadonlySet<string>;
  readonly rookies: ReadonlySet<string>;
}

const People = createContext<MarketPeople>({ racing: new Set(), rookies: new Set() });

/** Provided once by the page, over everything on it that names a driver. */
export const MarketPeopleProvider = People.Provider;

/** Whether a driver has never raced, in real life or in the run. */
export function useIsRookie(): (driverId: string) => boolean {
  const { rookies } = useContext(People);
  return (driverId) => rookies.has(driverId);
}

/** A driver's name, opening his career panel if he races this season, plain otherwise. */
function Name({ driverId, children }: { driverId: string; children: React.ReactNode }) {
  const { racing } = useContext(People);
  return racing.has(driverId) ? (
    <DriverHistory driverId={driverId}>{children}</DriverHistory>
  ) : (
    children
  );
}

function Rookie({ driverId }: { driverId: string }) {
  return useIsRookie()(driverId) ? <Tag kind="solid">Rookie</Tag> : null;
}

/** A driver on a grid or a list: flag, name and the rookie's chip. */
export function MarketDriver({ driverId }: { driverId: string }) {
  const country = driverCountry(driverId);
  return (
    <span className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5 leading-tight">
      {/* One box, so a long name wraps beside its flag rather than under it. */}
      <span className="flex min-w-0 items-center gap-1.5">
        {country === undefined ? null : <Flag country={country} />}
        <Name driverId={driverId}>
          <span className="min-w-0">
            <SplitName name={driverName(driverId)} />
          </span>
        </Name>
      </span>
      <Rookie driverId={driverId} />
    </span>
  );
}

/** A driver named in a sentence: the name stays in sentence case, in bold. */
export function DriverInProse({ driverId }: { driverId: string }) {
  const country = driverCountry(driverId);
  return (
    <>
      {country === undefined ? null : <Flag country={country} className="mr-1" />}
      <Name driverId={driverId}>
        <b className="font-semibold">{driverName(driverId)}</b>
      </Name>
      {useIsRookie()(driverId) ? " " : null}
      <Rookie driverId={driverId} />
    </>
  );
}

const TAGS = {
  plain: "border-border text-muted-foreground border",
  solid: "bg-foreground text-background",
  signed: "border-signed text-signed border",
  undecided: "border-undecided text-undecided border",
  loss: "border-loss text-loss border",
} as const;

/** A one- or two-word mark in mono: *Rookie*, *new*, *rumoured*. */
export function Tag({
  kind = "plain",
  className,
  children,
}: {
  kind?: keyof typeof TAGS;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <span
      className={cn(
        "text-2xs inline-block px-1.5 py-px font-mono font-medium whitespace-nowrap",
        TAGS[kind],
        className,
      )}
    >
      {children}
    </span>
  );
}

/**
 * A reputation out of 100, a driver's or a team's, as a bar and its number;
 * with `change`, what it has gained or lost since the season opened, which
 * keeps its width when there is nothing to say so the bars line up.
 */
export function Reputation({
  standing: { opened, now },
  change = false,
}: {
  standing: StandingSince;
  change?: boolean;
}) {
  // The change is of the numbers shown, so it always adds up on screen.
  const shown = Math.round(now);
  const moved = shown - Math.round(opened);
  return (
    <span
      title="Reputation, out of 100"
      className="inline-flex shrink-0 items-center gap-1.5 text-xs leading-tight"
    >
      <span className="bg-muted border-border/60 h-1.5 w-8 border-y sm:w-10">
        <span className="bg-primary block h-full" style={{ width: `${shown}%` }} />
      </span>
      <span className="sr-only">Reputation </span>
      <span className="w-5 text-right font-medium tabular-nums">{shown}</span>
      {change ? (
        <span
          className={cn("text-2xs w-6 tabular-nums", moved > 0 ? "text-gain" : "text-loss")}
          {...(moved === 0 ? {} : { title: `${moved > 0 ? "Up" : "Down"} this season` })}
        >
          {moved === 0 ? null : `${moved > 0 ? "▲" : "▼"}${Math.abs(moved)}`}
        </span>
      ) : null}
    </span>
  );
}

const ICONS = {
  joins: "M2 8h9M7 3.5 11.5 8 7 12.5M14 2.5v11",
  stays: "M13 8a5 5 0 1 1-1.6-3.7M13.2 1.8v3.4H9.8",
  holds: "M3 8.5 6.5 12 13 4.5",
  asks: "M5.4 6a2.6 2.6 0 1 1 3.9 2.3C8.4 8.8 8 9.3 8 10.3M8 13.2v.3",
  open: "M8 2.8a5.2 5.2 0 1 0 0 10.4A5.2 5.2 0 0 0 8 2.8",
  warns: "M8 2.5v7M8 12.6v.4",
  leaves: "M4 4l8 8M12 4l-8 8",
} as const;

/** One of the page's icons; always beside the words that say the same. */
export function MarketIcon({ icon, className }: { icon: keyof typeof ICONS; className?: string }) {
  return (
    <svg
      viewBox="0 0 16 16"
      aria-hidden="true"
      className={cn("size-3.5 shrink-0 fill-none stroke-current stroke-2", className)}
      strokeLinecap="square"
    >
      <path d={ICONS[icon]} />
    </svg>
  );
}
