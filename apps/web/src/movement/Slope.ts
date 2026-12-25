import type {LocomotionLimits} from "./LocomotionPhysics";

/** Ground a body moves over: its height at a point (m). */
export interface SlopeGround {height(x: number, z: number): number}

/**
 * What a slope does to a body on its feet. Gravity pulls it down the hill
 * with g*sin(angle): that is taken from its push going up, and from its
 * braking going down. A climb costs breath and pace; easy ground down gives
 * a little pace, steep ground takes it back (the legs brake).
 */
export const SLOPE = {
  gravity: 9.81,
  /** Never less than this share of the gait's own push or braking. */
  leastShare: .35,
  climb: 1.1, leastPace: .55,
  descend: .9, steep: 2.4,
  /** Run cost over flat ground, per unit of grade: up, and saved down. */
  effortUp: 3, effortDown: 1, leastEffort: .7,
  /** A shoved body's feet against the ground: how far it slides is set by
   * this friction and the slope. */
  friction: .6, slide: {least: .6, most: 1.6},
  /** Steeper than this is a wall. */
  sheer: 1.4,
  /** Measured over this (m). */
  span: .5,
} as const;

/** Rise per metre going along (dx, dz) from here (0 for no direction). */
export function gradeAlong(q: SlopeGround | null, x: number, z: number, dx: number, dz: number, c = SLOPE): number {
  const d = Math.hypot(dx, dz);
  if (!q || d < 1e-6) return 0;
  const hx = dx / d * c.span / 2, hz = dz / d * c.span / 2;
  const grade = (q.height(x + hx, z + hz) - q.height(x - hx, z - hz)) / c.span;
  // (A wall or an edge beside it is no slope under it.)
  return Math.abs(grade) > c.sheer ? 0 : grade;
}
/** Share of its flat pace a body keeps on `grade`. */
export function slopePace(grade: number, c = SLOPE): number {
  if (grade >= 0) return Math.max(c.leastPace, 1 - c.climb * grade);
  return Math.max(c.leastPace, 1 + c.descend * -grade - c.steep * grade * grade);
}
/** The gait's limits moving along `grade`. */
export function slopeLimits(l: LocomotionLimits, grade: number, c = SLOPE): LocomotionLimits {
  if (!grade) return l;
  const pull = c.gravity * grade / Math.hypot(1, grade);
  return {accel: Math.max(l.accel * c.leastShare, l.accel - pull), brake: Math.max(l.brake * c.leastShare, l.brake + pull), lateral: l.lateral};
}
/** What a metre run costs, over a metre on the flat. */
export function slopeEffort(grade: number, c = SLOPE): number {
  return grade >= 0 ? 1 + c.effortUp * grade : Math.max(c.leastEffort, 1 + c.effortDown * grade);
}
/** How far a shoved body slides, over the flat. */
export function slopeSlide(grade: number, c = SLOPE): number {
  return Math.max(c.slide.least, Math.min(c.slide.most, c.friction / Math.max(1e-3, c.friction + grade)));
}
