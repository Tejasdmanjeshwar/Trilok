import type {SlopeGround} from "./Slope";

/**
 * Collide and slide, the kinematic character controller: a body's move is
 * swept as an upright cylinder through what is solid. Where it meets
 * something it stops short, and what is left of the move goes on along the
 * surface; in a corner it stops. Every way a fighter is moved (steering,
 * a planned run, a dodge, a lunge, a shove) ends here, so none passes
 * through anything. A wall, a ledge or a step is one more Solid.
 */
export interface Solid {
  readonly x: number; readonly z: number; readonly radius: number;
  /** The height of its level top (world m): stood on, or stepped onto. */
  readonly top: number;
}
export interface SlideWorld {
  readonly solids: readonly Solid[];
  /** The ground without the solids. */
  readonly ground: SlopeGround | null;
  /** Kept inside this circle (its centre). */
  readonly bounds: {readonly center: {readonly x: number; readonly z: number}; readonly radius: number} | null;
  /** It minds the edge: ground falling away at once by more than this (m) is
   * a wall to it as well. */
  readonly edge?: number;
}
export const CONTROLLER = {
  /** Kept off a surface by this (m), so the next sweep starts clear. */
  skin: .005,
  /** Surfaces met in one move at most. */
  slides: 4,
  /** A rise up to this (m) is stepped onto. */
  step: .3,
  /** Ground is looked at this far ahead (m): rising more than a step within
   * it (45 degrees), it is a wall. */
  ahead: .3,
  /** A wall is kept this far (m) from the body's own width: room for its
   * shoulders and arms. */
  wallGap: .1,
  /** An overlap is worked out at this speed (m/s). */
  pushMps: 2.5,
  /** A step is risen onto at this speed (m/s). */
  riseMps: 4,
  /** A surface touched counts as touched for this long (ms). */
  touchMs: 80,
  /** A body that would run square into a round surface goes round it at
   * least this share of its move. */
  around: .3,
  /** Ground that falls away by more than this (m) at once is a drop. */
  snap: .2,
} as const;
export interface SlideResult {x: number; z: number; /** The surfaces met (unit, away from them). */ readonly normals: {x: number; z: number}[];
  /** The way round the one round surface it met (unit). */
  readonly aside?: {x: number; z: number}}

/** The surface under a body whose feet are at `feet`: the ground, or the
 * top of a solid it can step onto (or has landed on). */
export function supportHeight(w: SlideWorld, x: number, z: number, feet: number, c = CONTROLLER): number {
  let y = w.ground?.height(x, z) ?? 0;
  for (const s of w.solids)
    if (s.top > y && s.top <= feet + c.step && (x - s.x) ** 2 + (z - s.z) ** 2 < s.radius ** 2) y = s.top;
  return y;
}

const WALL_LOOKS = Array.from({length: 16}, (_, i) => ({x: Math.cos(i * Math.PI / 8), z: Math.sin(i * Math.PI / 8)}));
export function collideAndSlide(from: {readonly x: number; readonly z: number}, to: {readonly x: number; readonly z: number},
  radius: number, feet: number, w: SlideWorld, push = Infinity, c = CONTROLLER): SlideResult {
  if (!Number.isFinite(to.x + to.z)) return {x: from.x, z: from.z, normals: []};
  const p = {x: from.x, z: from.z}, normals: {x: number; z: number}[] = [];
  let aside: {x: number; z: number} | undefined;
  let rx = to.x - from.x, rz = to.z - from.z;
  const solids = w.solids.filter(s => s.top > feet + c.step);
  // Out of anything it already overlaps (it came down beside it), no faster
  // than `push`: put clear at once, a body stepping off an edge jumps aside.
  // Several at once are worked out together.
  const start = {x: p.x, z: p.z};
  for (let k = 0; k < c.slides; k++) {
    let clear = true;
    for (const s of solids) {
      const dx = p.x - s.x, dz = p.z - s.z, d = Math.hypot(dx, dz), gap = s.radius + radius;
      if (d >= gap - 1e-6) continue;
      const n = d > 1e-6 ? {x: dx / d, z: dz / d} : {x: 1, z: 0};
      p.x = s.x + n.x * (gap + c.skin); p.z = s.z + n.z * (gap + c.skin);
      if (k === 0) normals.push(n);
      clear = false;
    }
    if (clear) break;
  }
  const out = Math.hypot(p.x - start.x, p.z - start.z);
  if (out > push) { p.x = start.x + (p.x - start.x) * push / out; p.z = start.z + (p.z - start.z) * push / out; }
  const b = w.bounds;
  // (One already past the edge is not pulled back, only kept from going on.)
  const limit = b ? Math.max(b.radius, Math.hypot(p.x - b.center.x, p.z - b.center.z)) : Infinity;
  const met: {x: number; z: number}[] = [];
  for (let i = 0; i < c.slides && rx * rx + rz * rz > 1e-12; i++) {
    let t = 1, n: {x: number; z: number} | null = null, round = false;
    const len = Math.hypot(rx, rz);
    const hit = (at: number, nx: number, nz: number, r: boolean) => { if (at < t) { t = Math.max(0, at); n = {x: nx, z: nz}; round = r; } };
    for (const s of solids) {
      const dx = p.x - s.x, dz = p.z - s.z, gap = Math.min(s.radius + radius, Math.hypot(dx, dz));
      const along = dx * rx + dz * rz;
      if (along >= 0) continue;
      const a = rx * rx + rz * rz, q = dx * dx + dz * dz - gap * gap, disc = along * along - a * q;
      if (disc < 0) continue;
      const at = (-along - Math.sqrt(disc)) / a;
      if (at > 1) continue;
      const hx = dx + rx * Math.max(0, at), hz = dz + rz * Math.max(0, at), d = Math.hypot(hx, hz);
      hit(at, hx / d, hz / d, true);
    }
    // Ground that rises more than a step within `ahead` is a wall across its
    // fall line. Looked at all along the way: a thin ridge is not jumped.
    if (w.ground) {
      const ux = rx / len, uz = rz / len, gap = radius + c.wallGap - c.ahead;
      for (let q = 0; q < len * t; q += c.ahead / 2) {
        const x = p.x + ux * q, z = p.z + uz * q;
        let ax = x + ux * c.ahead, az = z + uz * c.ahead;
        const here = w.ground.height(x, z), there = w.ground.height(ax, az);
        let wall = there - Math.max(feet, here) > c.step, stop = q;
        if (!wall && gap > 0) {
          // Its width from it, not only its middle.
          const met = (at: number) => w.ground!.height(p.x + ux * (at + c.ahead + gap), p.z + uz * (at + c.ahead + gap)) -
            Math.max(feet, w.ground!.height(p.x + ux * (at + gap), p.z + uz * (at + gap))) > c.step;
          if (met(q)) {
            wall = true; ax += ux * gap; az += uz * gap;
            let clear = Math.max(0, q - c.ahead / 2);
            if (met(clear)) stop = clear;
            else for (let k = 0; k < 4; k++) { const m = (clear + stop) / 2; if (met(m)) stop = m; else clear = m; }
          }
        }
        if (!wall && !(w.edge !== undefined && here - there > w.edge)) continue;
        // Its line, from all round where it is met: a wall's at any angle.
        let gx = 0, gz = 0;
        for (let k = 0; k < WALL_LOOKS.length; k++) {
          const l = WALL_LOOKS[k]!, y = w.ground.height(ax + l.x * c.ahead, az + l.z * c.ahead);
          gx += l.x * y; gz += l.z * y;
        }
        if (!wall) { gx = -gx; gz = -gz; }
        const g = Math.hypot(gx, gz), up = g > 1e-6 && gx * ux + gz * uz > 0;
        hit(stop / len, up ? -gx / g : -ux, up ? -gz / g : -uz, false);
        break;
      }
    }
    if (!n) { p.x += rx; p.z += rz; break; }
    const {x: nx, z: nz} = n as {x: number; z: number};
    // Up to it, less the skin; then the rest of the move along it.
    const move = Math.max(0, t * len - c.skin) / len;
    p.x += rx * move; p.z += rz * move;
    normals.push({x: nx, z: nz});
    const restX = rx * (1 - t), restZ = rz * (1 - t), into = restX * nx + restZ * nz;
    rx = restX - into * nx; rz = restZ - into * nz;
    const rest = Math.hypot(restX, restZ), side = Math.hypot(rx, rz);
    aside = undefined;
    if (round) {
      const sign = side > 1e-9 ? Math.sign(-rx * nz + rz * nx) : 1;
      if (!met.length) aside = {x: -nz * sign, z: nx * sign};
      if (side < rest * c.around) { rx = -nz * sign * rest * c.around; rz = nx * sign * rest * c.around; }
    }
    // A corner: sliding along this one would go back into the last.
    if (met.some(m => rx * m.x + rz * m.z < -1e-9)) break;
    met.push({x: nx, z: nz});
  }
  // The arena's edge curves round the body: back onto it is along it.
  if (b) {
    const dx = p.x - b.center.x, dz = p.z - b.center.z, d = Math.hypot(dx, dz);
    if (d > limit + 1e-9) {
      p.x = b.center.x + dx / d * limit; p.z = b.center.z + dz / d * limit;
      normals.push({x: -dx / d, z: -dz / d});
    }
  }
  return {x: p.x, z: p.z, normals, ...(aside ? {aside} : {})};
}
