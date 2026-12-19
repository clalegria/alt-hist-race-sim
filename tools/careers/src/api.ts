/**
 * The Jolpica (Ergast-compatible) API, for what the free dump lacks: a
 * season's last rounds and final standings while the dump trails the real
 * calendar by up to two weeks.
 *
 * Every response is cached on disk, so a rerun makes no requests, and requests
 * are spaced to stay inside the API's limits (4 a second, 500 an hour).
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { tookStart } from "./dump.js";
import type { RaceRow } from "./model.js";

const BASE = "https://api.jolpi.ca/ergast/f1";
const PAGE = 100;
const SPACING_MS = 400;
/** Generic, as the API asks clients to name themselves. */
const USER_AGENT = "careers-generator/1.0";

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

interface ApiDriver {
  driverId: string;
}
interface ApiConstructor {
  constructorId: string;
}
interface ApiResult {
  number: string;
  position: string;
  positionText: string;
  points: string;
  grid: string;
  laps: string;
  status: string;
  Driver: ApiDriver;
  Constructor: ApiConstructor;
}
interface ApiRace {
  season: string;
  round: string;
  raceName: string;
  Results?: ApiResult[];
  SprintResults?: ApiResult[];
}
interface ApiStandings {
  DriverStandings?: { position?: string; points: string; Driver: ApiDriver }[];
  ConstructorStandings?: { position?: string; Constructor: ApiConstructor }[];
}
interface ApiPage {
  MRData: {
    total: string;
    RaceTable?: { Races: ApiRace[] };
    StandingsTable?: { StandingsLists: ApiStandings[] };
  };
}

export class Api {
  private last = 0;
  requests = 0;

  constructor(private readonly cacheDir: string) {
    mkdirSync(cacheDir, { recursive: true });
  }

  private async get(path: string): Promise<ApiPage> {
    const file = join(this.cacheDir, `${path.replace(/[^a-z0-9]+/gi, "_")}.json`);
    if (existsSync(file)) {
      return JSON.parse(readFileSync(file, "utf8")) as ApiPage;
    }
    for (let attempt = 0; attempt < 5; attempt++) {
      const wait = this.last + SPACING_MS - Date.now();
      if (wait > 0) {
        await sleep(wait);
      }
      this.last = Date.now();
      this.requests++;
      const response = await fetch(`${BASE}/${path}`, { headers: { "User-Agent": USER_AGENT } });
      if (response.status === 429) {
        const retry = Number(response.headers.get("Retry-After") ?? "60");
        process.stderr.write(`  rate limited; waiting ${retry}s\n`);
        await sleep(retry * 1000);
        continue;
      }
      if (!response.ok) {
        throw new Error(`${path}: HTTP ${response.status}`);
      }
      const text = await response.text();
      const page = JSON.parse(text) as ApiPage;
      writeFileSync(file, text);
      return page;
    }
    throw new Error(`${path}: still rate limited after five tries`);
  }

  /** Every race of every page of a season-wide listing, pages merged by round. */
  private async races(path: string): Promise<ApiRace[]> {
    const byRound = new Map<string, ApiRace>();
    for (let offset = 0; ; offset += PAGE) {
      const page = await this.get(`${path}?limit=${PAGE}&offset=${offset}`);
      for (const race of page.MRData.RaceTable?.Races ?? []) {
        const held = byRound.get(race.round);
        if (held === undefined) {
          byRound.set(race.round, race);
        } else {
          held.Results = [...(held.Results ?? []), ...(race.Results ?? [])];
          held.SprintResults = [...(held.SprintResults ?? []), ...(race.SprintResults ?? [])];
        }
      }
      if (offset + PAGE >= Number(page.MRData.total)) {
        return [...byRound.values()];
      }
    }
  }

  /** One round's race and sprint rows. */
  async round(year: number, round: number) {
    const race = (await this.races(`${year}/${round}/results/`))[0];
    const sprint = (await this.races(`${year}/${round}/sprint/`))[0];
    return {
      name: race?.raceName ?? "",
      rows: (race?.Results ?? []).map(toRow),
      sprint: (sprint?.SprintResults ?? []).map(toRow),
    };
  }

  /** The final standings: drivers' points and both champions. */
  async standings(year: number) {
    const drivers = (await this.get(`${year}/driverStandings/`)).MRData.StandingsTable
      ?.StandingsLists[0]?.DriverStandings;
    const teams = (await this.get(`${year}/constructorStandings/`)).MRData.StandingsTable
      ?.StandingsLists[0]?.ConstructorStandings;
    return {
      standingsPoints: new Map(
        (drivers ?? []).map((row) => [row.Driver.driverId, Number(row.points)]),
      ),
      driverChampion: drivers?.find((row) => row.position === "1")?.Driver.driverId ?? "",
      constructorChampion:
        teams?.find((row) => row.position === "1")?.Constructor.constructorId ?? null,
    };
  }
}

/** The API's statuses for a car withdrawn, which `tookStart` reads as the dump's. */
const WITHDRAWN = ["Withdrew", "Did not qualify", "Did not prequalify"];

function toRow(result: ApiResult): RaceRow {
  const grid = Number(result.grid);
  const status = WITHDRAWN.includes(result.status) ? "30" : "";
  return {
    driver: result.Driver.driverId,
    constructor: result.Constructor.constructorId,
    car: result.number,
    position: Number(result.position),
    classified: /^\d+$/.test(result.positionText),
    grid: Number.isFinite(grid) ? grid : null,
    points: Number(result.points),
    started: tookStart(
      Number(result.laps) || 0,
      status,
      Number.isFinite(grid) ? grid : null,
      result.status,
    ),
  };
}
