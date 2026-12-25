/**
 * C6.6 physics stage 1 (owner, 15 Dec): a fighter's body as a mass with
 * limits. How hard it can speed up, brake and turn, and how big a shove it
 * can take, follow from its build (MakeHuman weight and muscle macros, 0..1)
 * and how tired it is (stamina mobility). Movement tracks its plans within
 * these limits (CombatMovementController); blows are judged against the
 * balance limits (combat/BodyImpact). Data, tunable; the same for both
 * fighters.
 *
 * Reference values (adult athletes): sprint starts 5-8 m/s^2, hard stops and
 * cuts 8-12 m/s^2, pivots 400-700 deg/s. A standing body takes a shove of
 * about 0.4 m/s without stepping; up to about 1.3 m/s it recovers in a step
 * or two; beyond that it goes down.
 */
export const BODY_PHYSICS = {
  /** Body mass (kg) across the weight macro, and the share muscle adds. */
  mass: {atLightest: 52, atHeaviest: 118, muscleShare: .12},
  /** Acceleration and braking (m/s^2) for a balanced build, fresh. */
  accel: 8, brake: 11,
  /** Top running speed (m/s) for a balanced build, fresh (a fighter's
   * sprint in kit, not a track sprinter's). */
  topMps: 7,
  /** Turning (deg/s) for a balanced build, fresh. */
  turnDegPerSecond: 560,
  /** Owner (19 Dec: "after a dodge it snaps to face, no transition"): a
   * turn builds up and slows into its stop at this angular acceleration
   * (deg/s^2), like a body pivoting on its feet; at a constant 560 deg/s
   * from a standstill, 110 deg took 0.2 s with the feet left behind. */
  turnAccelDegPerSecond2: 1500,
  /** How much power (muscle less weight, about -0.7..0.5) raises or lowers
   * the limits above, per unit of power. */
  powerGain: .45,
  /** The share of the limits a spent body keeps (scaled in by mobility.speed). */
  tiredShare: .6,
  /** Never below these shares of the fresh, balanced limits. */
  floorShare: .45,
  /** A shove (change of speed, m/s) taken on the feet, recovered with
   * steps, and over which it goes down, for a balanced fresh build. */
  balance: {absorbMps: .45, stepMps: 1.35},
  /** Heavier and stronger bodies stand a shove better (per unit of
   * weight and muscle), a tired one worse (scaled in as for the limits). */
  balanceGain: {weight: .35, muscle: .3},
} as const;

export interface BodyBuild {
  /** MakeHuman macro/weight, 0..1 (0.5 average). */
  readonly weight: number;
  /** MakeHuman macro/muscle, 0..1 (0.5 average). */
  readonly muscle: number;
}

export interface BodyLimits {
  readonly massKg: number;
  /** m/s^2 */
  readonly accel: number;
  /** m/s^2 */
  readonly brake: number;
  /** m/s */
  readonly topMps: number;
  /** rad/s */
  readonly turnRadPerSecond: number;
  /** rad/s^2 */
  readonly turnAccelRadPerSecond2: number;
  /** A change of speed (m/s) under which the feet stay planted. */
  readonly absorbMps: number;
  /** A change of speed (m/s) under which steps recover it; at or above, down. */
  readonly stepMps: number;
}

const clamp01 = (x: number) => Math.max(0, Math.min(1, x));

/** Body mass (kg) of a build. */
export function bodyMassKg(build: BodyBuild, config = BODY_PHYSICS): number {
  const m = config.mass;
  const base = m.atLightest + (m.atHeaviest - m.atLightest) * clamp01(build.weight);
  return base * (1 + m.muscleShare * (clamp01(build.muscle) - .5));
}

/**
 * A body's limits now. `speedShare` is the stamina mobility speed (1
 * fresh, about 0.75 spent): a tired body accelerates, brakes, turns and
 * stands a shove worse.
 */
export function bodyLimits(build: BodyBuild, speedShare = 1, config = BODY_PHYSICS): BodyLimits {
  const power = clamp01(build.muscle) - clamp01(build.weight);
  const tired = config.tiredShare + (1 - config.tiredShare) * clamp01(speedShare);
  const scale = Math.max(config.floorShare, (1 + config.powerGain * power) * tired);
  const stand = Math.max(config.floorShare,
    (1 + config.balanceGain.weight * (clamp01(build.weight) - .5) * 2 +
      config.balanceGain.muscle * (clamp01(build.muscle) - .5) * 2) * tired);
  return {
    massKg: bodyMassKg(build, config),
    accel: config.accel * scale,
    brake: config.brake * scale,
    topMps: config.topMps * scale,
    turnRadPerSecond: config.turnDegPerSecond * Math.PI / 180 * scale,
    turnAccelRadPerSecond2: config.turnAccelDegPerSecond2 * Math.PI / 180 * scale,
    absorbMps: config.balance.absorbMps * stand,
    stepMps: config.balance.stepMps * stand,
  };
}

/** Limits for a body the Lab knows nothing about (balanced build, fresh). */
export const DEFAULT_BODY_LIMITS: BodyLimits = bodyLimits({weight: .5, muscle: .5});

/**
 * One frame of a body turning toward `goal` (rad): its turning speed builds
 * up at `accel` and is braked so it stops on the goal, never over `maxRate`.
 * Returns the new yaw and turning speed (rad/s, + toward larger yaw).
 */
/** How fast (1/s) the last of a turn closes. */
export const TURN_SETTLE_PER_SECOND = 30;
export function turnStep(yaw: number, goal: number, velocity: number, dtSeconds: number,
  maxRate: number, accel: number): {yaw: number; velocity: number} {
  const diff = Math.atan2(Math.sin(goal - yaw), Math.cos(goal - yaw));
  if (dtSeconds <= 0) return {yaw, velocity};
  // The fastest speed from which it can still stop on the goal, judged
  // from where this frame's speed takes it (braking a frame late overshot).
  const ahead = Math.max(0, Math.abs(diff) - Math.abs(velocity) * dtSeconds * (Math.sign(velocity) === Math.sign(diff) ? 1 : 0));
  // The last few degrees close exponentially (`settlePerSecond`), so the
  // turn ends at rest rather than braking from speed to zero in a frame.
  const want = Math.sign(diff) * Math.min(maxRate, Math.sqrt(2 * accel * ahead), TURN_SETTLE_PER_SECOND * ahead);
  const dv = accel * dtSeconds;
  let v = velocity + Math.max(-dv, Math.min(dv, want - velocity));
  let step = v * dtSeconds;
  // Landing on the goal this frame: it stops there.
  if (Math.abs(diff) < 2e-3 || (Math.sign(step) === Math.sign(diff) && Math.abs(step) >= Math.abs(diff))) {
    step = diff; v = 0;
  }
  return {yaw: yaw + step, velocity: v};
}
/** How long (ms) a turn of `rad` takes from a standstill to a stop: the
 * same turn turnStep makes, stepped at 60 Hz. */
export function turnTimeMs(rad: number, maxRate: number, accel: number): number {
  const goal = Math.abs(rad), dt = 1 / 60;
  if (goal <= 0 || accel <= 0 || maxRate <= 0) return 0;
  let yaw = 0, v = 0, frames = 0;
  while (yaw !== goal && frames < 600) { const r = turnStep(yaw, goal, v, dt, maxRate, accel); yaw = r.yaw; v = r.velocity; frames++; }
  return frames * dt * 1000;
}
