/**
 * Stamina: a fighter's physical reserve for the whole fight, apart from
 * Energy (which pays for actions, turn by turn). Running, escaping,
 * dodging, swings (a heavy strike most) and held draws spend it; standing still it comes
 * back, slowly. Spent, it never stops an action: it slows the body (its
 * runs and escapes, how far a dodge carries, how long it takes to be ready
 * to defend again), and the body shows it (laboured breathing, a stoop).
 *
 * Owner (24 Dec): stamina belongs to the character, never to the weapon in
 * its hands. The reserve comes from its endurance (a trait of its skill
 * tier, varied per fighter), its build and its body (muscle, age); its body
 * also sets what each effort costs it. It comes back fast in a fresh
 * fighter, and slower as wounds and the fight's work add up. All data; the
 * same rules for every fighter.
 */
const clamp = (v: number, a = 0, b = 1): number => Math.min(b, Math.max(a, v));

export type StaminaBuild = "tank" | "balanced" | "nimble";
/** The body's own part, each 0-1 (the character's macros: .5 is average;
 * an age of .5 is 25 years, 1 is 90). */
export interface Physique { readonly muscle: number; readonly weight: number; readonly age: number }
export const AVERAGE_PHYSIQUE: Physique = { muscle: .5, weight: .5, age: .5 };
/** What an effort is, for its cost to this body and the breath after it. */
export type Effort = "run" | "dodge" | "jump" | "swing" | "heavy" | "draw" | "guard" | "surge";

export const STAMINA = {
  /** The reserve (points) at endurance 0 and 1. */
  reserve: { atZero: 40, atOne: 100 },
  /** Added to endurance (then kept in 0-1). */
  nudge: {
    build: { tank: .05, balanced: 0, nimble: -.05 } as Readonly<Record<StaminaBuild, number>>,
    /** By how far the muscle is from average, and by the years past 25. */
    muscle: .2, age: -.3,
  },
  /** Moving the body costs a heavy one more; swinging and drawing cost a
   * strong one less (share per unit from average). */
  physique: { carry: .4, strength: -.4 },
  cost: {
    /** Per metre covered faster than walkFreeMps (a run, an escape, a
     * pursuit); footwork and circling at a walk are free. */
    runPerMeter: 1.8, walkFreeMps: 2.6,
    /** Per metre of a dodge (a burst). */
    dodgePerMeter: 5,
    /** A melee blow, by what it intends (combat melee-intents); a heavy
     * strike is the costly one. */
    swing: { slash: 2, thrust: 2, kick: 2, feint: 1, counter: 2, guard: 0, heavy_strike: 7 } as Readonly<Record<string, number>>,
    /** A blow with no intent in its data. */
    swingDefault: 2,
    /** Each second a drawn bow is held. */
    drawHeldPerSecond: 4,
    /** Owner (16 Dec): an arrow loosed (the nock and the draw of a war
     * bow): a slash's price, so a fight of shots tires the archer too. */
    shot: 2,
    /** Owner (16 Dec): per metre backed away from a blade at any pace (a
     * backpedal or a strafe under threat is work, unlike a walk forward).
     * 1.2 drained the owner's archer to 0 in a 58 s fight (16 Dec). */
    backPerMeter: .6,
  },
  recovery: {
    /** Points a second, standing, at endurance 0 and 1, by a fresh and
     * unhurt fighter (24 Dec: .8-2.4 gave almost nothing back: 80 points
     * were gone in 50 s, whatever the fighter did). */
    perSecond: { atZero: 4, atOne: 8 },
    /** The breath starts to come back this long after each effort (ms). */
    afterMs: { run: 700, dodge: 900, jump: 900, swing: 900, heavy: 1400, draw: 700, guard: 600, surge: 1500 } as Readonly<Record<Effort, number>>,
    /** How much of the rate wounds take (at all health lost), and the work
     * of a long fight (at `wornAt` times the reserve spent). */
    woundLoss: .7, wearLoss: .4, wornAt: 4,
  },
  effect: {
    /** Tiredness starts below this share of the reserve and is total at 0. */
    fromShare: .5,
    /** Spent: speed and dodge distance fall to these shares, the time to
     * be ready again grows to this multiple. */
    spent: { speed: .7, dodgeDistance: .6, recoveryTime: 1.6 },
  },
};
export type StaminaConfig = typeof STAMINA;

/** Endurance after its build and body (0-1). */
export function effectiveEndurance(endurance: number, build: StaminaBuild, body: Physique = AVERAGE_PHYSIQUE,
  config: StaminaConfig = STAMINA): number {
  const n = config.nudge;
  return clamp(endurance + (n.build[build] ?? 0) + n.muscle * (body.muscle - .5) + n.age * Math.max(0, body.age - .5));
}
/** How much of an effort's price this body pays. */
export function bodyCostShare(effort: Effort, body: Physique, config: StaminaConfig = STAMINA): number {
  const p = config.physique;
  return effort === "run" || effort === "dodge" || effort === "jump" ? 1 + p.carry * (body.weight - .5)
    : effort === "surge" ? 1 : 1 + p.strength * (body.muscle - .5);
}
/** How much one exertion costs (points). */
export const runCost = (meters: number, speedMps: number, config: StaminaConfig = STAMINA): number =>
  speedMps > config.cost.walkFreeMps ? Math.max(0, meters) * config.cost.runPerMeter : 0;
export const dodgeCost = (meters: number, config: StaminaConfig = STAMINA): number =>
  Math.max(0, meters) * config.cost.dodgePerMeter;
export const swingCost = (intent: string | undefined, config: StaminaConfig = STAMINA): number =>
  (intent !== undefined ? config.cost.swing[intent] : undefined) ?? config.cost.swingDefault;
export const shotCost = (config: StaminaConfig = STAMINA): number => config.cost.shot;
/** Ground covered backing away from a blade: at least backPerMeter, a run's
 * price when it is faster than a walk. */
export const backCost = (meters: number, speedMps: number, config: StaminaConfig = STAMINA): number =>
  Math.max(runCost(meters, speedMps, config), Math.max(0, meters) * config.cost.backPerMeter);
export const drawHeldCost = (ms: number, config: StaminaConfig = STAMINA): number =>
  Math.max(0, ms) / 1000 * config.cost.drawHeldPerSecond;

/** Mobility as tiredness allows: multiply speeds and dodge distances by
 * speed and dodgeDistance, recovery times by recoveryTime. */
export interface Mobility { readonly speed: number; readonly dodgeDistance: number; readonly recoveryTime: number }

/** How tired (0 fresh to 1 spent) at this share of the reserve. */
export function fatigueAt(share: number, config: StaminaConfig = STAMINA): number {
  const from = config.effect.fromShare;
  return from > 0 ? clamp((from - clamp(share)) / from) : 0;
}
export function mobilityAt(fatigue: number, config: StaminaConfig = STAMINA): Mobility {
  const f = clamp(fatigue), s = config.effect.spent;
  return { speed: 1 - f * (1 - s.speed), dodgeDistance: 1 - f * (1 - s.dodgeDistance), recoveryTime: 1 + f * (s.recoveryTime - 1) };
}

/** One fighter's reserve through a fight. */
export class StaminaPool {
  readonly max: number;
  private points: number;
  private restsFrom = -Infinity;
  private worked = 0;
  constructor(readonly endurance: number, readonly config: StaminaConfig = STAMINA) {
    const r = config.reserve;
    this.max = r.atZero + (r.atOne - r.atZero) * clamp(endurance);
    this.points = this.max;
  }
  get current(): number { return this.points; }
  get share(): number { return this.max > 0 ? this.points / this.max : 0; }
  get fatigue(): number { return fatigueAt(this.share, this.config); }
  get mobility(): Mobility { return mobilityAt(this.fatigue, this.config); }
  /** Spends `points` (never below 0: an action is never stopped). */
  spend(points: number, now: number, effort: Effort = "swing"): void {
    if (!(points > 0)) return;
    this.points = Math.max(0, this.points - points);
    this.worked += points;
    this.restsFrom = Math.max(this.restsFrom, now + this.config.recovery.afterMs[effort]);
  }
  /** Points a second it gets back standing: fast while fresh, less with the
   * health it has lost (`wounds`, 0-1) and the work of the fight so far. */
  recoveryRate(wounds = 0): number {
    const r = this.config.recovery, p = r.perSecond;
    return (p.atZero + (p.atOne - p.atZero) * clamp(this.endurance)) * (1 - r.woundLoss * clamp(wounds)) *
      (1 - r.wearLoss * clamp(this.worked / (r.wornAt * this.max)));
  }
  /** Standing for `dtMs` up to `now`: it comes back once the last effort's
   * breath is caught, at `share` of its rate (a stroll, a stance). */
  rest(dtMs: number, now: number, share = 1, wounds = 0): void {
    const since = now - this.restsFrom;
    if (since <= 0 || !(dtMs > 0)) return;
    this.points = Math.min(this.max, this.points + Math.max(0, share) * this.recoveryRate(wounds) * Math.min(dtMs, since) / 1000);
  }
  reset(): void { this.points = this.max; this.restsFrom = -Infinity; this.worked = 0; }
}
