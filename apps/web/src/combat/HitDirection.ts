/**
 * C6.6 Phase 6 (impact and reactions): a hit reads in the direction of the
 * blow. Before, every hit played a reaction clip picked at random from the
 * weapon's pool (a blow from the left could throw the body to the left),
 * the torso was thrown straight away from the opponent and the knockback
 * pushed along the line between the fighters, whatever the blade did.
 *
 * Now the blow has a direction: the line from the attacker to the target,
 * swung toward the blade's travel at the contact (a cut from the right
 * drives the body to the left), or an arrow's flight. The reaction clip is
 * the one whose own lean (measured on the body: where it throws the head)
 * is nearest that direction; the torso kick and the knockback follow it.
 * The same rules for the hero and the opponent.
 */

export interface Flat {readonly x: number; readonly z: number}

/** Tunable (Phase 6 review). */
export const HIT_DIRECTION_CONFIG = {
  /** Off: the pre-Phase 6 choice (a clip at random, the torso thrown away
   * from the opponent, the knockback along the fighters' line); the log
   * still measures it (review: before and after). */
  enabled: true,
  /** How far the blade's travel swings the blow off the line between the
   * fighters (0: along the line, 1: as much as the line). */
  sweepShare: .8,
  /** A clip that folds the body forward (head dips more than this, m)
   * answers a frontal blow to the body (doubling over), not only a push
   * from behind. */
  foldDropMeters: .15,
  /** A fold's score against a frontal blow (1 would rank it with a clip
   * that is thrown straight back). */
  foldScore: .85,
  /** Leans shorter than this (m) carry no direction: any blow may play them. */
  minLeanMeters: .05,
};

const unit = (x: number, z: number): Flat | null => {
  const l = Math.hypot(x, z);
  return l > 1e-6 ? {x: x / l, z: z / l} : null;
};

/** The blow's direction on the ground (world, unit): from the attacker to
 * the target, swung toward the blade's travel; the travel's part along the
 * line is ignored (a thrust is the line). Null without either. */
export function blowDirection(attacker: Flat, target: Flat, travel: Flat | null,
  share = HIT_DIRECTION_CONFIG.sweepShare): Flat | null {
  const line = unit(target.x - attacker.x, target.z - attacker.z);
  const t = travel ? unit(travel.x, travel.z) : null;
  if (!line) return t;
  if (!t) return line;
  // The travel's part across the line.
  const along = t.x * line.x + t.z * line.z;
  const across = {x: t.x - along * line.x, z: t.z - along * line.z};
  return unit(line.x + across.x * share, line.z + across.z * share) ?? line;
}

/** A world direction in a fighter's own frame (x: its left, z: ahead),
 * the fighter turned `yaw` about up (three.js: facing +z at 0). */
export function toLocal(dir: Flat, yaw: number): Flat {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  return {x: dir.x * c - dir.z * s, z: dir.x * s + dir.z * c};
}
/** The inverse of toLocal. */
export function toWorld(dir: Flat, yaw: number): Flat {
  const c = Math.cos(yaw), s = Math.sin(yaw);
  return {x: dir.x * c + dir.z * s, z: -dir.x * s + dir.z * c};
}

/** Where a reaction clip throws the head, in the fighter's frame (m). */
export interface ReactionLean {readonly x: number; readonly y: number; readonly z: number}

/** How well a clip's lean answers a blow pushing `push` (fighter frame,
 * unit): 1 thrown exactly that way, -1 the opposite. */
export function reactionScore(lean: ReactionLean, push: Flat, config = HIT_DIRECTION_CONFIG, allowFold = true): number {
  const dir = unit(lean.x, lean.z);
  if (!dir || Math.hypot(lean.x, lean.z) < config.minLeanMeters) return 0;
  const score = dir.x * push.x + dir.z * push.z;
  // Doubling over: forward with the head dropping, against a blow from the front.
  // (Only for a blow to the body: a blow to the head snaps it back.)
  const fold = allowFold && lean.z > 0 && lean.y < -config.foldDropMeters;
  return fold ? Math.max(score, -push.z * config.foldScore) : score;
}

/** The candidate that best answers the blow; ties keep the first. */
export function pickReaction<T extends {readonly lean: ReactionLean | null}>(candidates: readonly T[],
  push: Flat, config = HIT_DIRECTION_CONFIG, allowFold = true): {pick: T; score: number} | null {
  let best: {pick: T; score: number} | null = null;
  for (const c of candidates) {
    const score = c.lean ? reactionScore(c.lean, push, config, allowFold) : 0;
    if (!best || score > best.score + 1e-9) best = {pick: c, score};
  }
  return best;
}

/** Every candidate that answers the blow nearly as well as the best one does
 * (`slack`), none that answers it badly (`least`). */
export function fittingReactions<T extends {readonly lean: ReactionLean | null}>(candidates: readonly T[],
  push: Flat, {least, slack}: {readonly least: number; readonly slack: number}, config = HIT_DIRECTION_CONFIG, allowFold = true): T[] {
  const scores = candidates.map(c => c.lean ? reactionScore(c.lean, push, config, allowFold) : 0);
  const from = Math.max(least, Math.max(...scores) - slack);
  return candidates.filter((_, i) => scores[i]! >= from);
}

/** Regions a fold (doubling over) may answer. */
export const FOLD_REGIONS: ReadonlySet<string> = new Set(["torso", "abdomen", "chest", "pelvis"]);

/** The angle between two ground directions (deg, 0..180). */
export function angleDeg(a: Flat, b: Flat): number {
  const ua = unit(a.x, a.z), ub = unit(b.x, b.z);
  if (!ua || !ub) return NaN;
  return Math.acos(Math.max(-1, Math.min(1, ua.x * ub.x + ua.z * ub.z))) * 180 / Math.PI;
}
