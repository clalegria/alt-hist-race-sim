/**
 * @alt-hist/engine — pure simulation core.
 *
 * This package imports nothing outside itself and performs no I/O: no `fetch`,
 * no file reads, no `Date.now()`, no `Math.random()`. Inputs in, results out.
 */

export {
  type Approach,
  buyoutOdds,
  type CareerConstants,
  type Careers,
  type Contract,
  careersRng,
  challengeOdds,
  contractLength,
  contractOf,
  coversSeason,
  type Disappointment,
  disappointments,
  emptyMarket,
  type Fold,
  type FoldInputs,
  type FormerTeam,
  falseFoldRumours,
  foldRng,
  giveUps,
  type HeadToHead,
  MARKET_CONSTANTS,
  type MarketConstants,
  type MarketEvent,
  type MarketReading,
  type MarketState,
  type MarketTeam,
  type MarketTick,
  marketRng,
  NO_CAREERS,
  NO_REPUTATIONS,
  newcomer,
  onScale,
  type PeakCandidate,
  type Pick,
  pairingShare,
  patienceOf,
  premium,
  provisionalTitle,
  type Refusal,
  type ReputationSeason,
  type Reputations,
  type ReservationConstants,
  type RetirementCandidate,
  type RetirementConstants,
  type RetirementReason,
  type RolledEvents,
  type RolledPeak,
  type Rumour,
  type RumourInputs,
  type RumourOutcome,
  renewalBonus,
  reputationsBefore,
  retirementAge,
  retirementEra,
  retirementRng,
  returnReluctance,
  rollPeaks,
  rollRetirementAges,
  rollSeasonEvents,
  rookieAgeOf,
  rookiePenalty,
  rumourOutcome,
  rumourRng,
  type Sacking,
  type SeasonCandidate,
  type SeasonFigures,
  type SeasonFolds,
  type SeasonMarket,
  type SeasonMarketInputs,
  type Seat,
  type SigningConstants,
  type SkillOf,
  type Standing,
  type StandingConstants,
  type Stint,
  sackOdds,
  scaledStanding,
  seasonConfidence,
  seasonFolds,
  seasonMarket,
  seasonReadings,
  seasonReputations,
  seasonRumours,
  signGrid,
  standingOf,
  type TeammateFigures,
  type TeamTurn,
  type TickLog,
  teamConfidence,
  unsigned,
} from "./market/index.js";
export type { CarSpec, ChassisSpec, DriverRatings, EngineSpec } from "./model/index.js";
export {
  type AbilityAnchor,
  AGEING_CONSTANTS,
  type AgeingConstants,
  type AttributeSensitivity,
  CANONICAL_ABILITY,
  type CanonicalAges,
  canonicalAbility,
  canonicalAge,
  type DriverCareer,
  type OffSeason,
  type PeakWindow,
  peakWindow,
  ratingsForSeason,
  type StepDown,
  seasonDeficits,
} from "./progression/index.js";
export {
  BREAKDOWNS,
  type Breakdowns,
  breakdownScale,
  parseBreakdowns,
  withBreakdowns,
} from "./race/breakdowns.js";
export { driverErrorRisk } from "./race/composure.js";
export { RACE_CONSTANTS, type RaceConstants } from "./race/constants.js";
export {
  DEVELOPMENT_TREND_LIMIT,
  developedCar,
  developmentSwing,
  MID_SEASON_PROGRESS,
  seasonProgress,
} from "./race/development.js";
export { qualifyingGapSeconds, raceGap } from "./race/gaps.js";
export {
  AWAY,
  type HomeAllegiances,
  homeAdvantage,
  homeAllegiances,
  isAtHome,
} from "./race/home.js";
export { powertrain } from "./race/powertrain.js";
export {
  DEFAULT_RANDOMNESS_LEVEL,
  parseRandomnessLevel,
  RANDOMNESS_LEVELS,
  type RandomnessLevel,
  randomnessNoiseScale,
  randomnessTeamNoiseBoost,
  UNSCALED_RANDOMNESS_LEVEL,
  withRandomness,
} from "./race/randomness.js";
export {
  DEFAULT_RETIREMENT_FACTOR,
  parseRetirementFactor,
  RETIREMENT_FACTORS,
  type RetirementFactor,
  retirementScale,
  withRetirementFactor,
} from "./race/retirement.js";
export { scoreAndSortRaceModel, simulateRace } from "./race/simulateRace.js";
export type {
  DnfCause,
  RaceEntrant,
  RaceEntryResult,
  RaceGap,
  RaceModel,
  RaceResult,
  RoundContext,
} from "./race/types.js";
export { createRng, createRngFromSource, createRngFromState, deriveSeed } from "./rng/index.js";
export type { Rng, RngSource, RngState } from "./rng/types.js";
export { simulateSeason } from "./season/simulateSeason.js";
export {
  championshipStandings,
  constructorStandings,
  pointsForPosition,
} from "./season/standings.js";
export {
  bestPossibleRound,
  constructorsTitleClinchedBy,
  driversTitleClinchedBy,
  titleClinchedBy,
} from "./season/titles.js";
export type {
  ConstructorStanding,
  DriverStanding,
  PointsScale,
  SeasonResult,
} from "./season/types.js";
export {
  DRY,
  type RaceWeather,
  rollWeather,
  WEATHER_CONSTANTS,
  type WeatherConstants,
  wetConstants,
  wetDriver,
} from "./weather/index.js";
