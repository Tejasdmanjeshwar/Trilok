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
/** Phase 6: during the hit-stop the attacker holds still while the struck
 * body starts its reaction at this share of real time, so the reaction
 * shows on the contact frame (before: both held, the reaction began 4-5
 * frames after the contact, when the freeze ended). */
export const HIT_STOP_STRUCK_RATE = .35;
/** Phase 6: a struck body glows briefly (emissive, fading out over `ms`),
 * stronger for a heavier blow. */
export const HIT_FLASH = Object.freeze({color: 0xffe2c8, ms: 140,
  strength: Object.freeze({flinch: .05, light: .08, heavy: .14} as Record<HitWeight, number>)});
/** Phase 6: the camera is jolted along the blow (m at the camera; decays
 * at `decay` per second), by the blow's weight. */
export const CAMERA_PUNCH = Object.freeze({decay: 14,
  meters: Object.freeze({flinch: .025, light: .05, heavy: .11} as Record<HitWeight, number>)});
/** Phase 6: a blade that lands on armour bounces: the attacker is shoved
 * back this far (m, over `ms`) and its torso jolted back (deg). */
export const ARMOUR_RECOIL = Object.freeze({meters: .18, ms: 200, deg: 9});
/** Phase 6: a perfect parry and a finishing blow slow the whole fight (game
 * time, so the combat's timing stays true) to `scale` for `ms`. */
export const IMPACT_SLOWMO = Object.freeze({
  perfectParry: Object.freeze({scale: .35, ms: 260, easeMs: 120}),
  finishingBlow: Object.freeze({scale: .25, ms: 520, easeMs: 220}),
});
/** Owner (15 Dec): slow motion is rare, or it breaks the fight's flow. A
 * perfect dodge or parry slows time only for the player (the opponent's
 * defences play at full speed), only against a blade (never an arrow:
 * its flight is too short to read slowed), and at most once every
 * `cooldownMs` of fight. The finishing blow always slows. */
export const SLOW_MOTION_POLICY = Object.freeze({forHeroOnly: true, meleeOnly: true, cooldownMs: 30000});
/** Whether a perfect defence may slow the fight now (SLOW_MOTION_POLICY). */
export function defenceSlowMotionAllowed(who: "hero" | "enemy", ranged: boolean, now: number,
  lastAt: number | null, policy: typeof SLOW_MOTION_POLICY = SLOW_MOTION_POLICY): boolean {
  if (policy.forHeroOnly && who !== "hero") return false;
  if (policy.meleeOnly && ranged) return false;
  return lastAt === null || now - lastAt >= policy.cooldownMs;
}
/** A parried blow: the attacker bounces off, the defender gives ground. */
export const GUARD_FEEL = Object.freeze({recoilMeters: .3, recoilMs: 220, slideMeters: .15, slideMs: 200,
  /** Physics stage 2: the torso jolts (deg) that replace the slides above
   * in the skinned Lab: the striker bounced back, the guard driven in. */
  recoilDeg: 8, guardDeg: 5});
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

/** Phase 6: what a landed blow struck and with what, layered over the
 * weight's impact cue: a blade cuts (a bright noise burst), a kick thuds,
 * an arrow thunks in, armour rings. */
export type ImpactLayer = "flesh_cut" | "flesh_thud" | "arrow_thunk" | "armour_ring";
/** The layers a landed blow plays (the same for both fighters). */
export function impactLayers(hit:{readonly melee:boolean;readonly kick:boolean;readonly armoured:boolean;readonly heavy:boolean}):ImpactLayer[]{
  const layers:ImpactLayer[]=[!hit.melee?"arrow_thunk":hit.kick?"flesh_thud":"flesh_cut"];
  if(hit.armoured)layers.push("armour_ring");
  else if(hit.heavy&&hit.melee&&!hit.kick)layers.push("flesh_thud");
  return layers;
}
