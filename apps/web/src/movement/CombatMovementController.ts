import * as THREE from "three";
import {locomotionIntentFromMovement,type LocomotionIntent} from "@trilok/character-core";

export type MovementKind = "approach" | "retreat" | "dodge" | "step" | "evade" | "knockback";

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

/** C6.6 crowd control: a body's ground radius is its widest torso
 * sphere times radiusScale (shoulders and arms); bodies keep their radii
 * plus marginMeters apart. */
export const BODY_COLLISION = {marginMeters: .05, radiusScale: 1.5};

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

/**
 * Presentation-only root movement. Gameplay reach is defined by equipment.
 * Moves sample absolute timestamps, independent of the number of rendered frames.
 */
export class CombatMovementController {
  private readonly home = new Map<THREE.Object3D, THREE.Vector3>();
  private readonly moves = new Map<THREE.Object3D, Move>();
  private readonly previousPresentation = new Map<THREE.Object3D,THREE.Vector3>();
  private readonly previousHeading = new Map<THREE.Object3D,number>();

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
  ): void {
    this.update(now);
    const toward = actor.position.clone().sub(target.position);
    toward.y = 0;
    const distance = toward.length();
    if (distance < 0.0001 || distance <= reachMeters) {
      this.moves.delete(actor);
      return;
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
    this.begin(actor, desired, now, durationMs, "approach", speeds);
  }

  retreat(actor: THREE.Object3D, now: number, durationMs: number): void {
    const destination = this.home.get(actor);
    if (!destination) throw new Error("Unregistered combatant.");
    this.update(now);
    this.begin(actor, destination, now, durationMs, "retreat");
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
    this.update(now);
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
    profile?: (t: number) => number): void {
    this.update(now);
    const dir = away.clone().setY(0).normalize();
    this.begin(actor, actor.position.clone().addScaledVector(dir, distance), now, durationMs, "evade", undefined, profile);
  }

  /** Stops a move where it is now (a hit cut it short). */
  halt(actor: THREE.Object3D, now: number): void {
    this.update(now);
    this.moves.delete(actor);
  }

  /** A step to a chosen point (an escape strafe) with physical
   * acceleration, the gait showing it. */
  stepTo(actor: THREE.Object3D, destination: THREE.Vector3, now: number, durationMs: number): void {
    this.update(now);
    const to = destination.clone();
    to.y = actor.position.y;
    this.begin(actor, to, now, durationMs, "step");
  }

  /** A blow's push (combat/ImpactFeel): starts after the hit-stop
   * (`delayMs`), fast out then settling; it ends where it lands. */
  push(actor: THREE.Object3D, destination: THREE.Vector3, now: number, delayMs: number, durationMs: number): void {
    this.update(now);
    const to = destination.clone();
    to.y = actor.position.y;
    this.begin(actor, to, now + Math.max(0, delayMs), durationMs, "knockback");
  }

  /** The arena every move ends inside (null: unbounded). */
  bounds: {readonly center: THREE.Vector3; readonly radius: number} | null = null;

  private begin(actor: THREE.Object3D, destination: THREE.Vector3, now: number, durationMs: number, kind: MovementKind,
    speeds?: {readonly start: number; readonly end: number}, profile?: (t: number) => number): void {
    if (!this.home.has(actor)) throw new Error("Unregistered combatant.");
    if (!Number.isFinite(durationMs) || durationMs <= 0) throw new Error("Invalid movement duration.");
    const to = destination.clone();
    if (this.bounds) {
      const offset = to.clone().sub(this.bounds.center).setY(0);
      if (offset.length() > this.bounds.radius) to.copy(this.bounds.center).add(offset.setLength(this.bounds.radius)).setY(destination.y);
    }
    this.placed.delete(actor);
    this.moves.set(actor, {
      actor,
      from: actor.position.clone(),
      to,
      beganAt: now,
      endsAt: now + durationMs,
      kind,
      ...(speeds ? {speeds} : {}),
      ...(profile ? {profile} : {}),
    });
  }

  /** C6.6 skinned actors: approach and retreat with physical acceleration
   * (travel); the proxy Lab keeps its original curves. */
  physicalTravel = false;

  /** Each move's ground covered as it plays (m, at m/s): what it costs
   * the body is the caller's (stamina). */
  onTravel: ((actor: THREE.Object3D, kind: MovementKind, meters: number, speedMps: number) => void) | null = null;
  private lastUpdateAt: number | null = null;

  update(now: number): void {
    const dt = this.lastUpdateAt === null ? 0 : now - this.lastUpdateAt;
    this.lastUpdateAt = now;
    for (const [actor, movement] of this.moves) {
      // Ground moved by others since this last placed it (a clip's lunge,
      // a strike's follow step, crowd control) is kept: the rest of the
      // path shifts with it instead of the lerp erasing it.
      const placed = this.placed.get(actor);
      if (placed) {
        const dx = actor.position.x - placed.x, dz = actor.position.z - placed.z;
        if (dx * dx + dz * dz > 1e-12) { movement.from.x += dx; movement.from.z += dz; movement.to.x += dx; movement.to.z += dz; }
      }
      const t = Math.max(0, Math.min(1, (now - movement.beganAt) / (movement.endsAt - movement.beganAt)));
      const was = this.onTravel && dt > 0 ? actor.position.clone() : null;
      actor.position.copy(movement.from).lerp(movement.to, this.blend(movement, t));
      if (was) {
        const meters = Math.hypot(actor.position.x - was.x, actor.position.z - was.z);
        if (meters > 0) this.onTravel!(actor, movement.kind, meters, meters / (dt / 1000));
      }
      if (t >= 1) { this.moves.delete(actor); this.placed.delete(actor); }
      else this.placed.set(actor, actor.position.clone());
    }
    this.separateBodies(now);
  }
  /** Where update last placed each moving actor. */
  private readonly placed = new Map<THREE.Object3D, THREE.Vector3>();

  /** Each fighter's body radius on the ground (m); bodies with one never
   * overlap (BODY_COLLISION). */
  private readonly bodyRadius = new Map<THREE.Object3D, number>();
  setBodyRadius(actor: THREE.Object3D, meters: number): void {
    if (Number.isFinite(meters) && meters > 0) this.bodyRadius.set(actor, meters);
  }
  /** The gap two bodies keep between their roots (m), or 0 without radii. */
  bodyGap(a: THREE.Object3D, b: THREE.Object3D): number {
    const ra = this.bodyRadius.get(a), rb = this.bodyRadius.get(b);
    return ra && rb ? ra + rb + BODY_COLLISION.marginMeters : 0;
  }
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
      if (d >= gap) continue;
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
      const overlap = gap - d;
      this.shift(a, axis.clone().multiplyScalar(-overlap * shareA));
      this.shift(b, axis.clone().multiplyScalar(overlap * (1 - shareA)));
    }
  }
  private isMoving(actor: THREE.Object3D, now: number): boolean {
    const m = this.moves.get(actor);
    return !!m && now >= m.beganAt;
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
        : this.physicalTravel || movement.kind === "step" ? travel(t)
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
    referenceSpeedMetersPerSecond=5):LocomotionIntent {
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
    return {...intent,turn};
  }

  /** Where its current move ends (null: not moving). */
  destination(actor: THREE.Object3D): THREE.Vector3 | null {
    return this.moves.get(actor)?.to.clone() ?? null;
  }

  /** Where a retreat would take it. */
  homeOf(actor: THREE.Object3D): THREE.Vector3 | null {
    return this.home.get(actor)?.clone() ?? null;
  }

  activity(actor: THREE.Object3D): MovementKind | null {
    return this.moves.get(actor)?.kind ?? null;
  }

  /** A new home (the C6.6 Lab's human-size layout); the actor moves there
   * now unless it is moving, in which case its next retreat goes there. */
  rehome(actor: THREE.Object3D, position: THREE.Vector3): void {
    const home = this.home.get(actor);
    if (!home) throw new Error("Unregistered combatant.");
    home.copy(position);
    if (!this.moves.has(actor)) {
      actor.position.copy(position);
      this.previousPresentation.get(actor)?.copy(position);
    }
  }

  reset(): void {
    this.lastUpdateAt = null;
    this.moves.clear();
    this.placed.clear();
    for (const [actor, home] of this.home) {
      actor.position.copy(home);
      this.previousPresentation.get(actor)?.copy(home);
      this.previousHeading.set(actor,actor.rotation.y);
    }
  }

  separation(a: THREE.Object3D, b: THREE.Object3D): number {
    return Math.hypot(a.position.x - b.position.x, a.position.z - b.position.z);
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
    return Math.hypot(pa.x - pb.x, pa.z - pb.z);
  }
}
