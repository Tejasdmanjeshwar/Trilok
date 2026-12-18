import type {ClipStance} from "./LabLocomotion";

/**
 * Movement rework (owner, 18 Dec: movement real and natural, no slide):
 * foot-derived root motion. A walk or run clip's own root path does not
 * match its feet: retargeted onto these bodies, a planted foot drifted
 * 2-14 cm through one stance on the clip's own hip path (measured offline,
 * the bow's walk read 1.56 m/s by its root and ~1.95 m/s by its feet). The
 * feet are what the eye checks, so the travel is taken from them: while a
 * foot is planted the body moves exactly opposite to it. Integrated over
 * the cycle this gives the clip's true ground speed (what its rate and
 * stride are matched to) and its periodic surge and sway (shown on the
 * drawn body), with which a planted foot stays where it landed.
 */
type Track = readonly {readonly x: number; readonly y: number; readonly z: number}[];

export interface FootPath {
  /** Mean ground velocity over the cycle (m/s, the body's frame: + left, + forward). */
  readonly meanLeft: number;
  readonly meanForward: number;
  /** The body's place less its mean travel at each sample (m), cyclic (sample 0 is 0). */
  readonly offsets: readonly {readonly left: number; readonly forward: number}[];
  /** Share of the samples where a planted foot gave the velocity (the rest interpolated). */
  readonly known: number;
}

export const FOOT_ROOT_MOTION = {
  enabled: true,
  /** Contacts within this of the foot's lowest are candidates for its pivot (m). */
  nearMeters: .025,
  /** Below this share of samples with a planted foot, the clip keeps its root path. */
  minKnown: .5,
} as const;

/**
 * The body's path from its planted feet. `soles`: each sole contact
 * ("left:heel", ...) sampled evenly over one cycle in the body's own frame
 * with the clip played in place (x left, z forward); `stance`: which foot
 * is down at each sample (clipStance); `stepSeconds` between samples.
 */
export function footDerivedPath(soles: Readonly<Record<string, Track>>, stance: ClipStance, stepSeconds: number,
  c = FOOT_ROOT_MOTION): FootPath | null {
  if (!(stepSeconds > 0)) return null;
  const n = Math.min(stance.left.length, stance.right.length, ...Object.values(soles).map(t => t.length));
  if (!(n >= 4)) return null;
  const pivotVelocity = (side: "left" | "right", i: number): {x: number; z: number} | null => {
    const tracks = Object.entries(soles).filter(([k]) => k.startsWith(side + ":")).map(([, t]) => t);
    if (!tracks.length) return null;
    const low = Math.min(...tracks.map(t => t[i]!.y));
    let best: {x: number; z: number; speed: number} | null = null;
    for (const t of tracks) {
      if (t[i]!.y - low > c.nearMeters) continue;
      const a = t[i]!, b = t[(i + 1) % n]!;
      const x = (b.x - a.x) / stepSeconds, z = (b.z - a.z) / stepSeconds, speed = Math.hypot(x, z);
      if (!best || speed < best.speed) best = {x, z, speed};
    }
    return best;
  };
  // The body's velocity at each sample: opposite to its planted feet.
  const v: ({x: number; z: number} | null)[] = [];
  let known = 0;
  for (let i = 0; i < n; i++) {
    const feet = (["left", "right"] as const).filter(s => stance[s][i]).map(s => pivotVelocity(s, i)).filter(p => !!p) as {x: number; z: number}[];
    if (!feet.length) { v.push(null); continue; }
    known++;
    v.push({x: -feet.reduce((s, p) => s + p.x, 0) / feet.length, z: -feet.reduce((s, p) => s + p.z, 0) / feet.length});
  }
  if (known / n < c.minKnown) return null;
  // Gaps (a run's flight): the body carries on, between the known speeds.
  for (let i = 0; i < n; i++) {
    if (v[i]) continue;
    let a = i, b = i;
    while (!v[(a - 1 + n) % n]) a--;
    while (!v[(b + 1) % n]) b++;
    const pa = v[(a - 1 + n) % n]!, pb = v[(b + 1) % n]!, span = b - a + 2, k = (i - a + 1) / span;
    v[i] = {x: pa.x + (pb.x - pa.x) * k, z: pa.z + (pb.z - pa.z) * k};
  }
  let px = 0, pz = 0;
  const path: {x: number; z: number}[] = [{x: 0, z: 0}];
  for (let i = 0; i < n; i++) { px += v[i]!.x * stepSeconds; pz += v[i]!.z * stepSeconds; path.push({x: px, z: pz}); }
  const T = n * stepSeconds, mx = px / T, mz = pz / T;
  const offsets = path.slice(0, n).map((p, i) => ({left: p.x - mx * i * stepSeconds, forward: p.z - mz * i * stepSeconds}));
  return {meanLeft: mx, meanForward: mz, offsets, known: known / n};
}

/** The path's offset at a phase (0..1 of the cycle), interpolated. */
export function footPathOffset(path: FootPath, phase: number): {left: number; forward: number} {
  const n = path.offsets.length, u = ((phase % 1) + 1) % 1 * n, i = Math.floor(u) % n, k = u - Math.floor(u);
  const a = path.offsets[i]!, b = path.offsets[(i + 1) % n]!;
  return {left: a.left + (b.left - a.left) * k, forward: a.forward + (b.forward - a.forward) * k};
}

/**
 * Movement rework: where a walk starts from standing (start phase matching,
 * as start transitions do in the big engines). The phase of the cycle
 * (shared phase: 0 at the left foot's contact) whose feet are nearest where
 * the standing feet are, so the first step leaves from the stance the body
 * has instead of the clip's pose jumping the feet (measured in game: the
 * walk faded in over two frames and moved the feet ~20 cm, a catch-up step
 * at every start). `soles`: the clip's contacts per sample in the body's
 * frame (x left, z forward); `feet`: the standing feet's heels, same frame.
 */
export function startPhase(soles: Readonly<Record<string, Track>>, leftContact: number,
  feet: {readonly left: {readonly x: number; readonly z: number}; readonly right: {readonly x: number; readonly z: number}}): number | null {
  const l = soles["left:heel"], r = soles["right:heel"];
  if (!l || !r) return null;
  const n = Math.min(l.length, r.length);
  if (!(n >= 4)) return null;
  let best = -1, cost = Infinity;
  for (let i = 0; i < n; i++) {
    const c = Math.hypot(l[i]!.x - feet.left.x, l[i]!.z - feet.left.z) + Math.hypot(r[i]!.x - feet.right.x, r[i]!.z - feet.right.z);
    if (c < cost) { cost = c; best = i; }
  }
  return ((best / n - leftContact) % 1 + 1) % 1;
}
