import * as THREE from "three";
import {travel} from "../movement/CombatMovementController";

/**
 * C6.6 6c (owner plan, 15 Dec): the evasion is chosen against the swing's
 * own path. The blade's coming path (from the attacker's posed body, as
 * the defender reads it) is tested against the defender's own hit volumes
 * carried through each way out: a hop back, a sidestep either way, a duck,
 * a jump. Each way is the fighter's own authored dodge clip, posed on its
 * body (the volumes move with the bones), plus the ground it covers. The
 * same rule for every fighter; what differs is how well each reads the
 * blade (insight) and how far it can move (stamina).
 */
export type EvasionWay = "back" | "left" | "right" | "duck" | "jump";
export const EVASION_WAYS: readonly EvasionWay[] = ["back", "left", "right", "duck", "jump"];

/** A hit sphere in the defender's frame (x its left, y up, z toward the attacker; m). */
export interface EvasionSphere {readonly center: readonly [number, number, number]; readonly radius: number}
/** The blade (base to tip) in the defender's frame, `ms` from now. */
export interface EvasionBlade {readonly ms: number; readonly base: THREE.Vector3; readonly tip: THREE.Vector3}

export interface EvasionOption {
  readonly way: EvasionWay;
  /** The authored clip that shows it; null when the fighter has none (the
   * way is then not offered: a jump has no clip yet). */
  readonly clipId: string | null;
  /** The defender's hit volumes, posed by the clip, `ms` after the press
   * (in place: the ground covered is `move`). */
  readonly bodyAt: (ms: number) => readonly EvasionSphere[] | null;
  /** Ground covered in the defender's frame (unit x, z), how far (m) and
   * how long (ms): the movement's own evade profile. */
  readonly move: {readonly dir: readonly [number, number]; readonly meters: number; readonly ms: number;
    /** Physics stage 1: the share of `meters` covered at a share of `ms`,
     * the clip's own travel curve. Without one, the evade profile. */
    readonly profile?: (share: number) => number};
  /** Stamina it costs (points). */
  readonly stamina: number;
  /** Whether it stays in the arena, and the escape room it leaves (m). */
  readonly inArena: boolean;
  readonly room: number;
}

/** Tunable. */
export const EVASION_CONFIG = {
  /** A way clears when the blade passes at least this far from every
   * volume (m). Ways that clear rank equal on clearance. */
  clearMeters: .06,
  /** Points sampled along the blade. */
  bladeSamples: 10,
  /** How wrong a reader with no insight gets the blade's height and side
   * (m, at most), and its timing (ms). Scaled by (1 - insight). */
  read: {heightMeters: .3, sideMeters: .25, timingMs: 90},
  /** Ground the hop back, the sidestep and the duck cover (m) before
   * tiredness, and over how long (ms). */
  hop: {meters: 1.3, ms: 300},
  sidestep: {meters: 1.1, ms: 270},
  duck: {meters: .25, ms: 300},
  jump: {meters: .4, ms: 320},
};

/**
 * 6c close-out: which jump a body can make (owner: an athletic defender
 * can use an athletic jump). Power is the body's muscle less its weight
 * (MakeHuman macros, 0..1): athletic bodies run about +0.2 to +0.5, tanks
 * -0.2 to -0.7. Tired, it loses the higher jump, then any. A jump costs
 * effortPoints of stamina (a 1.3 m hop back costs about 6.5). Never a stretched clip:
 * each tier is its own authored jump.
 */
export type JumpTier = "hop" | "athletic";
export const JUMP_ABILITY = {
  athletic: {minPower: .15, minStamina: .5},
  hop: {minPower: -.25, minStamina: .2},
  effortPoints: {hop: 3, athletic: 6} as Readonly<Record<JumpTier, number>>,
};
export function jumpTier(weight: number, muscle: number, staminaShare: number,
  config = JUMP_ABILITY): JumpTier | null {
  const power = muscle - weight;
  if (power >= config.athletic.minPower && staminaShare >= config.athletic.minStamina) return "athletic";
  if (power >= config.hop.minPower && staminaShare >= config.hop.minStamina) return "hop";
  return null;
}

/** The read: the defender's error on the blade, fixed once per blow. */
export interface EvasionRead {readonly heightMeters: number; readonly sideMeters: number; readonly timingMs: number}
/** The read error for an insight (0..1) and three uniform draws in [0, 1). */
export function evasionRead(insight: number, draws: readonly [number, number, number],
  config = EVASION_CONFIG): EvasionRead {
  const miss = 1 - Math.max(0, Math.min(1, insight));
  const s = (u: number) => (u * 2 - 1) * miss;
  return {heightMeters: s(draws[0]) * config.read.heightMeters, sideMeters: s(draws[1]) * config.read.sideMeters,
    timingMs: s(draws[2]) * config.read.timingMs};
}

/** The least gap (m) between the blade and the body at one moment. */
export function bladeGap(base: THREE.Vector3, tip: THREE.Vector3, body: readonly EvasionSphere[],
  offset: THREE.Vector3, samples = EVASION_CONFIG.bladeSamples): number {
  const p = new THREE.Vector3();
  let gap = Infinity;
  for (let i = 0; i <= samples; i++) {
    p.lerpVectors(base, tip, i / samples).sub(offset);
    for (const s of body) gap = Math.min(gap, Math.hypot(p.x - s.center[0], p.y - s.center[1], p.z - s.center[2]) - s.radius);
  }
  return gap;
}

export interface EvasionScore {
  readonly way: EvasionWay;
  /** Least gap over the blade's path as read (m); negative: it cuts. */
  readonly clearance: number;
  readonly clears: boolean;
  /** Distance gained from the attacker (m). */
  readonly gained: number;
  readonly stamina: number;
  readonly room: number;
}
export interface EvasionChoice {readonly way: EvasionWay; readonly scores: readonly EvasionScore[]}

/** Scores every offered way against the blade's path as read. */
export function scoreEvasion(blade: readonly EvasionBlade[], options: readonly EvasionOption[],
  read: EvasionRead = {heightMeters: 0, sideMeters: 0, timingMs: 0}, config = EVASION_CONFIG): EvasionScore[] {
  const out: EvasionScore[] = [];
  const shift = new THREE.Vector3(read.sideMeters, read.heightMeters, 0);
  const offset = new THREE.Vector3();
  for (const o of options) {
    if (!o.clipId || !o.inArena) continue;
    let least = Infinity, any = false;
    for (const b of blade) {
      const ms = Math.max(0, b.ms + read.timingMs);
      const body = o.bodyAt(ms);
      if (!body?.length) continue;
      any = true;
      const t = o.move.ms > 0 ? Math.min(1, ms / o.move.ms) : 1;
      const k = o.move.profile ? o.move.profile(t) : travel(t, .08);
      offset.set(o.move.dir[0] * o.move.meters * k, 0, o.move.dir[1] * o.move.meters * k);
      least = Math.min(least, bladeGap(b.base.clone().add(shift), b.tip.clone().add(shift), body, offset, config.bladeSamples));
    }
    if (!any) continue;
    out.push({way: o.way, clearance: least, clears: least >= config.clearMeters,
      gained: -o.move.dir[1] * o.move.meters, stamina: o.stamina, room: o.room});
  }
  return out;
}

/** Ranks by clearance (every way that clears ranks equal), then distance
 * gained, then stamina, then room; decided once. Null when nothing is offered. */
export function chooseEvasion(blade: readonly EvasionBlade[], options: readonly EvasionOption[],
  read?: EvasionRead, config = EVASION_CONFIG,
  /** Owner (15 Dec): a dodge made with the intent to roll (unit x, z in the
   * defender's frame: the roll's way). Among the ways that clear, the one
   * most along it, so the dodge and the roll read as one movement. */
  prefer?: readonly [number, number],
  /** Owner (24 Dec): the way this fighter means to take, if it clears (a
   * duck under a high blow keeps it in reach to answer). */
  wants?: EvasionWay | null): EvasionChoice | null {
  const scores = scoreEvasion(blade, options, read, config);
  if (!scores.length) return null;
  const dirOf = new Map(options.map(o => [o.way, o.move.dir] as const));
  const along = (w: EvasionWay): number => {
    const d = dirOf.get(w);
    return prefer && d ? d[0] * prefer[0] + d[1] * prefer[1] : 0;
  };
  const ranked = [...scores].sort((a, b) =>
    a.clears !== b.clears ? (a.clears ? -1 : 1)
    : !a.clears && Math.abs(a.clearance - b.clearance) > 1e-3 ? b.clearance - a.clearance
    : wants && a.clears && (a.way === wants) !== (b.way === wants) ? (a.way === wants ? -1 : 1)
    : prefer && Math.abs(along(a.way) - along(b.way)) > 1e-3 ? along(b.way) - along(a.way)
    : Math.abs(a.gained - b.gained) > 1e-3 ? b.gained - a.gained
    : Math.abs(a.stamina - b.stamina) > 1e-3 ? a.stamina - b.stamina
    : b.room - a.room);
  return {way: ranked[0]!.way, scores};
}
