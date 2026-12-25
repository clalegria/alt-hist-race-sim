/**
 * The market report as text: the reputation and prestige the market opens with,
 * then each year of the run: its pre-season test and what the media made of it,
 * its championship, round by round and as it finished, then the market as it
 * left the year: its contracts, who is without a drive, its events (the signings
 * made during the season among them), its rumours and how each ended, its new
 * challenges, buy-outs and late retirements, reputation so far through the
 * season, and its end of season: disappointment and sackings, the pecking order,
 * each pick of the forced fill, and the grid signed for the next season, with
 * ages and who is new; and what the run's rolled careers did to the season.
 * Last, the run's summary: its champions and its most successful drivers, and
 * under random peak timing whose peaks moved.
 *
 * Pure: the caller passes the figures and the names, `main.ts` writes the file.
 */

import {
  type ConstructorStanding,
  coversSeason,
  type Disappointment,
  type DriverStanding,
  type DriverTalk,
  type MarketEvent,
  type MarketState,
  type MediaReport,
  type NextSeat,
  type PreseasonTest,
  type RetirementReason,
  type Rumour,
  rumourOutcome,
  type SeasonMarket,
  type Seat,
  type Standing,
  sackOdds,
  standingOf,
} from "@alt-hist/engine";
import type { AvailableDriver, NextGridView } from "@alt-hist/web/src/lib/market.js";

/** Points to two places at most, without trailing zeros: 245, 185.64, 0.14. */
export function formatPoints(points: number): string {
  return String(Math.round(points * 100) / 100);
}

/** One competitor's opening standing, and the head start it grew from. */
export interface StandingRow {
  readonly name: string;
  readonly standing: Standing;
  /** The standing on the 1-100 scale (`scaledStanding`). */
  readonly scaled: number;
  /** The year they first appeared: their first real season, or the start year. */
  readonly arrived: number;
  /** Their overall that year, a driver's or a car's; it sets no head start for a team after the first grid. */
  readonly skill: number;
  /** The head start itself (`newcomer`, `newTeam`). */
  readonly headStart: number;
  /** Where they race in the start year; empty for a driver without a drive. */
  readonly seat: string;
}

/** One decimal: enough to separate neighbours without claiming precision. */
const oneDecimal = (value: number) => (Math.round(value * 10) / 10).toFixed(1);

function standingTable(title: string, rows: readonly StandingRow[], duels: boolean): string[] {
  const sorted = [...rows].sort(
    (a, b) => standingOf(b.standing) - standingOf(a.standing) || a.name.localeCompare(b.name),
  );
  const header = [
    "#",
    title,
    ...(duels ? ["Seat"] : []),
    duels ? "Reputation" : "Prestige",
    "Raw",
    "Results",
    "Titles",
    ...(duels ? ["Team-mates"] : []),
    "Arrived",
    "Skill",
    "Head start",
  ];
  const cells = sorted.map((row, index) => [
    String(index + 1),
    row.name,
    ...(duels ? [row.seat === "" ? "(no drive)" : row.seat] : []),
    oneDecimal(row.scaled),
    oneDecimal(standingOf(row.standing)),
    oneDecimal(row.standing.results),
    oneDecimal(row.standing.titles),
    ...(duels ? [oneDecimal(row.standing.duels)] : []),
    String(row.arrived),
    String(row.skill),
    oneDecimal(row.headStart),
  ]);
  const text = duels ? 2 : 1;
  const widths = header.map((cell, column) =>
    Math.max(cell.length, ...cells.map((row) => (row[column] ?? "").length)),
  );
  const line = (row: readonly string[]) =>
    row
      .map((cell, column) =>
        column >= 1 && column <= text
          ? cell.padEnd(widths[column] ?? 0)
          : cell.padStart(widths[column] ?? 0),
      )
      .join("  ")
      .trimEnd();
  return [`${title}s (${rows.length})`, "", line(header), ...cells.map(line)];
}

/**
 * The standings the market opens with: every driver it can sign and every
 * team on the grid, ranked, each split into its parts, with the year they
 * arrived, their skill then and the head start it gave them.
 */
export function standingsReport(
  startYear: number,
  drivers: readonly StandingRow[],
  teams: readonly StandingRow[],
): string {
  const lines = [
    `Opening reputation and prestige for a run starting in ${startYear}`,
    "From each one's first real season up to the year before; a newcomer from the start year.",
    "Skill is the overall in the year they arrived, and sets only the head start (none for a team after the first grid: it starts level with the weakest).",
    "Reputation and prestige are 1-100; Raw is their parts added up, and the parts and head start are raw too.",
    "",
    ...standingTable("Driver", drivers, true),
    "",
    ...standingTable("Team", teams, false),
  ];
  return `${lines.join("\n")}\n`;
}

/** One season's opening standings: everyone on its grid. */
export interface StandingsYear {
  readonly year: number;
  readonly drivers: readonly StandingRow[];
  readonly teams: readonly StandingRow[];
}

/**
 * Every season's opening standings, one after another in year order: what
 * the market would open with for a run starting that year, for the drivers
 * and teams on that season's real grid.
 */
export function reputationsReport(years: readonly StandingsYear[]): string {
  const lines = [
    "Opening reputation and prestige, season by season",
    "Each year: the real seasons before it, for the drivers and teams on its real grid.",
    "Skill is the overall in the year they arrived, and sets only the head start (none for a team after the first grid: it starts level with the weakest).",
    "Reputation and prestige are 1-100; Raw is their parts added up, and the parts and head start are raw too.",
  ];
  for (const { year, drivers, teams } of [...years].sort((x, y) => x.year - y.year)) {
    lines.push(
      "",
      "",
      `== ${year} ==`,
      "",
      ...standingTable("Driver", drivers, true),
      "",
      ...standingTable("Team", teams, false),
    );
  }
  return `${lines.join("\n")}\n`;
}

/** One year of the run, as the market left it. */
export interface MarketYear {
  readonly year: number;
  readonly seed: number;
  /** The grid as raced: who drove for whom. */
  readonly seats: readonly Seat[];
  readonly market: MarketState;
  /** Who was without a drive, by id (`unemployedPool`). */
  readonly unemployed: readonly string[];
  /** The season market's turns, or null for a year that kept no reputations to read them off. */
  readonly turns: SeasonMarket | null;
  /** Each driver's disappointment with the season, null as the turns are. */
  readonly disappointment: Readonly<Record<string, Disappointment>> | null;
  /** The retired stars who looked for a drive, by id. */
  readonly comebackSeekers: readonly string[];
  /** Reputation so far, read at a few points of the season. */
  readonly soFar: SoFar;
  /** The test before the first race, null when the world has none. */
  readonly preseason: PreseasonTest | null;
  /** The season's championship, round by round and as it finished. */
  readonly championship: Championship;
  /** What the run's rolled careers did to the season's drivers, by driver. */
  readonly careers: readonly CareerLine[];
  /** Next season's grid as it stood after some of the season's races, in race order. */
  readonly nextGrids: readonly NextGridView[];
}

/**
 * One rolled event in a season: a mover's settling in, an off season, or a
 * step down, with the adaptability its roll read and the share it takes off
 * every rating, a step down's from that season on.
 */
export interface CareerLine {
  readonly driverId: string;
  readonly teamId: string;
  readonly kind: "settling" | "offSeason" | "stepDown";
  readonly adaptability: number;
  readonly drop: number;
}

/** A driver whose peak random peak timing moved: as authored, and in the run. */
export interface PeakLine {
  readonly driverId: string;
  readonly authored: { readonly season: number; readonly seasons: number };
  readonly run: { readonly season: number; readonly seasons: number };
}

const CAREER_LABELS: Readonly<Record<CareerLine["kind"], string>> = {
  settling: "settling in",
  offSeason: "off season",
  stepDown: "step down",
};

/** The share off every rating, as "-4.2%". */
const dropOf = (drop: number) => `-${(drop * 100).toFixed(1)}%`;

function careersReport(year: number, lines: readonly CareerLine[], names: Names): string[] {
  const rows = [...lines]
    .map((line) => [
      names.driver(line.driverId) ?? line.driverId,
      names.team(line.teamId, year) ?? line.teamId,
      CAREER_LABELS[line.kind],
      String(line.adaptability),
      line.kind === "stepDown" ? `${dropOf(line.drop)} from now on` : dropOf(line.drop),
    ])
    .sort(
      (a, b) => (a[0] ?? "").localeCompare(b[0] ?? "") || (a[2] ?? "").localeCompare(b[2] ?? ""),
    );
  return [
    `Careers (${rows.length})`,
    ...(rows.length === 0
      ? ["None"]
      : columns([["Driver", "Team", "Event", "Adapt.", "Off every rating"], ...rows])),
  ];
}

/** Under random peak timing, the drivers of the run whose peak moved, earliest authored first. */
export function peaksReport(lines: readonly PeakLine[], names: Names): string[] {
  const name = (id: string) => names.driver(id) ?? id;
  const rows = lines
    .filter(
      (line) =>
        line.authored.season !== line.run.season || line.authored.seasons !== line.run.seasons,
    )
    .sort(
      (a, b) =>
        a.authored.season - b.authored.season || name(a.driverId).localeCompare(name(b.driverId)),
    )
    .map((line) => [
      name(line.driverId),
      `${line.authored.season} (${line.authored.seasons})`,
      `${line.run.season} (${line.run.seasons})`,
    ]);
  return [
    `Peaks moved (${rows.length}): the peak season, and the plateau's seasons`,
    ...(rows.length === 0 ? ["None"] : columns([["Driver", "Authored", "In the run"], ...rows])),
  ];
}

/** What a media report says, as a sentence. */
function mediaLine(report: MediaReport, year: number, names: Names): string {
  const team = names.team(report.teamId, year) ?? report.teamId;
  const driver = "driverId" in report ? (names.driver(report.driverId) ?? report.driverId) : "";
  switch (report.kind) {
    case "fast":
      return `${team} look particularly fast.`;
    case "surprise":
      return `${team} look much quicker than anyone expected.`;
    case "disappointing":
      return `${team} look well short of the pace expected of them.`;
    case "longRuns":
      return `${team} looked very fast on long runs.`;
    case "poorLongRuns":
      return `${team} struggled for pace on long runs.`;
    case "tyreWear":
      return `${team} seem to have high tyre wear: less impressive on long runs than on a single lap.`;
    case "difficult":
      return `The ${team} car looks difficult to drive.`;
    case "unreliable":
      return `${team} had a lot of reliability problems.`;
    case "smooth":
      return `${team} had a very smooth week, with very few problems.`;
    case "goodForm":
      return `${driver} (${team}) seems to be on good form.`;
    case "poorForm":
      return `${driver} (${team}) seems to be off form.`;
    case "struggling":
      return `${driver} seems to be struggling to adapt to the ${team} car.`;
  }
}

/**
 * The pre-season test: each day's timesheet, then the media's reports. Never
 * says which of those are true (the author's call).
 */
export function preseasonReport(year: number, test: PreseasonTest, names: Names): string[] {
  const seconds = (gap: number) => `+${gap.toFixed(3)}`;
  const days = test.days.flatMap(({ offWeekBest, runs }, index) => {
    const best =
      offWeekBest === null
        ? "nobody set a time"
        : offWeekBest === 0
          ? "the week's fastest time"
          : `fastest time ${seconds(offWeekBest)} off the week's`;
    const rows = runs.map(({ driverId, teamId, gap, laps }, place) => [
      gap === null ? "-" : String(place + 1),
      names.driver(driverId) ?? driverId,
      names.team(teamId, year) ?? teamId,
      gap === null ? "No time" : place === 0 ? "Fastest" : seconds(gap),
      String(laps),
    ]);
    return [
      `Pre-season testing: day ${index + 1} (${best})`,
      ...columns([["#", "Driver", "Team", "Gap", "Laps"], ...rows]),
      "",
    ];
  });
  return [
    ...days,
    `Media reports (${test.reports.length})`,
    ...(test.reports.length === 0
      ? ["None"]
      : test.reports.map((report) => mediaLine(report, year, names))),
  ];
}

/** One round: its name, who won it, who took pole, and the drivers' standings after it. */
export interface ChampionshipRound {
  readonly name: string;
  /** Null only when every starter retired. */
  readonly winner: { readonly driverId: string; readonly teamId: string } | null;
  readonly pole: string;
  /** Best first. */
  readonly standings: readonly { readonly driverId: string; readonly points: number }[];
}

/** A season's championship: each round in order, and the standings after the last. */
export interface Championship {
  readonly rounds: readonly ChampionshipRound[];
  readonly drivers: readonly DriverStanding[];
  readonly teams: readonly ConstructorStanding[];
}

/** How many drivers each round's standings line shows. */
const STANDINGS_SHOWN = 8;

/**
 * Short names for a crowded table: each driver's surname, the last word of
 * his name, unless two drivers in `ids` share it, then the full name.
 */
export function shortNames(
  ids: readonly string[],
  name: (id: string) => string,
): (id: string) => string {
  const surname = (id: string) => name(id).split(" ").at(-1) ?? id;
  const counts = new Map<string, number>();
  for (const id of new Set(ids)) {
    counts.set(surname(id), (counts.get(surname(id)) ?? 0) + 1);
  }
  return (id) => ((counts.get(surname(id)) ?? 0) > 1 ? name(id) : surname(id));
}

/**
 * The championship: who won each round for whom and who took pole, the top
 * of the drivers' standings after each round, then both final standings.
 */
export function championshipReport(
  year: number,
  championship: Championship,
  names: Names,
): string[] {
  const driver = (id: string) => names.driver(id) ?? id;
  const team = (id: string) => names.team(id, year) ?? id;
  const short = shortNames(
    championship.drivers.map((row) => row.driverId),
    driver,
  );
  const races = championship.rounds.map((round, index) => [
    String(index + 1),
    round.name,
    round.winner === null ? "(nobody finished)" : driver(round.winner.driverId),
    round.winner === null ? "" : team(round.winner.teamId),
    driver(round.pole),
  ]);
  const shown = Math.min(
    STANDINGS_SHOWN,
    Math.max(0, ...championship.rounds.map((round) => round.standings.length)),
  );
  const after = championship.rounds.map((round, index) => [
    String(index + 1),
    ...round.standings
      .slice(0, STANDINGS_SHOWN)
      .map((row) => `${short(row.driverId)} ${formatPoints(row.points)}`),
  ]);
  const drivers = championship.drivers.map((row, index) => [
    String(index + 1),
    driver(row.driverId),
    team(row.teamId),
    formatPoints(row.points),
    String(row.wins),
    String(row.podiums),
    String(row.poles),
  ]);
  const teams = championship.teams.map((row, index) => [
    String(index + 1),
    team(row.teamId),
    formatPoints(row.points),
    String(row.wins),
    String(row.podiums),
    String(row.poles),
  ]);
  return [
    `Championship: race by race (${races.length})`,
    ...(races.length === 0
      ? ["None"]
      : columns([["Rnd", "Grand Prix", "Winner", "Team", "Pole"], ...races])),
    "",
    `Championship: the top ${shown} after each round`,
    ...(after.length === 0
      ? ["None"]
      : columns([
          ["Rnd", ...Array.from({ length: shown }, (_, place) => String(place + 1))],
          ...after,
        ])),
    "",
    `Championship: final drivers' standings (${drivers.length})`,
    ...columns([["#", "Driver", "Team", "Points", "Wins", "Podiums", "Poles"], ...drivers]),
    "",
    `Championship: final constructors' standings (${teams.length})`,
    ...columns([["#", "Team", "Points", "Wins", "Podiums", "Poles"], ...teams]),
  ];
}

/** Reputation so far: the races run at each reading, and every driver's line. */
export interface SoFar {
  /** Races run at each reading, the last the season's whole length. */
  readonly marks: readonly number[];
  readonly rows: readonly SoFarRow[];
}

/** One driver's reputation, 1-100, as the season opened and at each reading. */
export interface SoFarRow {
  readonly driverId: string;
  readonly teamId: string;
  readonly opened: number;
  readonly readings: readonly number[];
}

const EVENT_LABELS: Readonly<Record<MarketEvent["kind"], string>> = {
  signed: "Signed",
  renewed: "Renewed",
  released: "Released",
  retired: "Retired",
  sacked: "Sacked",
  paidOff: "Paid off by",
  poached: "Bought out of",
  promoted: "Called up from",
  unretired: "Out of retirement",
};

/**
 * The year's rumours, in the order they surfaced, each with how it ended
 * (`rumourOutcome`), read against next season's teams. None without the year's turns.
 */
function rumoursReport(entry: MarketYear, names: Names): string[] {
  const { year, market, turns } = entry;
  if (turns === null) {
    return [];
  }
  const rounds = entry.championship.rounds.length;
  const nextTeams = turns.order.map((turn) => turn.teamId);
  const racedFor = new Map(entry.seats.map((seat) => [seat.driverId, seat.teamId]));
  const team = (id: string, inYear = year) => names.team(id, inYear) ?? id;
  const driver = (id: string) => names.driver(id) ?? id;
  const said = (rumour: Rumour): [string, string] => {
    switch (rumour.kind) {
      case "move":
        return [
          driver(rumour.driverId),
          racedFor.get(rumour.driverId) === rumour.teamId
            ? `in talks to stay at ${team(rumour.teamId)}`
            : `linked with ${team(rumour.teamId)}${rumour.longShot === true ? " (long shot)" : ""}`,
        ];
      case "sack":
        return [driver(rumour.driverId), `said to be losing the ${team(rumour.teamId)} seat`];
      case "retire":
        return [driver(rumour.driverId), "said to be retiring"];
      case "comeback":
        return [driver(rumour.driverId), "said to be coming back"];
      case "fold":
        return [team(rumour.teamId), "said to be in trouble"];
      case "carCut":
        return [team(rumour.teamId), "said to be cutting a car"];
      case "extraCar":
        return [team(rumour.teamId), "said to be adding a car"];
      case "enter":
        return [team(rumour.teamId, year + 1), `said to be entering in ${year + 1}`];
    }
  };
  const rows = market.rumours.map((rumour) => {
    const outcome = rumourOutcome(rumour, market.events, rounds, nextTeams, market.folds, market);
    const when =
      outcome.afterRace >= rounds ? "at the season's end" : `after race ${outcome.afterRace}`;
    return [
      whenInSeason(rumour.afterRace),
      ...said(rumour),
      `${outcome.cameTrue ? "came true" : "fizzled"} ${when}`,
    ];
  });
  return [
    `Rumours (${rows.length})`,
    "Talk read off what the paddock can see: turned-down offers, teams sounding drivers out, top teams' approaches, age, a poor season, a retired star looking around, a team in trouble. A long shot is made up, and says so only here. The market reads only talk of a fold: drivers shy away from that team.",
    ...(rows.length === 0 ? ["None"] : columns([["When", "Who", "Said", "How it ended"], ...rows])),
  ];
}

/**
 * The year's shocks: teams folding, when each said so, any talk before and
 * the drivers whose contracts for next season it voided; drivers bought out of a contract during the season,
 * paid off by a top team for a much better free one or a senior team for its junior's,
 * and called up out of one by a junior team's senior team, drivers their own team kept from a rival,
 * drivers long at a team who wanted a new challenge and where they went,
 * retirements kept quiet until after the last race, drivers who raced on past
 * the age they were due to stop at, and retired stars looking for a drive.
 */
function shocksReport(entry: MarketYear, names: Names): string[] {
  const { year, market, turns } = entry;
  if (turns === null) {
    return [];
  }
  const driver = (id: string) => names.driver(id) ?? id;
  const team = (id: string) => names.team(id, year) ?? id;
  const poached = turns.picks
    .filter((pick) => pick.poachedFrom !== null)
    .map((pick) => [
      whenInSeason(pick.afterRace),
      driver(pick.driverId),
      `bought out of ${team(pick.poachedFrom ?? "")} by ${team(pick.teamId)}`,
    ]);
  const promoted = turns.picks
    .filter((pick) => pick.promotedFrom !== null)
    .map((pick) => [
      whenInSeason(pick.afterRace),
      driver(pick.driverId),
      `called up from ${team(pick.promotedFrom ?? "")} by ${team(pick.teamId)}`,
    ]);
  const kept = turns.picks.flatMap((pick) =>
    pick.kept === null
      ? []
      : [
          [
            whenInSeason(pick.afterRace),
            driver(pick.driverId),
            pick.kept.by === "answer"
              ? `renewed by ${team(pick.teamId)}, answering ${team(pick.kept.teamId)}'s offer`
              : `renewed by ${team(pick.teamId)}, claimed by ${team(pick.kept.teamId)}`,
          ],
        ],
  );
  const paidOff = turns.payOffs.map((payOff) => [
    whenInSeason(payOff.afterRace),
    driver(payOff.driverId),
    `paid off by ${team(payOff.teamId)}, which ${payOff.promotedFrom === null ? "signed" : "promoted"} ${driver(payOff.replacement)}${payOff.promotedFrom === null ? "" : ` from ${team(payOff.promotedFrom)}`}`,
    figure(payOff.gap, true),
    `${Math.round(payOff.odds * 100)}%`,
  ]);
  const challenges = turns.newChallenges.map((driverId) => {
    const stint = market.stints[driverId];
    const seasons = stint === undefined ? 0 : year - stint.from + 1;
    const signed = turns.picks.find((pick) => pick.driverId === driverId);
    return [
      driver(driverId),
      `${seasons} seasons at ${stint === undefined ? "?" : team(stint.teamId)}`,
      signed === undefined
        ? "unsigned"
        : `signed with ${team(signed.teamId)} ${whenInSeason(signed.afterRace).toLowerCase()}`,
    ];
  });
  const late = turns.lateRetirements.map(driver).sort((a, b) => a.localeCompare(b));
  const racedOn = Object.entries(market.racedOn)
    .filter(([, seasons]) => seasons.at(-1) === year)
    .map(([driverId, seasons]) => {
      const place = entry.championship.drivers.findIndex((row) => row.driverId === driverId) + 1;
      return [
        driver(driverId),
        place > 0 ? `finished ${place}` : "",
        seasons.length === 1 ? "first time" : `${seasons.length} times now`,
      ];
    })
    .sort(([a = ""], [b = ""]) => a.localeCompare(b));
  const comebacks = entry.comebackSeekers.map((driverId) => {
    const signed = market.events.find(
      (event) => event.kind === "unretired" && event.driverId === driverId,
    );
    return [
      driver(driverId),
      signed === undefined
        ? "found no drive, stays retired"
        : `signed with ${team(signed.teamId)} ${whenInSeason(signed.afterRace).toLowerCase()}`,
    ];
  });
  const rounds = entry.championship.rounds.length;
  /** When a team said so, and the talk before it. */
  const announced = (
    word: { readonly teamId: string; readonly afterRace: number },
    kind: Rumour["kind"],
    inYear: number,
  ) => {
    const talk = market.rumours.find(
      (rumour) => rumour.kind === kind && "teamId" in rumour && rumour.teamId === word.teamId,
    );
    return [
      word.afterRace >= rounds ? "At the season's end" : whenInSeason(word.afterRace),
      names.team(word.teamId, inYear) ?? word.teamId,
      talk === undefined
        ? "no talk first"
        : `talked of ${whenInSeason(talk.afterRace).toLowerCase()}`,
    ];
  };
  const inOrder = <T extends { readonly afterRace: number }>(words: readonly T[]) =>
    [...words].sort((x, y) => x.afterRace - y.afterRace);
  const joining = inOrder(market.entries).map((entrant) => {
    const signing = market.events
      .filter((event) => event.kind === "signed" && event.teamId === entrant.teamId)
      .sort((x, y) => x.afterRace - y.afterRace)[0];
    return [
      ...announced(entrant, "enter", year + 1),
      signing === undefined
        ? "signed nobody"
        : `first signed ${driver(signing.driverId)} ${whenInSeason(signing.afterRace).toLowerCase()}`,
    ];
  });
  const carCuts = inOrder(market.carCuts).map((carCut) => {
    const freed = market.events
      .filter(
        (event) =>
          event.kind === "released" &&
          event.teamId === carCut.teamId &&
          event.afterRace === carCut.afterRace,
      )
      .map((event) => driver(event.driverId));
    return [
      ...announced(carCut, "carCut", year),
      `${carCut.seats} next season`,
      freed.length === 0 ? "nobody released" : `released ${freed.join(", ")}`,
    ];
  });
  const extraCars = inOrder(market.extraCars).map((extraCar) => {
    const signed = market.events
      .filter(
        (event) =>
          (event.kind === "signed" || event.kind === "renewed") &&
          event.teamId === extraCar.teamId &&
          event.year === year &&
          event.afterRace > 0 &&
          event.afterRace >= extraCar.afterRace,
      )
      .map((event) => `${driver(event.driverId)} ${whenInSeason(event.afterRace).toLowerCase()}`);
    return [
      ...announced(extraCar, "extraCar", year),
      `${extraCar.seats} next season`,
      signed.length === 0 ? "signed nobody after" : `then signed ${signed.join(", ")}`,
    ];
  });
  const folds = [...market.folds]
    .sort((x, y) => x.afterRace - y.afterRace)
    .map((fold) => {
      const talk = market.rumours.find(
        (rumour) => rumour.kind === "fold" && rumour.teamId === fold.teamId,
      );
      const freed = market.events
        .filter(
          (event) =>
            event.year === year &&
            event.kind === "released" &&
            event.teamId === fold.teamId &&
            event.afterRace === fold.afterRace,
        )
        .map((event) => driver(event.driverId));
      return [
        fold.afterRace >= rounds ? "At the season's end" : whenInSeason(fold.afterRace),
        team(fold.teamId),
        talk === undefined
          ? "no talk first"
          : `talked of ${whenInSeason(talk.afterRace).toLowerCase()}`,
        freed.length === 0 ? "nobody under contract" : `freed ${freed.join(", ")}`,
      ];
    });
  return [
    `Teams folding (${folds.length})`,
    "A team not racing next season says so; from then its contracts for next season are void.",
    ...(folds.length === 0 ? ["None"] : columns(folds)),
    "",
    `Teams joining (${joining.length})`,
    "A team new next season says so before it first signs anyone, or with an owner who drives for it.",
    ...(joining.length === 0 ? ["None"] : columns(joining)),
    "",
    `Teams cutting a car (${carCuts.length})`,
    "A team racing on with fewer cars says so; whoever no longer fits is released.",
    ...(carCuts.length === 0 ? ["None"] : columns(carCuts)),
    "",
    `Teams adding a car (${extraCars.length})`,
    "A team racing on with more cars says so; it signs for the new seat only from then.",
    ...(extraCars.length === 0 ? ["None"] : columns(extraCars)),
    "",
    `Bought out of a contract (${poached.length})`,
    "A top team buying a driver out of his contract with a clearly smaller one; he races this season out for it.",
    ...(poached.length === 0 ? ["None"] : columns(poached)),
    "",
    `Paid off for a better driver (${paidOff.length})`,
    "A top team ending a driver's contract to sign a better-reputed free one: how far it scored him ahead, what the old driver's disappointment took off him included, and the odds that gave. Or a senior team promoting its junior team's driver over its weakest: how much better reputed he was, and the odds. He races this season out for it.",
    ...(paidOff.length === 0 ? ["None"] : columns(paidOff)),
    "",
    `Called up from a junior team (${promoted.length})`,
    "A senior team taking a driver out of his contract with its junior team; he races this season out for it.",
    ...(promoted.length === 0 ? ["None"] : columns(promoted)),
    "",
    `Kept from a rival (${kept.length})`,
    "A team renewing its driver as another is about to sign him, or a junior team one its senior team wants nobody else to have.",
    ...(kept.length === 0 ? ["None"] : columns(kept)),
    "",
    `Wanted a new challenge (${challenges.length})`,
    "Long at one team, he would not renew and took a lesser seat elsewhere if need be.",
    ...(challenges.length === 0 ? ["None"] : columns(challenges)),
    "",
    `Retirement kept quiet until after the last race (${late.length})`,
    ...(late.length === 0 ? ["None"] : wrapped(late)),
    "",
    `Raced on past his retirement age (${racedOn.length})`,
    "Due to stop after this season, he goes on one more: likelier the nearer the front at mid-season, less each time.",
    ...(racedOn.length === 0 ? ["None"] : columns(racedOn)),
    "",
    `Looked to come out of retirement (${comebacks.length})`,
    "A star retired a few seasons, not yet too old: likelier the better he is still remembered.",
    ...(comebacks.length === 0 ? ["None"] : columns(comebacks)),
  ];
}

/** How many drivers without a drive a grid lists of each kind. */
const AVAILABLE_SHOWN = 8;

/**
 * Next season's grid as it stood after a race, as the news page will show it:
 * a line a seat, then the names in the running, then who might join, who
 * leaves and who is without a drive.
 */
export function nextGridReport(view: NextGridView, names: Names): string[] {
  const { year } = view;
  const team = (id: string) => names.team(id, year) ?? names.team(id, year - 1) ?? id;
  const rookies = new Set(view.rookies);
  const driver = (id: string) =>
    `${names.driver(id) ?? id}${rookies.has(id) ? " (R)" : ""} ${figure(view.reputations[id]?.now ?? 0)}`;
  const talked = (talk: DriverTalk) => [
    ...(talk.losing ? ["said to be losing the seat"] : []),
    ...(talk.retiring ? ["said to be retiring"] : []),
    ...(talk.staying ? ["in talks to stay"] : []),
    ...(talk.linked.length > 0 ? [`linked with ${talk.linked.map(team).join(", ")}`] : []),
  ];
  const seat = (each: NextSeat): string[] => {
    if (each.state === "open") {
      const { was } = each;
      const why =
        was === null
          ? "nobody yet"
          : `${names.driver(was.driverId) ?? was.driverId} ${was.why === "retired" ? "retires" : was.why === "letGo" ? "was let go" : `goes to ${team(was.teamId ?? "")}`}`;
      return ["open", "-", why];
    }
    if (each.state === "undecided") {
      const notes = [...(each.favourite ? ["favourite to stay"] : []), ...talked(each.talk)];
      return ["undecided", driver(each.driverId), notes.join("; ")];
    }
    const free = rookies.has(each.driverId) ? "from the junior series" : "was without a drive";
    const from = each.from === null ? free : `from ${team(each.from)}`;
    const notes = [`until ${each.until}`, ...(each.how === "joins" ? [from] : [])];
    const label = { contract: "contract", renewed: "renewed", joins: "new" }[each.how];
    return [label, driver(each.driverId), [...notes, ...talked(each.talk)].join("; ")];
  };
  const rows = view.teams.flatMap((each) => {
    const marks = [
      ...(each.isNew ? ["new team"] : []),
      ...(each.trouble ? ["said to be in trouble"] : []),
      ...(each.carCutTalk ? ["said to be cutting a car"] : []),
      ...(each.carCut ? ["cutting a car"] : []),
      ...(each.extraCarTalk ? ["said to be adding a car"] : []),
      ...(each.extraCar ? ["adding a car"] : []),
    ];
    const named = each.names.map(({ driverId, kind }) => `${driver(driverId)} ${kind}`);
    const head = `${team(each.teamId)} ${figure(view.prestiges[each.teamId]?.now ?? 0)}`;
    return [
      ...each.seats.map((one) => [head, ...seat(one)]),
      ...(named.length > 0 ? [[head, "names", "-", named.join(", ")]] : []),
      ...(marks.length > 0 ? [[head, "team", "-", marks.join("; ")]] : []),
    ];
  });
  const list = (label: string, drivers: readonly AvailableDriver[]) => [
    `${label} (${drivers.length}): ${
      drivers
        .slice(0, AVAILABLE_SHOWN)
        .map(
          (each) =>
            driver(each.driverId) +
            (each.racingFor === null ? "" : ` still at ${names.team(each.racingFor, year - 1)}`),
        )
        .join(", ") || "None"
    }`,
  ];
  const engines = view.teams.flatMap(({ teamId }) => {
    const engine = view.engines[teamId];
    return engine === undefined || engine.was === null || engine.was === engine.next
      ? []
      : [`${team(teamId)} ${engine.was} to ${engine.next}`];
  });
  return [
    `The ${year} grid after race ${view.racesRun}`,
    ...columns(rows),
    ...view.joining.map(
      (each) => `Said to be joining since race ${each.since}: ${team(each.teamId)}`,
    ),
    ...(view.leaving.length > 0
      ? [`Not racing: ${view.leaving.map((id) => names.team(id, year - 1) ?? id).join(", ")}`]
      : []),
    ...(engines.length > 0 ? [`New engines: ${engines.join(", ")}`] : []),
    ...list("Without a drive", view.available.raced),
    ...list("Junior series", view.available.juniors),
  ];
}

/**
 * Every signing the season's market leaned on: a team's lean toward its own
 * nationality or its engine's, the driver's toward a team of his, a junior partnership's toward or, for another top team,
 * away from a driver, and what it held against one: it let him go before, or
 * he is its second number one. In the order signed.
 */
function leansReport(entry: MarketYear, names: Names): string[] {
  const { year, turns } = entry;
  if (turns === null) {
    return [];
  }
  const next = year + 1;
  const partnerships = turns.partnerships.map(
    (p) =>
      `${names.team(p.juniorId, next) ?? p.juniorId} under ${names.team(p.seniorId, next) ?? p.seniorId} (${p.kind})`,
  );
  const rows = turns.picks
    .filter(
      (pick) =>
        pick.home !== 0 ||
        pick.homeTeam !== 0 ||
        pick.partnership !== 0 ||
        pick.memory !== 0 ||
        pick.numberOne !== 0,
    )
    .map((pick) => [
      whenInSeason(pick.afterRace),
      names.team(pick.teamId, next) ?? pick.teamId,
      names.driver(pick.driverId) ?? pick.driverId,
      pick.home === 0 ? "" : figure(pick.home, true),
      pick.homeTeam === 0 ? "" : figure(pick.homeTeam, true),
      pick.partnership === 0 ? "" : figure(pick.partnership, true),
      pick.memory === 0 ? "" : figure(-pick.memory, true),
      pick.numberOne === 0 ? "" : figure(-pick.numberOne, true),
    ]);
  return [
    `Junior teams next season (${partnerships.length})`,
    ...(partnerships.length === 0 ? ["None"] : wrapped(partnerships)),
    "",
    `Signings leaned on (${rows.length})`,
    "What a team added for a driver of its own nationality or its engine's (Home), what the driver added, in prestige points, for a team of his (His), what a junior partnership added or took off (Junior), and what it took off for having let him go before (Let go) or for a second top-5 driver at a top team (No. 1); all but His in reputation points.",
    ...(rows.length === 0
      ? ["None"]
      : columns([["When", "Team", "Signed", "Home", "His", "Junior", "Let go", "No. 1"], ...rows])),
  ];
}

/** Why a driver retired, in the report's words. */
const RETIREMENT_LABELS: Readonly<Record<RetirementReason, string>> = {
  age: "at his retirement age",
  career: "in his real final season",
  limit: "past the age limit",
  gaveUp: "gave up without a drive",
};

/** A 1-100 figure to one decimal; a nudge or bonus signed. */
function figure(value: number, signed = false): string {
  const text = value.toFixed(1);
  return signed && value >= 0 ? `+${text}` : text;
}

/**
 * The end of season: the pecking order, prestige plus its random nudge; each
 * pick of the forced fill in turn, the bonus a team gave its own driver and
 * the best-reputed one it passed over; then next season's grid, team by team
 * in pecking order.
 */
function endOfSeasonReport(
  year: number,
  entry: MarketYear,
  end: SeasonMarket,
  names: Names,
  experienced: ReadonlySet<string>,
): string[] {
  const driver = (id: string) => names.driver(id) ?? id;
  const next = year + 1;
  const racedFor = new Map(entry.seats.map((seat) => [seat.driverId, seat.teamId]));
  /** A grid driver with his age next season, and whether he is new to the team or to F1. */
  const gridDriver = (driverId: string, teamId: string) => {
    const born = names.born(driverId);
    const age = born === undefined ? "" : ` ${next - born}`;
    const mark = !experienced.has(driverId)
      ? " (ROOKIE)"
      : racedFor.get(driverId) !== teamId
        ? " (NEW)"
        : "";
    return `${driver(driverId)}${age}${mark}`;
  };
  const team = (id: string) => names.team(id, next) ?? id;
  const order = end.order.map((turn, index) => [
    String(index + 1),
    team(turn.teamId),
    figure(turn.prestige),
    figure(turn.nudge, true),
    figure(turn.prestige + turn.nudge),
  ]);
  const lastTick = end.ticks.at(-1)?.afterRace ?? 0;
  const openings = [...end.openings]
    .sort((a, b) => a.afterRace - b.afterRace)
    .map(({ teamId, afterRace }) => [
      afterRace > lastTick ? "At the season's end" : whenInSeason(afterRace),
      team(teamId),
    ]);
  const pushedFor = new Map(
    end.sackings.flatMap((sacking) =>
      sacking.pushedOutBy === null || sacking.replacement === null
        ? []
        : [[sacking.replacement, sacking.driverId] as const],
    ),
  );
  const picks = end.picks
    .filter((pick) => pick.afterRace > lastTick)
    .map((pick) => [
      team(pick.teamId),
      driver(pick.driverId),
      figure(pick.reputation),
      pick.bonus === 0 ? "" : figure(pick.bonus, true),
      pick.penalty + pick.youth === 0 ? "" : figure(-(pick.penalty + pick.youth), true),
      pick.passedOver === null ? "" : driver(pick.passedOver),
      pick.poachedFrom !== null
        ? `bought out of ${team(pick.poachedFrom)}`
        : pushedFor.has(pick.driverId)
          ? `pushed out ${driver(pushedFor.get(pick.driverId) ?? "")}`
          : "",
    ]);
  const sackings = end.sackings.map((sacking) => [
    names.team(sacking.teamId, year) ?? sacking.teamId,
    driver(sacking.driverId),
    figure(sacking.disappointment),
    sacking.replacement === null ? "nobody" : driver(sacking.replacement),
    sacking.fedUp
      ? "fed up"
      : sacking.pushedOutBy !== null
        ? `pushed out, ${figure(sacking.pushedOutBy, true)}`
        : "",
    `${Math.round(sacking.odds * 100)}%`,
  ]);
  const grid = end.order.map((turn) => [
    team(turn.teamId),
    end.market.contracts
      .filter((contract) => contract.teamId === turn.teamId && coversSeason(contract, next))
      .map((contract) => gridDriver(contract.driverId, turn.teamId))
      .join(", "),
  ]);
  return [
    `When teams start signing (${openings.length})`,
    "Until then a team only sounds drivers out. The top of the prestige order starts first, give or take.",
    ...columns(openings),
    "",
    `End of season: sacked (${sackings.length})`,
    "A driver under contract a team he badly disappointed let go, at the odds his disappointment gave. Instead: whom the team expected to sign in his place; when nobody better, only a fed-up team sacks him, at a share of the odds, and never its best-reputed driver. Pushed out: a star left without a seat took his, that many points better, which adds to the odds.",
    ...(sackings.length === 0
      ? ["None"]
      : columns([["Team", "Driver", "Disappointment", "Instead", "", "Odds"], ...sackings])),
    "",
    `End of season: pecking order (${order.length})`,
    "Prestige and reputation are 1-100; the nudge is random, and teams sign in the order it gives.",
    ...columns([["#", "Team", "Prestige", "Nudge", "Order by"], ...order]),
    "",
    `End of season: forced fill (${picks.length})`,
    "Every bar is down: the top teams first, who may buy a driver out of a smaller team, then stars pushing someone out, then each team fills all its seats left before the next signs. Bonus and penalty: what it added for its own driver, and took off for disappointing it or for a rookie young for his era.",
    ...(picks.length === 0
      ? ["None"]
      : columns([
          ["Team", "Signed", "Reputation", "Bonus", "Penalty", "Passed over", ""],
          ...picks,
        ])),
    ...(end.unfilled === 0
      ? []
      : [
          `Seats left empty: ${end.unfilled}. Nobody was free to sign, so ${next} races those cars short.`,
        ]),
    "",
    `${next} grid`,
    `Each driver's age in ${next}; NEW: not with the team in ${year}; ROOKIE: never in F1 before.`,
    ...columns(grid),
  ];
}

/**
 * Reputation so far: each driver of the grid as the season opened and at
 * each reading, best at the last first.
 */
function soFarReport(year: number, soFar: SoFar, names: Names): string[] {
  const rows = [...soFar.rows]
    .sort(
      (a, b) =>
        (b.readings.at(-1) ?? 0) - (a.readings.at(-1) ?? 0) || (a.driverId < b.driverId ? -1 : 1),
    )
    .map((row) => [
      names.driver(row.driverId) ?? row.driverId,
      names.team(row.teamId, year) ?? row.teamId,
      figure(row.opened),
      ...row.readings.map((reading) => figure(reading)),
    ]);
  return [
    `Reputation so far (${rows.length})`,
    "Reputation, 1-100, as the season builds it: early races count for little, the last few nearly in full.",
    ...columns([
      ["Driver", "Team", "Opened", ...soFar.marks.map((mark) => `After ${mark}`)],
      ...rows,
    ]),
  ];
}

/**
 * Disappointment: everyone of the grid who fell short, worst first, with its
 * two parts and the odds of a sacking it gives a driver under contract.
 */
function disappointmentReport(
  year: number,
  seats: readonly Seat[],
  disappointment: Readonly<Record<string, Disappointment>>,
  names: Names,
): string[] {
  const rows = seats
    .flatMap((seat) => {
      const found = disappointment[seat.driverId];
      return found === undefined || found.total <= 0 ? [] : [{ seat, found }];
    })
    .sort((a, b) => b.found.total - a.found.total || (a.seat.driverId < b.seat.driverId ? -1 : 1))
    .map(({ seat, found }) => {
      const odds = sackOdds(found.total);
      return [
        names.driver(seat.driverId) ?? seat.driverId,
        names.team(seat.teamId, year) ?? seat.teamId,
        figure(found.teammate, true),
        figure(found.hire, true),
        figure(found.total),
        odds > 0 ? `${Math.round(odds * 100)}%` : "",
      ];
    });
  return [
    `End of season: disappointment (${rows.length})`,
    "In reputation points: losing to the team-mate by more than their reputations said, and a season below the one he was signed at.",
    ...(rows.length === 0
      ? ["None"]
      : columns([
          ["Driver", "Team", "Team-mate", "Hire", "Total", "Sack odds if upgrading"],
          ...rows,
        ])),
  ];
}

/** Names for a year: a driver's, and a team's as it was called that year; a driver's birth year. */
export interface Names {
  readonly driver: (id: string) => string | undefined;
  readonly team: (id: string, year: number) => string | undefined;
  readonly born: (id: string) => number | undefined;
}

/** Left-aligned columns, two spaces apart, trailing space trimmed. */
function columns(rows: readonly (readonly string[])[]): string[] {
  const widths = (rows[0] ?? []).map((_, column) =>
    Math.max(...rows.map((row) => (row[column] ?? "").length)),
  );
  return rows.map((row) =>
    row
      .map((cell, column) => cell.padEnd(widths[column] ?? 0))
      .join("  ")
      .trimEnd(),
  );
}

/** Where in the season an event happened: before the first race, or after one. */
export function whenInSeason(afterRace: number): string {
  return afterRace === 0 ? "Before race 1" : `After race ${afterRace}`;
}

/** Names joined by commas, wrapped at `width`. */
function wrapped(names: readonly string[], width = 96): string[] {
  const lines: string[] = [];
  let line = "";
  for (const [index, name] of names.entries()) {
    const word = index < names.length - 1 ? `${name},` : name;
    if (line !== "" && line.length + 1 + word.length > width) {
      lines.push(line);
      line = word;
    } else {
      line = line === "" ? word : `${line} ${word}`;
    }
  }
  return line === "" ? lines : [...lines, line];
}

/**
 * One year's section: the contracts the market holds, who is without a
 * drive, and the year's events in order. A contract whose driver raced
 * elsewhere, or not at all, says so: until the market chooses the grid,
 * history does, and the two can disagree.
 */
export function marketYearReport(
  entry: MarketYear,
  names: Names,
  experienced: ReadonlySet<string> = new Set(entry.seats.map((seat) => seat.driverId)),
): string[] {
  const { year, market } = entry;
  const driver = (id: string) => names.driver(id) ?? id;
  const team = (id: string) => names.team(id, year) ?? id;
  const racedFor = new Map(entry.seats.map((seat) => [seat.driverId, seat.teamId]));

  const contracts = [...market.contracts]
    .map((contract) => {
      const raced = racedFor.get(contract.driverId);
      const note =
        contract.firstSeason > year
          ? `from ${contract.firstSeason}`
          : raced === undefined
            ? "not on the grid"
            : raced === contract.teamId
              ? ""
              : `raced for ${team(raced)}`;
      return [driver(contract.driverId), team(contract.teamId), String(contract.lastSeason), note];
    })
    .sort(
      (a, b) => (a[1] ?? "").localeCompare(b[1] ?? "") || (a[0] ?? "").localeCompare(b[0] ?? ""),
    );

  // The first year's grid, signed before race 1, is the grid already shown.
  const events = market.events
    .filter((event) => event.kind !== "signed" || event.afterRace > 0)
    .sort((a, b) => a.afterRace - b.afterRace)
    .map((event) => [
      whenInSeason(event.afterRace),
      EVENT_LABELS[event.kind],
      driver(event.driverId),
      team(event.teamId),
      event.reason === undefined ? `until ${event.lastSeason}` : RETIREMENT_LABELS[event.reason],
    ]);

  const unemployed = entry.unemployed.map(driver).sort((a, b) => a.localeCompare(b));

  return [
    `==== ${year} (seed ${entry.seed}) ====`,
    "",
    ...(entry.preseason === null ? [] : [...preseasonReport(year, entry.preseason, names), ""]),
    ...championshipReport(year, entry.championship, names),
    "",
    `Contracts (${contracts.length})`,
    ...columns([["Driver", "Team", "Until", ""], ...contracts]),
    "",
    `Without a drive (${unemployed.length})`,
    ...(unemployed.length === 0 ? ["None"] : wrapped(unemployed)),
    "",
    `Events (${events.length})`,
    ...(events.length === 0 ? ["None"] : columns(events)),
    "",
    ...(entry.turns === null
      ? []
      : [
          ...rumoursReport(entry, names),
          "",
          ...shocksReport(entry, names),
          "",
          ...leansReport(entry, names),
          "",
          ...entry.nextGrids.flatMap((view) => [...nextGridReport(view, names), ""]),
        ]),
    ...careersReport(year, entry.careers, names),
    "",
    ...soFarReport(year, entry.soFar, names),
    ...(entry.disappointment === null
      ? []
      : ["", ...disappointmentReport(year, entry.seats, entry.disappointment, names)]),
    ...(entry.turns === null
      ? []
      : ["", ...endOfSeasonReport(year, entry, entry.turns, names, experienced)]),
  ];
}

/** How many drivers the summary's most successful list shows at most. */
const SUCCESSFUL_SHOWN = 30;

/** A run of years: "1990", or "1990-1993". */
const span = (from: number, to: number) => (from === to ? String(from) : `${from}-${to}`);

/**
 * The run as a whole: each year's champions, then the most successful drivers
 * of the run, by titles, then wins, podiums and poles, with every team they
 * drove for and when.
 */
export function runSummary(years: readonly MarketYear[], names: Names): string[] {
  const driver = (id: string) => names.driver(id) ?? id;
  const sorted = [...years].sort((a, b) => a.year - b.year);
  const champions = sorted.map(({ year, championship }) => {
    const [title] = championship.drivers;
    const [constructors] = championship.teams;
    return [
      String(year),
      title === undefined ? "" : driver(title.driverId),
      title === undefined ? "" : (names.team(title.teamId, year) ?? title.teamId),
      title === undefined ? "" : formatPoints(title.points),
      title === undefined ? "" : String(title.wins),
      constructors === undefined
        ? ""
        : (names.team(constructors.teamId, year) ?? constructors.teamId),
    ];
  });

  interface Career {
    titles: number;
    wins: number;
    podiums: number;
    poles: number;
    seasons: { year: number; teamId: string }[];
  }
  const careers = new Map<string, Career>();
  for (const { year, championship } of sorted) {
    for (const [place, row] of championship.drivers.entries()) {
      const career = careers.get(row.driverId) ?? {
        titles: 0,
        wins: 0,
        podiums: 0,
        poles: 0,
        seasons: [],
      };
      career.titles += place === 0 ? 1 : 0;
      career.wins += row.wins;
      career.podiums += row.podiums;
      career.poles += row.poles;
      career.seasons.push({ year, teamId: row.teamId });
      careers.set(row.driverId, career);
    }
  }
  /** Each spell at a team, unbroken years in a row, named as the team was when it began. */
  const teamsOf = (seasons: readonly { year: number; teamId: string }[]) => {
    const spells: { teamId: string; from: number; to: number }[] = [];
    for (const { year, teamId } of seasons) {
      const last = spells.at(-1);
      if (last !== undefined && last.teamId === teamId && last.to === year - 1) {
        last.to = year;
      } else {
        spells.push({ teamId, from: year, to: year });
      }
    }
    return spells
      .map(({ teamId, from, to }) => `${names.team(teamId, from) ?? teamId} ${span(from, to)}`)
      .join(", ");
  };
  const successful = [...careers.entries()]
    .filter(([, career]) => career.wins > 0)
    .sort(
      ([a, x], [b, y]) =>
        y.titles - x.titles ||
        y.wins - x.wins ||
        y.podiums - x.podiums ||
        y.poles - x.poles ||
        driver(a).localeCompare(driver(b)),
    )
    .slice(0, SUCCESSFUL_SHOWN)
    .map(([id, career], index) => [
      String(index + 1),
      driver(id),
      String(career.titles),
      String(career.wins),
      String(career.podiums),
      String(career.poles),
      String(career.seasons.length),
      teamsOf(career.seasons),
    ]);

  const first = sorted[0]?.year;
  const last = sorted.at(-1)?.year;
  return [
    `==== The run${first === undefined || last === undefined ? "" : `, ${span(first, last)}`} ====`,
    "",
    `Champions (${champions.length})`,
    ...(champions.length === 0
      ? ["None"]
      : columns([["Year", "Driver", "Team", "Points", "Wins", "Constructors"], ...champions])),
    "",
    `Most successful drivers (${successful.length})`,
    `Every winner of the run, up to ${SUCCESSFUL_SHOWN}: by titles, then wins, podiums and poles. Seasons and teams are the run's alone.`,
    ...(successful.length === 0
      ? ["None"]
      : columns([
          ["#", "Driver", "Titles", "Wins", "Podiums", "Poles", "Seasons", "Teams"],
          ...successful,
        ])),
  ];
}

/**
 * The whole report: the opening balance and standings, each year of the run,
 * then the run's summary. `veterans` are the drivers with a real season before
 * the run: anyone else is a rookie until he first races in it.
 */
export function runReport(
  opening: readonly string[],
  years: readonly MarketYear[],
  names: Names,
  veterans: ReadonlySet<string> = new Set(),
  peaks: readonly PeakLine[] = [],
): string {
  const experienced = new Set(veterans);
  const sections = years.map((entry) => {
    for (const seat of entry.seats) experienced.add(seat.driverId);
    return marketYearReport(entry, names, new Set(experienced)).join("\n");
  });
  const summary = [
    ...runSummary(years, names),
    ...(peaks.length === 0 ? [] : ["", "", ...peaksReport(peaks, names)]),
  ].join("\n");
  return `${[...opening.map((part) => part.trimEnd()), ...sections, summary].join("\n\n\n")}\n`;
}
