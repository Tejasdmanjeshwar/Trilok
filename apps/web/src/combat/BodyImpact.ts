import type {MeleePropId} from "../studio/StudioMeleeProps";
import type {BodyLimits} from "../movement/FighterBody";

/**
 * C6.6 physics stage 2 (owner, 15 Dec): a blow is an impulse. What it does
 * to the struck body follows from its size against the body's mass and
 * balance (FighterBody), not from a fixed knockback per hit weight:
 *
 *   impulse = (weapon mass + the body coupled behind it) x swing speed x transfer
 *           + the attacker's run-up momentum share
 *   change of speed = impulse / struck body mass
 *
 * Under the body's absorb limit the feet stay planted: an in-place reaction
 * (no slide). Up to its step limit it recovers with steps the way it was
 * pushed: a stepping reaction clip carries the body on its own feet.
 * Beyond it would go down (no rules state for a downed fighter yet: shown
 * as the largest stagger, and logged). Data, tunable; the same for both.
 *
 * Reference values: sword 1.1-1.4 kg, one-hand axe and mace 1-1.6 kg,
 * two-hand axe 2-3 kg, longsword/greatsword 2-3 kg, war hammer about 3 kg,
 * the gada 5-8 kg; swing speeds at the striking point 8-15 m/s (lighter is
 * faster); an edge cutting in passes on less of its momentum than a blunt
 * head. A kick: about a sixth of body mass at 5-8 m/s, nearly all passed on.
 */
export interface WeaponImpact {readonly massKg: number; readonly swingMps: number; readonly transfer: number}

export const BODY_IMPACT = {
  /** `guard`: how well the weapon parries for its mass. A sword's crossguard
   * and even balance set 1. A head-heavy weapon hits hard and is slow to
   * bring across, so its mass must not make it the best guard. */
  weapons: {
    sword: {guard: 1, gyrationM: 0.39, massKg: 1.2, swingMps: 13, transfer: .6},
    "hand-axe": {guard: .85, gyrationM: 0.25, massKg: 1.0, swingMps: 12, transfer: .7},
    mace: {guard: .85, gyrationM: 0.3, massKg: 1.5, swingMps: 11, transfer: 1},
    "battle-axe": {guard: .9, gyrationM: 0.39, massKg: 2.5, swingMps: 10, transfer: .7},
    greatsword: {guard: 1, gyrationM: 0.52, massKg: 2.8, swingMps: 11, transfer: .6},
    "war-hammer": {guard: .8, gyrationM: 0.41, massKg: 3, swingMps: 9.5, transfer: 1},
    gada: {guard: .65, gyrationM: 0.49, massKg: 6, swingMps: 8, transfer: 1},
  } as Readonly<Record<MeleePropId, WeaponImpact & {readonly gyrationM:number;readonly guard:number}>>,
  /** A kick: the leg's mass (kg), its speed at the foot, all passed on. */
  kick: {massKg: 10, swingMps: 7, transfer: 1} as WeaponImpact,
  /** An arrow: light and fast, mostly stopped in the body. */
  arrow: {massKg: .07, swingMps: 55, transfer: .8} as WeaponImpact,
  /** Body mass behind the blow (kg) by how committed it is: a light cut
   * is the arm, a heavy one the shoulders and hips. */
  coupledKg: {flinch: .5, light: 1.5, heavy: 4},
  /** The share of a run-up's momentum (attacker mass x speed) the blow
   * carries into the body. */
  runUpShare: .12,
  /** How far a stepping reaction carries the body: its clip's own travel,
   * from this share (at the absorb limit) to this share (at the step limit),
   * so the feet still read as the clip's steps. */
  stepShare: {min: .75, max: 1.25},
} as const;

export type ImpactClass = "absorb" | "step" | "down";
export interface BodyImpactResult {
  /** N s */
  readonly impulse: number;
  /** Change of the struck body's speed (m/s). */
  readonly deltaMps: number;
  readonly kind: ImpactClass;
  /** For a step, the share of the stepping clip's travel to cover. */
  readonly stepShare: number;
}

/** The impulse of a blow (N s). */
export function blowImpulse(weapon: WeaponImpact, weight: "flinch" | "light" | "heavy",
  runUp?: {readonly attackerKg: number; readonly mps: number}, config = BODY_IMPACT): number {
  const coupled = weapon === config.arrow ? 0 : config.coupledKg[weight];
  const swing = (weapon.massKg + coupled) * weapon.swingMps * weapon.transfer;
  const carried = runUp ? Math.max(0, runUp.attackerKg * runUp.mps * config.runUpShare) : 0;
  return swing + carried;
}

/** What an impulse does to a body with these limits. */
export function bodyImpact(impulse: number, limits: BodyLimits, config = BODY_IMPACT): BodyImpactResult {
  const deltaMps = Math.max(0, impulse) / Math.max(1, limits.massKg);
  const kind: ImpactClass = deltaMps < limits.absorbMps ? "absorb" : deltaMps < limits.stepMps ? "step" : "down";
  const span = Math.max(1e-6, limits.stepMps - limits.absorbMps);
  const k = Math.max(0, Math.min(1, (deltaMps - limits.absorbMps) / span));
  const stepShare = kind === "absorb" ? 0 : kind === "down" ? config.stepShare.max
    : config.stepShare.min + (config.stepShare.max - config.stepShare.min) * k;
  return {impulse, deltaMps, kind, stepShare};
}

/**
 * The stepping reaction: a clip whose own feet carry the body back (the
 * hit pack's "receiving an uppercut": three steps back, 1.13 m, standing).
 * Played from `fromSeconds`, its travel curve carries the root.
 */
/** Owner (15 Dec): a step reaction needs this share of its step free
 * behind the body (the arena's edge); with less it is taken in place (it
 * stepped 0.05 m on a clip whose feet go back 1.1 m). */
export const STEP_ROOM_SHARE = .5;
export const STEP_REACTION = {clipId: "hit-receiving-an-uppercut", fromSeconds: 0} as const;
