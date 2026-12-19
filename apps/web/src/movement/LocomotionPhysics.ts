import type {BodyLimits} from "./FighterBody";
import {DEFAULT_BODY_LIMITS} from "./FighterBody";

/**
 * Movement rework (owner, 18 Dec: "movement real and natural, without
 * slide"). Walking, running and stepping are limited to what a gait can
 * show: the body speeds up, stops and turns as fast as feet can push and
 * plant, as in the big third-person games, where the capsule's
 * acceleration is authored to the animation set. The athletic limits
 * (BODY_PHYSICS: sprint starts and hard cuts, 8-11 m/s^2) stay for dodges,
 * lunges, evasions and blows, which their own clips show.
 *
 * Reference (gait studies, adult): a walk start reaches pace in about two
 * steps (~2.5-3 m/s^2), a run start ~4-5 m/s^2 over the first steps; a
 * walking stop takes about one step (~3-4 m/s^2), a running stop two or
 * three (~5-6 m/s^2). A curve at speed is limited by the sideways push the
 * planted foot gives (~0.5 g): a sharp change of direction at speed slows,
 * plants and goes (a pivot), it never swings the body round on the spot.
 *
 * Values for a balanced, fresh build; a body's own limits (its build and
 * stamina, BodyLimits) scale them by the same share as its athletic ones.
 */
export const LOCOMOTION_PHYSICS = {
  enabled: true,
  /** Speeding up (m/s^2) at a walk and at a run, blended between their speeds. */
  accel: {walk: 3, run: 4.5},
  /** Slowing down (m/s^2). */
  brake: {walk: 3.5, run: 5.5},
  /** The walk's and the run's speeds (m/s) the blends above go between. */
  walkMps: 1.4, runMps: 4,
  /** Sideways (centripetal) push at speed (m/s^2): turning at speed. */
  lateral: 5,
  /** Below this speed (m/s) the body turns freely (it is stepping round). */
  turnFreeBelowMps: .6,
  /** A desired velocity given by a driver (drive) holds this long (ms)
   * unless given again; then the body brakes to rest. */
  driveHoldMs: 150,
} as const;
export type LocomotionPhysicsConfig = typeof LOCOMOTION_PHYSICS;

export interface LocomotionLimits {
  /** m/s^2 */
  readonly accel: number;
  /** m/s^2 */
  readonly brake: number;
  /** m/s^2: the most sideways push at this speed (Infinity below turnFreeBelowMps). */
  readonly lateral: number;
}

/** The gait's limits at `speed` (m/s) for a body with `limits`. */
export function locomotionLimits(speed: number, limits: BodyLimits = DEFAULT_BODY_LIMITS,
  config: LocomotionPhysicsConfig = LOCOMOTION_PHYSICS): LocomotionLimits {
  const share = Math.max(0, Math.min(1, (Math.abs(speed) - config.walkMps) / Math.max(1e-6, config.runMps - config.walkMps)));
  const scale = limits.accel / Math.max(1e-6, DEFAULT_BODY_LIMITS.accel);
  const brakeScale = limits.brake / Math.max(1e-6, DEFAULT_BODY_LIMITS.brake);
  const accel = (config.accel.walk + (config.accel.run - config.accel.walk) * share) * scale;
  const brake = (config.brake.walk + (config.brake.run - config.brake.walk) * share) * brakeScale;
  return {
    accel: Math.min(limits.accel, accel),
    brake: Math.min(limits.brake, brake),
    lateral: Math.abs(speed) < config.turnFreeBelowMps ? Infinity : config.lateral * scale,
  };
}

/**
 * Limits an acceleration `a` (x, z; m/s^2) for a body moving at `v`
 * (x, z; m/s): along its motion by its speeding up or braking, across it by
 * the sideways push. Returns the limited acceleration.
 */
export function limitLocomotionAccel(ax: number, az: number, vx: number, vz: number,
  lim: LocomotionLimits): {x: number; z: number} {
  const speed = Math.hypot(vx, vz);
  if (speed < 1e-6) {
    const m = Math.hypot(ax, az), cap = lim.accel;
    return m > cap ? {x: ax * cap / m, z: az * cap / m} : {x: ax, z: az};
  }
  const ux = vx / speed, uz = vz / speed;
  let along = ax * ux + az * uz;
  let across = -ax * uz + az * ux;
  along = along >= 0 ? Math.min(along, lim.accel) : Math.max(along, -lim.brake);
  if (Number.isFinite(lim.lateral)) across = Math.max(-lim.lateral, Math.min(lim.lateral, across));
  // The foot's total push is bounded too (the larger of its limits).
  const total = Math.hypot(along, across), cap = Math.max(lim.accel, lim.brake);
  const k = total > cap ? cap / total : 1;
  return {x: (along * ux - across * uz) * k, z: (along * uz + across * ux) * k};
}

/** Movement kinds that are walking, running or stepping (gait-limited).
 * Not "approach": that is a closing run into an attack (a charge), an
 * athletic action like a lunge, with the body's own limits. Gait-limited,
 * the blade's 1.3 m charge took 1.9 s instead of 0.55 and an archer easing
 * back kept out of its reach for the whole turn (owner's log, 19 Dec). */
export function isLocomotionKind(kind: string | undefined): boolean {
  return kind === "retreat" || kind === "step";
}
