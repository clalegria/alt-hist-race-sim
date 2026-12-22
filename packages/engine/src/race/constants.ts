/**
 * Every tunable number in the race model, in one place.
 *
 * These are the author's numbers. They are moved by hand and with the harnesses
 * in `tools/calibrate` — never guessed at a call site, and never adjusted as a
 * side effect of building something else. No literal magic number belongs in the
 * race logic.
 *
 * Scores are kept on the same 0-100 scale as the ratings that feed them, so a
 * constant expressed in "points" is directly comparable to a rating difference.
 */

export interface RaceConstants {
  /**
   * How much the car versus the driver decides pace. Each pair sums to 1, which
   * keeps scores on the 0-100 rating scale.
   *
   * The car is weighted heavily on purpose: a great driver in a poor car should
   * be a points-scorer, not a winner. Qualifying leans slightly further toward
   * the car than the race does, because a single flying lap gives the driver
   * less room to express racecraft or tyre management.
   */
  readonly weightCarQualifying: number;
  readonly weightDriverQualifying: number;
  readonly weightCarRacing: number;
  readonly weightDriverRacing: number;

  /**
   * How much of a car's *pace* is the chassis and how much is the engine bolted
   * into the back of it. Sums to 1, so blending the two leaves the result on
   * the same 0-100 scale as either input. Applied to `racing` and `qualifying`.
   *
   * The engine's share is the minority one. A season's authored chassis rating
   * is a judgement about the package as it raced, so part of what an engine
   * contributed is already inside it; this weight is the part that moves when a
   * team changes supplier. Keeping it under half also keeps the blend honest
   * across a grid where one engine is shared by ten teams — the 1980 Cosworth
   * DFV ran in chassis rated from 42 to 91, and an equal share would drag all
   * of them toward one number.
   *
   * Consistency is left to the chassis alone: an engine has none of its own
   * (see `EngineSpec`).
   *
   * An entrant with no engine is scored on its chassis alone, exactly as every
   * field was before engines existed — these weights are not consulted at all.
   */
  readonly weightChassisPerformance: number;
  readonly weightEnginePerformance: number;

  /**
   * The same split for `reliability`, and an even one — an engine is as likely
   * to end a car's race as the chassis around it. Blowing up, losing oil
   * pressure or dropping a valve are the engine's own failures and owe nothing
   * to the tub they are bolted to, so unlike pace, reliability is not mostly a
   * property of the car the team built.
   *
   * Sums to 1 for the same reason as the pace pair.
   */
  readonly weightChassisReliability: number;
  readonly weightEngineReliability: number;

  /**
   * Consistency is blended 50/50: a fragile chassis and an erratic driver both
   * widen the spread, and neither obviously dominates the other.
   */
  readonly weightCarConsistency: number;
  readonly weightDriverConsistency: number;

  /**
   * Standard deviation of qualifying noise, in rating points, before
   * modulation. `weekendNoiseShare` and `teamNoiseShareQualifying` cross to split it four
   * ways - team noise for the weekend, car noise for the weekend, team luck on
   * the day, car luck on the day - by weights whose squares sum to 1, so this
   * sigma remains each session's total spread however the split moves.
   *
   * This, not `weightDriverQualifying`, is the lever for how often the best
   * qualifier takes pole. Weight taken off the driver goes to the car, so a great
   * qualifier who also has the best car loses little by it. Too small a sigma and
   * one driver sweeps a season's poles against rivals in cars as good as his.
   */
  readonly qualifyingNoise: number;
  /** Standard deviation of race noise, in rating points, before modulation. */
  readonly racingNoise: number;

  /**
   * Consistency's spread lever, applied to both sessions: a combined
   * consistency of 0 multiplies the noise by `consistencyNoiseMultiplierAtZero`,
   * 100 by `consistencyNoiseMultiplierAtHundred`, interpolated linearly.
   *
   * Open (1.3 / 0.75) as of the team-noise split. It was previously pinned flat
   * at 1.0 because a gap here hands a low-consistency car a taller upper tail,
   * and a win is an upper-tail event, so nothing applied to the mean fully
   * offsets it - an erratic car wins races it has no business winning.
   *
   * That cost was accepted deliberately, because the flat setting had a worse
   * one: it made `consistency` a rating that costs pace and nothing else, so a
   * 96-consistency driver and a 60-consistency driver had *identically* shaped
   * distributions. A steady driver should have a tighter one. That is the whole
   * meaning of the word, and it is a large part of what separates a first
   * driver from a second in the same car.
   *
   * The pair is still the lever for trading dominance against streakiness:
   * widen the gap for more wildcards, close it back toward 1.0 for stricter
   * dominance by the best pairing.
   */
  readonly consistencyNoiseMultiplierAtZero: number;
  readonly consistencyNoiseMultiplierAtHundred: number;

  /**
   * Pace lost to inconsistency, in rating points, subtracted from both the
   * qualifying and the race score.
   *
   * **Two spans, one for each side of the entry**, weighted by
   * `weightCarConsistency` and `weightDriverConsistency` and added. The car's
   * consistency is interpolated from `carConsistencyPacePenaltyAtZero` down to
   * `consistencyPacePenaltyAtHundred`, the driver's from
   * `driverConsistencyPacePenaltyAtZero` down to the same shared floor - both
   * ends of the grid meet at nothing, so only the slopes differ.
   *
   * Set the two spans equal and this is *identical* to interpolating once off
   * the blended rating, which is what it did before the pair existed. Nothing
   * about the car's half changes when they are pulled apart; what moves is how
   * steeply the driver's own consistency is priced, which is the point of
   * splitting them. Driver consistency reaches a result through this penalty
   * and almost nowhere else - its other channel, the spread multiplier, scales
   * only `1 - teamNoiseShareRacing` of the variance and is nearly inert at the share
   * the model runs - so this slope is effectively the whole rating.
   *
   * This is what makes consistency a genuine handicap rather than a lottery
   * ticket. Because it moves the mean and leaves the spread alone, a less
   * consistent pairing is strictly worse off: fewer wins, fewer poles, worse
   * average finish, and no compensating upside anywhere. A uniform shift across
   * the whole field would be invisible - only the differences between cars
   * matter - so what these endpoints really set is the spread of penalties
   * across the grid.
   */
  readonly carConsistencyPacePenaltyAtZero: number;
  readonly driverConsistencyPacePenaltyAtZero: number;
  readonly consistencyPacePenaltyAtHundred: number;

  /**
   * How much of each session's noise is shared "weekend noise" rather than
   * session-specific luck, as a share of variance in [0, 1].
   *
   * A car that has found something on Saturday tends to still have it on
   * Sunday, so the two sessions should not be independent coin flips. The
   * weekend part is drawn once and reused by both sessions, weighted
   * `sqrt(share)`, with a fresh draw per session weighted `sqrt(1 - share)`.
   * That leaves each session's total sigma exactly as `qualifyingNoise` /
   * `racingNoise` specify, and makes the correlation between the two noise
   * terms equal to this value when both sessions split team from car alike, and
   * a little under it when `teamNoiseShareQualifying` and
   * `teamNoiseShareRacing` differ.
   *
   * 0 restores fully independent sessions. 1 makes the race a deterministic
   * function of qualifying - every race processional - so it is a bound to stay
   * well clear of, not a target.
   *
   * On its own it only redistributes a fixed sigma: raising it buys weekend noise by
   * taking the same amount out of session luck. To make a car's level actually
   * swing more between weekends, raise this and the two sigmas together,
   * holding `sqrt(1 - share) * sigma` roughly constant - which is how
   * 0.4/3.0/5.0 became 0.5/3.4/5.6, about a quarter more weekend noise for unchanged
   * session scatter.
   */
  readonly weekendNoiseShare: number;

  /**
   * How much of the race's noise belongs to the *team* rather than to the
   * individual car, as a share of variance in [0, 1]. Qualifying has its own,
   * `teamNoiseShareQualifying`.
   *
   * This is the second and independent axis of the same noise.
   * `weekendNoiseShare` decides how much of it carries from Saturday to Sunday;
   * this decides how much of it both cars of a garage share. Crossing the two
   * gives four draws per session - team noise for the weekend, car noise for the
   * weekend, team luck on the day, car luck on the day - weighted by the square
   * roots of the four products, which sum to 1. The session sigma is therefore
   * untouched by either share.
   *
   * It is high on purpose. Most of what swings a car's level from one
   * weekend to the next belongs to the team rather than the driver: the circuit
   * suits the aero, the tyres never switch on, the strategy call is wrong. All
   * of that moves both cars of a garage together, so it cannot decide which of
   * them finishes ahead - and before this share existed, every bit of it did,
   * because there was no team-level draw at all.
   *
   * That was why a clearly weaker teammate beat a clearly stronger one far too
   * often. The full race sigma stood between them at `sqrt(2)` times its
   * nominal size, against a driver-rating gap worth only `weightDriverRacing`
   * times itself: even the largest teammate gap on the grid was less than a
   * standard deviation. What now separates teammates is `sqrt(1 - share)` of
   * that, so this is the lever that says how much a teammate battle is a
   * lottery - and, because both team terms cancel out of the comparison, it
   * says so without touching the spread across the field, which is what the
   * constants describe.
   */
  readonly teamNoiseShareRacing: number;

  /**
   * The same share for qualifying, and lower: one flying lap is the driver's own
   * to nail or to spoil, where a race distance averages his laps out and leaves
   * the car. What is not shared is what lets a teammate take pole off a better
   * qualifier now and then; at the race's share he almost never could.
   *
   * Lowering it moves noise from the garage to its drivers without adding any,
   * so a rival in another team is about as likely to beat him as before.
   */
  readonly teamNoiseShareQualifying: number;

  /**
   * Multiplier on the two team-noise weights alone, above and beyond whatever
   * the randomness level does to the sigmas. 1 leaves the split as authored.
   *
   * This exists because scaling the sigmas uniformly does not scale *upsets*
   * uniformly. Noise is additive in rating points while the two signals it
   * competes against are not the same size - a car gap is worth
   * `weightCarRacing` times itself and a driver gap only `weightDriverRacing`
   * times itself, so the driver signal is the smaller of the two and a uniform
   * increase drowns it first. Turning the dice up therefore used to produce
   * mostly *teammate* upsets, when what "chaotic" should mean is that the
   * running order between cars stops being predictable. Boosting the team term
   * specifically buys the second without buying much of the first.
   *
   * Set per level in `randomness.ts`, and left at 1 for levels 1-3.
   */
  readonly teamNoiseBoost: number;

  /**
   * How many cars the race itself takes. Everyone entered runs qualifying; only
   * the fastest `maxStarters` take the start, and anyone slower is classified
   * DNQ and does not appear in the results.
   *
   * 26 is the 1980 limit, which is why fields were routinely over-subscribed and
   * pre-qualifying existed. A field at or under the limit is unaffected, so this
   * is inert for small or modern grids rather than something to switch off.
   */
  readonly maxStarters: number;

  /**
   * Track position, in rating points added to the race score. The advantage
   * decays exponentially down the grid: the gap from P1 to P2 is worth far more
   * than P15 to P16, especially in an era where overtaking was hard.
   */
  readonly gridAdvantagePole: number;
  /** Places over which the grid advantage decays by a factor of e. */
  readonly gridAdvantageDecayPlaces: number;

  /**
   * Home advantage, in rating points added to *both* session scores when a
   * round is held in the driver's own country and when it is held in the
   * team's. They stack: an Italian in a Ferrari at Monza collects both.
   *
   * Small on purpose. A home race is worth a tenth or two on a good day —
   * crowd, familiarity, a team that slept in its own beds — not a car upgrade,
   * and the driver's share is the larger of the two because it is the driver
   * the crowd is shouting for. Set either to 0 to switch that half off.
   *
   * Nearly a whole grid can share a country (most of the 1980 field was
   * British), and a bonus everyone gets is invisible — only differences between
   * cars move a result — so what these really price is the *visitor's*
   * disadvantage at a round where the paddock is at home.
   */
  readonly homeAdvantageDriver: number;
  readonly homeAdvantageTeam: number;
  /**
   * The engine's share of the same thing, when the round is held where the unit
   * was built. Smallest of the three, and deliberately so: a supplier is the
   * most distant of an entry's three allegiances — it brought engineers and a
   * truck, not a factory that slept in its own beds — and it is the one a crowd
   * is least likely to be shouting for.
   *
   * It stacks with the other two, so a French driver in a French car with a
   * French engine collects all three at Paul Ricard. That is the *ceiling*, and
   * it is the number to look at when weighing these: 1.75 rating points, well
   * under half the spread the consistency penalty covers.
   *
   * Worth even less in practice than it looks, for the reason the other two are:
   * a bonus most of the field shares is invisible. Ten of the fifteen 1980
   * entries ran a Cosworth, so at Brands Hatch this pays almost everyone.
   */
  readonly homeAdvantageEngine: number;

  /**
   * Mechanical failure probability, interpolated from a car's reliability
   * rating: a 0-rated car fails with probability `mechanicalDnfAtZeroReliability`,
   * a 100-rated one with `mechanicalDnfAtFullReliability`.
   *
   * **Both endpoints carry a 0.985 wet correction** — see the note on the
   * driver-error pair below, which carries the other half of it. Before that
   * factor they are 0.75 and 0.12.
   */
  readonly mechanicalDnfAtZeroReliability: number;
  readonly mechanicalDnfAtFullReliability: number;

  /**
   * How much of a car's chance of breaking is a property of the *team's* car
   * that day rather than of the individual chassis, as a latent correlation in
   * [0, 1). 0 makes two cars of the same team independent coin flips.
   *
   * Independence was wrong, and expensively so. A real mechanical failure is
   * frequently a design or a batch: the gearbox that cannot take the kerbs at
   * this circuit, an engine spec marginal in the heat, a hydraulics fault both
   * cars carry to the grid. When one car of a team goes, the other going is
   * genuinely more likely. Modelled as a shared "how fragile is this car today"
   * draw that each entry rolls partly off and partly off its own luck.
   *
   * The point of it is what it does to a championship rather than to a race.
   * Teammates run the same car, so they carry the same failure probability;
   * rolled independently, they still ended a season a couple of retirements
   * apart on pure luck, and a couple of retirements is worth more points than a
   * season's honest pace advantage. Correlating the draws makes them lose the
   * same weekends more often, which lets pace decide the order between them.
   *
   * Each car's *marginal* failure rate is untouched - this only changes which
   * failures land together - so a season's retirement factor still
   * describes the same total number of retirements.
   *
   * Driver error is left independent on purpose: it belongs to the driver, and
   * two drivers do not spin in sympathy.
   */
  readonly mechanicalDnfTeamCorrelation: number;

  /**
   * Driver-error retirement probability, interpolated from composure the same
   * way. This is what makes a fast but wild driver expensive to run.
   *
   * **Both endpoints carry a 0.90 wet correction**, and the mechanical pair
   * above a 0.985 one. Wet racing raises both risks — up to 2.6x on driver
   * error and 1.25x on mechanical failure — so with about 15% of rounds wet at
   * a mean wetness near 0.51, a season's *expected* driver-error risk rose by
   * roughly 12% and its mechanical risk by 2%. Every season's
   * `retirementFactor` answers a model with no weather in it, so left alone
   * that drift would land on all 77 of them at once — a rate a point or so high
   * everywhere, and rather more than that in the high-attrition years.
   *
   * The corrections are those two inflations, undone at the source. **Two
   * numbers rather than one, because one cannot do it**: the two rolls are
   * inflated by very different amounts, and eras differ in which of them
   * retires more cars — a single blanket scale left three times the residual at
   * the high-attrition end. Derived analytically (`1 / (1 + 0.15 · 1.6 · 0.51)`
   * and `1 / (1 + 0.15 · 0.25 · 0.51)`) and then softened a shade, because
   * reducing both risks together lowers the *rate* by slightly more than
   * proportionally where retirements overlap.
   *
   * Checked across the eras end to end, this leaves the retirement rate where it
   * sat before wet racing existed — so each year's factor still describes the
   * number of retirements it was written to produce.
   *
   * **It applies to dry races too, and that is not a mistake.** A season is
   * ~85% dry rounds, so restoring a season's total means most of the correction
   * lands on them: a dry race now retires marginally fewer cars than it did,
   * and a wet one far more. Holding both the dry race and the season total
   * fixed is not possible while wet races retire more, and the author chose the
   * season total — it is the quantity every season file answers.
   *
   * Authorised by the author (2026-09-02) as the recovery half of wet racing.
   * The alternative, cutting the wet multipliers themselves, was rejected as
   * spending the feature to protect the figure.
   */
  readonly driverErrorDnfAtZeroComposure: number;
  readonly driverErrorDnfAtFullComposure: number;

  /**
   * How steeply composure is priced *within* a real field, and the rating it
   * pivots about.
   *
   * The two endpoints above anchor a line across the whole 0-100 rating scale,
   * but no grid occupies that scale: a field's composure sits in a band roughly
   * 40 points wide, and the aged pool's mean has sat near `composureSpreadPivot`
   * in every era the seed data covers. Read straight off the endpoints, the band
   * only spans a small part of the line, so the gap between a calm driver and a
   * wild one comes out far narrower than the 10:1 the endpoints suggest — the
   * mapping spends most of its range on composure nobody is authored with.
   *
   * The gain fixes that by rotating the line about the pivot rather than
   * moving it: a driver `n` points above the pivot is priced as though they
   * were `n * gain` above it. The risk *at* the pivot is untouched by
   * construction, so a field whose mean composure sits near it keeps very close
   * to the same total number of driver errors, and each season's
   * `retirementFactor` still describes the year it was written for. What moves
   * is the spread inside the field, which is the whole point.
   *
   * **A gain of 1 is the identity**: the line is exactly the one the two
   * endpoints draw, and nothing about the model changes. That is the guarantee
   * to keep — every other value is a statement about how much of a driver's
   * retirements should be theirs rather than the dice.
   *
   * **The line extrapolates past both anchors**, and must. Rotating it while
   * clamping the *rating* into 0-100 would flatten every driver above the point
   * where the clamp bites — which is precisely the composed end this exists to
   * separate. So the rating axis is left unclamped and the resulting
   * probability is clamped into [0, 1] instead: a sufficiently composed driver
   * can be priced below `driverErrorDnfAtFullComposure`, and at a high enough
   * gain, down to never erring at all. That floor is the bound to stay clear
   * of, not a target — a driver who cannot make a mistake is not a driver.
   *
   * Raising the gain cannot make composure *legible* in a single season, and it
   * is worth being clear about why: a driver-error retirement is a handful of
   * rare independent rolls over a calendar, so the count carries a spread of
   * about its own square root whatever the rate. Steepening the line moves the
   * long-run ordering, not the year-to-year noise around it, and a composed
   * driver will still have the occasional dreadful season.
   */
  readonly composureSpreadPivot: number;
  readonly composureSpreadGain: number;

  /**
   * Seconds per rating point of qualifying deficit. Purely cosmetic: it turns
   * an abstract score gap into a readable "+0.213s" and changes nothing about
   * the order, which is already fixed by the scores themselves.
   *
   * Linear, because a real qualifying sheet is roughly linear and nobody gets
   * lapped on a flying lap. Across the 1980 grid the pole-to-last score gap
   * averages ~50 points, so this puts the back of the field ~7.5s off pole.
   */
  readonly qualifyingGapSecondsPerPoint: number;

  /**
   * Race gaps, as `raceGapSecondsAtOnePoint * deficit ** raceGapExponent`
   * seconds behind the winner. Also purely cosmetic.
   *
   * The exponent is the point of this: a single seconds-per-point factor cannot
   * be right at both ends, because the winner-to-second score gap runs ~3 points
   * while winner-to-last runs ~45. Linear either bunches the whole field within
   * a few seconds or puts the runner-up a minute back. An exponent above 1 keeps
   * the lead battle tight in seconds while the tail stretches out into whole
   * laps, which is what a race classification actually looks like. At 1.0 the
   * map is linear again.
   *
   * `raceGapSecondsAtOnePoint` is the gap at a one-point deficit, which is where
   * the curve is anchored — not a per-point rate, since the exponent means there
   * isn't one.
   */
  readonly raceGapSecondsAtOnePoint: number;
  readonly raceGapExponent: number;

  /**
   * Lap length in seconds, used only to convert a large cosmetic race gap into
   * "+1 lap", "+2 laps". One nominal value stands in for every circuit: a round
   * knows its country but has no track data, and gaps are decoration, not physics.
   */
  readonly nominalLapSeconds: number;

  /**
   * Era multiplier on mechanical failure, applied after the reliability
   * interpolation and clamped into [0, 1].
   *
   * 1.0 is 1980, when roughly half a field could fail to see the flag. Rising
   * reliability *ratings* alone do not capture the shift — a 95-rated car still
   * fails far too often under period-accurate endpoints — so the mapping itself
   * has to tighten as the sport matures.
   *
   * Left at 1 here: the per-season curve is each season's `retirementFactor`
   * (`retirement.ts`), which multiplies it, as do the weather and the
   * Mechanical failures setting (`breakdowns.ts`).
   */
  readonly mechanicalDnfEraScale: number;

  /**
   * Rating points of pace one point of a car's development trend is worth at
   * each end of the calendar.
   *
   * At 1.0 the tag reads directly: a `+6` car is 6 rating points down at the
   * opener and 6 up at the finale, rotating linearly about its authored rating
   * at mid-season. It is the whole magnitude lever for the feature, and it is 1
   * so that the authored number means what it says — the place to make
   * development matter more or less is here, not by inflating every tag.
   *
   * Not scaled by the randomness level: a car's development arc is a fact about
   * the season being run, not a share of the dice.
   */
  readonly developmentSwingPerPoint: number;
}

/**
 * The constants a race runs on.
 *
 * Race pace weighting puts the 1980 top five inside a ~3.2 point band against a
 * race noise sigma of 5.6, so they trade wins rather than one car running away
 * with every race.
 *
 * Half of that sigma's variance is weekend noise and half is session luck, which
 * puts ~4.0 points of swing on a car's level for the weekend. Measured over
 * 20,000 races the change from the earlier 0.4/3.0/5.0 costs about a point of
 * Williams win share (43.4% to 42.1%, against a 42.9% target) and gains about
 * the same for Ligier (15.1% to 16.2%, against 14.3%); poles and the 41.1%
 * retirement rate are unmoved.
 *
 * Consistency across a real grid runs nowhere near 0-100 at either end, so both
 * pace-penalty spans are extrapolation anchors rather than values anyone sits
 * on: what they set is the spread of penalties across the field, not its level,
 * since a penalty the whole grid shares is invisible. The driver's span is the
 * steeper of the two because the driver's *other* channel into a result is all
 * but closed - the spread multiplier scales only `1 - teamNoiseShareRacing` of the
 * variance - while the car keeps both.
 *
 * The same argument, one level up, is why `composureSpreadGain` exists: a
 * two-point line across 0-100 prices the band a real field occupies far more
 * narrowly than its endpoints suggest.
 */
export const RACE_CONSTANTS: RaceConstants = Object.freeze({
  weightCarQualifying: 0.64,
  weightDriverQualifying: 0.36,
  weightCarRacing: 0.62,
  weightDriverRacing: 0.38,

  weightChassisPerformance: 0.7,
  weightEnginePerformance: 0.3,

  weightChassisReliability: 0.5,
  weightEngineReliability: 0.5,

  weightCarConsistency: 0.5,
  weightDriverConsistency: 0.5,

  qualifyingNoise: 4.2,
  racingNoise: 5.6,

  consistencyNoiseMultiplierAtZero: 1.3,
  consistencyNoiseMultiplierAtHundred: 0.75,

  carConsistencyPacePenaltyAtZero: 4.0,
  driverConsistencyPacePenaltyAtZero: 5.5,
  consistencyPacePenaltyAtHundred: 0.0,

  weekendNoiseShare: 0.5,
  teamNoiseShareRacing: 0.85,
  teamNoiseShareQualifying: 0.55,
  teamNoiseBoost: 1.0,

  maxStarters: 26,

  gridAdvantagePole: 4.0,
  gridAdvantageDecayPlaces: 6.0,

  homeAdvantageDriver: 1.0,
  homeAdvantageTeam: 0.5,
  homeAdvantageEngine: 0.25,

  // 0.75 and 0.12 before the x0.985 wet correction. See the note on the type.
  mechanicalDnfAtZeroReliability: 0.739,
  mechanicalDnfAtFullReliability: 0.118,

  mechanicalDnfTeamCorrelation: 0.5,

  // 0.3 and 0.03 before the x0.9 wet correction. See the note on the type.
  driverErrorDnfAtZeroComposure: 0.27,
  driverErrorDnfAtFullComposure: 0.027,

  composureSpreadPivot: 68,
  composureSpreadGain: 1.5,

  qualifyingGapSecondsPerPoint: 0.15,

  raceGapSecondsAtOnePoint: 0.9,
  raceGapExponent: 1.5,
  nominalLapSeconds: 90,

  mechanicalDnfEraScale: 1.0,

  developmentSwingPerPoint: 1.0,
});
