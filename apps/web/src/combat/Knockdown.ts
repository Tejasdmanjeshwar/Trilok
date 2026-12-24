/**
 * Owner (24 Dec): a heavy blow puts a moving body on the ground, and it gets
 * up again. Caught in a roll, the roll breaks into the tumble it was already
 * making; caught at a run, the fall follows from where the blow landed and
 * which way it pushed, with the speed the body had. Standing or walking, a
 * heavy blow staggers as before; only one too strong for the body to step
 * out of (BodyImpact "down"), taken in the body, drops it to its knees. Once
 * a fight at most (KNOCKDOWN.perFight). The same for both fighters.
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
  /** Playback speed: the fall enters at the body's speed, within these
   * (about the clips' own: faster looked comic, owner). */
  rate: {min: .95, max: 1.1},
  /** The share of the clip's own travel the body may cover: less is a fall
   * cut short by the edge or the other body, more a slide. */
  travel: {min: .55, max: 1.15},
  /** Of the running speed, along or against the blow (own frame, cosine). */
  behind: .5,
} as const;

/** How a body lies when the fall ends, and so what gets it up. */
export type Lying = "back" | "side" | "front";
export type FallId = "tumble" | "head" | "side_left" | "side_right" | "legs" | "trip" | "flat" | "swept" | "thrown" | "folded";
export interface Fall {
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
/** Measured on the baked clips: hip height, speed and the way the body faces
 * at both ends (a fall on the back meets the get-up's own first pose). */
export const FALLS: Readonly<Record<FallId, Fall>> = Object.freeze({
  tumble: {clip: "knockdown-running-hit-to-head", from: .45, until: 1.4, ends: "back", mps: 3.5, matched: true, sides: true},
  head: {clip: "knockdown-running-hit-to-head", from: .1, until: 1.4, ends: "back", mps: 3.3, sides: true},
  side_left: {clip: "knockdown-running-hit-to-side", from: .1, until: 1.75, ends: "back", mps: 3.2},
  side_right: {clip: "knockdown-running-hit-to-side-mirror", from: .1, until: 1.75, ends: "back", mps: 3.2},
  legs: {clip: "hit-hit-to-the-legs", from: .1, until: 1.65, ends: "side", mps: 4},
  trip: {clip: "knockdown-tripping", from: .65, until: 1.35, ends: "front", mps: 1.9, sides: true},
  // (Until its legs, thrown up as it lands, are down.)
  flat: {clip: "hit-fall-flat", from: .3, until: 1.85, ends: "front", mps: 3.7},
  swept: {clip: "hit-sweep-fall", from: .65, until: 1.9, ends: "back", mps: .6},
  thrown: {clip: "hit-shoulder-hit-and-fall", from: .5, until: 1.65, ends: "back", mps: 1.2, sides: true},
  // (On its knees by 0.6 s, rising from 1.6 s, up by 2.2 s.)
  folded: {clip: "hit-livershot-knockdown", from: .1, until: 2.25, ends: null, mps: .1, sides: true},
});
export interface GetUp {readonly clip: string; readonly from: number; readonly until: number}
/** Back on the feet, from how the body lies: any of them, never the one
 * shown last (`fresh`). */
export const GET_UPS: Readonly<Record<Lying, readonly GetUp[]>> = Object.freeze({
  back: [{clip: "ual2-laytoidle", from: 0, until: 1.53}, {clip: "ual2-laytoidle-mirror", from: 0, until: 1.53},
    {clip: "getup-getting-up-1", from: .05, until: 1.9}, {clip: "getup-getting-up-1-mirror", from: .05, until: 1.9}],
  side: [{clip: "knockdown-quick-get-up", from: 0, until: 1.66}, {clip: "knockdown-quick-get-up-mirror", from: 0, until: 1.66}],
  front: [{clip: "knockdown-quick-get-up", from: .3, until: 1.66}, {clip: "knockdown-quick-get-up-mirror", from: .3, until: 1.66}],
});
/** The clips a fall can be shown with. */
export const fallClips = (fall: Fall): readonly string[] => fall.sides ? [fall.clip, `${fall.clip}-mirror`] : [fall.clip];
export const KNOCKDOWN_CLIPS: readonly string[] =
  [...new Set([...Object.values(FALLS).flatMap(fallClips), ...Object.values(GET_UPS).flat().map(x => x.clip)])];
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
  if (leg) return along > KNOCKDOWN.behind || speed < FALLS.legs.mps * .8 ? "trip" : "legs";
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
