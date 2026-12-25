import type { RandomnessLevel } from "@alt-hist/engine";
import { useState } from "react";
import {
  readAdvancedSettings,
  readRandomness,
  readRatingMode,
  readRunSettings,
  readSeasonYear,
  rememberAdvancedSettings,
  rememberRandomness,
  rememberRatingMode,
  rememberRunSettings,
  rememberSeasonYear,
} from "../lib/preferences.js";
import type { RunSettings, RunUnit } from "../lib/run-settings.js";
import { FIRST_SEASON, LAST_SEASON, PLAYABLE_SEASONS } from "../lib/seasons.js";
import { ERA_RATING_MODE } from "../store/season.js";
import type { EmptyNewsChoice } from "./MarketSettings.js";
import { PageHeading } from "./PageHeading.js";
import type { RunChoice } from "./RunSettingsDialog.js";
import { RunSettingsLine } from "./RunSettingsLine.js";
import { ScenarioCard } from "./Scenarios.js";
import { Button } from "./ui/button.js";
import { YearPicker } from "./YearPicker.js";

/**
 * The setup screen: which year to run, under what rules, and a button to go.
 *
 * **Nothing is simulated until the button under the year.** Every control on
 * this screen only *answers* something; one button commits all of it at once,
 * so the year and the settings reach `onStart` together and what was on screen
 * is what gets simulated.
 *
 * Two cards: the year (`YearPicker`, a rail of decades and the years in one of
 * them, controlled by the selected year alone) and *Scenarios* (`ScenarioCard`:
 * the scenarios, the ⚙ button that opens every setting, and what is in force).
 * One column, year first, then Scenarios, then the button; from `lg` the year
 * and the button on the left and Scenarios on the right, as Home splits, so a
 * laptop sees the whole screen without scrolling.
 *
 * Every answer is seeded from the remembered preference and written back when
 * it is given — a year on the moment it is picked, the settings when a preset
 * is picked or the dialog is closed with Done — so they survive a reader who
 * goes back to the menu, or who comes back tomorrow. See `readSeasonYear`.
 *
 * One picker serves every mode. A season and an era ask the same question of
 * the same years and differ only in what the answer starts — which is copy, so
 * it arrives as copy rather than as a second component that would drift out of
 * step the first time the range changes. An `advanced` era has settings, and
 * a memory, of its own, and no scenarios: its card is the settings line alone.
 *
 * Nothing but the choice: there is no bar on a setup page — the run bar starts
 * at the grid — and the top nav is the way elsewhere.
 */
export function SeasonPicker({
  onStart,
  title = "Simulate a season",
  yearTitle = "Season",
  yearLead = `Pick the season to simulate, from ${FIRST_SEASON} to ${LAST_SEASON}.`,
  describeYear = (year: number) => `The ${year} season`,
  describeStart = (year: number) => `Start the ${year} season`,
  unit = "season",
  advanced = false,
  emptyNews,
}: {
  onStart: (year: number, randomness: RandomnessLevel, settings: RunSettings) => void;
  title?: string;
  /** The year panel's own heading, and the how-to under it: the page's only lead. */
  yearTitle?: string;
  yearLead?: string;
  /** The accessible label on a playable year's button. */
  describeYear?: (year: number) => string;
  /** What the button under the year says. */
  describeStart?: (year: number) => string;
  /**
   * What the settings are fixed for, which their copy follows. An era's screen
   * offers the era-only settings; a season's hides them, and the store drops
   * them from a season (`seasonSettings`) whatever is remembered.
   */
  unit?: RunUnit;
  /** Whether the era is an advanced one. */
  advanced?: boolean;
  /** What Continue does after a race without news; an advanced era's alone. */
  emptyNews?: EmptyNewsChoice | undefined;
}) {
  // Read once, on mount: this is the seed for the controls, not a live mirror
  // of storage, and nothing else on the screen can change it underneath.
  // An era always runs drivers as they were, and its screen does not offer the
  // choice, so it neither reads nor remembers the season's.
  const [choice, setChoice] = useState<RunChoice>(() => ({
    randomness: readRandomness(),
    ratingMode: unit === "season" ? readRatingMode() : ERA_RATING_MODE,
    settings: advanced ? readAdvancedSettings() : readRunSettings(),
  }));
  // Read once on mount for the same reason, and validated in `readSeasonYear`
  // against the playable list — a stored year with no seed file behind it would
  // reach `seasonSeed` and throw.
  const [year, setYear] = useState<number>(readSeasonYear);
  const commit = (changed: RunChoice) => {
    setChoice(changed);
    rememberRandomness(changed.randomness);
    if (advanced) {
      rememberAdvancedSettings(changed.settings);
    } else {
      rememberRunSettings(changed.settings);
    }
    if (unit === "season") {
      rememberRatingMode(changed.ratingMode);
    }
  };

  return (
    <div className="flex flex-col gap-6 py-6 sm:py-10">
      <PageHeading title={title} />

      {/*
        One grid for both layouts, in reading order: year, Scenarios, button. From
        `lg` Scenarios spans both rows on the right, and the button sits under
        the year, the second row taking any height Scenarios needs.
      */}
      <div className="grid gap-6 lg:grid-cols-2 lg:grid-rows-[auto_1fr] lg:items-start">
        <div className="lg:col-start-1 lg:row-start-1">
          <YearPicker
            year={year}
            onSelect={(picked) => {
              setYear(picked);
              rememberSeasonYear(picked);
            }}
            title={yearTitle}
            lead={yearLead}
            describeYear={describeYear}
          />
        </div>

        <div className="lg:col-start-2 lg:row-span-2 lg:row-start-1">
          {advanced ? (
            <RunSettingsLine
              choice={choice}
              year={year}
              unit={unit}
              eraSettings
              advanced
              emptyNews={emptyNews}
              onCommit={commit}
            />
          ) : (
            <ScenarioCard choice={choice} year={year} unit={unit} onCommit={commit} />
          )}
        </div>

        {/*
          Full width of its column, and after every question, because it is the
          only thing here that does anything: this is the answer being handed
          over. It names the year it will start so the commitment is legible
          without looking back to check which button is lit.

          On a phone it is pinned to the bottom of the screen while the
          questions scroll above it, as a run's way on is (`RunFrame`), and
          comes to rest here after them. Full bleed, out to the page's padding.
        */}
        <div className="bg-background/85 border-border sticky bottom-0 z-40 -mx-4 border-t px-4 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))] backdrop-blur sm:-mx-6 sm:px-6 md:static md:mx-0 md:border-t-0 md:bg-transparent md:p-0 md:backdrop-blur-none lg:col-start-1 lg:row-start-2">
          <Button
            className="h-12 w-full text-base"
            onClick={() => {
              onStart(year, choice.randomness, choice.settings);
            }}
          >
            {describeStart(year)}
          </Button>
        </div>
      </div>
    </div>
  );
}

/**
 * The picker as the era mode asks the question: which year the run starts from.
 *
 * The year it can run to is read off the authored seasons rather than written
 * into the sentence: "until 2026" is only true until a later one is authored,
 * and it is where the era actually stops — see `nextEraYear`.
 */
export function EraPicker({
  onStart,
}: {
  onStart: (year: number, randomness: RandomnessLevel, settings: RunSettings) => void;
}) {
  return <SeasonPicker onStart={onStart} title="Simulate an era" {...ERA_COPY} unit="era" />;
}

/** The same question for an advanced era. */
export function AdvancedEraPicker({
  onStart,
  emptyNews,
}: {
  onStart: (year: number, randomness: RandomnessLevel, settings: RunSettings) => void;
  /** Absent in tests, where nothing is clicked. */
  emptyNews?: EmptyNewsChoice;
}) {
  return (
    <SeasonPicker
      onStart={onStart}
      title="Advanced era"
      {...ERA_COPY}
      describeStart={(year) => `Start an advanced era in ${year}`}
      unit="era"
      advanced
      emptyNews={emptyNews}
    />
  );
}

/** How either era asks for its first year. */
const ERA_COPY = {
  yearTitle: "Starting season",
  yearLead: `Pick the season to start from. The simulation will then carry on for as many years as you like, until it ends in ${PLAYABLE_SEASONS.at(-1) ?? ""}.`,
  describeYear: (year: number) => `Start from ${year}`,
  describeStart: (year: number) => `Start an era in ${year}`,
} as const;
