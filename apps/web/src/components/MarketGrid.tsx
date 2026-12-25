/**
 * The two grids of the news page: next season's as it stands, every seat with
 * its state, and this season's with where each driver is going. Drawn as
 * `docs/style/news-and-rumours.md` has them: a row per team, nothing to open.
 */

import type { DriverTalk, NextSeat, NextTeam, SeatName } from "@alt-hist/engine";
import type { NextGridView, StandingSince } from "../lib/market.js";
import { driverBirthYear, driverName, engineName } from "../lib/names.js";
import { type NextMove, nextMove, seatTally } from "../lib/next-season.js";
import type { RaceNews, RevealedWorld } from "../lib/reveal.js";
import { cn, MONO_LABEL, TIMING_NAME } from "../lib/utils.js";
import { TEAM_LINE } from "./DriverName.js";
import { useTeamNameIn } from "./EntryNames.js";
import { Liveries } from "./Liveries.js";
import { MarketDriver, MarketIcon, Reputation, Tag, useIsRookie } from "./MarketMarks.js";
import { TeamBadge } from "./TeamBadge.js";

const NOTE = "text-muted-foreground text-xs";

/** A figure for somebody the grid does not know, which it always should. */
const UNKNOWN: StandingSince = { opened: 0, now: 0 };

/** A driver's age in a season, as the start of a note: "34, ". */
function agePrefix(driverId: string, year: number): string {
  const born = driverBirthYear(driverId);
  return born === undefined ? "" : `${year - born}, `;
}

/** One team across the panel: who it is on the left, the rest beside it. */
function TeamRow({
  teamId,
  year,
  engine,
  prestige,
  isNew = false,
  tags,
  children,
}: {
  teamId: string;
  /** The season its name and colours are read at. */
  year: number;
  engine?: { readonly next: string; readonly was: string | null } | undefined;
  prestige?: StandingSince | undefined;
  isNew?: boolean;
  tags?: React.ReactNode;
  children: React.ReactNode;
}) {
  const teamIn = useTeamNameIn();
  return (
    <li className="border-background grid border-t-8 first:border-t-0 sm:grid-cols-[9rem_minmax(0,1fr)] sm:border-t-[3px] xl:grid-cols-[10rem_minmax(0,1fr)]">
      <div className="border-border max-sm:bg-card-header sm:bg-row-alt flex flex-wrap items-center gap-x-3 gap-y-1 border-b px-3 py-2 sm:flex-col sm:items-start sm:border-r sm:border-b-0 sm:py-2.5">
        <span className="flex items-center gap-2 max-sm:mr-auto">
          <Liveries year={year}>
            <TeamBadge teamId={teamId} />
          </Liveries>
          <span className={cn(TIMING_NAME, "min-w-0 leading-tight")}>{teamIn(teamId, year)}</span>
        </span>
        {engine === undefined ? null : (
          <span className={NOTE}>
            {engineName(engine.next)} engine
            {engine.was === null ? null : (
              <span className="text-subtle">, was {engineName(engine.was)}</span>
            )}
          </span>
        )}
        {prestige === undefined ? null : <Reputation standing={prestige} change={!isNew} />}
        {tags}
      </div>
      {children}
    </li>
  );
}

/** A team's seats, two to a line; one alone says so beside it. */
function Seats({ cars, children }: { cars: number; children: React.ReactNode }) {
  return (
    <div className="grid grow grid-cols-2">
      {children}
      {cars === 1 ? (
        <p className={cn(NOTE, "border-border flex items-center border-l px-3 py-2")}>One car</p>
      ) : null}
    </div>
  );
}

/** A seat's looks. Each state is a colour, an icon and a word, never a colour alone. */
const SEATS = {
  joins: {
    word: "New to the team",
    icon: "joins",
    box: "border-l-signed bg-signed/15",
    mark: "bg-signed text-signed-foreground px-1.5 py-0.5",
  },
  renewed: {
    word: "Renewed",
    icon: "stays",
    box: "border-l-signed bg-signed/8 ring-signed ring-1 ring-inset",
    mark: "border-signed text-signed border px-1.5 py-px",
  },
  contract: {
    word: "Under contract",
    icon: "holds",
    box: "border-l-signed/55",
    mark: "text-muted-foreground [&>svg]:text-signed",
  },
  undecided: {
    word: "Undecided",
    icon: "asks",
    box: "border-l-undecided bg-undecided/10",
    mark: "text-undecided",
  },
  open: {
    word: "Open",
    icon: "open",
    box: "border-l-subtle bg-muted",
    mark: "text-muted-foreground",
  },
} as const;

/** Next season's grid as it stands, the teams that may join or will not race last. */
export function NextSeasonGrid({ news }: { news: RaceNews }) {
  const { nextGrid: grid, changed } = news;
  const tally = seatTally(grid.teams);
  return (
    <>
      <p
        className={cn(
          MONO_LABEL,
          "border-border bg-row-alt flex flex-wrap gap-x-4 gap-y-0.5 border-b px-3 py-2",
        )}
      >
        <span>
          <b className="text-signed">{tally.signed}</b> signed
        </span>
        <span>
          <b className="text-undecided">{tally.undecided}</b> undecided
        </span>
        <span>
          <b className="text-foreground">{tally.open}</b> open
        </span>
        <BarsHint />
      </p>
      <ul>
        {grid.teams.map((team) => (
          <TeamRow
            key={team.teamId}
            teamId={team.teamId}
            year={grid.year}
            engine={grid.engines[team.teamId]}
            prestige={grid.prestiges[team.teamId]}
            isNew={team.isNew}
            tags={<TeamTags team={team} />}
          >
            <div className="flex flex-col">
              <Seats cars={team.seats.length}>
                {team.seats.map((seat, index) => (
                  <Seat
                    // biome-ignore lint/suspicious/noArrayIndexKey: a seat is its position.
                    key={index}
                    seat={seat}
                    teamId={team.teamId}
                    grid={grid}
                    isNew={changed[team.teamId]?.[index] ?? false}
                  />
                ))}
              </Seats>
              <InTheRunning names={team.names} news={news} />
            </div>
          </TeamRow>
        ))}
        {grid.joining.map(({ teamId, since }) => (
          <TeamRow
            key={teamId}
            teamId={teamId}
            year={grid.year}
            engine={grid.engines[teamId]}
            prestige={grid.prestiges[teamId]}
            isNew
          >
            <Saying icon="asks">
              Said to be joining in {grid.year}, since round {since}
            </Saying>
          </TeamRow>
        ))}
        {grid.leaving.map((teamId) => (
          <TeamRow key={teamId} teamId={teamId} year={grid.year - 1}>
            <Saying icon="leaves">Will not race in {grid.year}</Saying>
          </TeamRow>
        ))}
      </ul>
    </>
  );
}

/** What a team without seats to show has instead. */
function Saying({
  icon,
  children,
}: {
  icon: Parameters<typeof MarketIcon>[0]["icon"];
  children: React.ReactNode;
}) {
  return (
    <p className="text-muted-foreground flex items-center gap-2 px-3 py-2.5 text-sm">
      <MarketIcon icon={icon} />
      <span>{children}</span>
    </p>
  );
}

function BarsHint() {
  return (
    <span className="tracking-normal normal-case sm:ml-auto">
      Bars show reputation and its change this season
    </span>
  );
}

function TeamTags({ team }: { team: NextTeam }) {
  const tags = [
    team.isNew ? <Tag key="new">new team</Tag> : null,
    team.carCut ? <Tag key="cut">cutting a car</Tag> : null,
    team.extraCar ? <Tag key="extra">adding a car</Tag> : null,
    team.trouble ? (
      <Tag key="trouble" kind="loss" className="whitespace-normal">
        said to be in trouble
      </Tag>
    ) : null,
    team.carCutTalk ? (
      <Tag key="cutTalk" kind="loss" className="whitespace-normal">
        said to be cutting a car
      </Tag>
    ) : null,
    team.extraCarTalk ? (
      <Tag key="extraTalk" kind="undecided" className="whitespace-normal">
        said to be adding a car
      </Tag>
    ) : null,
  ].filter((tag) => tag !== null);
  return tags.length === 0 ? null : <span className="flex flex-wrap gap-1">{tags}</span>;
}

function Seat({
  seat,
  teamId,
  grid,
  isNew,
}: {
  seat: NextSeat;
  teamId: string;
  grid: NextGridView;
  /** Whether it changed with this race's news. */
  isNew: boolean;
}) {
  const { word, icon, box, mark } = SEATS[seat.state === "signed" ? seat.how : seat.state];
  return (
    <div className={cn("flex min-w-0 flex-col gap-1 border-l-[5px] px-2 py-2 sm:px-2.5", box)}>
      <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
        <span className="flex flex-wrap items-center gap-1">
          <span
            className={cn(
              "text-2xs inline-flex items-center gap-1 font-mono leading-tight font-semibold whitespace-nowrap uppercase",
              mark,
            )}
          >
            <MarketIcon icon={icon} className="size-3" />
            {word}
          </span>
          {isNew ? <Tag kind="solid">new</Tag> : null}
        </span>
        {seat.state === "open" ? null : (
          <Reputation standing={grid.reputations[seat.driverId] ?? UNKNOWN} change />
        )}
      </div>
      {seat.state === "open" ? (
        <span className={cn(TIMING_NAME, "text-muted-foreground leading-tight")}>Open seat</span>
      ) : (
        <MarketDriver driverId={seat.driverId} />
      )}
      <p className={NOTE}>
        <SeatNote seat={seat} teamId={teamId} grid={grid} />
      </p>
      {seat.state === "open" ? null : <Talk talk={seat.talk} year={grid.year} />}
    </div>
  );
}

/** Where a seat's driver comes from and until when he stays, or why it is open. */
function SeatNote({ seat, teamId, grid }: { seat: NextSeat; teamId: string; grid: NextGridView }) {
  const teamIn = useTeamNameIn();
  const isRookie = useIsRookie();
  const now = grid.year - 1;
  switch (seat.state) {
    case "signed": {
      const age = agePrefix(seat.driverId, now);
      if (seat.how !== "joins" || seat.from === teamId) {
        return `${age}until ${seat.until}`;
      }
      if (seat.from === null) {
        const before = isRookie(seat.driverId) ? "from the junior series" : "was without a drive";
        return `${age}${before}, until ${seat.until}`;
      }
      return (
        <>
          {age}from{" "}
          <Liveries year={now}>
            <TeamBadge teamId={seat.from} className="inline-block size-3.5 align-[-0.15em]" />
          </Liveries>{" "}
          {teamIn(seat.from, now)}, until {seat.until}
        </>
      );
    }
    case "undecided":
      return `${agePrefix(seat.driverId, now)}contract ends this year${
        seat.talk.staying ? ", in talks to stay" : ""
      }${seat.favourite ? ", favourite to stay" : ""}`;
    case "open": {
      if (seat.was === null) {
        return "No driver yet";
      }
      const name = driverName(seat.was.driverId);
      switch (seat.was.why) {
        case "retired":
          return `${name} is retiring`;
        case "letGo":
          return `${name} is leaving`;
        case "signed":
          return seat.was.teamId === null
            ? `${name} is leaving`
            : `${name} is going to ${teamIn(seat.was.teamId, grid.year)}`;
      }
    }
  }
}

/** What is said of a seat's driver, while nobody knows if it is true. */
function Talk({ talk, year }: { talk: DriverTalk; year: number }) {
  const teamIn = useTeamNameIn();
  return (
    <>
      {talk.losing ? <Said warning>Said to be losing the seat</Said> : null}
      {talk.retiring ? <Said>Said to be retiring</Said> : null}
      {talk.linked.length === 0 ? null : (
        <Said>Linked with {talk.linked.map((teamId) => teamIn(teamId, year)).join(", ")}</Said>
      )}
    </>
  );
}

function Said({ warning = false, children }: { warning?: boolean; children: React.ReactNode }) {
  return (
    <p className={cn("flex gap-1 text-xs", warning ? "text-loss font-medium" : "text-undecided")}>
      <MarketIcon icon={warning ? "warns" : "asks"} className="mt-0.5 size-3" />
      <span>{children}</span>
    </p>
  );
}

const NAME_TAGS = {
  own: { kind: "plain", word: "current" },
  rumour: { kind: "undecided", word: "rumoured" },
  favourite: { kind: "plain", word: "favourite" },
} as const satisfies Record<SeatName["kind"], unknown>;

/** Everyone in the running for a team's unsettled seats, one list for all of them. */
function InTheRunning({ names, news }: { names: readonly SeatName[]; news: RaceNews }) {
  const teamIn = useTeamNameIn();
  const isRookie = useIsRookie();
  const { nextGrid: grid, racingFor } = news;
  if (names.length === 0) {
    return null;
  }
  const from = (driverId: string) => {
    const teamId = racingFor[driverId];
    return teamId !== undefined
      ? teamIn(teamId, grid.year - 1)
      : isRookie(driverId)
        ? "Junior series"
        : "Without a drive";
  };
  return (
    <div className="border-border flex flex-col gap-1 border-t px-3 py-2">
      <p className={MONO_LABEL}>In the running</p>
      <ul className="flex flex-col gap-1.5 text-sm">
        {names.map(({ driverId, kind }) => (
          <li key={driverId} className="flex items-center gap-2">
            <span className="grid min-w-0 flex-1 items-center gap-x-2 sm:max-lg:grid-cols-[minmax(0,1fr)_7rem]">
              <MarketDriver driverId={driverId} />
              {/* Under the name, past its flag; beside it only where the panel has the page's width. */}
              <span className={cn(NOTE, TEAM_LINE, "sm:max-lg:pl-0")}>{from(driverId)}</span>
            </span>
            <Reputation standing={grid.reputations[driverId] ?? UNKNOWN} />
            <span className="w-20 shrink-0 text-right">
              <Tag kind={NAME_TAGS[kind].kind}>{NAME_TAGS[kind].word}</Tag>
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** This season's grid, best reputed team first: each driver's contract, and what he does next. */
export function ThisSeasonGrid({ world, news }: { world: RevealedWorld; news: RaceNews }) {
  const { nextGrid, reputations, market } = news;
  const teams = new Map<string, { engineId: string | undefined; driverIds: string[] }>();
  for (const { teamId, engineId, driverId } of world.field) {
    const team = teams.get(teamId) ?? { engineId, driverIds: [] };
    team.driverIds.push(driverId);
    teams.set(teamId, team);
  }
  const standing = (teamId: string) => reputations.teams[teamId]?.now ?? 0;
  const ordered = [...teams].sort(([a], [b]) => standing(b) - standing(a) || (a < b ? -1 : 1));
  return (
    <>
      <p className={cn(MONO_LABEL, "border-border bg-row-alt flex border-b px-3 py-2")}>
        <BarsHint />
      </p>
      <ul>
        {ordered.map(([teamId, { engineId, driverIds }]) => (
          <TeamRow
            key={teamId}
            teamId={teamId}
            year={world.year}
            engine={engineId === undefined ? undefined : { next: engineId, was: null }}
            prestige={reputations.teams[teamId]}
            tags={
              nextGrid.leaving.includes(teamId) ? (
                <Tag kind="loss">not racing in {nextGrid.year}</Tag>
              ) : null
            }
          >
            <Seats cars={driverIds.length}>
              {driverIds.map((driverId) => (
                <div
                  key={driverId}
                  className="border-border flex min-w-0 flex-col gap-1 px-3 py-2 even:border-l"
                >
                  <MarketDriver driverId={driverId} />
                  <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
                    <p className={NOTE}>
                      {agePrefix(driverId, world.year)}
                      <ContractNote year={world.year} until={nextGrid.contractEnds[driverId]} />
                    </p>
                    <Reputation standing={reputations.drivers[driverId] ?? UNKNOWN} change />
                  </div>
                  <Move move={nextMove(driverId, teamId, nextGrid, market)} year={nextGrid.year} />
                </div>
              ))}
            </Seats>
          </TeamRow>
        ))}
      </ul>
    </>
  );
}

function ContractNote({ year, until }: { year: number; until: number | undefined }) {
  return until === undefined || until <= year
    ? "contract ends this year"
    : `contract until ${until}`;
}

/** Where he will be next season, once that is known. */
function Move({ move, year }: { move: NextMove | null; year: number }) {
  const teamIn = useTeamNameIn();
  switch (move?.kind) {
    case undefined:
      return null;
    case "stays":
      return <MoveLine icon="stays" tone="text-signed" words={`Staying in ${year}`} />;
    case "joins":
      return (
        <MoveLine icon="joins" tone="text-signed" words={`Going to ${teamIn(move.teamId, year)}`} />
      );
    case "retires":
      return (
        <MoveLine
          icon="leaves"
          tone="text-muted-foreground"
          words="Retiring at the end of the year"
        />
      );
    case "leaves":
      return <MoveLine icon="leaves" tone="text-loss" words="Leaving at the end of the year" />;
  }
}

function MoveLine({
  icon,
  tone,
  words,
}: {
  icon: Parameters<typeof MarketIcon>[0]["icon"];
  tone: string;
  words: string;
}) {
  return (
    <p className={cn("flex gap-1 text-xs", tone)}>
      <MarketIcon icon={icon} className="mt-0.5 size-3" />
      <span>{words}</span>
    </p>
  );
}
