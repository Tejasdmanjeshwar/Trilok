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
    this.begin(actor, desired, now, durationMs, "approach");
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
  dodgeAway(actor: THREE.Object3D, away: THREE.Vector3, now: number, durationMs: number, distance: number): void {
    this.update(now);
    const dir = away.clone().setY(0).normalize();
    this.begin(actor, actor.position.clone().addScaledVector(dir, distance), now, durationMs, "evade");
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

  private begin(actor: THREE.Object3D, destination: THREE.Vector3, now: number, durationMs: number, kind: MovementKind): void {
    if (!this.home.has(actor)) throw new Error("Unregistered combatant.");
    if (!Number.isFinite(durationMs) || durationMs <= 0) throw new Error("Invalid movement duration.");
    this.moves.set(actor, {
      actor,
      from: actor.position.clone(),
      to: destination.clone(),
      beganAt: now,
      endsAt: now + durationMs,
      kind,
    });
  }

  /** C6.6 skinned actors: approach and retreat with physical acceleration
   * (travel); the proxy Lab keeps its original curves. */
  physicalTravel = false;

  update(now: number): void {
    for (const [actor, movement] of this.moves) {
      const t = Math.max(0, Math.min(1, (now - movement.beganAt) / (movement.endsAt - movement.beganAt)));
      // Approach accelerates early, avoiding the linear sliding appearance.
      // Dodging peaks quickly so the model visibly clears the strike at impact.
      const blend = movement.kind === "dodge"
        ? t < .18 ? dash(t / .18) : 1 - ease((t - .18) / .82)
        : movement.kind === "evade" || movement.kind === "knockback" ? travel(t, .08)
        : this.physicalTravel || movement.kind === "step" ? travel(t)
        : movement.kind === "approach" ? dash(t)
        : ease(t);
      actor.position.copy(movement.from).lerp(movement.to, blend);
      if (t >= 1) this.moves.delete(actor);
    }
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
    this.moves.clear();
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
