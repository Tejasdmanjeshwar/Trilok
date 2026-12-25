import type {SlopeGround} from "./Slope";

/**
 * The way round what a body cannot walk through or off: straight where the
 * ground allows, else by the arena's waypoints (its ramp, its corners).
 */
export interface Spot {readonly x: number; readonly z: number}
export const ROUTE = {
  /** Looked at every so often along a line (m). */
  every: .25,
  /** The ground changing by more than this between two looks is a wall or an
   * edge (m): the ramp rises 0.1. */
  step: .32,
  /** A waypoint this near counts as reached (m). */
  reached: .55,
} as const;

export function walkable(from: Spot, to: Spot, ground: SlopeGround, c = ROUTE): boolean {
  const n = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.z - from.z) / c.every));
  let last = ground.height(from.x, from.z);
  for (let i = 1; i <= n; i++) {
    const y = ground.height(from.x + (to.x - from.x) * i / n, from.z + (to.z - from.z) * i / n);
    if (Math.abs(y - last) > c.step) return false;
    last = y;
  }
  return true;
}
/** Where to head next on the shortest way to `to`: `to` itself when the way
 * is clear (or there is none). */
export function nextOnWay(from: Spot, to: Spot, spots: readonly Spot[], ground: SlopeGround): Spot {
  if (!spots.length || walkable(from, to, ground)) return to;
  const nodes: Spot[] = [from, ...spots, to], end = nodes.length - 1;
  const cost = nodes.map(() => Infinity), via = nodes.map(() => -1), left = new Set(nodes.keys());
  cost[0] = 0;
  while (left.size) {
    let at = -1;
    for (const i of left) if (at < 0 || cost[i]! < cost[at]!) at = i;
    if (cost[at] === Infinity || at === end) break;
    left.delete(at);
    for (const i of left) {
      const a = nodes[at]!, b = nodes[i]!, d = cost[at]! + Math.hypot(a.x - b.x, a.z - b.z);
      if (d < cost[i]! && walkable(a, b, ground)) { cost[i] = d; via[i] = at; }
    }
  }
  if (via[end]! < 0) return to;
  let at = end;
  while (via[at] !== 0) at = via[at]!;
  // (One it already stands on: the one after it.)
  const first = nodes[at]!;
  return Math.hypot(first.x - from.x, first.z - from.z) < ROUTE.reached && at !== end ? nextOnWay(first, to, spots.filter(s => s !== first), ground) : first;
}
