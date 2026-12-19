/**
 * Owner (16 Dec): spacing between a bow and a blade is continuous and
 * reactive. The archer keeps its distance as long as its stamina allows,
 * in both turns; the blade closes the gap tactically (outside its reach:
 * the commit itself is the stalk-and-commit rule). Neither moves in step
 * with the other: each looks again after its own reaction time with some
 * variance, and pauses a varying moment after each move, so they start and
 * stop as people do, never as if tied together.
 *
 * Pure: the caller (the Lab) supplies the situation and plays the move.
 * The same rules for the player's fighter and the opponent.
 */
export const SPACING = {
  /** Each look comes this long after the last one ends: its reaction time
   * times a factor drawn in [min, max] (no two looks are in step). */
  lookFactor: {min: .7, max: 1.6},
  /** After a move, it holds still for a moment drawn in [min, max] (ms):
   * longer for a calm fighter, shorter for an aggressive one. Movement
   * rework (owner, 18 Dec): at least a settled moment (was 120 ms: it
   * stopped and set off again within a step, a stutter no gait can show). */
  pauseMs: {min: 400, max: 900},
  archer: {
    /** It wants the blade at least this far (m) and is at ease beyond it. */
    preferMeters: 6.5,
    /** Below this stamina share it stops keeping range (it must dodge). */
    minShare: .25,
    /** A move covers this much (m), more the closer the blade is. Owner
     * (16 Dec): a bow is light; the archer moves a lot (1.3-1.5 m steps
     * read as lifeless). */
    stepMeters: {min: 1.8, max: 3.5},
    /** Owner (16 Dec): it looks again this far through a move (share of its
     * travel) and goes straight on into the next at the pace it has, never
     * stopping dead between moves; at ease, it pauses as anyone does. */
    chainAtShare: .7,
    /** The share of its moves that arc to a side rather than back straight
     * (and how far off straight back, deg). */
    arcShare: .55, arcDeg: 40,
    /** Its pace as a share of its backpedal's top (ESCAPE pace). */
    paceShare: {calm: .85, urgent: 1},
  },
  blade: {
    /** It closes to this far outside its reach (m); the commit is a charge. */
    outsideReachMeters: .5,
    /** Below this stamina share it stops closing in (it waits its turn). */
    minShare: .3,
    /** A move covers this much (m), more for an aggressive fighter. */
    stepMeters: {min: .8, max: 2},
    /** Off the line an arrow would fly (deg), toward a side. */
    offLineDeg: 25,
    /** Its pace (m/s) at aggression 0 and 1 (a walk to a jog), before its
     * weapon's pace and tiredness. */
    paceMps: {calm: 2.2, eager: 3.6},
    /** Movement rework (owner, 18 Dec): with more gap to close than this
     * move covers, it looks again this far through the move (share of its
     * travel) and walks straight on into the next at its pace, on the same
     * side of the line (it stopped dead after every 0.8-2 m step and
     * zig-zagged side to side). */
    chainAtShare: .7,
  },
};
export type SpacingConfig = typeof SPACING;

const clamp = (v: number, a = 0, b = 1): number => Math.min(b, Math.max(a, v));
const lerp = (a: number, b: number, t: number): number => a + (b - a) * clamp(t);

/** When it looks again (ms from now): its reaction time with variance. */
export function nextLookMs(reactionMs: number, draw: () => number, rules = SPACING): number {
  return Math.max(60, reactionMs) * lerp(rules.lookFactor.min, rules.lookFactor.max, draw());
}
/** How long it holds still after a move (ms): calmer, longer. */
export function pauseAfterMoveMs(aggression: number, draw: () => number, rules = SPACING): number {
  const {min, max} = rules.pauseMs;
  // An aggressive fighter's pauses are drawn from the short end.
  return lerp(min, max, draw() * (1 - .6 * clamp(aggression)));
}

export interface ArcherSpacing {
  readonly separation: number;
  readonly share: number;
  /** Its dodge and speed shares from tiredness (1 fresh). */
  readonly mobility: number;
}
export interface SpacingMove {
  readonly meters: number;
  /** Turn from straight away (archer) or straight in (blade), deg; + left. */
  readonly offDeg: number;
  /** Its pace share (archer) or pace (m/s, blade). */
  readonly pace: number;
  readonly why: string;
}

/** The archer's next move, or null (at ease, or too tired: it holds). */
export function archerMove(s: ArcherSpacing, draw: () => number, rules = SPACING): SpacingMove | null {
  const a = rules.archer;
  if (s.share < a.minShare || s.separation >= a.preferMeters) return null;
  // The closer the blade, the more urgent (1 at 1.5 m).
  const urgency = clamp((a.preferMeters - s.separation) / (a.preferMeters - 1.5));
  const meters = lerp(a.stepMeters.min, a.stepMeters.max, urgency) * clamp(s.mobility, .5, 1);
  const arc = draw() < a.arcShare ? (draw() < .5 ? -1 : 1) * a.arcDeg * lerp(.5, 1, draw()) : 0;
  return {meters, offDeg: arc, pace: lerp(a.paceShare.calm, a.paceShare.urgent, urgency),
    why: urgency > .6 ? "backs off from the blade" : "eases back to its range"};
}

export interface BladeSpacing {
  readonly separation: number;
  /** Its weapon's reach for the opening blow (m). */
  readonly reachMeters: number;
  readonly share: number;
  readonly aggression: number;
  /** Movement rework: chained onto a move under way, the side of the line
   * it keeps (+1 left, -1 right). */
  readonly side?: number;
}
/** The blade's next move in, or null (close enough, or too tired). */
export function bladeMove(s: BladeSpacing, draw: () => number, rules = SPACING): SpacingMove | null {
  const b = rules.blade;
  if (s.share < b.minShare) return null;
  const gap = s.separation - (s.reachMeters + b.outsideReachMeters);
  if (gap <= .25) return null;
  const want = lerp(b.stepMeters.min, b.stepMeters.max, clamp(s.aggression) * .7 + draw() * .3);
  const side = s.side ? Math.sign(s.side) : draw() < .5 ? -1 : 1;
  return {meters: Math.min(gap, want), offDeg: side * b.offLineDeg * lerp(.4, 1, draw()),
    pace: lerp(b.paceMps.calm, b.paceMps.eager, s.aggression), why: "closes the gap"};
}

/** Owner (16 Dec): an athletic blade gains ground through arrows: its side
 * step out of a shot angles toward the archer, more the more eager it is,
 * while its stamina holds. Degrees toward the archer (0: straight aside). */
export const FORWARD_DODGE = {minShare: .4, deg: {min: 15, max: 35}} as const;
export function forwardDodgeDeg(athletic: boolean, share: number, aggression: number): number {
  if (!athletic || share < FORWARD_DODGE.minShare) return 0;
  return lerp(FORWARD_DODGE.deg.min, FORWARD_DODGE.deg.max, aggression);
}
