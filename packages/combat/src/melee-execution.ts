/**
 * C6.6 Phase 3a: how a melee intent plays out in space. Whether a blow lands
 * is decided by geometry (the blade's sweep meets a body hit volume), its
 * tracking of a moving target is bounded once committed (attacks never
 * home), and every miss has a reason. Pure functions shared by every
 * fighter: the same rules for the player and the opponent.
 */

export type V3 = readonly [number, number, number];

/** Per-attack execution data (AttackSpec.execution); every field optional,
 * defaults in DEFAULT_MELEE_EXECUTION. */
export interface MeleeExecutionSpec {
  /** Horizontal arc the blow covers, centred ahead of the attacker (deg).
   * A target further round than half of it at impact is outside the arc. */
  readonly arcDegrees?: number;
  /** The commitment point: this long before impact (ticks = ms). Before
   * it the attacker turns to its target freely; after it only within its
   * tracking allowance. */
  readonly commitLeadTicks?: number;
  /** After commitment: turn rate (deg/s) and total turn (deg) allowed,
   * and how far (m) and how fast (m/s) the attacker may still follow. */
  readonly tracking?: {readonly degreesPerSecond?: number; readonly maxDegrees?: number;
    readonly maxMeters?: number; readonly metersPerSecond?: number};
  /** The blade's sweep checked for contact: this long before impact (ms). */
  readonly contactWindowTicks?: number;
  /** A blow not yet in contact at impact may still touch this long after
   * it (ms): the body's clock and the rules' can be a frame or two apart.
   * A contact found earlier resolves at impact as before. */
  readonly contactLateTicks?: number;
}

export interface MeleeExecution {
  readonly arcDegrees: number;
  readonly commitLeadTicks: number;
  readonly tracking: {readonly degreesPerSecond: number; readonly maxDegrees: number;
    readonly maxMeters: number; readonly metersPerSecond: number};
  readonly contactWindowTicks: number;
  readonly contactLateTicks: number;
}

/** Defaults for any melee attack without its own execution data. All
 * tunable here. */
export const DEFAULT_MELEE_EXECUTION: MeleeExecution = Object.freeze({
  arcDegrees: 120,
  commitLeadTicks: 300,
  // Tejas (11 Dec): less allowance, so stepping aside or back beats more
  // attacks (was 90 deg/s up to 30 deg, 0.4 m at 2.5 m/s).
  tracking: Object.freeze({degreesPerSecond: 60, maxDegrees: 15, maxMeters: .2, metersPerSecond: 2}),
  contactWindowTicks: 75,
  contactLateTicks: 50,
});

/** Geometry tolerances (m) and the pre-commitment turn rate (deg/s). */
export const MELEE_CONTACT_CONFIG = Object.freeze({
  /** The blade's own thickness, added to the body volumes. */
  bladeRadiusMeters: .03,
  /** Extra allowance for the coarse body volumes. */
  toleranceMeters: .03,
  /** Interpolated sub-steps between two sampled blade poses. */
  substeps: 4,
  /** A target that moved this far after commitment explains a miss. */
  targetMovedMeters: .25,
  /** Closer than the planned distance by this much: too close (m). */
  tooCloseMeters: .25,
  /** Turn rate before commitment (deg/s): a body turning, not a snap. */
  freeTurnDegreesPerSecond: 540,
});

export function meleeExecution(spec?: MeleeExecutionSpec): MeleeExecution {
  const d = DEFAULT_MELEE_EXECUTION;
  return {
    arcDegrees: spec?.arcDegrees ?? d.arcDegrees,
    commitLeadTicks: spec?.commitLeadTicks ?? d.commitLeadTicks,
    tracking: {
      degreesPerSecond: spec?.tracking?.degreesPerSecond ?? d.tracking.degreesPerSecond,
      maxDegrees: spec?.tracking?.maxDegrees ?? d.tracking.maxDegrees,
      maxMeters: spec?.tracking?.maxMeters ?? d.tracking.maxMeters,
      metersPerSecond: spec?.tracking?.metersPerSecond ?? d.tracking.metersPerSecond,
    },
    contactWindowTicks: spec?.contactWindowTicks ?? d.contactWindowTicks,
    contactLateTicks: spec?.contactLateTicks ?? d.contactLateTicks,
  };
}

export function validateMeleeExecution(id: string, spec: MeleeExecutionSpec | undefined): void {
  if (!spec) return;
  const ok = (v: number | undefined, lo: number, hi: number) => v === undefined || (Number.isFinite(v) && v >= lo && v <= hi);
  if (!ok(spec.arcDegrees, 1, 360) || !ok(spec.commitLeadTicks, 0, 3000) ||
      !ok(spec.contactWindowTicks, 0, 1000) || !ok(spec.contactLateTicks, 0, 300) ||
      !ok(spec.tracking?.degreesPerSecond, 0, 2000) || !ok(spec.tracking?.maxDegrees, 0, 360) ||
      !ok(spec.tracking?.maxMeters, 0, 5) || !ok(spec.tracking?.metersPerSecond, 0, 10)) {
    throw new Error(`Attack ${id} has invalid execution data.`);
  }
}

// ---------------------------------------------------------------- tracking

/** Signed smallest angle from a to b (rad). */
export function angleBetween(a: number, b: number): number {
  return Math.atan2(Math.sin(b - a), Math.cos(b - a));
}

export interface TrackingState {
  /** Turn spent since commitment (rad). */
  readonly trackedRadians: number;
}

/**
 * One frame of an attacker turning toward its target. Before commitment
 * it turns at the free rate; after, at the attack's tracking rate and
 * within its total allowance. Returns the new yaw and tracking spent.
 */
export function trackYaw(yaw: number, desiredYaw: number, dtMs: number, committed: boolean,
  state: TrackingState, exec: MeleeExecution, config = MELEE_CONTACT_CONFIG): {yaw: number; state: TrackingState} {
  const want = angleBetween(yaw, desiredYaw);
  const rad = Math.PI / 180;
  const rate = (committed ? exec.tracking.degreesPerSecond : config.freeTurnDegreesPerSecond) * rad;
  let step = Math.sign(want) * Math.min(Math.abs(want), rate * Math.max(0, dtMs) / 1000);
  if (committed) {
    const left = Math.max(0, exec.tracking.maxDegrees * rad - state.trackedRadians);
    step = Math.sign(step) * Math.min(Math.abs(step), left);
  }
  return {yaw: yaw + step, state: {trackedRadians: committed ? state.trackedRadians + Math.abs(step) : 0}};
}

/**
 * After commitment, how far the attacker steps after its target this
 * frame (m): toward the distance it wants, at the tracking speed, within
 * what is left of its allowance.
 */
export function followStep(shortMeters: number, dtMs: number, followedMeters: number, exec: MeleeExecution): number {
  if (shortMeters <= 0) return 0;
  const left = Math.max(0, exec.tracking.maxMeters - followedMeters);
  return Math.min(shortMeters, left, exec.tracking.metersPerSecond * Math.max(0, dtMs) / 1000);
}

// ----------------------------------------------------------------- contact

export interface BodySphere {
  readonly regionId: string;
  readonly center: V3;
  readonly radius: number;
}
/** The attacker's blade and the defender's body at one moment. */
export interface SweepSample {
  readonly tick: number;
  readonly base: V3;
  readonly tip: V3;
  readonly body: readonly BodySphere[];
}
export interface SweepContact {
  readonly contact: boolean;
  /** Closest blade-to-volume-surface distance over the sweep (m). */
  readonly gapMeters: number;
  readonly regionId: string | null;
  readonly tick: number | null;
  readonly point: V3 | null;
}

const lerp3 = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
/**
 * The blade between two samples: the hilt moves straight, the blade turns
 * from one direction to the other at its own length. (Moving the tip
 * straight too cut the swing's arc short: a fast swing sampled a few times
 * read as a blade that fell short of the body.)
 */
function bladeBetween(prevBase: V3, prevTip: V3, curBase: V3, curTip: V3, t: number): [V3, V3] {
  const base = lerp3(prevBase, curBase, t);
  const u: V3 = [prevTip[0] - prevBase[0], prevTip[1] - prevBase[1], prevTip[2] - prevBase[2]];
  const v: V3 = [curTip[0] - curBase[0], curTip[1] - curBase[1], curTip[2] - curBase[2]];
  const lu = Math.hypot(...u), lv = Math.hypot(...v);
  if (lu < 1e-6 || lv < 1e-6) return [base, lerp3(prevTip, curTip, t)];
  const a: V3 = [u[0] / lu, u[1] / lu, u[2] / lu], b: V3 = [v[0] / lv, v[1] / lv, v[2] / lv];
  const cos = Math.max(-1, Math.min(1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2]));
  const angle = Math.acos(cos);
  let dir: V3;
  if (angle < 1e-4 || angle > Math.PI - 1e-3) dir = lerp3(a, b, t);
  else {
    const sa = Math.sin(angle), wa = Math.sin((1 - t) * angle) / sa, wb = Math.sin(t * angle) / sa;
    dir = [a[0] * wa + b[0] * wb, a[1] * wa + b[1] * wb, a[2] * wa + b[2] * wb];
  }
  const len = lu + (lv - lu) * t, n = Math.hypot(...dir) || 1;
  return [base, [base[0] + dir[0] / n * len, base[1] + dir[1] / n * len, base[2] + dir[2] / n * len]];
}

function segmentSphere(a: V3, b: V3, s: BodySphere): {gap: number; point: V3} {
  const ab = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const len2 = ab[0]! * ab[0]! + ab[1]! * ab[1]! + ab[2]! * ab[2]!;
  const c = s.center;
  const t = len2 > 0 ? Math.max(0, Math.min(1, ((c[0] - a[0]) * ab[0]! + (c[1] - a[1]) * ab[1]! + (c[2] - a[2]) * ab[2]!) / len2)) : 0;
  const p: V3 = [a[0] + ab[0]! * t, a[1] + ab[1]! * t, a[2] + ab[2]! * t];
  return {gap: Math.hypot(c[0] - p[0], c[1] - p[1], c[2] - p[2]) - s.radius, point: p};
}

/**
 * The blade's sweep against the body over the samples (in time order),
 * interpolated between them: contact when the blade comes within its own
 * radius plus the tolerance of a body volume.
 */
export function sweepContact(samples: readonly SweepSample[], config = MELEE_CONTACT_CONFIG, first=false): SweepContact {
  let best = {gap: Infinity, regionId: null as string | null, tick: null as number | null, point: null as V3 | null};
  const reach = config.bladeRadiusMeters + config.toleranceMeters;
  const test = (base: V3, tip: V3, body: readonly BodySphere[], tick: number) => {
    if(first&&best.gap<=reach)return;
    for (const s of body) {
      const r = segmentSphere(base, tip, s);
      if (r.gap < best.gap) best = {gap: r.gap, regionId: s.regionId, tick, point: r.point};
    }
  };
  for (let i = 0; i < samples.length; i++) {
    const cur = samples[i]!;
    const prev = samples[i - 1];
    if (!prev) { test(cur.base, cur.tip, cur.body, cur.tick); continue; }
    const n = Math.max(1, config.substeps);
    for (let k = 1; k <= n; k++) {
      const t = k / n;
      // The body moves less within a frame than the blade: its pose of the
      // nearer sample stands in.
      const [base, tip] = bladeBetween(prev.base, prev.tip, cur.base, cur.tip, t);
      test(base, tip, t < .5 ? prev.body : cur.body, Math.round(prev.tick + (cur.tick - prev.tick) * t));
    }
  }
  const contact = best.gap <= reach;
  return {contact, gapMeters: Math.max(0, best.gap === Infinity ? Infinity : best.gap),
    regionId: contact ? best.regionId : null, tick: contact ? best.tick : null, point: best.point};
}

// -------------------------------------------------------------- miss reason

/** Why a blow or an arrow missed. `off_target`: an arrow whose aimed
 * flight never crossed the body although the target stayed put. */
export type MeleeMissReason = "evaded" | "too_close" | "out_of_reach" | "outside_arc" | "target_moved" | "blade_short" |
  "off_target";

export interface MissContext {
  /** The defender was in an evasive move (a dodge) at impact. */
  readonly evading: boolean;
  /** Body-to-body distance at impact (m), and the attack's reach. */
  readonly separationMeters: number;
  readonly reachMeters: number;
  /** The target's bearing from the attacker's facing at impact (deg). */
  readonly bearingDegrees: number;
  readonly arcDegrees: number;
  /** How far the target moved after the attack committed (m). */
  readonly targetMovedMeters: number;
  /** The distance the attack was planned to land from (m), if known: a
   * target well inside it is too close for the blow (it passes beyond). */
  readonly plannedMeters?: number;
}

/** Why a blow that made no contact missed (first that applies). */
export function meleeMissReason(c: MissContext, config = MELEE_CONTACT_CONFIG): MeleeMissReason {
  if (c.evading) return "evaded";
  if (c.plannedMeters !== undefined && c.separationMeters < c.plannedMeters - config.tooCloseMeters) return "too_close";
  if (c.separationMeters > c.reachMeters + 1e-4) return "out_of_reach";
  if (Math.abs(c.bearingDegrees) > c.arcDegrees / 2) return "outside_arc";
  if (c.targetMovedMeters > config.targetMovedMeters) return "target_moved";
  return "blade_short";
}
