import * as THREE from "three";
import {locomotionIntentFromMovement,type LocomotionIntent} from "@trilok/character-core";
import {DEFAULT_BODY_LIMITS,type BodyLimits} from "./FighterBody";
import {isLocomotionKind,limitLocomotionAccel,locomotionLimits,LOCOMOTION_PHYSICS} from "./LocomotionPhysics";
import {collideAndSlide, CONTROLLER, type Solid} from "./CollideAndSlide";
import {gradeAlong, slopeLimits, slopePace, slopeSlide, type SlopeGround} from "./Slope";

/** Only a controller-driven step needs walking legs over a melee clip.
 * The displacement alone can also be a lunge, collision or recoil. */
export type CombatLocomotionIntent=LocomotionIntent & {readonly stepping?:boolean};

export type MovementKind = "approach" | "retreat" | "dodge" | "step" | "evade" | "knockback" | "carried";

/**
 * C6.6 physics stage 1: how a body follows its plan. It steers toward where
 * the plan says it should be (gainPerSecond: a critically damped spring),
 * plus the plan's own acceleration, within its limits (FighterBody). A plan
 * a body cannot follow is left behind: it arrives late or short, never
 * faster than it could. Without a plan it brakes to rest; a new plan starts
 * from the speed and direction it already has (momentum).
 */
export const BODY_TRACKING = {
  gainPerSecond: 18,
  /** Integration step (ms): small enough to stay stable at the gain. */
  stepMs: 8,
  /** After its time is up, a plan the body lags still runs this long (ms),
   * toward its end point, then the body brakes where it is. */
  overtimeMs: 500,
  /** Arrived: this close (m) and this slow (m/s). */
  arriveMeters: .03, arriveMps: .25,
  /** A lag over this (m) when the time is up is reported (onShortfall). */
  reportMeters: .05,
  /** A plan is given at least the time the body needs to follow it (its
   * peak acceleration and speed within the limits, with this margin): a
   * plan asked faster is stretched (onStretch), not left behind. */
  fitMargin: 1.05,
  /** Samples of a plan when it is fitted. */
  fitSamples: 48,
  /** The body never runs faster than the plan's own peak speed by more
   * than this share (it never sprints to catch up a plan it lags). */
  speedCapShare: 1.1,
} as const;

interface Move {
  readonly actor: THREE.Object3D;
  readonly from: THREE.Vector3;
  readonly to: THREE.Vector3;
  readonly beganAt: number;
  readonly endsAt: number;
  readonly kind: MovementKind;
  /** Phase 4 run-up: speeds at the ends (m/s), when the move starts or ends
   * moving (a run handed into a strike). */
  readonly speeds?: {readonly start: number; readonly end: number};
  /** 6c close-out: the share of the path covered at time share t (a clip's
   * own travel curve), in place of the kind's profile. */
  readonly profile?: (t: number) => number;
  /** The body keeps its speed when this ends (a running jump lands). */
  readonly keepsSpeed?: boolean;
  /** Physics stage 1: the time-up lag has been reported. */
  reported?: boolean;
  /** Physics stage 1: the fastest the body follows it (m/s). */
  capMps?: number;
  /** Owner (16 Dec): its travel ramp share (runRamp), when body-limited. */
  ramp?: number;
}

function ease(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return x * x * (3 - 2 * x);
}
function dash(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return 1 - Math.pow(1 - x, 3);
}
/**
 * C6.6 rework R1: travel with physical acceleration. Speeds up over the
 * first `ramp` of the time, cruises, slows over the last `ramp`, arriving on
 * time (a trapezoid velocity profile). The peak is only 1/(1-ramp) of the
 * average speed, where the old curves peaked at 1.5x (ease) and 3x (dash,
 * at the very first frame): speeds no gait can show, so the feet slid.
 */
export function travel(t: number, ramp = .25): number {
  const x = Math.max(0, Math.min(1, t));
  const peak = 1 / (1 - ramp);
  if (x < ramp) return peak * x * x / (2 * ramp);
  if (x > 1 - ramp) return 1 - peak * (1 - x) * (1 - x) / (2 * ramp);
  return peak * (ramp / 2 + (x - ramp));
}

/** Movement rework: what counts as moving and standing (m/s; hysteresis),
 * and a start this soon after a stop (ms) is a stutter (review). */
export const MOVEMENT_FEEL = {movingMps: .3, stillMps: .12, stutterMs: 300} as const;

/** C6.6 crowd control: a body's ground radius is its widest torso
 * sphere times radiusScale (shoulders and arms); bodies keep their radii
 * plus marginMeters apart. */
export const BODY_COLLISION = {marginMeters: .05, radiusScale: 1.5,
  /** A body not yet measured (m). */
  radiusMeters: .3};

/**
 * C6.6 Phase 4: a trapezoid profile that may start and end moving, for a
 * run handed into a strike. Normalised: distance 1 over time 1; `s0`, `s1`
 * are the end speeds in those units (speed * time / distance); `a`, `b` the
 * shares of the time spent changing speed at each end. The cruise speed is
 * what covers the distance on time (never below 0; an infeasible pair is
 * eased toward the mean).
 */
export function travelProfile(t: number, s0: number, s1: number, a = .25, b = .25): number {
  const x = Math.max(0, Math.min(1, t));
  let v0 = Math.max(0, s0), v1 = Math.max(0, s1);
  // Ends faster than the mean can't all fit: scale them toward it.
  const over = (a * v0 + b * v1) / 2;
  const room = 1 - (a + b) / 2;
  if (over > 1 - 1e-6 || room <= 1e-6) { v0 = v1 = 1; a = b = 0; }
  const vc = Math.max(0, (1 - (a * v0 + b * v1) / 2) / Math.max(1e-6, 1 - (a + b) / 2));
  const cruiseFrom = a, cruiseTo = 1 - b;
  const p1 = a * (v0 + vc) / 2;
  if (x < cruiseFrom) return v0 * x + (vc - v0) * x * x / (2 * a);
  if (x <= cruiseTo) return p1 + vc * (x - cruiseFrom);
  const p2 = p1 + vc * (cruiseTo - cruiseFrom), u = x - cruiseTo;
  return Math.min(1, p2 + vc * u + (v1 - vc) * u * u / (2 * Math.max(1e-6, b)));
}

/** Owner (16 Dec): a body-limited run's ramp share at each end (of
 * travel): as long as reaches its peak speed (under `topShare` of its top)
 * at its acceleration, within [min, max] (max under 0.5 keeps a short
 * cruise between speeding up and slowing down: no abrupt turn-around). */
export const RUN_RAMP = {min: .25, max: .42, topShare: .9};
export function runRamp(meters: number, accel: number, topMps: number, rules = RUN_RAMP): number {
  if (!(meters > 0) || !(accel > 0)) return rules.min;
  const r = rules.max;
  // At the longest ramp: its time and peak speed at this acceleration.
  const t = Math.sqrt(meters / (r * (1 - r) * accel)), peak = meters / (t * (1 - r));
  const cap = topMps * rules.topShare;
  if (peak <= cap) return r;
  // Capped by its top speed: speed up to it, cruise, slow down.
  const total = meters / cap + cap / accel;
  return Math.min(rules.max, Math.max(rules.min, cap / accel / total));
}

/** Phase 4 carried run: the share of its time spent easing from the
 * carried speed, then slowing to rest (together the whole run). */
export const CARRIED_RUN_SHARES = {ease: .3, slow: .7};

/**
 * 6c: the least time (ms) a run carried in at `startSpeed` (m/s) needs to
 * cover `meters` and come to rest with its cruise under `peakSpeed`
 * (m/s). The profile covers time * (ease * start + cruise) / 2 when its
 * shares fill the run; a long gap (a target that hopped back) given only
 * the planned time cruised at 8 m/s.
 */
export function carriedRunMs(meters: number, startSpeed: number, minMs: number, peakSpeed: number): number {
  const perSecond = (CARRIED_RUN_SHARES.ease * Math.max(0, startSpeed) + Math.max(1e-3, peakSpeed)) / 2;
  return Math.max(minMs, meters / perSecond * 1000);
}

/** A drop a body does not step off by itself (m). */
const EDGE_METERS = .7;
/**
 * Presentation-only root movement. Gameplay reach is defined by equipment.
 * Moves sample absolute timestamps, independent of the number of rendered frames.
 */
export class CombatMovementController {
  private readonly home = new Map<THREE.Object3D, THREE.Vector3>();
  private readonly moves = new Map<THREE.Object3D, Move>();
  private readonly previousPresentation = new Map<THREE.Object3D,THREE.Vector3>();
  private readonly previousHeading = new Map<THREE.Object3D,number>();
  /** Physics stage 1: each body's velocity (m/s, world, on the ground). */
  private readonly velocity = new Map<THREE.Object3D, THREE.Vector3>();
  private readonly limits = new Map<THREE.Object3D, BodyLimits>();
  /** The largest acceleration each body was asked to make and made (m/s^2),
   * since the last reset (a check that no body moves beyond its limits). */
  readonly peakAccel = new Map<THREE.Object3D, {asked: number; made: number}>();
  /** Movement rework: a desired ground velocity per actor (drive), and
   * until when it holds (ms). */
  private readonly drives = new Map<THREE.Object3D, {velocity: THREE.Vector3; until: number; responsive:boolean}>();
  /**
   * Movement rework: how each body's travel reads (review): starts and
   * stops (crossing MOVEMENT_FEEL.movingMps), stutters (a start within
   * stutterMs of a stop), and its peak acceleration while walking or
   * running (m/s^2, frame to frame).
   */
  readonly feel = new Map<THREE.Object3D, {starts: number; stops: number; stutters: number; moving: boolean;
    stoppedAt: number; peakGaitAccel: number; lastV: THREE.Vector3 | null}>();
  /** The kind of each actor's last plan (its braking after it ends follows
   * the gait when it walked or ran). */
  private readonly lastKind = new Map<THREE.Object3D, MovementKind>();

  /** C6.6 physics stage 1: bodies follow plans within their limits (the
   * skinned Lab). Off: plans are placed exactly (the proxy Lab). */
  physicsBody = false;
  /** A plan the body could not follow: `meters` short when its time was up. */
  onShortfall: ((actor: THREE.Object3D, kind: MovementKind, meters: number) => void) | null = null;

  /** A body's limits (its build, how tired it is). */
  setLimits(actor: THREE.Object3D, limits: BodyLimits): void { this.limits.set(actor, limits); }
  /** What stands on the ground and stops a body (CollideAndSlide). */
  solids: readonly Solid[] = [];
  /** How high a body's feet are (world m): what it clears in the air. */
  feetOf: (actor: THREE.Object3D) => number = actor => actor.position.y;
  /** Whether it keeps from walking off an edge by itself. */
  mindsEdge: (actor: THREE.Object3D) => boolean = () => false;
  /** Met a surface (its normal, away from it), for review. */
  onCollide: ((actor: THREE.Object3D, normal: {readonly x: number; readonly z: number}, speedInto: number) => void) | null = null;
  /** Where each body last stood clear: the next sweep starts there. */
  private readonly clearAt = new Map<THREE.Object3D, {x: number; z: number}>();
  /** Every move since the last one ends here, whatever made it: swept from
   * where the body last stood clear, it slides along what it meets. A plan
   * under way shifts with it (`placed`). */
  private slide(actor: THREE.Object3D, now: number, seconds: number, others: readonly Solid[] = []): boolean {
    const p = actor.position, from = this.clearAt.get(actor) ?? {x: p.x, z: p.z};
    const r = collideAndSlide(from, p, this.radiusOf(actor), this.feetOf(actor),
      {solids: others.length ? [...this.solids, ...others] : this.solids, ground: this.ground, bounds: this.bounds, ...(this.mindsEdge(actor) ? {edge: EDGE_METERS} : {})}, CONTROLLER.pushMps * seconds);
    p.x = r.x; p.z = r.z;
    this.clearAt.set(actor, {x: p.x, z: p.z});
    if (!r.normals.length) return false;
    const v = this.velocity.get(actor);
    for (const n of r.normals) {
      const into = v ? -(v.x * n.x + v.z * n.z) : 0;
      if (into <= 0) continue;
      v!.x += n.x * into; v!.z += n.z * into;
      this.onCollide?.(actor, n, into);
    }
    this.touching.set(actor, {normals: r.normals, aside: r.aside, until: now + CONTROLLER.touchMs});
    return true;
  }
  private radiusOf(actor: THREE.Object3D): number { return this.bodyRadius.get(actor) ?? BODY_COLLISION.radiusMeters; }
  /** The surfaces it last met. */
  private readonly touching = new Map<THREE.Object3D, {normals: readonly {x: number; z: number}[]; aside?: {x: number; z: number}; until: number}>();
  /** What it is steered at, along the surfaces it touches: its legs push
   * along a wall, not into it. */
  private alongSurfaces(actor: THREE.Object3D, drive: THREE.Vector3, now: number): void {
    const t = this.touching.get(actor);
    if (!t || now > t.until) return;
    let into = 0;
    for (const n of t.normals) {
      const d = -(drive.x * n.x + drive.z * n.z);
      if (d > 0) { drive.x += n.x * d; drive.z += n.z * d; into = Math.max(into, d); }
    }
    const least = CONTROLLER.around * into;
    if (t.aside && drive.length() < least) drive.set(t.aside.x * least, 0, t.aside.z * least);
  }
  /** All of them, clear of what is solid and of each other: one held by a
   * wall gives no ground, so the other is the one moved. */
  private resolve(now: number, seconds: number): void {
    this.separateBodies(now);
    const held = new Set([...this.home.keys()].filter(actor => this.slide(actor, now, seconds)));
    if (!held.size) return;
    for (const a of held) for (const b of this.bodyRadius.keys()) {
      if (a === b || held.has(b) || !this.bodyRadius.has(a)) continue;
      const gap = this.bodyGap(a, b), dx = b.position.x - a.position.x, dz = b.position.z - a.position.z, d = Math.hypot(dx, dz);
      if (d >= gap || d < 1e-4) continue;
      this.shift(b, new THREE.Vector3(dx, 0, dz).multiplyScalar((gap - d) / d));
      this.slide(b, now, seconds);
    }
  }
  /** Off the ground (a fall): nothing to push against. */
  offGround: (actor: THREE.Object3D) => boolean = () => false;
  /** The ground they move over (null: flat). */
  ground: SlopeGround | null = null;
  /** Rise per metre where it stands, the way it moves (or along `way`). */
  gradeOf(actor: THREE.Object3D, way: {readonly x: number; readonly z: number} | undefined = this.velocity.get(actor)): number {
    return way ? gradeAlong(this.ground, actor.position.x, actor.position.z, way.x, way.z) : 0;
  }
  limitsOf(actor: THREE.Object3D): BodyLimits { return this.limits.get(actor) ?? DEFAULT_BODY_LIMITS; }
  /** The body's velocity now (m/s, world, on the ground). */
  velocityOf(actor: THREE.Object3D): THREE.Vector3 { return this.velocity.get(actor)?.clone() ?? new THREE.Vector3(); }

  register(actor: THREE.Object3D): void {
    this.home.set(actor, actor.position.clone());
    this.previousPresentation.set(actor,actor.position.clone());
    this.previousHeading.set(actor,actor.rotation.y);
  }

  approach(
    actor: THREE.Object3D,
    target: THREE.Object3D,
    reachMeters: number,
    now: number,
    durationMs: number,
    /** Phase 4 run-up: speeds at the ends (m/s); omitted, from the speed
     * it already approaches at (a re-plan keeps its pace) and to rest. */
    speeds?: {readonly start: number; readonly end: number},
  ): number {
    this.beforePlan(now);
    const toward = actor.position.clone().sub(target.position);
    toward.y = 0;
    const distance = toward.length();
    if (distance < 0.0001 || distance <= reachMeters) {
      this.moves.delete(actor);
      return 0;
    }
    toward.multiplyScalar(1 / distance);
    const desired = target.position.clone().addScaledVector(toward, reachMeters);
    desired.y = actor.position.y;
    const running = this.moves.get(actor);
    if (!speeds && running?.kind === "approach") {
      // Still heading the same way: carry the pace in.
      const was = running.to.clone().sub(running.from).setY(0).normalize();
      const pace = this.speedOf(actor, now);
      if (pace > .3 && was.dot(desired.clone().sub(actor.position).setY(0).normalize()) > .7) speeds = {start: pace, end: 0};
    }
    return this.begin(actor, desired, now, durationMs, "approach", speeds);
  }

  retreat(actor: THREE.Object3D, now: number, durationMs: number): number {
    const destination = this.home.get(actor);
    if (!destination) throw new Error("Unregistered combatant.");
    this.beforePlan(now);
    return this.begin(actor, destination, now, durationMs, "retreat");
  }

  dodge(
    actor: THREE.Object3D,
    attacker: THREE.Object3D,
    now: number,
    durationMs: number,
    distance = 2,
    /** Sideways (to the actor's right) or straight back from the attacker
     * (the skinned Lab's back-hop dodge). */
    direction: "side" | "left" | "back" | "back-side" = "side",
    /** R3.1: a step with physical acceleration (the gait shows it) instead
     * of the dodge's dash, for in-place dodge clips and side escapes.
     * "evade" (state-machine rework): a reaction dodge that ends where it
     * lands (the old dash sprang back to where it started) at a speed a
     * body can show (a short ramp, then a steady burst). */
    step: boolean | "evade" = false,
  ): void {
    this.beforePlan(now);
    const toward = attacker.position.clone().sub(actor.position);
    toward.y = 0;
    toward.normalize();
    const away = direction === "back" ? toward.clone().negate() :
      // C6.6: a reaction dodge, out of the swing's reach and its arc.
      direction === "back-side" ? new THREE.Vector3(-toward.z - toward.x, 0, toward.x - toward.z).normalize() :
      direction === "left" ? new THREE.Vector3(toward.z, 0, -toward.x) :
      new THREE.Vector3(-toward.z, 0, toward.x);
    const destination = actor.position.clone().addScaledVector(away, distance);
    this.begin(actor, destination, now, durationMs, step === "evade" ? "evade" : step ? "step" : "dodge");
  }

  /** C6.6 Phase 2: a reaction dodge along a given ground direction (unit,
   * world), ending where it lands (see dodge, step "evade"). */
  dodgeAway(actor: THREE.Object3D, away: THREE.Vector3, now: number, durationMs: number, distance: number,
    profile?: (t: number) => number, keepsSpeed = false): void {
    this.beforePlan(now);
    const dir = away.clone().setY(0).normalize();
    this.begin(actor, actor.position.clone().addScaledVector(dir, distance), now, durationMs, "evade", undefined, profile, keepsSpeed);
  }

  /** Physics stage 2: travel a clip carries the body (a reaction's steps),
   * along a world direction on the clip's own curve: placed exactly, as
   * the clip's feet go. */
  carry(actor: THREE.Object3D, direction: THREE.Vector3, now: number, durationMs: number, meters: number,
    profile: (t: number) => number): void {
    this.beforePlan(now);
    const dir = direction.clone().setY(0).normalize();
    this.begin(actor, actor.position.clone().addScaledVector(dir, meters), now, durationMs, "carried", undefined, profile);
  }

  /**
   * Movement rework: walk at a desired ground velocity (m/s, world): the
   * body speeds up, turns and slows toward it within its gait
   * (LOCOMOTION_PHYSICS), as a stick does in the big third-person games.
   * It holds for driveHoldMs unless given again, then the body brakes to
   * rest. A plan (approach, stepTo, a dodge...) takes over while it runs.
   * Without the physical body, the actor is placed at that velocity.
   */
  drive(actor: THREE.Object3D, velocity: THREE.Vector3, now: number, responsive=false): void {
    if (!this.home.has(actor)) throw new Error("Unregistered combatant.");
    const v = velocity.clone().setY(0);
    this.drives.set(actor, {velocity: v, responsive, until: now + LOCOMOTION_PHYSICS.driveHoldMs});
  }
  /** The desired velocity it is driven at now (null: none). */
  driveOf(actor: THREE.Object3D, now: number): THREE.Vector3 | null {
    const d = this.drives.get(actor);
    return d && now <= d.until ? d.velocity.clone() : null;
  }

  /** Release steering without cancelling authored travel or hit displacement. */
  clearDrive(actor:THREE.Object3D):void { this.drives.delete(actor); }

  /** Stops a move where it is now (a hit cut it short). With the physical
   * body it brakes to rest from the speed it has. */
  halt(actor: THREE.Object3D, now: number): void {
    this.beforePlan(now);
    this.moves.delete(actor);
  }

  /** Its run goes over into a clip that has strides of its own: of the speed
   * it has, `keepMps` stays its own (the clip carries the rest). */
  handOver(actor: THREE.Object3D, keepMps: number, now: number): void {
    this.halt(actor, now);
    this.velocity.get(actor)?.clampLength(0, Math.max(0, keepMps));
  }

  /** A step to a chosen point (an escape strafe) with physical
   * acceleration, the gait showing it. */
  stepTo(actor: THREE.Object3D, destination: THREE.Vector3, now: number, durationMs: number,
    /** Owner (16 Dec): speeds at the ends (m/s): a step chained onto one
     * still under way starts at the pace the body has. Omitted: rest. */
    speeds?: {readonly start: number; readonly end: number}): number {
    this.beforePlan(now);
    const to = destination.clone();
    to.y = actor.position.y;
    return this.begin(actor, to, now, durationMs, "step", speeds);
  }

  /** A blow's push (combat/ImpactFeel): starts after the hit-stop
   * (`delayMs`), fast out then settling; it ends where it lands. */
  push(actor: THREE.Object3D, destination: THREE.Vector3, now: number, delayMs: number, durationMs: number): void {
    this.beforePlan(now);
    // Shoved up a slope it stops sooner, down one it slides further.
    const by = destination.clone().sub(actor.position).setY(0);
    const to = actor.position.clone().addScaledVector(by, slopeSlide(this.gradeOf(actor, by)));
    this.begin(actor, to, now + Math.max(0, delayMs), durationMs, "knockback");
  }

  /** The arena every move ends inside (null: unbounded). */
  bounds: {readonly center: THREE.Vector3; readonly radius: number} | null = null;

  private begin(actor: THREE.Object3D, destination: THREE.Vector3, now: number, durationMs: number, kind: MovementKind,
    speeds?: {readonly start: number; readonly end: number}, profile?: (t: number) => number, keepsSpeed = false): number {
    if (!this.home.has(actor)) throw new Error("Unregistered combatant.");
    if (!Number.isFinite(durationMs) || durationMs <= 0) throw new Error("Invalid movement duration.");
    const to = destination.clone();
    if (this.bounds) {
      const offset = to.clone().sub(this.bounds.center).setY(0);
      if (offset.length() > this.bounds.radius) to.copy(this.bounds.center).add(offset.setLength(this.bounds.radius)).setY(destination.y);
    }
    // A walk or run up a slope takes longer.
    const grade = isLocomotionKind(kind) ? this.gradeOf(actor, to.clone().sub(actor.position)) : 0;
    if (grade && !speeds) durationMs /= slopePace(grade);
    this.placed.delete(actor);
    this.lastKind.set(actor, kind);
    this.drives.delete(actor);
    const move: Move = {
      actor,
      from: actor.position.clone(),
      to,
      beganAt: now,
      endsAt: now + durationMs,
      kind,
      ...(speeds ? {speeds} : {}),
      ...(profile ? {profile} : {}),
      ...(keepsSpeed ? {keepsSpeed} : {}),
    };
    let given = durationMs;
    if (this.physicsBody && !profile) {
      // Physics stage 1: a plan the body cannot follow in its time is given
      // the time it needs (speeds scale as 1/k, accelerations as 1/k^2).
      const limits = this.limitsOf(actor);
      const top = kind==="approach" || isLocomotionKind(kind) ? Math.min(limits.topMps,this.travelLimitMps) : limits.topMps;
      // Movement rework: walking, running and stepping are fitted to the
      // gait's limits at the plan's speed (LOCOMOTION_PHYSICS).
      const gait = LOCOMOTION_PHYSICS.enabled && isLocomotionKind(kind);
      const accelAt = (speed: number) => gait ? (l => Math.min(l.accel, l.brake))(slopeLimits(locomotionLimits(speed, limits), grade)) : limits.accel;
      // Stretched k times, a plan's speeds fall by k and its accelerations
      // by k^2; the gait allows less at a lower speed, so the stretch is
      // found by iterating (a few steps converge).
      const stretch = (f: {speed: number; accel: number}) => {
        let k = 1;
        for (let i = 0; i < (gait ? 6 : 1); i++)
          k = Math.max(1, Math.sqrt(f.accel / Math.max(1e-6, accelAt(f.speed / k))) * BODY_TRACKING.fitMargin,
            f.speed / Math.max(1e-6, top) * BODY_TRACKING.fitMargin);
        return k;
      };
      let fit = this.planPeaks(move);
      // Owner (16 Dec): a run the body cannot make in its time speeds up
      // for longer (a longer ramp, at the same acceleration) instead of
      // only touching its limit: a 4.4 m run took 1.65 s on 25% ramps.
      const travels = !speeds && (move.kind === "step" || this.physicalTravel && (kind === "approach" || kind === "retreat"));
      if (travels && stretch(fit) > 1.001) {
        move.ramp = runRamp(move.from.distanceTo(to), gait ? accelAt(fit.speed / stretch(fit)) : Math.min(limits.accel, limits.brake), top);
        fit = this.planPeaks(move);
      }
      const k = stretch(fit);
      if (k > 1.001) {
        given = durationMs * k;
        (move as {endsAt: number}).endsAt = now + given;
        this.onStretch?.(actor, kind, durationMs, given);
      }
      move.capMps = Math.max(.5, fit.speed / (k > 1.001 ? k : 1) * BODY_TRACKING.speedCapShare);
    }
    this.moves.set(actor, move);
    return given;
  }
  /** A plan's peak speed (m/s) and acceleration (m/s^2), sampled. */
  private planPeaks(move: Move): {speed: number; accel: number} {
    const n = BODY_TRACKING.fitSamples, T = move.endsAt - move.beganAt;
    const p = new THREE.Vector3(), q = new THREE.Vector3(), r = new THREE.Vector3();
    let speed = 0, accel = 0;
    const h = T / n;
    for (let i = 0; i <= n; i++) {
      const at = move.beganAt + i * h;
      this.planAt(move, at - h / 2, p); this.planAt(move, at, q); this.planAt(move, at + h / 2, r);
      // Inside the plan only (it is held at both ends).
      if (i > 0 && i < n) accel = Math.max(accel, r.clone().add(p).addScaledVector(q, -2).length() / Math.pow(h / 2000, 2));
      speed = Math.max(speed, r.distanceTo(p) / (h / 1000));
    }
    return {speed, accel};
  }
  /** Physics stage 1: a plan was given more time than asked (ms). */
  onStretch: ((actor: THREE.Object3D, kind: MovementKind, askedMs: number, givenMs: number) => void) | null = null;

  /** C6.6 skinned actors: approach and retreat with physical acceleration
   * (travel); the proxy Lab keeps its original curves. */
  physicalTravel = false;

  /** Each move's ground covered as it plays (m, at m/s): what it costs
   * the body is the caller's (stamina). */
  onTravel: ((actor: THREE.Object3D, kind: MovementKind, meters: number, speedMps: number) => void) | null = null;
  // In the Lab a pointer event can be ahead of the next simulation tick.
  // Keep its plan timestamp, but never integrate either fighter on the input clock.
  constructor(private readonly clock: "automatic" | "fixed" = "automatic",
    private readonly travelLimitMps=Infinity) {}
  private beforePlan(now:number):void {
    if(this.clock==="automatic") this.update(now);
  }
  private readonly integration = [new THREE.Vector3(),new THREE.Vector3(),new THREE.Vector3(),
    new THREE.Vector3(),new THREE.Vector3(),new THREE.Vector3()] as const;
  private lastUpdateAt: number | null = null;

  update(now: number): void {
    if(this.clock==="fixed" && this.lastUpdateAt!==null && now<this.lastUpdateAt) return;
    const dt = this.lastUpdateAt === null ? 0 : now - this.lastUpdateAt;
    const from = this.lastUpdateAt ?? now;
    this.lastUpdateAt = now;
    const actors = this.physicsBody ? [...this.home.keys()] : [...this.moves.keys()];
    for (const actor of actors) {
      const movement = this.moves.get(actor);
      // Ground moved by others since this last placed it (a clip's lunge,
      // a strike's follow step, crowd control) is kept: the rest of the
      // path shifts with it instead of the lerp erasing it.
      const placed = this.placed.get(actor);
      if (placed && movement) {
        const dx = actor.position.x - placed.x, dz = actor.position.z - placed.z;
        if (dx * dx + dz * dz > 1e-12) { movement.from.x += dx; movement.from.z += dz; movement.to.x += dx; movement.to.z += dz; }
      }
      const v = this.velocity.get(actor) ?? new THREE.Vector3();
      this.velocity.set(actor, v);
      const driven = !movement && !!this.driveOf(actor, now);
      if (!movement && !driven && v.lengthSq() < 1e-6) { v.set(0, 0, 0); this.placed.delete(actor); continue; }
      const was = actor.position.clone();
      const exact = !this.physicsBody || !!movement?.profile;
      if (exact && movement) {
        const t = Math.max(0, Math.min(1, (now - movement.beganAt) / (movement.endsAt - movement.beganAt)));
        actor.position.copy(movement.from).lerp(movement.to, this.blend(movement, t)).setY(was.y);
        // (Its last tick covers only part of a step: the speed is the tick before's.)
        if (dt > 0 && !(movement.keepsSpeed && now > movement.endsAt)) v.set((actor.position.x - was.x) / (dt / 1000), 0, (actor.position.z - was.z) / (dt / 1000));
      } else if (dt > 0 && !this.physicsBody) {
        // Driven without the physical body: placed at its velocity.
        const d = this.driveOf(actor, now);
        v.copy(d ?? new THREE.Vector3());
        actor.position.addScaledVector(v, dt / 1000).setY(was.y);
      } else if (dt > 0) this.integrate(actor, movement, v, from, now);
      // A driven body's retreat point follows it (as rehome did).
      if (driven) this.home.get(actor)?.copy(actor.position);
      if (this.onTravel && dt > 0) {
        const meters = Math.hypot(actor.position.x - was.x, actor.position.z - was.z);
        if (meters > 0) this.onTravel(actor, movement?.keepsSpeed ? "carried" : movement?.kind ?? "step", meters, meters / (dt / 1000));
      }
      if (dt > 0) this.recordFeel(actor, movement, v, dt, now);
      if (movement) {
        const done = now >= movement.endsAt;
        if (done && exact) { this.moves.delete(actor); if (this.physicsBody && movement.profile && !movement.keepsSpeed) v.set(0, 0, 0); }
        else if (done) {
          const off = Math.hypot(actor.position.x - movement.to.x, actor.position.z - movement.to.z);
          if (!movement.reported) {
            movement.reported = true;
            if (off > BODY_TRACKING.reportMeters) this.onShortfall?.(actor, movement.kind, off);
          }
          if ((off <= BODY_TRACKING.arriveMeters && v.length() <= BODY_TRACKING.arriveMps) ||
              now - movement.endsAt >= BODY_TRACKING.overtimeMs) this.moves.delete(actor);
        }
      }
      if (this.moves.has(actor) || v.lengthSq() > 1e-6) this.placed.set(actor, (placed ?? new THREE.Vector3()).copy(actor.position));
      else this.placed.delete(actor);
    }
    this.resolve(now, dt / 1000);
  }
  private recordFeel(actor: THREE.Object3D, movement: Move | undefined, v: THREE.Vector3, dt: number, now: number): void {
    let f = this.feel.get(actor);
    if (!f) { f = {starts: 0, stops: 0, stutters: 0, moving: false, stoppedAt: -Infinity, peakGaitAccel: 0, lastV: null}; this.feel.set(actor, f); }
    const speed = v.length(), c = MOVEMENT_FEEL;
    if (!f.moving && speed > c.movingMps) {
      f.moving = true; f.starts++;
      if (now - f.stoppedAt < c.stutterMs) f.stutters++;
    } else if (f.moving && speed < c.stillMps) { f.moving = false; f.stops++; f.stoppedAt = now; }
    const gait = movement ? isLocomotionKind(movement.kind) : !!this.driveOf(actor, now) || isLocomotionKind(this.lastKind.get(actor));
    if (f.lastV && gait) f.peakGaitAccel = Math.max(f.peakGaitAccel, v.distanceTo(f.lastV) / (dt / 1000));
    f.lastV = v.clone();
  }
  /** The movement feel report (review), per registered actor in order. */
  feelReport(): {starts: number; stops: number; stutters: number; peakGaitAccel: number}[] {
    return [...this.home.keys()].map(a => {
      const f = this.feel.get(a);
      return {starts: f?.starts ?? 0, stops: f?.stops ?? 0, stutters: f?.stutters ?? 0, peakGaitAccel: +(f?.peakGaitAccel ?? 0).toFixed(2)};
    });
  }
  /** The plan's place at `at` (on the ground). */
  private planAt(movement: Move, at: number, out: THREE.Vector3): THREE.Vector3 {
    const t = Math.max(0, Math.min(1, (at - movement.beganAt) / (movement.endsAt - movement.beganAt)));
    return out.copy(movement.from).lerp(movement.to, this.blend(movement, t));
  }
  /** Physics stage 1: follows the plan (or brakes, without one) from `from`
   * to `to` (ms) within the body's limits. */
  private integrate(actor: THREE.Object3D, movement: Move | undefined, v: THREE.Vector3, from: number, to: number): void {
    const limits = this.limitsOf(actor);
    const steps = Math.max(1, Math.ceil((to - from) / BODY_TRACKING.stepMs));
    const h = (to - from) / steps, s = h / 1000;
    const w = BODY_TRACKING.gainPerSecond, kp = w * w, kd = 2 * w;
    const p = actor.position, y = p.y;
    const [ref,before,after,a,refV,refA] = this.integration;
    const peak = this.peakAccel.get(actor) ?? {asked: 0, made: 0};
    const on = LOCOMOTION_PHYSICS.enabled;
    const loose = !movement && this.offGround(actor);
    const drive = !movement && on && !loose ? this.driveOf(actor, to) : null;
    const responsive=drive&&this.drives.get(actor)?.responsive;
    const travel = movement ? movement.kind==="approach" || isLocomotionKind(movement.kind) : !!drive;
    const gaitBrake = on && !movement && (isLocomotionKind(this.lastKind.get(actor)) || this.drives.has(actor));
    const gaitLimited = on && (movement ? isLocomotionKind(movement.kind) && !movement.speeds?.end : !!drive || gaitBrake);
    // On a slope: gravity along the way it goes, and the pace it can keep.
    const grade = gaitLimited ? this.gradeOf(actor, v.lengthSq() > .01 ? v : drive ?? undefined) : 0;
    if (drive) { drive.multiplyScalar(slopePace(this.gradeOf(actor, drive))); this.alongSurfaces(actor, drive, to); }
    for (let i = 1; i <= steps; i++) {
      const at = from + h * i;
      if (movement && at >= movement.beganAt) {
        // The plan's place, speed and acceleration (central differences).
        const e = 4;
        this.planAt(movement, at, ref);
        this.planAt(movement, at - e, before);
        this.planAt(movement, at + e, after);
        refV.copy(after).sub(before).multiplyScalar(1000 / (2 * e));
        refA.copy(after).add(before).addScaledVector(ref, -2).multiplyScalar(1e6 / (e * e));
        a.copy(refA).addScaledVector(ref.sub(p).setY(0), kp).addScaledVector(refV.sub(v), kd).setY(0);
      } else if (movement) a.copy(v).multiplyScalar(-1 / Math.max(s, 1e-3));
      else if (drive) {
        // Driven: toward the desired velocity (within the gait, below).
        a.copy(drive).sub(v).multiplyScalar(1 / Math.max(s, 1e-3)).setY(0);
      } else if (loose) a.set(0, 0, 0);
      else {
        // No plan: brake to rest (within the gait after a walk or run).
        const speed = v.length();
        const brake = gaitBrake ? slopeLimits(locomotionLimits(speed, limits), grade).brake : limits.brake;
        a.copy(v).multiplyScalar(speed > 0 ? -Math.min(brake, speed / s) / speed : 0);
      }
      const asked = a.length();
      if (gaitLimited) {
        // Movement rework: walking and running speed up, slow and turn
        // only as a gait can (LOCOMOTION_PHYSICS).
        const gait=locomotionLimits(v.length(),limits);
        // Hand steering can plant and brake more firmly. Keep the same body
        // limits as authored movement and leave autonomous travel unchanged.
        const l=limitLocomotionAccel(a.x,a.z,v.x,v.z,slopeLimits(responsive?{
          accel:Math.min(limits.accel,gait.accel*1.65),
          brake:Math.min(limits.brake,gait.brake*1.8),
          lateral:gait.lateral*1.3
        }:gait,grade));
        // Never more than the speed change asked this step (no overshoot).
        a.set(l.x, 0, l.z);
        peak.made = Math.max(peak.made, a.length());
      } else {
        const limit = a.dot(v) < 0 ? limits.brake : limits.accel;
        if (asked > limit) a.multiplyScalar(limit / asked);
        peak.made = Math.max(peak.made, Math.min(asked, limit));
      }
      peak.asked = Math.max(peak.asked, asked);
      v.addScaledVector(a, s).setY(0);
      const cap = movement && at >= movement.beganAt ? movement.capMps : undefined;
      if (cap !== undefined && v.length() > cap) {
        // Movement rework: a walk or run over the plan's pace slows to it at
        // the gait's braking (it was cut in one step: a jolt of the body).
        const speed = v.length();
        v.setLength(gaitLimited ? Math.max(cap, speed - locomotionLimits(speed, limits).brake * s) : cap);
      }
      // Tracking corrections may exceed even a speed-fitted plan. Bound
      // locomotion before displacement, leaving impulses and clip profiles alone.
      if(travel && v.lengthSq()>this.travelLimitMps*this.travelLimitMps)v.setLength(this.travelLimitMps);
      p.addScaledVector(v, s);
      p.y = y;
    }
    this.peakAccel.set(actor, peak);
  }
  /** Where update last placed each moving actor. */
  private readonly placed = new Map<THREE.Object3D, THREE.Vector3>();

  /** Each fighter's body radius on the ground (m); bodies with one never
   * overlap (BODY_COLLISION). */
  private readonly bodyRadius = new Map<THREE.Object3D, number>();
  setBodyRadius(actor: THREE.Object3D, meters: number): void {
    if (Number.isFinite(meters) && meters > 0) this.bodyRadius.set(actor, meters);
  }
  /** It lies where physics has laid it: nobody's steps push it about. */
  clearBodyRadius(actor: THREE.Object3D): void { this.bodyRadius.delete(actor); }
  /** The gap two bodies keep between their roots (m), or 0 without radii. */
  bodyGap(a: THREE.Object3D, b: THREE.Object3D): number {
    const ra = this.bodyRadius.get(a), rb = this.bodyRadius.get(b);
    return ra && rb ? ra + rb + BODY_COLLISION.marginMeters : 0;
  }
  /** Two bodies touching: a run toward the other is over, its speed into
   * the other spent. Steps aside and pushes go on. */
  endApproach(a:THREE.Object3D,b:THREE.Object3D):void{
    for(const [actor,other] of [[a,b],[b,a]] as const){
      if(this.moves.get(actor)?.kind==="approach")this.moves.delete(actor);
      const v=this.velocity.get(actor);
      if(!v)continue;
      const toward=other.position.clone().sub(actor.position).setY(0).normalize(),closing=v.dot(toward);
      if(closing>0&&!this.moves.has(actor))v.addScaledVector(toward,-closing);
    }
  }
  /** Carry a posed contact correction through the remaining movement path.
   * Transfer the share of a fighter pinned at the arena edge to the other. */
  separatePoses(a:THREE.Object3D,b:THREE.Object3D,axis:THREE.Vector3,gap:number,now:number):void{
    const room=(actor:THREE.Object3D,sign:number)=>{
      if(!this.bounds)return gap;
      const offset=actor.position.clone().sub(this.bounds.center).setY(0);
      const along=offset.dot(axis)*sign;
      return Math.max(0,Math.sqrt(Math.max(0,this.bounds.radius**2-offset.lengthSq()+along**2))-along);
    };
    const moving=this.isMoving(a,now);
    const share=moving===this.isMoving(b,now) ? .5 : moving?1:0;
    const right=room(b,1),left=Math.min(room(a,-1),Math.max(gap*share,gap-right));
    this.shift(a,axis.clone().multiplyScalar(-left));
    this.shift(b,axis.clone().multiplyScalar(Math.min(right,gap-left)));
    this.slide(a,now,0);this.slide(b,now,0);
  }
  /** Moved out of a wall its pose reaches into (WallContact): what it was
   * doing shifts with it. */
  nudge(actor:THREE.Object3D,by:THREE.Vector3,now:number):void{this.shift(actor,by);this.slide(actor,now,0);}
  /**
   * C6.6 crowd control: two bodies never pass into each other. Overlap is
   * pushed out along the line between them; a fighter on the move yields
   * (a still one stays put), and the rest of its move is shifted with it,
   * so a dodge or a run slides round the other body instead of through.
   */
  private separateBodies(now: number): void {
    const actors = [...this.bodyRadius.keys()];
    for (let i = 0; i < actors.length; i++) for (let j = i + 1; j < actors.length; j++) {
      const a = actors[i]!, b = actors[j]!;
      const gap = this.bodyGap(a, b);
      const axis = new THREE.Vector3(b.position.x - a.position.x, 0, b.position.z - a.position.z);
      let d = axis.length();
      // (One standing well over the other, on a ledge, is not in its way.)
      if (d >= gap || Math.abs(a.position.y - b.position.y) > 1.7) continue;
      if (d < 1e-4) {
        // Stacked: apart along a's move (or any way).
        const move = this.moves.get(a) ?? this.moves.get(b);
        axis.copy(move ? move.to.clone().sub(move.from) : new THREE.Vector3(1, 0, 0)).setY(0);
        if (axis.lengthSq() < 1e-8) axis.set(1, 0, 0);
        d = 0;
      }
      axis.normalize();
      const movingA = this.isMoving(a, now), movingB = this.isMoving(b, now);
      const shareA = movingA === movingB ? .5 : movingA ? 1 : 0;
      // A driven fighter pressing against another body cannot bank speed
      // into it and burst forward when contact ends. Preserve lateral motion.
      for(const actor of [a,b]){
        if(!this.drives.get(actor)?.responsive||this.moves.has(actor))continue;
        const v=this.velocity.get(actor);
        if(!v)continue;
        const closing=v.dot(axis);
        if(actor===a?closing>0:closing<0)v.addScaledVector(axis,-closing);
      }
      const overlap = gap - d;
      this.shift(a, axis.clone().multiplyScalar(-overlap * shareA));
      this.shift(b, axis.clone().multiplyScalar(overlap * (1 - shareA)));
    }
  }
  private isMoving(actor: THREE.Object3D, now: number): boolean {
    const m = this.moves.get(actor);
    return !!m && now >= m.beganAt || (this.velocity.get(actor)?.lengthSq() ?? 0) > .0025;
  }
  private shift(actor: THREE.Object3D, by: THREE.Vector3): void {
    if (by.lengthSq() < 1e-12) return;
    actor.position.add(by);
    const m = this.moves.get(actor);
    if (m) { m.from.add(by); m.to.add(by); }
    this.placed.get(actor)?.add(by);
  }

  /** C6.6 Phase 6b: where its current move will have carried it at `at`
   * (its position now when it is not moving): an archer loosing on the move
   * looses from there. */
  positionAt(actor: THREE.Object3D, at: number): THREE.Vector3 {
    const movement = this.moves.get(actor);
    if (!movement) return actor.position.clone();
    const t = Math.max(0, Math.min(1, (at - movement.beganAt) / (movement.endsAt - movement.beganAt)));
    return movement.from.clone().lerp(movement.to, this.blend(movement, t)).setY(actor.position.y);
  }

  /** C6.6 Phase 6b: the average pace of its current move (m/s; 0: not moving). */
  paceOf(actor: THREE.Object3D): number {
    const movement = this.moves.get(actor);
    return movement ? movement.from.distanceTo(movement.to) / Math.max(1e-3, (movement.endsAt - movement.beganAt) / 1000) : 0;
  }

  /** The fastest its current move goes (m/s; 0: not moving): a re-plan
   * that carries a run's pace into a short move can peak above its average. */
  peakSpeedOf(actor: THREE.Object3D): number {
    const movement = this.moves.get(actor);
    if (!movement) return 0;
    const span = movement.endsAt - movement.beganAt, length = movement.from.distanceTo(movement.to), n = 24;
    let peak = 0;
    for (let i = 1; i <= n; i++)
      peak = Math.max(peak, (this.blend(movement, i / n) - this.blend(movement, (i - 1) / n)) * length / (span / n / 1000));
    return peak;
  }

  /** Ground speed (m/s) of its current move at `now` (0: not moving). */
  speedOf(actor: THREE.Object3D, now: number): number {
    if (this.physicsBody) return this.velocity.get(actor)?.length() ?? 0;
    const movement = this.moves.get(actor);
    if (!movement) return 0;
    const span = movement.endsAt - movement.beganAt, h = .01;
    const t = Math.max(h, Math.min(1, (now - movement.beganAt) / span));
    const along = (this.blend(movement, t) - this.blend(movement, t - h)) * movement.from.distanceTo(movement.to);
    return Math.max(0, along / (h * span / 1000));
  }

  /** The share of its path a move has covered at time share `t`. */
  private blend(movement: Move, t: number): number {
      // Approach accelerates early, avoiding the linear sliding appearance.
      // Dodging peaks quickly so the model visibly clears the strike at impact.
      const length = movement.from.distanceTo(movement.to), seconds = (movement.endsAt - movement.beganAt) / 1000;
      if (movement.profile) return movement.profile(t);
      return movement.speeds && length > 1e-4
        ? travelProfile(t, movement.speeds.start * seconds / length, movement.speeds.end * seconds / length,
          // Moving at the start: it eases from that speed over the first
          // 30%, then slows to rest (or holds its speed to the end).
          movement.speeds.start > 0 ? CARRIED_RUN_SHARES.ease : .25,
          movement.speeds.end > 0 ? 0 : movement.speeds.start > 0 ? CARRIED_RUN_SHARES.slow : .25)
        : movement.kind === "dodge"
        ? t < .18 ? dash(t / .18) : 1 - ease((t - .18) / .82)
        : movement.kind === "evade" || movement.kind === "knockback" ? travel(t, .08)
        : this.physicalTravel || movement.kind === "step" ? travel(t, movement.ramp)
        : movement.kind === "approach" ? dash(t)
        : ease(t);
  }

  /**
   * Presentation-facing sample of an already authorized movement result.
   * Captures ACTUAL root translation after update(now), not requested travel.
   * Call once per render interval, after movement.update and face().
   * Combat approach/dodge legality remains with the existing domain.
   */
  locomotionIntent(actor:THREE.Object3D,deltaSeconds:number,
    referenceSpeedMetersPerSecond=5):CombatLocomotionIntent {
    const previous=this.previousPresentation.get(actor);
    if(!previous)throw new Error("Unregistered combatant.");
    const now=actor.position;
    const displacement:[number,number,number]=[
      now.x-previous.x,now.y-previous.y,now.z-previous.z,
    ];
    previous.copy(now);
    const oldHeading=this.previousHeading.get(actor)??actor.rotation.y;
    this.previousHeading.set(actor,actor.rotation.y);
    // The existing proxy has no authoritative airborne state; its action
    // choreography contains dodge. Do not falsely plant a dodging character.
    const grounded=this.activity(actor)!=="dodge"&&this.activity(actor)!=="evade"&&this.activity(actor)!=="knockback";
    const intent=locomotionIntentFromMovement({
      displacementMeters:displacement,elapsedSeconds:deltaSeconds,
      headingRadians:actor.rotation.y,grounded,referenceSpeedMetersPerSecond,
    });
    // Only emit a turn when movement is stationary; avoid inventing world
    // rotation from Kevin's reference root motion.
    const turn=deltaSeconds>0&&intent.grounded&&
      Math.hypot(intent.forward,intent.lateral)<.001?
      THREE.MathUtils.clamp(Math.atan2(
        Math.sin(actor.rotation.y-oldHeading),
        Math.cos(actor.rotation.y-oldHeading))/
          (Math.PI*deltaSeconds),-1,1):0;
    const kind=this.activity(actor);
    // Input can stop at commitment while momentum still carries the legs.
    const coasting=!kind&&this.physicsBody&&(this.velocity.get(actor)?.lengthSq()??0)>.15**2;
    const stepping=kind==="approach"||isLocomotionKind(kind??undefined)||coasting;
    return stepping?{...intent,turn,stepping:true}:{...intent,turn};
  }

  /** Where its current move ends (null: not moving). */
  destination(actor: THREE.Object3D): THREE.Vector3 | null {
    return this.moves.get(actor)?.to.clone() ?? null;
  }

  /** Where a retreat would take it. */
  homeOf(actor: THREE.Object3D): THREE.Vector3 | null {
    return this.home.get(actor)?.clone() ?? null;
  }

  /** The share of its planned path the current move has covered (0..1),
   * by its own curve at the time now; null when it is not moving. */
  travelShare(actor: THREE.Object3D, now: number): number | null {
    const m = this.moves.get(actor);
    if (!m) return null;
    const span = Math.max(1, m.endsAt - m.beganAt);
    return Math.max(0, Math.min(1, this.blend(m, (now - m.beganAt) / span)));
  }

  activity(actor: THREE.Object3D): MovementKind | null {
    return this.moves.get(actor)?.kind ?? null;
  }

  /** A new home (the C6.6 Lab's human-size layout); the actor moves there
   * now unless it is moving, in which case its next retreat goes there. */
  rehome(actor: THREE.Object3D, position: THREE.Vector3): void {
    const home = this.home.get(actor);
    if (!home) throw new Error("Unregistered combatant.");
    // Put there, not moved there: nothing between is met.
    this.clearAt.delete(actor);this.touching.delete(actor);
    home.copy(position);
    if (!this.moves.has(actor)) {
      actor.position.copy(position);
      this.previousPresentation.get(actor)?.copy(position);
    }
  }

  /** Put where something else has carried it (a body falling limp). */
  place(actor: THREE.Object3D, x: number, z: number): void {
    actor.position.x = x; actor.position.z = z;
    this.moves.delete(actor); this.placed.delete(actor);
    this.clearAt.set(actor, {x, z});
    this.home.get(actor)?.copy(actor.position);
  }

  reset(): void {
    this.lastUpdateAt = null;
    this.clearAt.clear();this.touching.clear();
    this.moves.clear();
    this.placed.clear();
    this.velocity.clear();
    this.peakAccel.clear();
    this.drives.clear();
    this.lastKind.clear();
    this.feel.clear();
    for (const [actor, home] of this.home) {
      actor.position.copy(home);
      this.previousPresentation.get(actor)?.copy(home);
      this.previousHeading.set(actor,actor.rotation.y);
    }
  }

  separation(a: THREE.Object3D, b: THREE.Object3D): number {
    return apart(a.position, b.position);
  }

  /**
   * Root sidesteps are presentation, not a second damage/evade rule.
   * Evaluate attack reach against the defender's original committed position
   * when an authored dodge is playing; the domain grades that dodge itself.
   */
  separationForHit(a: THREE.Object3D, b: THREE.Object3D): number {
    const p = (actor: THREE.Object3D) => {
      const motion = this.moves.get(actor);
      return motion?.kind === "dodge" || motion?.kind === "evade" ? motion.from : actor.position;
    };
    const pa = p(a), pb = p(b);
    return apart(pa, pb);
  }
}
/** How far apart two bodies stand over the ground; one well above the other
 * (more than an arm's reach up) is that much further. */
function apart(a: THREE.Vector3, b: THREE.Vector3): number {
  return Math.hypot(a.x - b.x, a.z - b.z, Math.max(0, Math.abs(a.y - b.y) - 1.2));
}
