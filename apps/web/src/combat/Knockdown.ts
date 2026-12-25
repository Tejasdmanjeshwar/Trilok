import type {BodyCondition} from "./BodyCondition";

/**
 * Owner (24 Dec): a heavy blow puts a moving body on the ground, and it gets
 * up again. Caught in a roll, the roll breaks into the tumble it was already
 * making; caught at a run, the fall follows from where the blow landed and
 * which way it pushed, with the speed the body had. Standing or walking, a
 * heavy blow staggers as before; only one too strong for the body to step
 * out of (BodyImpact "down"), taken in the body, drops it to its knees. Once
 * a fight at most (KNOCKDOWN.perFight). What it has left (`vigour`) decides
 * how it goes down and gets up (owner, 25 Dec): a fresh body rolls through a
 * trip or springs up, a spent or hurt one lies there first and pushes itself
 * up on its hands and knees. The same for both fighters.
 *
 * Data only: which clips, over what part of each, and when.
 */
export const KNOCKDOWN = {
  /** A body crossing the ground faster than this is running (m/s: above a
   * standing guard's own walk, FIGHTER_STATE_RULES.ready). */
  runMps: 2.6,
  /** How often one fighter can be put on the ground in a fight (owner,
   * 24 Dec): after that a heavy blow staggers it. */
  perFight: 1,
  /** Playback speed: the fall enters at the body's speed, within these. The
   * packs' falls are as busy as an attack (175-250 deg/s over the large
   * joints, twice a death's; measured): slower, they carry weight. */
  rate: {min: .74, max: .86},
  /** The share of the clip's own travel the body may cover: less is a fall
   * cut short by the edge or the other body, more a slide. */
  travel: {min: .55, max: 1.3},
  /** Of the running speed, along or against the blow (own frame, cosine). */
  behind: .5,
  /** Getting up with nothing left, and fresh: the clips' speed, and how long
   * the body lies there first (ms). */
  rise: {rate: [.65, .92], lieMs: [1000, 160]},
  /** What takes from it, each in full. */
  drain: {tired: .5, hurt: .4, limp: .3, torso: .25, arm: .1, head: .1},
} as const;

/** What a body has left to get up with: 1 fresh, 0 spent or badly hurt. */
export function vigour(c: BodyCondition): number {
  const d = KNOCKDOWN.drain;
  return Math.max(0, 1 - d.tired * c.tired - d.hurt * c.hurt - d.limp * Math.max(c.limp.left, c.limp.right) -
    d.torso * c.torso - d.arm * Math.max(c.arm.left, c.arm.right) - d.head * c.head);
}
/** How it gets up with that much left. */
export function risePace(left: number): {readonly rate: number; readonly lieMs: number} {
  const at = ([spent, whole]: readonly [number, number]) => spent + (whole - spent) * left;
  return {rate: at(KNOCKDOWN.rise.rate), lieMs: at(KNOCKDOWN.rise.lieMs)};
}
/** A fall or a get-up only a body with that much left shows (0..1). */
interface Needs {readonly vigour?: readonly [number, number]}
/** Those of `options` such a body can show. */
export const able = <T extends Needs>(options: readonly T[], left: number): readonly T[] =>
  options.filter(o => !o.vigour || left >= o.vigour[0] && left <= o.vigour[1]);

/** How a body lies when the fall ends, and so what gets it up. */
export type Lying = "back" | "side" | "front";
export type FallId = "tumble" | "head" | "side_left" | "side_right" | "legs" | "trip" | "flat" | "swept" | "thrown" | "folded";
export interface Fall extends Needs {
  readonly clip: string;
  /** The part of the clip shown (s): from the blow to the body at rest. */
  readonly from: number;
  readonly until: number;
  /** How it lies at the end; null: the clip gets it up itself. */
  readonly ends: Lying | null;
  /** The clip's own speed as it begins (m/s). */
  readonly mps: number;
  /** Entered wherever its hips are turned most like the body's now. */
  readonly matched?: boolean;
  /** Shown as its mirror image as often (the "-mirror" clip). */
  readonly sides?: boolean;
}
/** Rolls with it and comes up running (the running dodge's own roll). */
const ROLL_THROUGH: Fall = {clip: "adventure-falling-to-roll", from: 0, until: 1.4, ends: null, mps: 2.6, vigour: [.7, 1]};
/** Measured on the baked clips: hip height, speed and the way the body faces
 * at both ends (a fall on the back meets the get-up's own first pose). */
export const FALLS: Readonly<Record<FallId, readonly Fall[]>> = Object.freeze({
  tumble: [{clip: "knockdown-running-hit-to-head", from: .45, until: 1.4, ends: "back", mps: 3.5, matched: true, sides: true}],
  head: [{clip: "knockdown-running-hit-to-head", from: .1, until: 1.4, ends: "back", mps: 3.3, sides: true}],
  side_left: [{clip: "knockdown-running-hit-to-side", from: .1, until: 1.75, ends: "back", mps: 3.2}],
  side_right: [{clip: "knockdown-running-hit-to-side-mirror", from: .1, until: 1.75, ends: "back", mps: 3.2}],
  legs: [{clip: "hit-hit-to-the-legs", from: .1, until: 1.65, ends: "side", mps: 4}],
  trip: [{clip: "knockdown-tripping", from: .65, until: 1.35, ends: "front", mps: 1.9, sides: true}, ROLL_THROUGH],
  // (Until its legs, thrown up as it lands, are down.)
  flat: [{clip: "hit-fall-flat", from: .3, until: 1.85, ends: "front", mps: 3.7}, ROLL_THROUGH],
  swept: [{clip: "hit-sweep-fall", from: .65, until: 1.9, ends: "back", mps: .6},
    {clip: "death-falling-back", from: .2, until: 1.7, ends: "back", mps: .6}],
  thrown: [{clip: "hit-shoulder-hit-and-fall", from: .5, until: 1.65, ends: "back", mps: 1.2, sides: true},
    {clip: "getup-stumble-backwards", from: .6, until: 2.35, ends: "back", mps: 1.5}],
  // (On its knees by 0.6 s, rising from 1.6 s, up by 2.2 s.)
  folded: [{clip: "hit-livershot-knockdown", from: .1, until: 2.25, ends: null, mps: .1, sides: true}],
});
export interface GetUp extends Needs {readonly clip: string; readonly from: number; readonly until: number;
  /** Shown faster than authored by this. */
  readonly pace?: number}
/** Back on the feet, from how the body lies: any of them it can still do,
 * never the one shown last (`fresh`). The last two of `front`: up onto the
 * hands and knees, then one foot at a time. */
export const GET_UPS: Readonly<Record<Lying, readonly GetUp[]>> = Object.freeze({
  back: [{clip: "ual2-laytoidle", from: 0, until: 1.53, vigour: [.45, 1]}, {clip: "ual2-laytoidle-mirror", from: 0, until: 1.53, vigour: [.45, 1]},
    {clip: "getup-getting-up-1", from: .05, until: 1.9, vigour: [0, .8]}, {clip: "getup-getting-up-1-mirror", from: .05, until: 1.9, vigour: [0, .8]}],
  side: [{clip: "knockdown-quick-get-up", from: 0, until: 1.66}, {clip: "knockdown-quick-get-up-mirror", from: 0, until: 1.66}],
  front: [{clip: "knockdown-quick-get-up", from: .3, until: 1.66, vigour: [.4, 1]}, {clip: "knockdown-quick-get-up-mirror", from: .3, until: 1.66, vigour: [.4, 1]},
    {clip: "getup-getting-up-2", from: 2.1, until: 5, pace: 1.2, vigour: [0, .55]}, {clip: "getup-getting-up-3", from: 1, until: 4.8, pace: 1.25, vigour: [0, .55]}],
});
/** The clips a fall can be shown with. */
export const fallClips = (fall: Fall): readonly string[] => fall.sides ? [fall.clip, `${fall.clip}-mirror`] : [fall.clip];
export const KNOCKDOWN_CLIPS: readonly string[] =
  [...new Set([...Object.values(FALLS).flat().flatMap(fallClips), ...Object.values(GET_UPS).flat().map(x => x.clip)])];
/** One of `options` other than the one shown last, `roll` in [0, 1). */
export function fresh<T>(options: readonly T[], last: T | undefined, roll: number): T {
  const left = options.length > 1 ? options.filter(o => o !== last) : options;
  return left[Math.min(left.length - 1, Math.floor(roll * left.length))]!;
}

export interface FallCause {
  /** In a roll, upside down or tucked. */
  readonly rolling: boolean;
  /** Its velocity in its own frame (m/s; z ahead). */
  readonly velocity: {readonly x: number; readonly z: number};
  /** Which way the blow pushes, in its own frame (x: its left). */
  readonly push: {readonly x: number; readonly z: number} | null;
  readonly region: string | null | undefined;
  /** The blow is more than the body can step out of (BodyImpact "down"). */
  readonly overwhelms: boolean;
}
/** The fall a heavy blow brings, or null: it staggers on its feet. */
export function fallFor(c: FallCause): FallId | null {
  if (c.rolling) return "tumble";
  const speed = Math.hypot(c.velocity.x, c.velocity.z);
  const push = c.push && Math.hypot(c.push.x, c.push.z) > 1e-6 ? c.push : null;
  const along = push ? push.z / Math.hypot(push.x, push.z) : 0;
  // (Folded over a blow from the front or the side, not one in the back.)
  if (speed <= KNOCKDOWN.runMps) return c.overwhelms && c.region === "torso" && along <= KNOCKDOWN.behind ? "folded" : null;
  if (c.velocity.z < 0) return "thrown";
  const leg = !!c.region?.endsWith("_leg");
  if (leg) return along > KNOCKDOWN.behind || speed < FALLS.legs[0]!.mps * .8 ? "trip" : "legs";
  if (along > KNOCKDOWN.behind) return "flat";
  if (c.region === "head" || c.region === "neck") return "head";
  return push && push.x < 0 ? "side_right" : "side_left";
}
/** With no room for a fall (the other body or the edge close ahead), it goes
 * down on the spot. */
export const fitsRoom = (meters: number, room: number): boolean => room >= meters * KNOCKDOWN.travel.min;
/** How fast a fall plays, and how much of its travel it covers, for a body
 * at `mps`. */
export function fallPace(fall: Fall, mps: number): {readonly rate: number; readonly travel: number} {
  const r = KNOCKDOWN.rate, t = KNOCKDOWN.travel;
  const rate = Math.max(r.min, Math.min(r.max, mps / fall.mps));
  return {rate, travel: Math.max(t.min, Math.min(t.max, mps / (fall.mps * rate)))};
}
