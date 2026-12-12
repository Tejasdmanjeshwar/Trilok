import * as THREE from "three";

/**
 * C6.6 Phase 2: a strike's line, read from the blade itself, and the dodge
 * it calls for. Shared by every fighter (the player's and the opponent's
 * dodges are chosen the same way).
 */

/** How long before the strike the tip's motion is read (s). */
export const STRIKE_LINE_LEAD_SECONDS = .1;
/** How long after the strike marker the swing is still read (s). */
export const STRIKE_LINE_FOLLOW_SECONDS = .1;

/** A sweep moves mostly across (or rises), an overhead mostly down, a
 * thrust mostly ahead. */
export type StrikeLineKind = "sweep" | "overhead" | "thrust";

export interface StrikeLine {
  readonly kind: StrikeLineKind;
  /** The tip's motion over the lead, in the attacker's frame (x its left,
   * y up, z ahead; m). */
  readonly motion: readonly [number, number, number];
  /** The tip at the strike, in the attacker's frame (m). */
  readonly tip: readonly [number, number, number];
  /** When the strike comes in the motion's chain (s). */
  readonly atSeconds: number;
}

/** Tunable: how much of a forward-moving strike must be downward to read
 * as an overhead (a chop) rather than a thrust. */
export const STRIKE_LINE_CONFIG = {chopDownShare: .5};

export function classifyStrikeLine(motion: THREE.Vector3, tip: THREE.Vector3, atSeconds: number): StrikeLine {
  const across = Math.max(Math.abs(motion.x), Math.max(0, motion.y));
  const down = Math.max(0, -motion.y), ahead = Math.max(0, motion.z);
  // A chop comes forward as it falls: a downward share of at least
  // STRIKE_LINE_CONFIG.chopDownShare of its forward motion makes it an
  // overhead, not a thrust (the axe's downward chop read as a thrust in
  // the owner's log, 11 Dec). A thrust stays level.
  const kind: StrikeLineKind = down > across && down >= ahead * STRIKE_LINE_CONFIG.chopDownShare ? "overhead" :
    ahead > across && ahead > down ? "thrust" : "sweep";
  const r = (v: number) => Math.round(v * 1000) / 1000;
  return {kind, motion: [r(motion.x), r(motion.y), r(motion.z)], tip: [r(tip.x), r(tip.y), r(tip.z)], atSeconds};
}

/**
 * C6.6 Phase 5: a strike's line from the tip's path (points in order, in
 * the attacker's frame), the same rule for the swing to come and for what a
 * defender has seen. Summed along the path: a sweep turns about the
 * attacker (its arc around him, plus any rise), an overhead falls, a
 * thrust reaches out without turning. Read from the direction between two
 * points, a sweep coming round from the attacker's back read as a thrust
 * and the axe's downward chop as a sweep (measured 12 Dec).
 */
export function classifyStrikePath(path: readonly THREE.Vector3[], tip: THREE.Vector3, atSeconds: number,
  config = STRIKE_LINE_CONFIG): StrikeLine {
  let across = 0, down = 0, out = 0;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1]!, b = path[i]!;
    const r0 = Math.hypot(a.x, a.z), r1 = Math.hypot(b.x, b.z);
    // Its turn about the attacker, as distance at the outer radius (a path
    // straight over the head, behind to front, turns none).
    across += Math.abs(a.x * b.z - a.z * b.x) / Math.max(r0, r1, 1e-6) + Math.max(0, b.y - a.y);
    down += Math.max(0, a.y - b.y);
    out += Math.max(0, r1 - r0);
  }
  const kind: StrikeLineKind = down > across && down >= out * config.chopDownShare ? "overhead" :
    out > across && out > down ? "thrust" : "sweep";
  const m = path.length ? path[path.length - 1]!.clone().sub(path[0]!) : new THREE.Vector3();
  const r = (v: number) => Math.round(v * 1000) / 1000;
  return {kind, motion: [r(m.x), r(m.y), r(m.z)], tip: [r(tip.x), r(tip.y), r(tip.z)], atSeconds};
}

/** A sweep is answered by stepping back; an overhead or a thrust by
 * stepping back off its line (planDodge): the split a read must get right. */
export const sweepOrStraight = (kind: StrikeLineKind): "sweep" | "straight" => kind === "sweep" ? "sweep" : "straight";

/** Tunable: how the dodge answers each line. */
export const DODGE_DIRECTION_CONFIG = {
  /** A sideways share mixed into the backward dodge away from an overhead
   * or a thrust (0 = straight back, 1 = 45 degrees). The back share keeps
   * the dodge's full clearance: the distance grows to keep it. */
  sideWeight: .5,
  /** A tip within this distance of the centre line (m) is treated as
   * straight on: the dodge then goes to the side with more room. */
  centreMeters: .08,
};

export type DodgeWay = "back" | "back-left" | "back-right" | "left" | "right";

export interface DodgePlan {
  readonly way: DodgeWay;
  /** Unit direction on the ground (world). */
  readonly away: THREE.Vector3;
  /** Distance scale for the back share to keep its clearance. */
  readonly distanceScale: number;
}

/**
 * The dodge for what comes. `toward`: unit ground vector from the defender
 * to the attacker. `bladeSide`: the strike's tip across the line between
 * them, + on the defender's left (m), or null if unknown. `room(dir)`:
 * whether a step that way stays in the arena.
 */
export function planDodge(kind: StrikeLineKind | "ranged" | null, toward: THREE.Vector3,
  bladeSide: number | null, room: (away: THREE.Vector3) => boolean,
  config = DODGE_DIRECTION_CONFIG,
  /** Escape room (m) a dodge that way leaves for the next one; with it, an
   * arrow is dodged to the roomier side and a sweep, when straight back
   * would corner it, back on a diagonal toward open ground. */
  space?: (away: THREE.Vector3) => number, needMeters = 4): DodgePlan {
  const back = toward.clone().setY(0).normalize().negate();
  const left = new THREE.Vector3(-back.z, 0, back.x); // the defender's left (facing the attacker)
  const pick = (preferLeft: boolean, ways: [DodgeWay, DodgeWay], dir: (sign: number) => THREE.Vector3, scale: number): DodgePlan => {
    const first = preferLeft ? 1 : -1;
    for (const sign of [first, -first]) {
      const away = dir(sign);
      if (room(away)) return {way: sign > 0 ? ways[0] : ways[1], away, distanceScale: scale};
    }
    return {way: "back", away: back, distanceScale: 1};
  };
  const side = bladeSide === null || Math.abs(bladeSide) < config.centreMeters ? null : bladeSide;
  if (kind === "ranged") {
    // Stepping back keeps you on an arrow's line: sideways.
    const roomier = space ? space(left) >= space(left.clone().negate()) : Math.random() < .5;
    return pick(side === null ? roomier : side < 0, ["left", "right"],
      sign => left.clone().multiplyScalar(sign), 1);
  }
  if (kind === "overhead" || kind === "thrust") {
    // Back out of reach and off the blade's line, away from its side.
    const w = Math.max(0, config.sideWeight);
    const preferLeft = side === null ? room(left.clone().multiplyScalar(1)) : side < 0;
    return pick(preferLeft, ["back-left", "back-right"],
      sign => back.clone().addScaledVector(left, sign * w).normalize(), Math.hypot(1, w));
  }
  // A sweep covers the side: straight back, out of its reach; cornered,
  // back on a diagonal toward the open side (the same back share).
  if (space && space(back) < needMeters) {
    const w = Math.max(0, config.sideWeight);
    const diag = (sign: number) => back.clone().addScaledVector(left, sign * w).normalize();
    const better = space(diag(1)) >= space(diag(-1)) ? 1 : -1;
    if (space(diag(better)) > space(back) && room(diag(better)))
      return {way: better > 0 ? "back-left" : "back-right", away: diag(better), distanceScale: Math.hypot(1, w)};
  }
  return {way: "back", away: back, distanceScale: 1};
}

/**
 * C6.6 Phase 5: the strike as a defender can read it now, from the weapon's
 * visible pose and its path over the last moments (its tip in the
 * attacker's frame: x its left, y up, z ahead), not from the swing still to
 * come. A blade moving in front of the attacker is read by its path
 * (classifyStrikePath); one drawn back behind him or out to a side will
 * come round (a sweep); one raised high and well ahead comes down (an
 * overhead); one cocked over the head swings round (a sweep); otherwise it
 * comes straight on (a thrust). A misread is the defender's own.
 */
export const VISIBLE_READ_CONFIG = {
  /** Tip this far to a side of the attacker's centre line reads as a sweep (m). */
  sideMeters: .45,
  /** Tip above this share of the attacker's height is raised. */
  raisedShare: .85,
  /** A raised tip at least this far ahead reads as an overhead (m). */
  aheadMeters: .5,
  /** Tip this far behind the attacker is drawn back (m). */
  behindMeters: .2,
  /** How much of the weapon's recent motion a defender reads (ms). */
  motionMs: 100,
  /** A path at least this long (m) in front is read by how it moves. */
  pathMeters: .25,
};
export function readVisibleStrike(tip: THREE.Vector3, heightMeters: number,
  path: readonly THREE.Vector3[] = [], config = VISIBLE_READ_CONFIG): StrikeLineKind {
  let length = 0;
  for (let i = 1; i < path.length; i++) length += path[i]!.distanceTo(path[i - 1]!);
  const drawnBack = tip.z < -config.behindMeters;
  if (!drawnBack && length >= config.pathMeters) return classifyStrikePath(path, tip, 0).kind;
  if (drawnBack || Math.abs(tip.x) >= config.sideMeters) return "sweep";
  if (tip.y >= heightMeters * config.raisedShare) return tip.z >= config.aheadMeters ? "overhead" : "sweep";
  return "thrust";
}
