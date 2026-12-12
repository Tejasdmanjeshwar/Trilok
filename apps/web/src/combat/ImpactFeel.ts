import type {HitWeight} from "./HitReactions";

/**
 * Impact feel (owner, 11 Dec: "the target stands there without feeling the
 * pushback; there should be feel and weight, a reaction by both attacker
 * and target"). What a landed blow does to both bodies, by its weight, as
 * data:
 *
 *   knockbackMeters  the target is driven back along the blow's line
 *   knockbackMs      over this long, fast out then settling (ease-out)
 *   hitStopMs        both fighters freeze on contact (the blow "connects")
 *   shake            camera shake added at the contact
 *   followMeters     the attacker drives through into the space it opened
 *
 * A guarded blow (parry) pushes both apart: the attacker recoils off the
 * guard, the defender slides back on its feet.
 */
export interface ImpactFeel {
  readonly knockbackMeters: number;
  readonly knockbackMs: number;
  readonly hitStopMs: number;
  readonly shake: number;
  readonly followMeters: number;
}
export const IMPACT_FEEL: Readonly<Record<HitWeight, ImpactFeel>> = Object.freeze({
  flinch: {knockbackMeters: .08, knockbackMs: 140, hitStopMs: 45, shake: .05, followMeters: 0},
  light: {knockbackMeters: .32, knockbackMs: 220, hitStopMs: 75, shake: .1, followMeters: .12},
  heavy: {knockbackMeters: .8, knockbackMs: 360, hitStopMs: 115, shake: .2, followMeters: .25},
});
/** A parried blow: the attacker bounces off, the defender gives ground. */
export const GUARD_FEEL = Object.freeze({recoilMeters: .3, recoilMs: 220, slideMeters: .15, slideMs: 200});
/** An arrow carries less into the body than a blade (a share of the above). */
export const RANGED_FEEL_SHARE = .55;
/** The knockback stays this far inside the arena's edge (m). */
export const KNOCKBACK_EDGE_METERS = .6;

/** Where a knockback ends: along the line from the attacker, kept inside the
 * arena (shortened, never turned). */
export function knockbackTarget(from: {x: number; z: number}, target: {x: number; z: number},
  meters: number, arenaRadius: number): {x: number; z: number} {
  let dx = target.x - from.x, dz = target.z - from.z;
  const length = Math.hypot(dx, dz) || 1;
  dx /= length; dz /= length;
  let d = meters;
  const limit = arenaRadius - KNOCKBACK_EDGE_METERS;
  for (let i = 0; i < 12 && d > 0; i++) {
    if (Math.hypot(target.x + dx * d, target.z + dz * d) <= limit) break;
    d *= .7;
    if (d < .02) d = 0;
  }
  return {x: target.x + dx * d, z: target.z + dz * d};
}
