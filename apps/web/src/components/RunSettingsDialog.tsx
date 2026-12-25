import { DEFAULT_RATING_MODE, type RatingMode } from "@alt-hist/data";
import type { RandomnessLevel } from "@alt-hist/engine";
import { type ReactNode, useId, useState } from "react";
import { STARTING_RANDOMNESS_LEVEL } from "../lib/preferences.js";
import {
  defaultSettings,
  type RunSettings,
  type RunUnit,
  samePool,
  sameSettings,
  settingsInForce,
  settingsUnderMarket,
  signsDrivers,
} from "../lib/run-settings.js";
import { tabMemory } from "../lib/tab-memory.js";
import { BreakdownsSetting } from "./BreakdownsSetting.js";
import { CarPerformanceSetting } from "./CarPerformanceSetting.js";
import { DevelopmentSetting } from "./DevelopmentSetting.js";
import { DriverAbilitySetting } from "./DriverAbilitySetting.js";
import { DriverPoolSetting } from "./DriverPoolSetting.js";
import { EnginePerformanceSetting } from "./EnginePerformanceSetting.js";
import {
  CareerEventsSetting,
  EMPTY_NEWS_NAME,
  type EmptyNewsChoice,
  EmptyNewsSetting,
  PeakTimingSetting,
  RetirementSetting,
} from "./MarketSettings.js";
import { PointsSetting } from "./PointsSetting.js";
import { RandomnessSlider } from "./RandomnessSlider.js";
import { Tabs, tabIds } from "./Tabs.js";
import { TeamsSetting } from "./TeamsSetting.js";
import { Button } from "./ui/button.js";
import {
  Dialog,
  DialogBody,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "./ui/dialog.js";
import { Notice } from "./ui/notice.js";
import { WhoDrivesSetting } from "./WhoDrivesSetting.js";
import { YesNoSetting } from "./YesNoSetting.js";

/**
 * Everything a run is simulated under, apart from the year: the randomness
 * level, the driver ability and the what-ifs. Three fields because the world
 * keeps them apart (`world.randomness`, `world.ratingMode`, `world.settings`),
 * but one answer to the dialog. An era's `ratingMode` is always
 * `ERA_RATING_MODE`, and its form does not offer it.
 */
export interface RunChoice {
  readonly randomness: RandomnessLevel;
  readonly ratingMode: RatingMode;
  readonly settings: RunSettings;
}

/**
 * What Restore defaults puts a choice back to — the dialog's button and the
 * settings line's link alike: every setting the screen offers on the answer it
 * opens on (`defaultSettings`), the luck on the day the app opens on, and on a
 * season's screen drivers as they were that year. Everywhere here `advanced`
 * is an era with the market, which offers its own settings.
 */
export function defaultChoice(
  choice: RunChoice,
  eraSettings: boolean,
  advanced = false,
): RunChoice {
  return {
    randomness: STARTING_RANDOMNESS_LEVEL,
    ratingMode: eraSettings ? choice.ratingMode : DEFAULT_RATING_MODE,
    settings: defaultSettings(choice.settings, eraSettings, advanced),
  };
}

export type SettingsTab = "races" | "drivers" | "cars" | "years";

/** An answer in a `RunChoice`: one of its settings, or the two it carries beside them. */
type Answer = "randomness" | "ratingMode" | keyof RunSettings;

/**
 * The dialog's settings tabs, in order, and the answers each
 * one's settings set — which is what lights a tab's dot. A new setting's
 * answer goes under its tab here.
 */
const SETTINGS_TABS: readonly {
  readonly key: SettingsTab;
  readonly label: string;
  readonly eraOnly: boolean;
  readonly answers: readonly Answer[];
}[] = [
  { key: "races", label: "Races", eraOnly: false, answers: ["randomness", "points"] },
  {
    key: "drivers",
    label: "Drivers",
    eraOnly: false,
    answers: ["ratingMode", "seating", "driverPool", "careerEvents", "retirement", "peakTiming"],
  },
  {
    key: "cars",
    label: "Cars",
    eraOnly: false,
    answers: ["carPerformance", "enginePerformance", "development", "breakdowns", "reliability"],
  },
  {
    key: "years",
    label: "Over the years",
    eraOnly: true,
    answers: ["teams", "teamNames", "liveries", "engineSuppliers"],
  },
];

/** The tab the dialog was last left on, which it opens on next (`lib/tab-memory.ts`). */
const settingsTabs = tabMemory<SettingsTab>(
  "run-settings",
  SETTINGS_TABS.map((one) => one.key),
);

/**
 * The settings as the screen runs them. A season never runs the era-only
 * answers it passes through, so its kept teams sign nobody.
 */
function shownSettings(
  settings: RunSettings,
  eraSettings: boolean,
  advanced: boolean,
): RunSettings {
  if (advanced) {
    return settingsUnderMarket(settings);
  }
  return settingsInForce(eraSettings ? settings : { ...settings, teams: null });
}

/**
 * The tabs holding an answer Restore defaults would change, read off the
 * settings in force: an answer a run would ignore (a pool nobody is signed
 * from) is no change. A season's era-only answers are its defaults, so they
 * never count.
 */
export function changedTabs(
  choice: RunChoice,
  eraSettings: boolean,
  advanced = false,
): ReadonlySet<SettingsTab> {
  const defaults = defaultChoice(choice, eraSettings, advanced);
  const now = shownSettings(choice.settings, eraSettings, advanced);
  const then = shownSettings(defaults.settings, eraSettings, advanced);
  const differs = (answer: Answer): boolean => {
    switch (answer) {
      case "randomness":
      case "ratingMode":
        return choice[answer] !== defaults[answer];
      case "driverPool":
        return !samePool(now.driverPool, then.driverPool);
      default:
        return now[answer] !== then[answer];
    }
  };
  return new Set(SETTINGS_TABS.filter((tab) => tab.answers.some(differs)).map((tab) => tab.key));
}

/**
 * One tab's panel of settings. A setting is a *direct child*: the padding and
 * the rule between settings are applied here, so adding one is adding a child.
 * Mounted while another tab shows, only `hidden`, so a sub-option opened on it
 * is still open on the way back.
 *
 * `disabled` disables every one of them in one native `fieldset`; `live` is a
 * setting under them it leaves alone.
 */
export function RunSettingsGroup({
  tab,
  idPrefix,
  shown,
  disabled = false,
  live,
  children,
}: {
  tab: SettingsTab;
  idPrefix: string;
  shown: SettingsTab;
  disabled?: boolean;
  live?: ReactNode;
  children: ReactNode;
}) {
  const ids = tabIds(idPrefix, tab);
  return (
    <div role="tabpanel" id={ids.panel} aria-labelledby={ids.tab} hidden={tab !== shown}>
      <fieldset
        disabled={disabled}
        className="divide-border m-0 min-w-0 divide-y border-0 p-0 disabled:text-subtle [&>*]:py-3"
      >
        {children}
      </fieldset>
      {live === undefined ? null : <div className="border-border border-t py-3">{live}</div>}
    </div>
  );
}

/**
 * The settings themselves, one tab per thing they are about (the setup
 * screen's *Scenarios* card holds the presets): **Races** (how
 * much the dice decide, how a result is scored), **Drivers** (how good they
 * are, who drives where, who can be signed, their careers), **Cars** (how
 * quick, how they develop, how often they break), and the era's **Over the
 * years** (the teams, their names, liveries and engines). A tab with a change
 * on it carries a dot (`changedTabs`).
 *
 * The tabs above, the panels below in a box of their own that scrolls when a
 * panel is taller than the dialog. `disabled` disables every panel's
 * settings — while still showing what was chosen — but not the tabs, so a
 * locked run can still be read tab by tab, nor what Continue does without news
 * (`emptyNews`), an advanced era's one setting that is never fixed.
 *
 * Controlled, the shown tab included: the dialog holds the draft. Everything
 * the remembered settings hold is passed through, era-only answers included,
 * so a season's screen never drops an era's choice it does not show
 * (`seasonSettings` does that for the world, not for the reader's preference).
 */
export function RunSettingsForm({
  choice,
  year,
  unit,
  eraSettings = false,
  advanced = false,
  emptyNews,
  tab = "races",
  disabled = false,
  onTabChange,
  onChange,
}: {
  choice: RunChoice;
  /** The selected year, which a season's Points names the table of. */
  year: number;
  /** What the settings are fixed for, which their copy follows. */
  unit: RunUnit;
  /** Whether to offer the era-only settings, and not the season-only one. */
  eraSettings?: boolean;
  /** Whether to offer an advanced era's, whose market decides who drives where. */
  advanced?: boolean;
  /** What Continue does after a race without news; an advanced era's alone. */
  emptyNews?: EmptyNewsChoice | undefined;
  /** The tab on show. */
  tab?: SettingsTab;
  disabled?: boolean;
  /** Absent in tests, where nothing is clicked. */
  onTabChange?: (tab: SettingsTab) => void;
  /** Absent in tests, where nothing is clicked. */
  onChange?: (choice: RunChoice) => void;
}) {
  const { randomness, ratingMode, settings } = choice;
  const set = (changed: Partial<RunSettings>) => {
    onChange?.({ ...choice, settings: { ...settings, ...changed } });
  };
  const signing = advanced || signsDrivers(shownSettings(settings, eraSettings, advanced));
  const idPrefix = useId();
  const changed = changedTabs(choice, eraSettings, advanced);
  const group = { idPrefix, shown: tab, disabled };

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3">
      <Tabs
        label="Settings"
        className="shrink-0 self-start"
        panels={{
          items: SETTINGS_TABS.filter((one) => eraSettings || !one.eraOnly).map((one) => ({
            key: one.key,
            label: one.label,
            marked: changed.has(one.key),
          })),
          selected: tab,
          idPrefix,
          onPick: (key) => {
            onTabChange?.(key as SettingsTab);
          },
        }}
      />
      {/* Out to the body's own padding, so a label that overhangs its control is not clipped. */}
      <div className="-mx-5 min-h-0 flex-1 overflow-y-auto px-5">
        <RunSettingsGroup
          tab="races"
          {...group}
          {...(emptyNews === undefined ? {} : { live: <EmptyNewsSetting {...emptyNews} /> })}
        >
          <RandomnessSlider
            level={randomness}
            onChange={(level) => {
              onChange?.({ ...choice, randomness: level });
            }}
          />
          <PointsSetting
            points={settings.points}
            year={year}
            unit={unit}
            onChange={(points) => {
              set({ points });
            }}
          />
        </RunSettingsGroup>
        <RunSettingsGroup tab="drivers" {...group}>
          {eraSettings ? null : (
            <DriverAbilitySetting
              ratingMode={ratingMode}
              onChange={(mode) => {
                onChange?.({ ...choice, ratingMode: mode });
              }}
            />
          )}
          {advanced ? null : (
            <WhoDrivesSetting
              seating={settings.seating}
              unit={unit}
              onChange={(seating) => {
                set({ seating });
              }}
            />
          )}
          {signing ? (
            <DriverPoolSetting
              pool={settings.driverPool}
              ratingMode={ratingMode}
              agesOnly={advanced}
              onChange={(driverPool) => {
                set({ driverPool });
              }}
            />
          ) : null}
          {advanced ? (
            <>
              <RetirementSetting
                retirement={settings.retirement}
                onChange={(retirement) => {
                  set({ retirement });
                }}
              />
              <PeakTimingSetting
                peakTiming={settings.peakTiming}
                onChange={(peakTiming) => {
                  set({ peakTiming });
                }}
              />
              <CareerEventsSetting
                careerEvents={settings.careerEvents}
                onChange={(careerEvents) => {
                  set({ careerEvents });
                }}
              />
            </>
          ) : eraSettings ? (
            <YesNoSetting
              setting="careerEvents"
              value={settings.careerEvents}
              onChange={(careerEvents) => {
                set({ careerEvents });
              }}
            />
          ) : null}
        </RunSettingsGroup>
        <RunSettingsGroup tab="cars" {...group}>
          <CarPerformanceSetting
            carPerformance={settings.carPerformance}
            unit={unit}
            onChange={(carPerformance) => {
              set({ carPerformance });
            }}
          />
          <EnginePerformanceSetting
            enginePerformance={settings.enginePerformance}
            unit={unit}
            onChange={(enginePerformance) => {
              set({ enginePerformance });
            }}
          />
          <DevelopmentSetting
            development={settings.development}
            unit={unit}
            onChange={(development) => {
              set({ development });
            }}
          />
          <BreakdownsSetting
            breakdowns={settings.breakdowns}
            reliability={settings.reliability}
            unit={unit}
            onChange={set}
          />
        </RunSettingsGroup>
        {eraSettings ? (
          <RunSettingsGroup tab="years" {...group}>
            <TeamsSetting
              teams={settings.teams}
              filled={advanced || settings.seating !== null}
              onChange={(teams) => {
                set({ teams });
              }}
            />
            <YesNoSetting
              setting="teamNames"
              value={settings.teamNames}
              onChange={(teamNames) => {
                set({ teamNames });
              }}
            />
            <YesNoSetting
              setting="liveries"
              value={settings.liveries}
              onChange={(liveries) => {
                set({ liveries });
              }}
            />
            <YesNoSetting
              setting="engineSuppliers"
              value={settings.engineSuppliers}
              onChange={(engineSuppliers) => {
                set({ engineSuppliers });
              }}
            />
          </RunSettingsGroup>
        ) : null}
      </div>
    </div>
  );
}

/**
 * The form as the dialog draws it: read-only under a `lock`, which is said
 * above it, the panels disabled and the tabs still live (`RunSettingsForm`).
 * Apart from the dialog's own parts so a static render can reach it; the
 * dialog renders into a portal.
 */
export function RunSettingsFields({
  lock,
  ...form
}: {
  choice: RunChoice;
  year: number;
  unit: RunUnit;
  eraSettings?: boolean;
  advanced?: boolean;
  emptyNews?: EmptyNewsChoice | undefined;
  tab?: SettingsTab;
  /** Why the settings cannot be changed, or null when they can. */
  lock: string | null;
  onTabChange?: (tab: SettingsTab) => void;
  onChange?: (choice: RunChoice) => void;
}) {
  return (
    <>
      {lock === null ? null : (
        <Notice title="Read only" className="shrink-0">
          <p className="text-muted-foreground text-xs">
            {form.emptyNews === undefined
              ? lock
              : `${lock} Only ${EMPTY_NEWS_NAME}, under Races, can still change.`}
          </p>
        </Notice>
      )}
      <RunSettingsForm {...form} disabled={lock !== null} />
    </>
  );
}

/**
 * The run settings, in a dialog over the page: opened from `RunSettingsLine`,
 * on the setup screen and on the grid alike.
 *
 * **A draft, then Done.** The controls change a copy held here; Done hands it
 * to `onCommit` and Cancel (or Escape, or a click outside) drops it. On the
 * grid a commit re-simulates the season, which is a question worth asking once
 * rather than on every click. Restore defaults puts the draft, and only the
 * draft, back to the historical answers and the starting randomness.
 *
 * **`lock` makes it read-only** (`RunSettingsFields`), with Close in place of
 * Cancel and Done. What Continue does without news (`emptyNews`) stays live:
 * it changes at once then, and with the rest of the draft otherwise.
 */
export function RunSettingsDialog({
  open,
  onOpenChange,
  lock = null,
  onCommit,
  ...form
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  choice: RunChoice;
  year: number;
  unit: RunUnit;
  eraSettings?: boolean;
  advanced?: boolean;
  emptyNews?: EmptyNewsChoice | undefined;
  /** Why the settings cannot be changed, or null when they can. */
  lock?: string | null;
  onCommit?: (choice: RunChoice) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="h-[min(44rem,calc(100dvh-2rem))] max-w-2xl overflow-hidden">
        {/* Inside the content, which Radix unmounts on close: the draft is
            seeded afresh from what is in force each time it opens. */}
        <DraftForm
          {...form}
          lock={lock}
          onDone={(choice) => {
            if (choice !== form.choice) {
              onCommit?.(choice);
            }
            onOpenChange(false);
          }}
        />
      </DialogContent>
    </Dialog>
  );
}

function DraftForm({
  choice,
  year,
  unit,
  eraSettings = false,
  advanced = false,
  emptyNews,
  lock,
  onDone,
}: {
  choice: RunChoice;
  year: number;
  unit: RunUnit;
  eraSettings?: boolean;
  advanced?: boolean;
  emptyNews?: EmptyNewsChoice | undefined;
  lock: string | null;
  onDone: (choice: RunChoice) => void;
}) {
  const [draft, setDraft] = useState<RunChoice>(choice);
  const [stop, setStop] = useState(emptyNews?.stop ?? false);
  // Opens on the tab last left on, unless a season's dialog would be handed
  // the era's own tab, which it does not have. Locked, it opens on the one
  // setting that is not.
  const [tab, setTab] = useState<SettingsTab>(() => {
    if (lock !== null && emptyNews !== undefined) {
      return "races";
    }
    const last = settingsTabs.last();
    return eraSettings || !SETTINGS_TABS.some((one) => one.key === last && one.eraOnly)
      ? last
      : "races";
  });
  const defaults = defaultChoice(draft, eraSettings, advanced);
  const atDefaults =
    !stop &&
    draft.randomness === defaults.randomness &&
    draft.ratingMode === defaults.ratingMode &&
    sameSettings(draft.settings, defaults.settings);
  return (
    <>
      <DialogHeader>
        <DialogTitle>Settings</DialogTitle>
      </DialogHeader>
      <DialogBody className="min-h-0 flex-1 gap-3">
        {/* Read-only, the lock's notice says why instead. */}
        {lock === null ? (
          <DialogDescription>
            Set these before you start. They can't be changed once the racing begins.
          </DialogDescription>
        ) : null}
        <RunSettingsFields
          choice={draft}
          year={year}
          unit={unit}
          eraSettings={eraSettings}
          advanced={advanced}
          emptyNews={
            emptyNews === undefined
              ? undefined
              : {
                  stop,
                  onChange: (picked) => {
                    setStop(picked);
                    if (lock !== null) {
                      emptyNews.onChange?.(picked);
                    }
                  },
                }
          }
          lock={lock}
          tab={tab}
          onTabChange={(picked) => {
            setTab(picked);
            settingsTabs.remember(picked);
          }}
          onChange={setDraft}
        />
      </DialogBody>
      <DialogFooter>
        {lock === null ? (
          <>
            <Button
              variant="ghost"
              className="mr-auto"
              title={
                advanced
                  ? "Back to the default settings"
                  : "Back to real history and the default luck"
              }
              disabled={atDefaults}
              onClick={() => {
                setDraft(defaults);
                setStop(false);
              }}
            >
              Restore defaults
            </Button>
            <DialogClose asChild>
              <Button variant="ghost">Cancel</Button>
            </DialogClose>
            <Button
              onClick={() => {
                if (emptyNews !== undefined && stop !== emptyNews.stop) {
                  emptyNews.onChange?.(stop);
                }
                onDone(draft);
              }}
            >
              Done
            </Button>
          </>
        ) : (
          <DialogClose asChild>
            <Button variant="outline">Close</Button>
          </DialogClose>
        )}
      </DialogFooter>
    </>
  );
}
