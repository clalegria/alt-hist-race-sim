import { describe, expect, it } from "vitest";
import { RACE_CONSTANTS } from "../race/constants.js";
import type { RaceEntrant } from "../race/types.js";
import { createRng } from "../rng/index.js";
import { PRESEASON_CONSTANTS, type PreseasonConstants } from "./constants.js";
import { mediaReports } from "./mediaReports.js";
import type { MediaReport, PreseasonInputs, TestDay, TestRun } from "./types.js";

const TEAMS = Array.from({ length: 8 }, (_, team) => `team-${team}`);
const { media, trouble } = PRESEASON_CONSTANTS;

/** Two identical cars a team, on synthetic ratings; `chassis` changes a team's. */
function fieldOf(
  chassis: (teamId: string) => Partial<RaceEntrant["chassis"]> = () => ({}),
): RaceEntrant[] {
  return TEAMS.flatMap((teamId) =>
    ["a", "b"].map((car) => ({
      driverId: `${teamId}-${car}`,
      teamId,
      driver: {
        racing: 60,
        qualifying: 60,
        consistency: 60,
        adaptability: 50,
        composure: 60,
        wetWeather: 60,
      },
      chassis: { racing: 60, qualifying: 60, consistency: 60, reliability: 60, ...chassis(teamId) },
    })),
  );
}

const inputs = (changes: Partial<PreseasonInputs> = {}): PreseasonInputs => ({
  field: fieldOf(),
  rounds: 10,
  prestige: Object.fromEntries(TEAMS.map((teamId) => [teamId, 50])),
  newSignings: [],
  dips: {},
  ...changes,
});

/** One day on which everyone does the same time and laps, but for `change`. */
function day(change: (run: TestRun) => Partial<TestRun> = () => ({})): TestDay {
  return {
    offWeekBest: 0,
    runs: fieldOf().map(({ driverId, teamId }) => {
      const run = { driverId, teamId, laps: 80, gap: 1 };
      return { ...run, ...change(run) };
    }),
  };
}

/** The reports with no guesswork in them, unless `changes` puts it back. */
function reports(
  days: readonly TestDay[],
  given: PreseasonInputs = inputs(),
  changes: Partial<PreseasonConstants["media"]> = {},
  seed = 1,
): MediaReport[] {
  const constants = { ...PRESEASON_CONSTANTS, media: { ...media, blur: 0, ...changes } };
  return mediaReports(days, given, createRng(seed), RACE_CONSTANTS, constants);
}

/** Every kind on its own, uncapped, so a rule isn't hidden by a stronger story. */
const UNCAPPED = { most: 1000, fewest: 1000, perTeam: 1000, perKind: 1000 };

describe("mediaReports", () => {
  it("writes nothing about a grid nothing separates", () => {
    expect(reports([day()])).toEqual([]);
  });

  it("calls the quickest team fast, and one quicker than its prestige a surprise", () => {
    const gaps: Record<string, number> = { "team-0": 0, "team-3": 0.3 };
    const found = reports(
      [day((run) => ({ gap: gaps[run.teamId] ?? 1 }))],
      inputs({ prestige: { ...inputs().prestige, "team-0": 95, "team-3": 5 } }),
    );
    expect(found).toContainEqual({ kind: "fast", teamId: "team-0" });
    expect(found).toContainEqual({ kind: "surprise", teamId: "team-3" });
  });

  it("calls a prestigious team off the pace disappointing", () => {
    const slow = [day((run) => (run.teamId === "team-3" ? { gap: 3 } : {}))];
    const given = inputs({ prestige: { ...inputs().prestige, "team-3": 95 } });
    expect(reports(slow, given)[0]).toEqual({ kind: "disappointing", teamId: "team-3" });
  });

  it("reads laps for reliability, whatever the car is really like", () => {
    const given = inputs({
      field: fieldOf((teamId) => (teamId === "team-2" ? { reliability: 99 } : {})),
    });
    const broken = [day((run) => (run.teamId === "team-2" ? { laps: 20 } : {}))];
    expect(reports(broken, given)).toContainEqual({ kind: "unreliable", teamId: "team-2" });
    const smooth = [day((run) => (run.teamId === "team-2" ? { laps: 140 } : {}))];
    expect(reports(smooth, given)).toContainEqual({ kind: "smooth", teamId: "team-2" });
  });

  it("never reads a crawl for pace", () => {
    // All the week they have: one car of a team, then the whole of another.
    const crawling = (run: TestRun) => run.driverId === "team-1-a" || run.teamId === "team-2";
    const crawl = [day((run) => (crawling(run) ? { laps: trouble.crawlLaps, gap: 12 } : {}))];
    const kinds = reports(crawl, inputs(), UNCAPPED).map((report) => report.kind);
    expect(kinds).not.toContain("disappointing");
    expect(kinds).not.toContain("poorForm");
  });

  it("sees through to long runs, tyre wear and handling when nothing blurs it", () => {
    const given = inputs({
      field: fieldOf((teamId) => {
        switch (teamId) {
          case "team-0":
            return { racing: 90, qualifying: 90 };
          case "team-1":
            return { racing: 30, qualifying: 30 };
          case "team-2":
            return { racing: 60, qualifying: 95 };
          case "team-3":
            return { consistency: 10 };
          default:
            return {};
        }
      }),
    });
    const found = reports([day()], given);
    expect(found).toContainEqual({ kind: "longRuns", teamId: "team-0" });
    expect(found).toContainEqual({ kind: "poorLongRuns", teamId: "team-1" });
    expect(found).toContainEqual({ kind: "tyreWear", teamId: "team-2" });
    expect(found).toContainEqual({ kind: "difficult", teamId: "team-3" });
  });

  it("is sometimes wrong about the cars once its look is blurred", () => {
    const given = inputs({
      field: fieldOf((teamId) => (teamId === "team-0" ? { racing: 90, qualifying: 90 } : {})),
    });
    const praised = Array.from({ length: 80 }, (_, seed) =>
      reports([day()], given, { blur: media.blur }, seed)
        .filter((report) => report.kind === "longRuns")
        .map((report) => report.teamId),
    ).flat();
    const right = praised.filter((teamId) => teamId === "team-0").length;
    expect(praised.length - right).toBeGreaterThan(0);
    // A grain of truth: praised more often than an even share of the stories.
    expect(right / praised.length).toBeGreaterThan(1 / TEAMS.length);
  });

  it("judges a driver against his team-mate, and says a new signing is struggling to adapt", () => {
    const beaten = [day((run) => (run.driverId === "team-4-a" ? { gap: 2.5 } : {}))];
    const about = (given: PreseasonInputs) =>
      reports(beaten, given)
        .filter((report) => "driverId" in report && report.driverId === "team-4-a")
        .map((report) => report.kind);
    expect(about(inputs())).toEqual(["poorForm"]);
    expect(about(inputs({ newSignings: ["team-4-a"] }))).toEqual(["struggling"]);
  });

  it("notices a driver's dip even when his times don't show it", () => {
    const given = inputs({ dips: { "team-5-b": 1 } });
    expect(reports([day()], given)).toEqual([
      { kind: "poorForm", driverId: "team-5-b", teamId: "team-5" },
    ]);
  });
});

describe("the stories chosen", () => {
  /** A grid where everything differs, a different way for each seed. */
  function busy(seed: number, changes: Partial<PreseasonConstants["media"]> = {}): MediaReport[] {
    const rng = createRng(seed);
    const roll = () => 20 + Math.floor(rng.next() * 75);
    const cars = new Map(
      TEAMS.map((teamId) => [
        teamId,
        { racing: roll(), qualifying: roll(), consistency: roll(), reliability: roll() },
      ]),
    );
    const given = inputs({
      field: fieldOf((teamId) => cars.get(teamId) ?? {}),
      prestige: Object.fromEntries(TEAMS.map((teamId) => [teamId, roll()])),
    });
    const days = [day(() => ({ laps: roll(), gap: rng.next() * 3 }))];
    return reports(days, given, { blur: media.blur, ...changes }, seed);
  }
  const seeds = Array.from({ length: 60 }, (_, seed) => seed);

  it("number between the fewest and the most, within the caps", () => {
    for (const chosen of seeds.map((seed) => busy(seed))) {
      expect(chosen.length).toBeGreaterThanOrEqual(media.fewest);
      expect(chosen.length).toBeLessThanOrEqual(media.most);
      for (const { teamId, kind } of chosen) {
        expect(chosen.filter((other) => other.teamId === teamId).length).toBeLessThanOrEqual(
          media.perTeam,
        );
        expect(chosen.filter((other) => other.kind === kind).length).toBeLessThanOrEqual(
          media.perKind,
        );
      }
    }
  });

  it("never contradict each other about a team", () => {
    const opposites: readonly (readonly MediaReport["kind"][])[] = [
      ["fast", "surprise", "disappointing"],
      ["longRuns", "poorLongRuns", "tyreWear"],
      ["unreliable", "smooth"],
    ];
    for (const chosen of seeds.map((seed) => busy(seed, UNCAPPED))) {
      for (const teamId of TEAMS) {
        const kinds = chosen.filter((report) => report.teamId === teamId).map(({ kind }) => kind);
        for (const group of opposites) {
          expect(kinds.filter((kind) => group.includes(kind)).length).toBeLessThanOrEqual(1);
        }
      }
    }
  });
});
