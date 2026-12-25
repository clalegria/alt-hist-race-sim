import {
  CAREER_EVENTS_LABELS,
  PEAK_TIMING_LABELS,
  RETIREMENT_LABELS,
  type RunSettings,
} from "../lib/run-settings.js";
import { SettingNote, SettingSegments } from "./SettingSegments.js";

/**
 * The settings only an advanced era offers: when drivers stop, when they are at
 * their best, and what befalls them in between. Null is the historical answer
 * of each, and comes first. What each does to a run is its doc comment in
 * `lib/run-settings.ts`.
 */

/** *Driver career events*, with the answer only the market has: the basic era's is Yes or No. */
export function CareerEventsSetting({
  careerEvents,
  onChange,
}: {
  careerEvents: RunSettings["careerEvents"];
  /** Absent in tests, where nothing is clicked. */
  onChange?: (careerEvents: RunSettings["careerEvents"]) => void;
}) {
  return (
    <div className="flex flex-col gap-2">
      <SettingSegments
        name="Driver career events"
        segments={(["historical", "adaptability", "none"] as const).map((answer) => ({
          key: answer,
          label: CAREER_EVENTS_LABELS[answer],
          selected: answer === (careerEvents ?? "historical"),
          onPick: () => onChange?.(answer === "historical" ? null : answer),
        }))}
      />
      {careerEvents === null ? null : (
        <SettingNote>
          {careerEvents === "none"
            ? "Drivers never have an off year or a sudden late-career drop; they simply rise and fade with age."
            : "Any driver can have an off year or struggle at a new team; adaptable ones cope better."}
        </SettingNote>
      )}
    </div>
  );
}

/** *Retirement*: in their real last season, or at an age of each driver's own. */
export function RetirementSetting({
  retirement,
  onChange,
}: {
  retirement: RunSettings["retirement"];
  /** Absent in tests, where nothing is clicked. */
  onChange?: (retirement: RunSettings["retirement"]) => void;
}) {
  return (
    <div className="flex flex-col gap-2">
      <SettingSegments
        name="Retirement"
        segments={(["historical", "random"] as const).map((answer) => ({
          key: answer,
          label: RETIREMENT_LABELS[answer],
          selected: answer === (retirement ?? "historical"),
          onPick: () => onChange?.(answer === "historical" ? null : answer),
        }))}
      />
      {retirement === null ? null : (
        <SettingNote>
          Drivers can stop earlier or race on for longer than they really did.
        </SettingNote>
      )}
    </div>
  );
}

/** *Peak timing*: drivers at their best when they really were, or a few years either side. */
export function PeakTimingSetting({
  peakTiming,
  onChange,
}: {
  peakTiming: RunSettings["peakTiming"];
  /** Absent in tests, where nothing is clicked. */
  onChange?: (peakTiming: RunSettings["peakTiming"]) => void;
}) {
  return (
    <div className="flex flex-col gap-2">
      <SettingSegments
        name="Peak timing"
        segments={(["historical", "random"] as const).map((answer) => ({
          key: answer,
          label: PEAK_TIMING_LABELS[answer],
          selected: answer === (peakTiming ?? "historical"),
          onPick: () => onChange?.(answer === "historical" ? null : answer),
        }))}
      />
      {peakTiming === null ? null : (
        <SettingNote>
          Drivers can be at their best a few years earlier or later than they really were.
        </SettingNote>
      )}
    </div>
  );
}

/**
 * What Continue does after a race with no news. How the reader reads the run,
 * not a rule it is raced under (the store's `stopAtEmptyNews`), so the dialog
 * keeps it live once the rest is locked.
 */
export interface EmptyNewsChoice {
  readonly stop: boolean;
  /** Absent in tests, where nothing is clicked. */
  readonly onChange?: (stop: boolean) => void;
}

export function EmptyNewsSetting({ stop, onChange }: EmptyNewsChoice) {
  return (
    <div className="flex flex-col gap-2">
      <SettingSegments
        name={EMPTY_NEWS_NAME}
        segments={[
          { key: "skip", label: "Skip", selected: !stop, onPick: () => onChange?.(false) },
          { key: "stop", label: "Stop", selected: stop, onPick: () => onChange?.(true) },
        ]}
      />
      <SettingNote>
        {stop
          ? "Continue stops for the news after every race, even when there is none."
          : "Continue stops after a race only when there is news."}
      </SettingNote>
    </div>
  );
}

/** The setting's name, which the locked dialog's notice says too. */
export const EMPTY_NEWS_NAME = "Rounds without news";
