/**
 * A fighter's nature, in general terms. Traits describe the fighter, never
 * a weapon, a move or a body part: what a technique demands is the move's
 * data, what is worth protecting is the body's (anatomy region
 * vulnerability). An outcome is the fighter's trait against that data.
 *
 * Capability is what training and body allow; Temperament is what it
 * chooses to do. Skill tiers (ENEMY_PROFILES) set capability; a
 * temperament (TEMPERAMENTS, data only: add one without code) shifts any
 * trait; each fighter is sampled from its seed around both, so no two are
 * alike but each reads as its kind.
 */
import type { AIProfile, FightingStyle } from "./index";
import { mixSeed, SeededRandom } from "./random";

/** What training and body allow (0-1 unless a time). */
export interface Capability {
  /** Noticing a threat and attempting an answer. */
  readonly awareness: number;
  /** How fast it notices (ms from the first sign). */
  readonly perceptionDelayTicks: number;
  /** Precision: the most its timing is off (ms). */
  readonly timingErrorTicks: number;
  /** Learning within a fight (habits, weak points). */
  readonly intelligence?: number;
  /** Reading deception and intent (a feint's false swing). */
  readonly insight?: number;
  /** Performing a technique while moving or pressed; each technique says
   * how much it demands (the bow shot: ShotTiming MOVING_SHOT). */
  readonly composure?: number;
  /** Involuntary protection from a sudden threat; how much a region is
   * worth protecting is the body's (protectiveReflexChance). */
  readonly reflex?: number;
  /** The body's reserve for a long fight (stamina.ts: its build and
   * training nudge it). */
  readonly endurance?: number;
}
/** What it chooses to do (0-1 unless a time). */
export interface Temperament {
  /** Risk-taking; greater favors attacking. */
  readonly aggression: number;
  /** Keeping Energy back for defence or key moves. */
  readonly conservation: number;
  readonly switchingPreference: number;
  readonly defensePreference: number;
  /** How far it strays from its best choice. */
  readonly decisionNoise: number;
  /** Least thinking time before acting (ms). */
  readonly minThinkTicks: number;
  /** Readiness to take an opening it sees. */
  readonly counterTake?: number;
  /** How far its temper moves with the fight (temperShift). */
  readonly adaptability?: number;
}
type NumericTrait = {
  [K in keyof (Capability & Temperament)]-?: NonNullable<(Capability & Temperament)[K]> extends number ? K : never
}[keyof (Capability & Temperament)];

/** Bounds of each time trait (ms); every other trait is 0-1. */
export const TRAIT_TIME_RANGES: Readonly<Partial<Record<NumericTrait, readonly [number, number]>>> = {
  perceptionDelayTicks: [120, 600], timingErrorTicks: [30, 300], minThinkTicks: [150, 600],
};
/** Each fighter's own variation around its tier and temperament: up to
 * this much either way (0-1 traits), or this share of a time trait. */
export const NATURE_VARIATION = { unit: .06, timeShare: .1 };

export interface TemperamentSpec {
  readonly label: string;
  /** Moves it favors; absent: its tier's. */
  readonly fightingStyle?: FightingStyle;
  /** Shifts from its tier (0-1 traits; ms for time traits). */
  readonly shifts: Readonly<Partial<Record<NumericTrait, number>>>;
}
export const TEMPERAMENTS = {
  balanced: { label: "balanced", shifts: {} },
  aggressive: { label: "aggressive", fightingStyle: "brute", shifts: {
    aggression: .18, conservation: -.15, defensePreference: -.12, counterTake: .1, decisionNoise: .03, minThinkTicks: -30 } },
  defensive: { label: "defensive", fightingStyle: "duelist", shifts: {
    aggression: -.16, conservation: .15, defensePreference: .14, counterTake: .06, minThinkTicks: 30 } },
  agile: { label: "agile", fightingStyle: "trickster", shifts: {
    composure: .15, reflex: .06, switchingPreference: .12, aggression: .04, perceptionDelayTicks: -20 } },
  adaptive: { label: "adaptive", shifts: { adaptability: .5, intelligence: .08, insight: .06 } },
} satisfies Record<string, TemperamentSpec>;
export type TemperamentId = keyof typeof TEMPERAMENTS;
export const isTemperament = (id: string): id is TemperamentId => Object.hasOwn(TEMPERAMENTS, id);

const clamp = (v: number, a = 0, b = 1): number => Math.min(b, Math.max(a, v));

/**
 * One fighter's nature: its tier, shifted by its temperament, varied by
 * its seed (NATURE_VARIATION). Deterministic; every trait stays in bounds.
 */
export function sampleNature(tier: AIProfile, temperament: TemperamentId, seed: number,
  variation = NATURE_VARIATION): AIProfile {
  const spec: TemperamentSpec = TEMPERAMENTS[temperament];
  const random = new SeededRandom(mixSeed(seed));
  const out: Record<string, unknown> = { ...tier };
  const traits = new Set([...Object.keys(tier), ...Object.keys(spec.shifts)]);
  for (const trait of traits) {
    const base = (tier as unknown as Record<string, unknown>)[trait];
    const shift = (spec.shifts as Record<string, number | undefined>)[trait] ?? 0;
    if (base !== undefined && typeof base !== "number") continue;
    const range = TRAIT_TIME_RANGES[trait as NumericTrait];
    const from = base ?? (range ? (range[0] + range[1]) / 2 : .5);
    const jitter = random.next() * 2 - 1;
    out[trait] = range
      ? Math.round(clamp(from + shift + jitter * variation.timeShare * from, range[0], range[1]))
      : clamp(from + shift + jitter * variation.unit);
  }
  out.id = `${tier.id}-${temperament}`;
  out.fightingStyle = spec.fightingStyle ?? tier.fightingStyle;
  return out as unknown as AIProfile;
}
/** A temperament by seed (each equally likely). */
export function temperamentFor(seed: number): TemperamentId {
  const ids = Object.keys(TEMPERAMENTS) as TemperamentId[];
  return ids[Math.floor(new SeededRandom(mixSeed(seed ^ 0x2545f491)).next() * ids.length)]!;
}

/**
 * How its temper moves with the fight, scaled by adaptability: pressing
 * when its blows land and holding back when they are answered; hurt, a
 * conserving fighter holds back and a reckless one presses. Added to
 * aggression, at most maxShift either way.
 */
export const TEMPER_SHIFT = { landedWeight: .3, hurtWeight: .25, fullConfidenceAfter: 4, maxShift: .2 };
export function temperShift(profile: Pick<Temperament, "conservation" | "adaptability">,
  fight: { landed: number; answered: number; ownHpShare: number }, config = TEMPER_SHIFT): number {
  const seen = fight.landed + fight.answered;
  const confidence = Math.min(1, seen / config.fullConfidenceAfter);
  const success = seen > 0 ? (fight.landed / seen - .5) * confidence : 0;
  const hurt = (1 - clamp(fight.ownHpShare)) * (profile.conservation - .5) * 2;
  const shift = (profile.adaptability ?? 0) * (success * config.landedWeight - hurt * config.hurtWeight);
  return clamp(shift, -config.maxShift, config.maxShift);
}

/**
 * The involuntary protective reflex against a sudden threat (a projectile):
 * the urge comes from the body (a region's vulnerability, anatomy data: at
 * or below 1 none, total at fullUrgeAt), the chance from the fighter's
 * reflex, made harder by how hard the threat was to read (reflex to the
 * power of its difficulty).
 */
export const PROTECTIVE_REFLEX = {
  fullUrgeAt: 1.2,
  /** A flinch is a reaction, never a guess: it starts this long after the
   * release is seen (ms; the slowest at reflex 0, the fastest at 1) and
   * takes outMs to clear the line. A shot that arrives sooner is not
   * slipped (reflexCanAct). */
  latencyMs: { slowest: 200, fastest: 80 }, outMs: 50,
  /** Only a threat it can see: within this many degrees of where it faces
   * (human horizontal vision is about 100 either way). */
  sightHalfAngleDeg: 100,
  /** A slip throws it off balance: no defence for this long after (ms). */
  offBalanceMs: 350,
  difficulty: { perfect: 7, good: 1, miss: 1, none: 1 } as Readonly<Record<string, number>>,
};
export function protectiveReflexChance(reflex: number, vulnerability: number, read: string,
  config = PROTECTIVE_REFLEX): number {
  const urge = clamp((vulnerability - 1) / (config.fullUrgeAt - 1));
  return urge * Math.pow(clamp(reflex), config.difficulty[read] ?? 1);
}
/** How soon after it is seen a fighter's flinch starts (ms). */
export function flinchLatencyMs(reflex: number, config = PROTECTIVE_REFLEX): number {
  return config.latencyMs.slowest - clamp(reflex) * (config.latencyMs.slowest - config.latencyMs.fastest);
}
/** Whether a flinch can clear a shot that flies this long (ms). */
export const reflexCanAct = (reflex: number, flightMs: number, config = PROTECTIVE_REFLEX): boolean =>
  flightMs >= flinchLatencyMs(reflex, config) + config.outMs;

/**
 * A defender can react to a projectile only once it sees it leave: its
 * answer must come at least its perception delay after the release. A shot
 * that arrives sooner can only be read from the draw: a guess, taken with
 * its insight (anticipation chance = insight x readShare) and off by up to
 * guessErrorTicks x (1 - insight) more. The same physics the player lives by.
 */
export const ANTICIPATION = { readShare: 1, guessErrorTicks: 120 };

/**
 * Composure under threat: a technique done within reach of someone who can
 * strike demands composure, fully at the threat's reach and none from
 * pressureMeters beyond it (where the threat will be when it is done, so a
 * closing threat presses sooner). A shortfall shows in the technique
 * (the bow shot strays by shortfall x strayMeters).
 */
export const COMPOSURE_UNDER_THREAT = { pressureMeters: 4, strayMeters: .45 };
export function threatPressure(distanceMeters: number, threatReachMeters: number,
  config = COMPOSURE_UNDER_THREAT): number {
  return clamp(1 - (distanceMeters - threatReachMeters) / config.pressureMeters);
}
export const composureShortfall = (composure: number, demand: number): number =>
  Math.max(0, clamp(demand) - clamp(composure));

/**
 * Nerve: holding an aim at a vulnerable region (a small, guarded target)
 * through the release. A perfect release holds it; any other holds it with
 * composure x (1 - threat pressure) x its grade's share, else the shot is
 * pulled onto the body's broad default region. Far and unpressed a composed
 * archer often holds; with a blade at hand, only a perfect release does.
 */
export const NERVE = { gradeShare: { perfect: 1, good: 1, miss: .5, none: .5 } as Readonly<Record<string, number>> };
export function holdsVulnerableAimChance(composure: number, pressure: number, grade: string, config = NERVE): number {
  if (grade === "perfect") return 1;
  return clamp(composure) * (1 - clamp(pressure)) * (config.gradeShare[grade] ?? .5);
}
/** Whether a threat this far off its facing (degrees) can be seen. */
export const seesThreat = (bearingDeg: number, config = PROTECTIVE_REFLEX): boolean =>
  Math.abs(bearingDeg) <= config.sightHalfAngleDeg;

/**
 * A fighter's own release (letting a blow or shot go on its beat) is off by
 * a normally distributed error, scaled to the move's perfect window and by
 * its precision (timingErrorTicks against referenceErrorTicks): so a skill
 * lands a perfect release about as often on any move, novice ~27%,
 * capable ~40%, elite ~57%, whatever the window's width.
 */
export const OFFENSE_RELEASE = { sigmaPerPerfectWindow: 1.91, referenceErrorTicks: 105 };
export function releaseErrorTicks(timingErrorTicks: number, perfectWindowTicks: number,
  draw: () => number, config = OFFENSE_RELEASE): number {
  const sigma = perfectWindowTicks * config.sigmaPerPerfectWindow * timingErrorTicks / config.referenceErrorTicks;
  const u = Math.max(1e-9, 1 - draw()), v = draw();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v) * sigma;
}

/**
 * Pressing an archer up close: a melee fighter within reach plus
 * withinMeters of an archer backing away, or chargeWithinMeters of one
 * starting a draw (or idling idleMs in its turn, its bow lowered),
 * decides once whether to commit (C6.6 6c: the committed charge). Committed,
 * it runs into its strike and takes the opening it made, no second
 * thought; not committed, it edges in, slowed and off the arrow's line, never
 * a hard stop. How fast: its weapon's pace (runMps x pace; a backpedal is
 * slower than a run).
 *
 * What it reads is the bow (the same for both fighters): drawn and aimed at
 * it, only a reckless fighter commits (aimedBase); nocking or drawing, it
 * judges whether it arrives before the shot (misjudging by up to
 * judgeErrorMs x (1 - insight)) and, judging itself late, commits far less
 * (lateFactor); lowered or empty, it commits by its temper (base).
 */
export const PURSUIT = {
  base: .75, aggressionWeight: 1, withinMeters: 4, chargeWithinMeters: 6, runMps: 5,
  aimedBase: .15, judgeErrorMs: 400, lateFactor: .35,
  /** Cautious: an advance of up to meters at speedShare of its run (plus
   * eagerShare by its aggression), angled offLineDeg off the arrow's line,
   * ending this far outside its reach. Owner (16 Dec): at 0.35 it edged in
   * at 1.5 m/s, "like a snail, no intent". */
  edge: { meters: 1.6, speedShare: .5, eagerShare: .25, offLineDeg: 30, outsideReachMeters: .4 },
  /** The archer idling in its turn this long (bow lowered, within range):
   * the blade decides whether to close. */
  idleMs: 1200,
};
/**
 * Owner (16 Dec), stalk and commit: a fresh archer free to move (its bow
 * lowered) keeps its range by instinct, so a melee fighter stalks it rather
 * than chasing it down, and the turn passes in that dance. Nocking is the
 * archer's commitment, the moment the blade sees its intent (readying above).
 * With the bow lowered the blade commits only when it can catch the archer
 * (never a hopeless charge), and then by:
 * - the stamina gap it reads on the two bodies: a tired archer facing a
 *   fresh blade gets no chance (edgeWeight per unit of the gap in its favour);
 * - its temper: aggression presses harder (aggressionWeight);
 * - its composure: a rattled fighter rushes, a calm one waits
 *   (composureWeight x (0.5 - composure)).
 * Catchable: its run against the archer's backpedal (both at their tired
 * pace) closes the gap to its reach within catchWithinMs.
 * The stamina read is off by up to readError x (1 - insight).
 */
export const STALK_COMMIT = {
  loweredBase: .15, aggressionWeight: 1, edgeWeight: 1, composureWeight: .4,
  catchWithinMs: 2000, readError: .2,
};
/** What the blade reads before committing on an archer whose bow is lowered. */
export interface LoweredRead {
  readonly aggression: number;
  readonly composure: number;
  /** Its stamina share less the archer's, as it reads them (-1..1). */
  readonly staminaEdge: number;
  /** Whether its run catches the archer's backpedal in time (catchMs). */
  readonly catchable: boolean;
}
/** How long its run takes to close `gapMeters` on an archer backing off (ms;
 * Infinity when it cannot gain on it). */
export function catchMs(gapMeters: number, runMps: number, backpedalMps: number): number {
  if (gapMeters <= 0) return 0;
  const gain = runMps - backpedalMps;
  return gain > 0 ? gapMeters / gain * 1000 : Infinity;
}
/** The chance it commits on a lowered bow (0 when it cannot catch it). */
export function loweredCommitChance(r: LoweredRead, config = STALK_COMMIT): number {
  if (!r.catchable) return 0;
  return clamp(config.loweredBase + (r.aggression - .5) * config.aggressionWeight +
    Math.max(0, r.staminaEdge) * config.edgeWeight + (.5 - clamp(r.composure)) * config.composureWeight);
}
/** The archer's stamina as the blade reads it (its insight). */
export const readStamina = (share: number, insight: number, draw: () => number, config = STALK_COMMIT): number =>
  clamp(share + (draw() * 2 - 1) * config.readError * (1 - clamp(insight)));
/** What a melee fighter reads from the archer's bow. */
export type BowRead = "aimed" | "readying" | "lowered";
/** The chance it commits to a charge (before judging the race). */
export const chargeChance = (aggression: number, read: BowRead, config = PURSUIT): number =>
  clamp((read === "aimed" ? config.aimedBase : config.base) + (aggression - .5) * config.aggressionWeight);
/** Whether it judges it arrives before the shot: its arrival against when
 * the shot can leave (ms from now), off by its misjudgement. */
export function judgesInTime(arrivalMs: number, shotInMs: number, insight: number, draw: () => number,
  config = PURSUIT): boolean {
  const error = (draw() * 2 - 1) * config.judgeErrorMs * (1 - clamp(insight));
  return arrivalMs + error <= shotInMs;
}

/** Owner (25 Dec): an opponent staggered, on its knees or on the ground is
 * there to be struck. How often a fighter goes in on it, and how often with
 * its heaviest blow, is its temper; one that does not lets it get up. */
export const ADVANTAGE = {
  press: { base: .3, aggression: .75, conservation: -.2 },
  finish: { base: .1, aggression: .6, conservation: -.1 },
};
export function takesAdvantage(nature: { readonly aggression: number; readonly conservation: number },
  random: () => number): { readonly press: boolean; readonly finish: boolean } {
  const goes = (w: typeof ADVANTAGE.press) =>
    random() < w.base + w.aggression * nature.aggression + w.conservation * nature.conservation;
  return { press: goes(ADVANTAGE.press), finish: goes(ADVANTAGE.finish) };
}
