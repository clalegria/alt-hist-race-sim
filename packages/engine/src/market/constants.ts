/**
 * Every tunable number in the driver market, in one place. The author's
 * (`CLAUDE.md`): never change one unasked.
 */

/**
 * How a standing's raw total reads on the 1-100 scale the market and the
 * report show (`scaledStanding`): straight between the knees, then bending,
 * so each raw point above `topKnee` is worth less than the last and the
 * scale never reaches 100, and likewise towards 1 below `bottomKnee`.
 */
export interface ScaleConstants {
  /** Where a raw total of 0 lands, before the bends. */
  readonly offset: number;
  /** Scale points per raw point, before the bends. */
  readonly slope: number;
  /** Where the scale starts bending towards 100, 1-100. */
  readonly topKnee: number;
  /** Where the scale starts bending towards 1, 1-100, below `topKnee`. */
  readonly bottomKnee: number;
}

/**
 * How a reputation (a driver's) or a prestige (a team's) is built, one season at
 * a time (`reputation.ts`). Every value is a starting point the author sets
 * by watching the market; none is fitted.
 */
export interface StandingConstants {
  /** Where a newcomer of `skillMidpoint` starts, and what "unknown" means. */
  readonly unknown: number;
  /** The skill (an overall, 1-100) that starts exactly at `unknown`. */
  readonly skillMidpoint: number;
  /** Reputation per skill point above or below the midpoint, at the start. */
  readonly skillWeight: number;
  /** What a full season with no result is worth. */
  readonly seasonFloor: number;
  /** Added for winning every race of a season: a rate, so half the races is half. */
  readonly winWeight: number;
  /** Added for every pole of a season, as a rate like the wins. */
  readonly poleWeight: number;
  /** Added for taking every point handed out that season: a share, so a fifth is a fifth. */
  readonly pointsWeight: number;
  /**
   * Where a season's wins, poles and points start to count for less: what
   * they add above the floor is softening × ln(1 + added / softening), so a
   * season that earned 2× another is worth less than 2× above the floor. 0
   * counts them in full.
   */
  readonly resultsSoftening: number;
  /**
   * How far one full season moves the results part towards what that season
   * was worth, 0-1. A part-season moves it by its share of the races, so a
   * few starts leave a reputation near where it was.
   */
  readonly resultsPull: number;
  /** Added for the first title. */
  readonly titleWeight: number;
  /**
   * What each later title adds, as a share of the one before, 0-1: with 0.5
   * the second adds half the first, the third half of that. Counted over the
   * whole career, so a title won after a long gap is still a second title.
   */
  readonly titleStep: number;
  /** The share of the titles part kept from one year to the next, 0-1: titles fade slowly. */
  readonly titleKeep: number;
  /** How the raw total reads on 1-100. */
  readonly scale: ScaleConstants;
}

/**
 * Team-mates: a chained comparison, drivers only. A driver's team-mate part
 * says how they compare with their team-mates, and through them with
 * everyone those team-mates raced alongside.
 */
export interface DuelConstants {
  /**
   * What a whitewash says about two team-mates: the gap between their
   * team-mate parts that beating a team-mate on every point means. A margin
   * (points gap over the points the two took between them) of a third means
   * a third of it; a dead heat means they are level.
   */
  readonly spread: number;
  /**
   * How much less a lopsided margin counts, 0-0.5: a margin m counts as
   * m × (1 - marginSoftening × |m|), so a whitewash loses this share of
   * itself and a close duel almost none. It also sets the tier bonus for
   * beating a team-mate. 0 counts every margin as it is.
   */
  readonly marginSoftening: number;
  /**
   * How far one full season together moves each of the two towards what it
   * says, 0-1: a single season is one piece of evidence among several.
   */
  readonly pull: number;
  /**
   * How much of the gap between their standings a loser is excused, 0-1, the
   * season's results and titles counted: at 1 losing to a team-mate costs
   * only what goes beyond how much better the winner is anyway. It
   * never turns a loss into a gain, and the winner's gain is untouched.
   */
  readonly excuse: number;
  /**
   * The share of the season's points two team-mates must take between them
   * for their duel to count in full, 0-1. Less counts for less in proportion,
   * so 1-0 at the back says almost nothing.
   */
  readonly fullStake: number;
  /**
   * Added for matching a team-mate who started the season top of the order
   * of reputations, over a full season at full stake. Beating them adds more.
   */
  readonly tierBonus: number;
  /** What each place further down the order is worth, as a share of the one above, 0-1. */
  readonly tierDecay: number;
  /**
   * The share of the pair's points at or below which a driver earns no tier
   * bonus, 0-0.5: losing heavily to a top driver is no news.
   */
  readonly tierFloorShare: number;
  /**
   * How steeply the tier bonus falls away below matching the team-mate, 1 or
   * more: the share of it earned is (how far from the floor to matching)
   * raised to this, so 1 is a straight line and more pays a near-match
   * nearly in full but a clear defeat little. Beating them stays a straight line.
   */
  readonly tierSteepness: number;
  /** The share of the team-mate part kept from one year to the next, 0-1. */
  readonly keep: number;
}

/**
 * Rookies: a driver in their first or second season who holds their own
 * against their team-mate earns more for a season that went well and loses
 * less for one that went badly. Scales the season's movement in the results
 * and team-mate parts, never the titles.
 */
export interface RookieConstants {
  /**
   * How much a full-credit rookie's gain grows, as a share of it: with 0.5 a
   * season that would have added 10 adds 15.
   */
  readonly boost: number;
  /**
   * How much a full-credit rookie's loss shrinks, as a share of it, 0-1: with
   * 0.5 a season that would have cost 10 costs 5.
   */
  readonly cushion: number;
  /**
   * The share of the points a rookie and their team-mates took between them
   * at or below which they earn none of it, 0-0.5. Matching the team-mate
   * earns all of it; beating them earns no more.
   */
  readonly floorShare: number;
  /** How much of it a second season earns, as a share of the first's, 0-1. */
  readonly secondSeason: number;
}

/**
 * The end-of-season market (`endOfSeason.ts`): the order teams sign in, and
 * how much a team favours its own driver. In 1-100 points, the scale the
 * report shows reputation and prestige on. Starting values for the author to
 * judge by watching the market; none is fitted.
 */
export interface SigningConstants {
  /**
   * How far each team's prestige is nudged at random, either way, before
   * teams take their turns: with 5, a team 3 points behind the one above
   * often goes first, one 15 behind never does.
   */
  readonly orderNoise: number;
  /** The most a team adds to its own expiring driver's reputation when it ranks who to sign. */
  readonly renewalBonus: number;
  /**
   * How a team's season leans its renewal bonus: the bonus is
   * `renewalBonus × u^k` for a uniform draw u, so at k = 1 every bonus up to
   * the most is as likely. Each place the team finished the Constructors'
   * Championship below its place in the prestige order raises k by this, so
   * small bonuses grow likelier; each place above lowers it.
   */
  readonly renewalLeanPerPlace: number;
  /** The lowest k goes, however far a team beat its prestige: above 0, below 1. */
  readonly renewalMinLean: number;
}

/**
 * How a run's team-mates are compared (`pairingShare`): who finished ahead,
 * who qualified ahead, and the points. Relative weights, not percentages.
 * The real seasons carry only points, so theirs is the points share alone.
 */
export interface HeadToHeadConstants {
  /** Finishing ahead, against `qualifying`: together they make the head-to-head. */
  readonly race: number;
  readonly qualifying: number;
  /** The points share's weight against the head-to-head's: 0.25 is a quarter of the blend. */
  readonly points: number;
}

/**
 * Reputation so far (`seasonConfidence`): how much of a season's change
 * counts once part of it has run.
 */
export interface InSeasonConstants {
  /**
   * How S-shaped the confidence is, over the share p of the season run:
   * p^k / (p^k + (1 - p)^k), so 1 is a straight line and more holds it low
   * early and nearly full late. 0 and 1 stay 0 and 1.
   */
  readonly steepness: number;
  /**
   * The share of a title's worth that lands only when the title is sealed,
   * 0-1; the leader carries the rest by the confidence.
   */
  readonly sealedTitleShare: number;
  /**
   * How much faster a team's season clock runs than a driver's, 1 or more:
   * its prestige so far reads the confidence as if this many times the races
   * had run, capped at the whole season, so a team's current car shows in its
   * prestige by the signing ticks. Only its results part; titles fade as a
   * driver's do. A starting value for the author to judge; not fitted.
   */
  readonly teamClock: number;
}

/**
 * Disappointment (`disappointment.ts`): what makes a team drop a driver, in
 * 1-100 reputation points.
 */
export interface DisappointmentConstants {
  /**
   * How far apart two reputations must be for the better-reputed driver to
   * be expected to take 73% of their duel (a logistic: 1 / (1 + e^(-gap / this))).
   */
  readonly expectationScale: number;
  /** Reputation points per whole share of a duel lost against expectation: 20% under at 50 is 10. */
  readonly teammateWeight: number;
  /** Disappointment at or below which a driver under contract is never sacked. */
  readonly sackFrom: number;
  /** Disappointment at which the odds of a sacking reach `sackOdds`. */
  readonly sackFull: number;
  /** The highest odds of a sacking, 0-1; they rise in a straight line from `sackFrom`. */
  readonly sackOdds: number;
  /** How much a team takes off its own expiring driver's score per point of disappointment. */
  readonly renewalPenalty: number;
  /**
   * The share of a sacking's odds left, 0-1, when the team expects nobody
   * better for the seat (the ranking's driver for it is no better reputed):
   * only a team fed up with him sacks him then, and never the best-reputed
   * driver who raced for it this season. A starting value for the
   * author to judge; not fitted.
   */
  readonly fedUpShare: number;
}

/**
 * Reservation value (`seasonMarket.ts`): the least each side of a signing
 * takes at a point of the season. Each expects what the ranking gives it, the
 * n-th best-reputed driver unsigned for next season the n-th most prestigious
 * seat still open, and asks a premium on top that shrinks as the season runs,
 * along p^k / (p^k + (1 - p)^k) over the share p of the races run, from its
 * start to its end. An end below 0 means that, late on, either side takes
 * less than it expected. Starting values for the author to judge by watching
 * the market; none is fitted.
 */
export interface ReservationConstants {
  /** How S-shaped the premium's fall is: 1 is a straight line, more holds it high early and drops it late. */
  readonly steepness: number;
  /** A driver's premium in prestige points, 1-100, at the first race and after the last. */
  readonly driverStart: number;
  readonly driverEnd: number;
  /** A team's premium in reputation points, 1-100, at the first race and after the last. */
  readonly teamStart: number;
  readonly teamEnd: number;
  /**
   * How far a driver's patience runs his own clock fast or slow, 0-1: with 0.5
   * an impatient one is where p × 1.5 would put him, a patient one p × 0.5.
   * One draw a driver a season.
   */
  readonly patienceSpread: number;
  /**
   * The share of the season run, 0-1, at which drivers who will not race next
   * season announce it: the first market tick at or past it.
   */
  readonly retirementShare: number;
  /**
   * The chance, 0-1, that a driver who will not race next season keeps it to
   * himself until after the last race, his seat opening only for the end's
   * forced fill. One draw a retiring driver a season.
   */
  readonly lateRetirementOdds: number;
}

/**
 * When each team starts to sign (`seasonMarket.ts`): the domino runs from the
 * top of the prestige order. Until its point of the season a team sounds
 * drivers out but signs nobody. Starting values for the author to judge in
 * the report; none is fitted.
 */
export interface OpeningConstants {
  /** The share of the season run, 0-1, from which the most prestigious team signs. */
  readonly top: number;
  /** The same for the least prestigious; the teams between are spaced evenly. */
  readonly bottom: number;
  /** How far either way a team's own point moves at random, a share of the season: one draw a season. */
  readonly spread: number;
}

/**
 * Poaching (`seasonMarket.ts`): a top team buying a driver out of his contract
 * with a clearly smaller one, at a tick like any signing. Starting values for
 * the author to judge in the report; none is fitted.
 */
export interface PoachingConstants {
  /** How many of the most prestigious teams at a tick may poach; never from one another. */
  readonly topTeams: number;
  /** How far, in prestige points 1-100, the poacher must stand above the driver's team. */
  readonly gap: number;
  /** What a team asks on top of its bar, in reputation points, for a driver it must buy out. */
  readonly premium: number;
  /**
   * How far, in reputation points 1-100, a driver must stand above the best
   * free driver the team could sign instead before his contract can be bought
   * out at all, and the gap at which the odds reach `odds`, rising in a
   * straight line between (`buyoutOdds`). One draw a driver a season.
   */
  readonly qualityFrom: number;
  readonly qualityFull: number;
  /** The highest chance, 0-1, that a contract can be bought out. */
  readonly odds: number;
  /**
   * After the last race: how far, in reputation points, a target must stand
   * above the best free driver for a top team to be sure of somebody. When
   * every draw fails, the last target this far ahead comes anyway.
   */
  readonly clearLead: number;
}

/**
 * Paying a driver off (`seasonMarket.ts`): a top team with no open seat ends
 * its weakest driver's contract at a tick to sign a much better free one.
 * Starting values for the author to judge in the report; none is fitted.
 */
export interface PayOffConstants {
  /** How many of the most prestigious teams at a tick may do it. */
  readonly topTeams: number;
  /**
   * How much better reputed, in points 1-100, the free driver must be than the
   * one he replaces, whatever the scores say: disappointment lowers a team's
   * score for its own driver only, so the gap alone would let in an equal.
   */
  readonly leadFrom: number;
  /**
   * How far the team must score the free driver above the one he replaces for
   * any chance of it, and the gap at which the chance reaches `odds`, rising in
   * a straight line between (`payOffOdds`). One draw a contracted driver a season.
   */
  readonly gapFrom: number;
  readonly gapFull: number;
  /** The highest chance, 0-1. */
  readonly odds: number;
}

/**
 * A star without a seat pushing someone out after the last race
 * (`seasonMarket.ts`): what the gap between him and the driver in the seat
 * adds to the odds of that driver's sacking. Starting values for the author
 * to judge in the report; none is fitted.
 */
export interface PushOutConstants {
  /**
   * How far, in reputation points 1-100, the free driver must stand above the
   * one in the seat to push him out at all, and the gap at which what he adds
   * reaches `odds`, rising in a straight line between.
   */
  readonly gapFrom: number;
  readonly gapFull: number;
  /** The most he adds, 0-1. */
  readonly odds: number;
}

/**
 * A team's memory of a driver it sacked or paid off (`seasonMarket.ts`): its
 * score for him drops, less each season. Starting values for the author to
 * judge in the report; none is fitted.
 */
export interface MemoryConstants {
  /** Reputation points 1-100 taken off him the season after the one it let him go in. */
  readonly penalty: number;
  /** The share of it left for each further season, 0-1. */
  readonly keep: number;
}

/**
 * No two number ones (`seasonMarket.ts`): a top team that already has a top
 * driver for next season marks down any other it would have to hire, the more
 * the better both are: two of the very best hardly ever share a team, one of
 * them and a lesser star often do. Starting values for the author to judge in
 * the report; none is fitted.
 */
export interface NumberOneConstants {
  /** How many of the most prestigious teams, and of the best-reputed drivers, count as top. */
  readonly topTeams: number;
  readonly topDrivers: number;
  /** Reputation points 1-100 taken off the second, however good the two are. */
  readonly penalty: number;
  /** What each point of the lesser one's reputation past `from` adds. */
  readonly from: number;
  readonly perPoint: number;
}

/**
 * What a driver sees in his own team when it answers a rival's offer
 * (`seasonMarket.ts`): prestige points 1-100 on top of its own while it leads
 * the Constructors' Championship, or is second in it. Prestige is slow to
 * show a season going well. Starting values for the author to judge in the
 * report; none is fitted.
 */
export interface AnswerConstants {
  readonly leading: number;
  readonly second: number;
}

/**
 * Contracts between a top team and a top driver (`seasonMarket.ts`), on
 * length weights of their own. Starting values for the author to judge in the
 * report; none is fitted.
 */
export interface StarDealConstants {
  /** How many of the most prestigious teams, and of the best-reputed drivers, count as top. */
  readonly topTeams: number;
  readonly topDrivers: number;
  /** As `contractLengthWeights`. */
  readonly lengthWeights: readonly number[];
}

/**
 * The nationality leans (`nationality.ts`): a team scores a driver of its own
 * nationality, its base next season, or of its engine's higher, hiring and
 * renewing alike, and a driver rates a team of his higher. The three leans are
 * what each is worth from `early.until` on to a nationality nobody else on
 * the grid shares. Starting values for the author to judge in the report; none
 * is fitted.
 */
export interface NationalityConstants {
  /** Reputation points 1-100 a team adds to a driver of its own nationality. */
  readonly team: number;
  /** The same for one of its engine's nationality, when that is not the team's too. */
  readonly engine: number;
  /** Prestige points 1-100 a driver adds to a team of his own nationality. */
  readonly driver: number;
  /**
   * The share of every lean lost, 0-1, by a nationality all the grid's teams
   * and engines had, and in proportion by one with some of them (`gridShare`).
   */
  readonly crowding: number;
  /**
   * The early years: every lean is `times` as strong up to `from`, falling in
   * a straight line to once at `until`, and never changes again.
   */
  readonly early: { readonly from: number; readonly until: number; readonly times: number };
}

/**
 * Junior partnerships (`seasonMarket.ts`, `Team.juniorOf`), in reputation
 * points 1-100 on a team's score for a driver. A full partnership leans in
 * full, a loose one at `looseShare`. Starting values for the author to judge
 * in the report; none is fitted.
 */
export interface PartnershipConstants {
  /** How much of each lean a loose partnership has, 0-1. */
  readonly looseShare: number;
  /**
   * How many seasons a driver counts as young to the junior team: next season
   * would be one of his first this many. The junior adds `youth` for him and
   * waives that share of the rookie-age penalty (`rookiePenalty`).
   */
  readonly youngSeasons: number;
  readonly youth: number;
  /**
   * Full only: what the junior takes off a driver for each season he has raced,
   * this one counted, past his first `after`, its own included, up to `most`;
   * nothing off one racing for its senior.
   */
  readonly veteran: { readonly after: number; readonly perSeason: number; readonly most: number };
  /** What the senior team adds for a driver racing for its junior. */
  readonly promotion: number;
  /**
   * Full only: how far the junior's driver must be better reputed than the
   * senior's weakest for any chance of taking his seat, the lead at which the
   * chance reaches `odds`, 0-1, rising in a straight line between.
   */
  readonly takeover: {
    readonly leadFrom: number;
    readonly leadFull: number;
    readonly odds: number;
  };
  /**
   * Full only: the senior's first claim on its junior's drivers. It wants to
   * keep one whose reputation is no more than `within` points below that of its
   * weakest driver this season, `perSeason` less for each season he has raced,
   * this one counted, past his first `after`.
   */
  readonly claim: { readonly within: number; readonly after: number; readonly perSeason: number };
  /** Full only: what the junior adds for a driver racing for its senior. */
  readonly demotion: number;
  /** What another of the top `topTeams` teams takes off a driver racing for a junior. */
  readonly away: number;
  readonly topTeams: number;
  /**
   * How long a contract the junior gives a driver who has never started a
   * race, as `contractLengthWeights`; a loose one blends them with those.
   */
  readonly rookieLengthWeights: readonly number[];
}

/** One era's usual rookie age, for the drivers who would debut from `from` on. */
export interface RookieAgeEra {
  readonly from: number;
  readonly age: number;
}

/**
 * How much less a team wants a driver who has never started a race and is
 * younger than his era's usual rookie age (`seasonMarket.ts`): its score
 * for him loses `weight × (years under)^steepness` reputation points: every
 * year under costs the same at a steepness of 1, each one more than the last
 * above it. Starting values for the
 * author to judge in the report; none is fitted.
 */
export interface RookieAgeConstants {
  /**
   * The eras, earliest first; a year before the first reads the first. Each
   * age is the median real debut age of the drivers whose debut season
   * (`drivers.json`) falls in that decade, worked out once and written here.
   */
  readonly eras: readonly RookieAgeEra[];
  readonly weight: number;
  readonly steepness: number;
}

/**
 * Returning to a former team (`seasonMarket.ts`): a driver counts the seat
 * of a team he raced for before but not this season for less, in prestige
 * points 1-100. Never barred. Starting values for the author to judge in the
 * report; none is fitted.
 */
export interface ReturnConstants {
  /** Taken off the seat of any former team he has been away from for one season. */
  readonly reluctance: number;
  /** Added on top for a team he won a title with. */
  readonly titleReluctance: number;
  /** The share of it left for each further season away, 0-1. */
  readonly keep: number;
}

/**
 * A "new challenge" (`seasonMarket.ts`): a driver long at one team who leaves
 * it when his contract runs out, even for a lesser seat, the likelier once he
 * has won a title with it. Only one well enough reputed to be sure of a seat
 * wants it, and he moves early. Starting values for the author to judge in
 * the report; none is fitted.
 */
export interface NewChallengeConstants {
  /** The seasons in a row at his team, this one counted, from which he may want one. */
  readonly from: number;
  /** The chance, 0-1, at `from` seasons, and what each season past it adds. */
  readonly odds: number;
  readonly perSeason: number;
  /** What each season past `from` adds on top for a driver who has won a title with the team. */
  readonly titlePerSeason: number;
  /** The most the chance reaches, 0-1: under 1, a driver can always stay. */
  readonly most: number;
  /** How many prestige points, 1-100, below his usual bar he will drop to leave. */
  readonly discount: number;
  /** The best-reputed share of the season's grid, 0-1, who may want one: 0.25 is the top quarter. */
  readonly topShare: number;
  /** The share of the season run, 0-1, from which any team with a seat may sign him, its opening or not. */
  readonly movesFrom: number;
  /** The share of the season run, 0-1, at which he gives the idea up if nobody has signed him. */
  readonly givesUp: number;
}

/** How a driver without a drive gets over a bad name (`reputation.ts`): starting values, none is fitted. */
export interface IdleConstants {
  /**
   * The share, 0-1, of the way back up to what a newcomer of his skill now
   * would start at that a driver below it makes in each season away. 0
   * leaves him where he was.
   */
  readonly recovery: number;
}

/** How a team's prestige starts and is forgotten (`reputation.ts`): starting values, none is fitted. */
export interface TeamStandingConstants {
  /** The seasons away after which a team is worth what a new one is, fading there in equal steps. */
  readonly forgottenAfter: number;
}

/**
 * Rumours (`rumours.ts`): for the reader only, never read by the market.
 * Each chance is 0-1. Starting values for the author to judge in the report;
 * none is fitted.
 */
export interface RumourConstants {
  /**
   * The most a talk gets out, 0-1, once a pair a season: a turned-down offer
   * at his bar, or an approach for a driver as likely to be bought out as
   * anyone. Less the further from agreeing (`talkRange`, the approach's odds).
   */
  readonly talkOdds: number;
  /** How far, in prestige points 1-100, an offer under a driver's bar can fall before it makes no talk. */
  readonly talkRange: number;
  /**
   * The chance a driver racing at his era's youngest retirement age is
   * rumoured to stop, and one at its oldest or past it, a straight line between.
   */
  readonly retirementOdds: { readonly atYoungest: number; readonly atOldest: number };
  /**
   * The chance a retired star is rumoured to be coming back: one looking for
   * a drive, and one who could be but is not (`comebackOdds`).
   */
  readonly comebackOdds: { readonly looking: number; readonly idle: number };
  /** The chance a team new next season is rumoured to be entering. */
  readonly entryOdds: number;
  /** The share of the season, 0-1, by which a rumour of a retirement, a comeback or a new team surfaces. */
  readonly earlyShare: number;
  /** Talk of a sacking (`sackTalk`): starting values. */
  readonly sackTalk: SackTalkConstants;
  /** Outlandish links (`longShots`): starting values. */
  readonly longShots: LongShotConstants;
}

/**
 * Talk that a driver under contract is losing his seat: its chance over the
 * season so far rises in a straight line with his disappointment so far.
 */
export interface SackTalkConstants {
  /** Disappointment, 1-100 points, at or below which nobody talks, and at which the chance is `odds`. */
  readonly from: number;
  readonly full: number;
  /** The highest chance, 0-1, that a driver is talked about in a season. */
  readonly odds: number;
}

/** Links nobody in the market made: a few a season, the odd one far-fetched. */
export interface LongShotConstants {
  /** How many a season, on average. */
  readonly perSeason: number;
  /**
   * How far apart, in prestige points 1-100, the driver's team and the one he
   * is linked with are, either way: nearer is ordinary talk, further absurd.
   */
  readonly gapFrom: number;
  readonly gapTo: number;
  /** The share of the season, 0-1, by which one surfaces. */
  readonly until: number;
}

/**
 * Favourites (`seasonMarket.ts`): the names a team's open seat is shown with
 * when no rumour gives them. For the reader only. Starting values for the
 * author to judge in the report; none is fitted.
 */
export interface FavouriteConstants {
  /** How many names a team is given. */
  readonly names: number;
  /** How many teams at most one driver is a favourite at, the most prestigious first. */
  readonly teamsPerDriver: number;
  /**
   * How far, in prestige points 1-100, a team may fall short of the seat a
   * driver can expect and still name him: more makes bolder lists.
   */
  readonly reach: number;
}

/** One era's false talk of teams folding or cutting a car, for the seasons from `from` on. */
export interface FoldEra {
  readonly from: number;
  /** How many teams a season are talked of without doing it, on average. */
  readonly perSeason: number;
}

/** How a team's bad news about next season comes out: when it says so, and the talk before it. */
export interface AnnouncementConstants {
  /** The share of the season, 0-1, by which it is announced; talk of it surfaces in it too. */
  readonly announceShare: number;
  /** The chance, 0-1, a team keeps it quiet until after the last race. */
  readonly lateOdds: number;
  /** The chance, 0-1, it is talked about at a race before the announcement. */
  readonly rumourOdds: number;
  /** The eras of false talk, earliest first; a year before the first reads the first. */
  readonly falseRumours: readonly FoldEra[];
  /**
   * How fast false talk falls off up the prestige order, 0-1: each team
   * above the least prestigious is this share as likely as the one below it.
   */
  readonly falloff: number;
}

/**
 * A team racing on with fewer cars (`folds.ts`), announced like a fold; its
 * talk moves nobody. False talk runs at the cars really cut a season in each
 * decade's season files, worked out once and written here, and ends with
 * them: every team has had to run two since. Starting values for the author
 * to judge in the report; none is fitted.
 */
export type CarCutConstants = AnnouncementConstants;

/**
 * A team racing on with more cars (`folds.ts`), announced as a car cut is.
 * False talk runs at the cars really added a season in each decade's season
 * files, worked out once and written here, and ends with them. Starting
 * values for the author to judge in the report; none is fitted.
 */
export type ExtraCarConstants = AnnouncementConstants;

/**
 * A team folding (`folds.ts`): a team racing this season but not the next
 * announces it during the season, and from then its contracts for next season
 * are void. Talk of a fold, true or false, comes first, and drivers shy away
 * from a team it names. Starting values for the author to judge in the
 * report; none is fitted.
 */
export interface FoldConstants extends AnnouncementConstants {
  /**
   * The eras, earliest first; a year before the first reads the first. Each
   * figure is the teams a season in that decade's season files missing from
   * the next season's, worked out once and written here, so false talk runs
   * about as often as real folds did; a decade with none gets a little, never none.
   */
  readonly falseRumours: readonly FoldEra[];
  /** What a driver takes off the seat of a team talked of as folding, in prestige points 1-100. */
  readonly reluctance: number;
}

/** One era's retirement ages, for the drivers who turn `eraAge` from `from` on. */
export interface RetirementEra {
  readonly from: number;
  /** The youngest and oldest a driver of the era retires at, both counted: an even draw between. */
  readonly youngest: number;
  readonly oldest: number;
}

/**
 * A retired star coming back (`retirement.ts`): each year in the window he may
 * look for a drive, and comes back if a team signs him. Starting values for the
 * author to judge in the report; none is fitted.
 */
export interface ComebackConstants {
  /** The fewest and most seasons from his last one to the one he comes back for: one off the grid is 2. */
  readonly after: number;
  readonly until: number;
  /** He must be younger than this in the season he comes back for. */
  readonly under: number;
  /**
   * The reputation, 1-100, above which a retired driver may come back, and
   * the one at which the chance reaches `odds`, a straight line between.
   */
  readonly reputationFrom: number;
  readonly reputationFull: number;
  /** The highest chance, 0-1, that he looks for a drive in a year. */
  readonly odds: number;
  /** The most seasons he means to race once back: an even draw from 1. */
  readonly seasons: number;
}

/**
 * When drivers stop (`retirement.ts`): the random retirement age, and an
 * older driver without a drive giving up. Starting values for the author to
 * judge in the report; none is fitted.
 */
export interface RetirementConstants {
  /**
   * The age whose season picks a driver's era: one born in 1930 who turns 36
   * in 1966 retires on the 1960s' ages.
   */
  readonly eraAge: number;
  /** The eras, earliest first; a year before the first reads the first. */
  readonly eras: readonly RetirementEra[];
  /**
   * How many seasons past his age when it is rolled a driver near the end of
   * his era's range, or past it, may still race: his draw reaches at least that far.
   */
  readonly lateSeasons: number;
  /** The age next season from which a driver who lost his drive may give up. */
  readonly giveUpFrom: number;
  /** The chance he gives up, 0-1, each season he ends without a drive. */
  readonly giveUpOdds: number;
  /**
   * A driver due to stop at his rolled age going on a season (`raceOn`): the
   * chance, 0-1, for the championship leader when retirements are announced,
   * falling in a straight line to 0 at `until`, a place in the standings; and
   * the share of it left for each season he has already gone on.
   */
  readonly raceOn: { readonly odds: number; readonly until: number; readonly keep: number };
  readonly comeback: ComebackConstants;
}

/** An odds that falls as adaptability rises: its value at adaptability 0 and at 100, straight between. */
export interface AdaptabilityOdds {
  readonly atZero: number;
  readonly atHundred: number;
}

/** A severity drawn evenly between two bounds, both in the ageing curve's units. */
export interface SeverityRange {
  readonly min: number;
  readonly max: number;
}

/**
 * The careers an advanced era rolls (`careers.ts`): *Peak timing: Random* and
 * *Driver career events: By adaptability*. Severities are the ageing curve's
 * own units, an off season's times `offSeasonMaxDrop`, a step down's times
 * `stepDownMaxDrop`. Starting values for the author to judge in the report;
 * none is fitted.
 */
export interface CareerConstants {
  /** The most seasons a driver's peak moves either way, an even draw. */
  readonly peakShift: number;
  /** The most seasons his plateau grows or shrinks, an even draw; never under 1. */
  readonly plateauSpread: number;
  /** A season's chance of an off season. */
  readonly offSeasonOdds: AdaptabilityOdds;
  readonly offSeasonSeverity: SeverityRange;
  /** The age from which a step down can come. */
  readonly stepDownFrom: number;
  /** A season's chance of a step down at `stepDownFrom`. */
  readonly stepDownOdds: AdaptabilityOdds;
  /** How much of that chance is added for each year past `stepDownFrom`. */
  readonly stepDownGrowth: number;
  readonly stepDownSeverity: SeverityRange;
  /**
   * A mover's first season, in off seasons: an even draw from 0 to this
   * times the share of adaptability he lacks, so a 100 settles at once.
   */
  readonly settlingMax: number;
}

export interface MarketConstants {
  /**
   * How long a contract the market hands out runs, at the start and at every
   * signing and renewal: the weight of 1 season, 2 seasons, 3 seasons, in
   * that order. Relative weights, not percentages; they need not sum to anything.
   */
  readonly contractLengthWeights: readonly number[];
  readonly signing: SigningConstants;
  readonly reservation: ReservationConstants;
  readonly opening: OpeningConstants;
  readonly poaching: PoachingConstants;
  readonly payOff: PayOffConstants;
  readonly pushOut: PushOutConstants;
  readonly memory: MemoryConstants;
  readonly numberOnes: NumberOneConstants;
  readonly answer: AnswerConstants;
  readonly starDeals: StarDealConstants;
  readonly newChallenge: NewChallengeConstants;
  readonly rookieAge: RookieAgeConstants;
  readonly returns: ReturnConstants;
  readonly nationality: NationalityConstants;
  readonly partnerships: PartnershipConstants;
  readonly rumours: RumourConstants;
  readonly folds: FoldConstants;
  readonly carCuts: CarCutConstants;
  readonly extraCars: ExtraCarConstants;
  readonly favourites: FavouriteConstants;
  /** A driver's reputation, from results, titles and team-mates. */
  readonly reputation: StandingConstants;
  readonly duels: DuelConstants;
  readonly idle: IdleConstants;
  readonly rookies: RookieConstants;
  readonly headToHead: HeadToHeadConstants;
  readonly inSeason: InSeasonConstants;
  readonly disappointment: DisappointmentConstants;
  /** A team's prestige, from results and titles; its skill is its car's overall. */
  readonly prestige: StandingConstants;
  readonly teamStanding: TeamStandingConstants;
  readonly retirement: RetirementConstants;
  readonly careers: CareerConstants;
}

export const MARKET_CONSTANTS: MarketConstants = {
  contractLengthWeights: [1, 1, 1],
  signing: {
    orderNoise: 5,
    renewalBonus: 24,
    renewalLeanPerPlace: 0.25,
    renewalMinLean: 0.5,
  },
  reservation: {
    steepness: 2,
    driverStart: 8,
    driverEnd: -4,
    teamStart: 8,
    teamEnd: -4,
    patienceSpread: 0.5,
    retirementShare: 0.5,
    lateRetirementOdds: 0.15,
  },
  opening: { top: 0.4, bottom: 0.85, spread: 0.2 },
  poaching: {
    topTeams: 3,
    gap: 15,
    premium: 5,
    qualityFrom: 0,
    qualityFull: 20,
    odds: 0.5,
    clearLead: 10,
  },
  payOff: { topTeams: 3, leadFrom: 10, gapFrom: 20, gapFull: 40, odds: 0.5 },
  pushOut: { gapFrom: 20, gapFull: 40, odds: 0.5 },
  memory: { penalty: 20, keep: 0.7 },
  numberOnes: { topTeams: 4, topDrivers: 5, penalty: 10, from: 75, perPoint: 2 },
  answer: { leading: 15, second: 7.5 },
  starDeals: { topTeams: 4, topDrivers: 5, lengthWeights: [1, 2, 3] },
  newChallenge: {
    from: 3,
    odds: 0.05,
    perSeason: 0.05,
    titlePerSeason: 0.15,
    most: 0.8,
    discount: 10,
    topShare: 0.3,
    movesFrom: 0.25,
    givesUp: 0.6,
  },
  rookieAge: {
    eras: [
      { from: 1950, age: 28 },
      { from: 1960, age: 27 },
      { from: 1970, age: 28 },
      { from: 1980, age: 27 },
      { from: 1990, age: 25 },
      { from: 2000, age: 23 },
      { from: 2010, age: 23 },
      { from: 2020, age: 21 },
    ],
    weight: 1,
    steepness: 1,
  },
  returns: { reluctance: 2, titleReluctance: 2, keep: 0.8 },
  nationality: {
    team: 2,
    engine: 1,
    driver: 2,
    crowding: 1,
    early: { from: 1950, until: 1990, times: 3 },
  },
  partnerships: {
    looseShare: 0.5,
    youngSeasons: 2,
    youth: 5,
    veteran: { after: 3, perSeason: 10, most: 60 },
    promotion: 5,
    takeover: { leadFrom: 3, leadFull: 12, odds: 1 },
    claim: { within: 15, after: 3, perSeason: 5 },
    demotion: 3,
    away: 5,
    topTeams: 3,
    rookieLengthWeights: [0, 1, 2],
  },
  rumours: {
    talkOdds: 0.5,
    talkRange: 10,
    retirementOdds: { atYoungest: 0.35, atOldest: 0.8 },
    comebackOdds: { looking: 0.75, idle: 0.2 },
    entryOdds: 0.75,
    earlyShare: 0.4,
    sackTalk: { from: 12, full: 28, odds: 0.85 },
    longShots: { perSeason: 1.5, gapFrom: 12, gapTo: 45, until: 0.75 },
  },
  folds: {
    announceShare: 0.75,
    lateOdds: 0.2,
    rumourOdds: 0.75,
    falseRumours: [
      { from: 1950, perSeason: 2.1 },
      { from: 1960, perSeason: 2.2 },
      { from: 1970, perSeason: 2.2 },
      { from: 1980, perSeason: 1.4 },
      { from: 1990, perSeason: 1.5 },
      { from: 2000, perSeason: 0.4 },
      { from: 2010, perSeason: 0.3 },
      { from: 2020, perSeason: 0.1 },
    ],
    falloff: 0.5,
    reluctance: 10,
  },
  carCuts: {
    announceShare: 0.75,
    lateOdds: 0.2,
    rumourOdds: 0.75,
    falseRumours: [
      { from: 1950, perSeason: 0.5 },
      { from: 1960, perSeason: 0.1 },
      { from: 1970, perSeason: 0.5 },
      { from: 1980, perSeason: 0.6 },
      { from: 1990, perSeason: 0.3 },
      { from: 1993, perSeason: 0 },
    ],
    falloff: 0.5,
  },
  extraCars: {
    announceShare: 0.75,
    lateOdds: 0.2,
    rumourOdds: 0.75,
    falseRumours: [
      { from: 1950, perSeason: 0.5 },
      { from: 1960, perSeason: 0.4 },
      { from: 1970, perSeason: 0.6 },
      { from: 1980, perSeason: 1.5 },
      { from: 1990, perSeason: 0.3 },
      { from: 1993, perSeason: 0 },
    ],
    falloff: 0.5,
  },
  favourites: { names: 3, teamsPerDriver: 3, reach: 6 },
  reputation: {
    unknown: 22,
    skillMidpoint: 75,
    skillWeight: 0.2,
    seasonFloor: 20,
    winWeight: 62.5,
    poleWeight: 18.75,
    pointsWeight: 200,
    resultsSoftening: 50,
    resultsPull: 0.4,
    titleWeight: 10,
    titleStep: 0.66,
    titleKeep: 0.94,
    scale: { offset: 22.5, slope: 0.75, topKnee: 75, bottomKnee: 15 },
  },
  duels: {
    spread: 80,
    marginSoftening: 0.3,
    pull: 0.6,
    excuse: 1,
    fullStake: 0.015,
    tierBonus: 15,
    tierDecay: 0.8,
    tierFloorShare: 0.3,
    tierSteepness: 2.4,
    keep: 0.7,
  },
  idle: { recovery: 0.2 },
  rookies: {
    boost: 0.5,
    cushion: 0.5,
    floorShare: 0.4,
    secondSeason: 0.5,
  },
  headToHead: { race: 0.6, qualifying: 0.4, points: 0.25 },
  inSeason: { steepness: 2, sealedTitleShare: 0.33, teamClock: 1.5 },
  disappointment: {
    expectationScale: 15,
    teammateWeight: 50,
    sackFrom: 20,
    sackFull: 40,
    sackOdds: 0.75,
    renewalPenalty: 1,
    fedUpShare: 0.2,
  },
  prestige: {
    unknown: 30,
    skillMidpoint: 75,
    skillWeight: 0.8,
    seasonFloor: 20,
    winWeight: 60,
    poleWeight: 20,
    pointsWeight: 200,
    resultsSoftening: 0,
    resultsPull: 0.6,
    titleWeight: 25,
    titleStep: 0.75,
    titleKeep: 0.94,
    scale: { offset: 26.5, slope: 0.4, topKnee: 75, bottomKnee: 15 },
  },
  teamStanding: { forgottenAfter: 10 },
  retirement: {
    eraAge: 36,
    eras: [
      { from: 1950, youngest: 36, oldest: 46 },
      { from: 1960, youngest: 34, oldest: 42 },
      { from: 1970, youngest: 33, oldest: 40 },
      { from: 1980, youngest: 32, oldest: 39 },
      { from: 1990, youngest: 32, oldest: 38 },
      { from: 2000, youngest: 33, oldest: 39 },
      { from: 2010, youngest: 33, oldest: 40 },
    ],
    lateSeasons: 2,
    giveUpFrom: 35,
    giveUpOdds: 0.4,
    raceOn: { odds: 0.8, until: 10, keep: 0.7 },
    comeback: {
      after: 2,
      until: 4,
      under: 42,
      reputationFrom: 55,
      reputationFull: 75,
      odds: 0.15,
      seasons: 4,
    },
  },
  careers: {
    peakShift: 3,
    plateauSpread: 2,
    offSeasonOdds: { atZero: 0.08, atHundred: 0.01 },
    offSeasonSeverity: { min: 0.1, max: 0.9 },
    stepDownFrom: 30,
    stepDownOdds: { atZero: 0.012, atHundred: 0.001 },
    stepDownGrowth: 0.25,
    stepDownSeverity: { min: 0.1, max: 0.8 },
    settlingMax: 0.8,
  },
};
