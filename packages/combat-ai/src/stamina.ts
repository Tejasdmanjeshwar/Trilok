/**
 * Stamina: a fighter's physical reserve for the whole fight, apart from
 * Energy (which pays for actions, turn by turn). Running, escaping,
 * dodging, swings (a heavy strike most) and held draws spend it; standing still it comes
 * back, slowly. Spent, it never stops an action: it slows the body (its
 * runs and escapes, how far a dodge carries, how long it takes to be ready
 * to defend again), and the body shows it (laboured breathing, a stoop).
 *
 * The reserve comes from the fighter's endurance (a capability trait),
 * nudged by its build and its training: a melee fighter's is greater than
 * an archer's, so a skilled melee fighter outlasts one in a long close
 * fight. All data; the same rules for every fighter.
 */
const clamp = (v: number, a = 0, b = 1): number => Math.min(b, Math.max(a, v));

export type StaminaBuild = "tank" | "balanced" | "nimble";
/** What it trained with: melee only, a bow only, or both. */
export type StaminaDiscipline = "melee" | "mixed" | "ranged";

export const STAMINA = {
  /** The reserve (points) at endurance 0 and 1. */
  reserve: { atZero: 40, atOne: 100 },
  /** Added to endurance (then kept in 0-1). */
  nudge: {
    build: { tank: .05, balanced: 0, nimble: -.05 } as Readonly<Record<StaminaBuild, number>>,
    discipline: { melee: .12, mixed: 0, ranged: -.12 } as Readonly<Record<StaminaDiscipline, number>>,
  },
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
    /** Points a second, standing, at endurance 0 and 1. */
    perSecond: { atZero: .8, atOne: 2.4 },
    /** It starts this long after the last exertion (ms). */
    afterMs: 1500,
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

/** Endurance after its build and training (0-1). */
export function effectiveEndurance(endurance: number, build: StaminaBuild, discipline: StaminaDiscipline,
  config: StaminaConfig = STAMINA): number {
  return clamp(endurance + (config.nudge.build[build] ?? 0) + (config.nudge.discipline[discipline] ?? 0));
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
  private lastExertion = -Infinity;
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
  spend(points: number, now: number): void {
    if (!(points > 0)) return;
    this.points = Math.max(0, this.points - points);
    this.lastExertion = now;
  }
  /** Standing for `dtMs` up to `now`: it comes back after afterMs, at
   * `share` of its rate (a stance: catching its breath, on its toes). */
  rest(dtMs: number, now: number, share = 1): void {
    const since = now - this.lastExertion - this.config.recovery.afterMs;
    if (since <= 0 || !(dtMs > 0)) return;
    const p = this.config.recovery.perSecond;
    const rate = p.atZero + (p.atOne - p.atZero) * clamp(this.endurance);
    this.points = Math.min(this.max, this.points + Math.max(0, share) * rate * Math.min(dtMs, since) / 1000);
  }
  reset(): void { this.points = this.max; this.lastExertion = -Infinity; }
}
