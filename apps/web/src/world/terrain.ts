/** Pure seeded geography. The clearing the arena stands on is flat; the
 * arena's own ground is arenaRelief. */
export class SeededRandom {
  private state: number;
  constructor(seed: number) {
    this.state = (seed >>> 0) || 0x9e3779b9;
  }
  next(): number {
    let value = this.state;
    value ^= value << 13;
    value ^= value >>> 17;
    value ^= value << 5;
    this.state = value >>> 0;
    return this.state / 4294967296;
  }
  range(min: number, max: number): number {
    return min + this.next() * (max - min);
  }
}

function hash(x: number, z: number, seed: number): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(z, 668265263) ^ Math.imul(seed, 2246822519);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}

export function valueNoise(x: number, z: number, seed: number): number {
  const xi = Math.floor(x);
  const zi = Math.floor(z);
  const fx = x - xi;
  const fz = z - zi;
  const sx = fx * fx * (3 - 2 * fx);
  const sz = fz * fz * (3 - 2 * fz);
  const a = hash(xi, zi, seed);
  const b = hash(xi + 1, zi, seed);
  const c = hash(xi, zi + 1, seed);
  const d = hash(xi + 1, zi + 1, seed);
  return (a + (b - a) * sx) * (1 - sz) + (c + (d - c) * sx) * sz;
}

/** The flat clearing's radius (m): the arena and its rim. */
export const CLEARING_RADIUS = 15;
const smooth = (t: number) => { const k = Math.max(0, Math.min(1, t)); return k * k * (3 - 2 * k); };
/** One rise (or hollow) of the arena: level out to `flat` m from its
 * middle, then down to the ground at `radius`. */
export interface ArenaRise { readonly x: number; readonly z: number; readonly height: number; readonly flat: number; readonly radius: number }
/** Flat in the middle, where a fight starts, and in the fourth quarter. */
export const ARENA_RISES: Readonly<Record<"mound" | "hollow", ArenaRise>> = {
  mound: { x: 7, z: 5.4, height: 0.9, flat: 0, radius: 3.9 },
  hollow: { x: 6.6, z: -7.4, height: -0.4, flat: 0.6, radius: 3.6 },
};
/** A stone terrace: a ramp up from the open ground to a level deck, its other
 * sides sheer (owner, 25 Dec: a ledge to fall from). Its middle, the way up
 * the ramp (unit), the ramp's foot and top and the deck's end along it, and
 * half its width (m). */
export const ARENA_TERRACE = { x: -6.6, z: -5.5, along: { x: 0.643, z: -0.766 }, foot: -6.25, head: 1.75, end: 6.25, half: 2.1, height: 3 } as const;
/** A point on the terrace's own lines: along it from its middle, and across
 * (toward the arena's rim). */
export const terraceSpot = (along: number, across: number, t = ARENA_TERRACE) =>
  ({ x: t.x + t.along.x * along + t.along.z * across, z: t.z + t.along.z * along - t.along.x * across });
/** Its height over the arena's level (0 outside it). */
export function terraceHeight(x: number, z: number, t = ARENA_TERRACE): number {
  const dx = x - t.x, dz = z - t.z, along = dx * t.along.x + dz * t.along.z, across = dx * t.along.z - dz * t.along.x;
  if (Math.abs(across) > t.half || along < t.foot || along > t.end) return 0;
  return t.height * Math.min(1, (along - t.foot) / (t.head - t.foot));
}
/** What a body goes by to get up it, down it and round it. */
export const TERRACE_WAY = [
  terraceSpot(ARENA_TERRACE.foot - 0.8, 0), terraceSpot(ARENA_TERRACE.head, 0), terraceSpot((ARENA_TERRACE.head + ARENA_TERRACE.end) / 2, 0),
  ...[-1, 1].flatMap(side => [terraceSpot(ARENA_TERRACE.foot - 0.7, side * (ARENA_TERRACE.half + 0.7)), terraceSpot(ARENA_TERRACE.end + 0.75, side * (ARENA_TERRACE.half + 0.7))]),
].filter(p => Math.hypot(p.x, p.z) < 13.4);
/** Low stones between the slopes: too high to step onto, low enough to
 * jump onto or over (tops over the arena's level, m). */
export const ARENA_STONES = [
  { x: 2, z: -10.2, radius: 0.85, top: 0.45 },
  { x: 10, z: -1.2, radius: 0.7, top: 0.5 },
] as const;
/** Asked many times a tick (Math.hypot allocates). */
export const flatLength = (x: number, z: number): number => Math.sqrt(x * x + z * z);
/** The arena's ground over its level (m), level again at its rim. */
export function arenaRelief(x: number, z: number): number {
  let h = 0;
  for (const r of [ARENA_RISES.mound, ARENA_RISES.hollow])
    h += r.height * (1 - smooth((flatLength(x - r.x, z - r.z) - r.flat) / (r.radius - r.flat)));
  return h * (1 - smooth((flatLength(x, z) - 12.4) / 1.8));
}

export function terrainHeight(x: number, z: number, seed: number): number {
  const radius = flatLength(x, z);
  if (radius <= CLEARING_RADIUS) return 0;
  const transition = Math.min(1, (radius - CLEARING_RADIUS) / 12);
  const blend = transition * transition * (3 - 2 * transition);
  const rolling = (valueNoise(x * 0.028, z * 0.028, seed) - 0.43) * 8;
  const detail = (valueNoise(x * 0.11, z * 0.11, seed + 31) - 0.5) * 1.9;
  const distant = Math.max(0, (radius - 37) / 42) * 5.5;
  return (rolling + detail + distant) * blend;
}
