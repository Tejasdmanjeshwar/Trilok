import * as THREE from "three";
import { clearBody, clearView, type ViewScene } from "./ViewClearance";

export type CameraShot = "intro" | "decision" | "stance" | "attack" | "aim" | "enemy_attack" | "counter" | "windup" | "defense" | "reaction" | "victory";

/** Shots in which the opponent's windup or reaction must be readable. */
const OPPONENT_SHOTS: ReadonlySet<CameraShot> = new Set(["decision", "enemy_attack", "windup", "defense", "reaction"]);
/** How far the hero's chest must sit off the sightline (m, at human size):
 * a torso and arms either side of the line, and a margin. */
const SIGHTLINE_CLEAR_METERS = .7;
/** Each turn of the camera around the hero while clearing it (rad). */
const SIGHTLINE_STEP = THREE.MathUtils.degToRad(5);

/**
 * Owner (13 Dec, Expedition 33's battle camera): a melee fighter idling or
 * strafing in its own turn is framed from close behind its right shoulder
 * (the "stance" shot): the fighter on the left third, seen three-quarter
 * from behind and cut around the shins, the opponent in the middle of the
 * frame beyond it, a slightly wide lens tilted a little down. Measured
 * from the hero along the line to the opponent (ahead; behind is less
 * than 0) and square to it on the right, in the fighter's own heights.
 */
export const STANCE_SHOT = {
  side: .5, ahead: -1.05, height: .82,
  /** Where it looks: this share of the way to the opponent, at this share
   * of the fighter's height (below the camera: the slight tilt down). */
  focusToward: .45, focusHeight: .5,
  fov: 52,
  /** Close in, the line to the opponent runs through the fighter: the
   * camera slides out to the right (never round to the other side, which
   * put the fighter under the menu) up to this many heights. */
  maxSide: 1.1,
  /** How fast it settles (1/s): a drift into the stance, not a cut. */
  speed: 2.6,
};
/** setFraming's scales are fighter heights over this (the proxies'). */
const FRAMING_REFERENCE_METERS = 2.75;

/** Presentation-only director. Camera movement never determines combat outcomes. */
export class CombatCameraDirector {
  private readonly focus = new THREE.Vector3();
  private readonly desiredPosition = new THREE.Vector3();
  private readonly desiredFocus = new THREE.Vector3();
  private readonly scratch = new THREE.Vector3();
  private readonly heroPosition = new THREE.Vector3();
  private readonly enemyPosition = new THREE.Vector3();
  // Aim stays player-side. A screen reticle, not a region lock, determines aim.
  private shot: CameraShot = "intro";
  private shake = 0;
  private drop=0;
  private zoom=0;
  private nextZoom=0;
  accent(chop:boolean,criticalArrow:boolean){
    if(this.reduceMotion)return;
    if(chop)this.drop=.065;
    if(criticalArrow&&this.elapsed>=this.nextZoom){
      this.zoom=3.2;this.nextZoom=this.elapsed+.65;
    }
  }
  private strikeFocus = 0;
  private windupTension = 0;
  private elapsed = 0;
  private readonly reduceMotion: boolean;

  constructor(
    private readonly camera: THREE.PerspectiveCamera,
    private readonly hero: THREE.Object3D,
    private readonly enemy: THREE.Object3D,
  ) {
    this.reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.update(0.016, true);
  }

  /** Fighter heights over the proxies' (C6.6 skinned actors keep their
   * human size; the framing follows them). Undefined keeps the current. */
  private heroScale = 1;
  private enemyScale = 1;
  /** C6.6 R2: the fighters move around the arena; every shot's offsets
   * were authored for the start layout's hero-to-enemy line, and turn with
   * the line (behind the player, looking at the opponent). Null: fixed. */
  private axisReference: number | null = null;
  setCombatAxisReference(direction: THREE.Vector3 | null): void {
    this.axisReference = direction ? Math.atan2(direction.x, direction.z) : null;
  }
  setFraming(hero: number | undefined, enemy: number | undefined): void {
    for (const v of [hero, enemy]) if (v !== undefined && !(v > .2 && v < 3))
      throw new Error("Invalid camera framing scale");
    if (hero !== undefined) this.heroScale = hero;
    if (enemy !== undefined) this.enemyScale = enemy;
  }

  /** The hero's chest to the camera's sightline to the opponent (m), for
   * shots that must show the opponent; null for the others. Before the
   * camera turns (the review reads it). */
  clearanceBefore: number | null = null;
  clearance: number | null = null;
  private clearSightline(p: THREE.Vector3, hero: THREE.Vector3, enemy: THREE.Vector3, kh: number, ke: number): void {
    const heroChest = hero.clone().setY(hero.y + 1.3 * kh);
    const enemyChest = enemy.clone().setY(enemy.y + 1.3 * ke);
    const gap = (): number => {
      const line = new THREE.Line3(p, enemyChest);
      return line.closestPointToPoint(heroChest, true, new THREE.Vector3()).distanceTo(heroChest);
    };
    const need = SIGHTLINE_CLEAR_METERS * Math.max(1, kh);
    this.clearanceBefore = gap();
    // Turn away from the line, on the side the camera already sits.
    const toEnemy = enemy.clone().sub(hero).setY(0);
    const toCamera = p.clone().sub(hero).setY(0);
    const side = Math.sign(toEnemy.x * toCamera.z - toEnemy.z * toCamera.x) || 1;
    const up = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i < 18 && gap() < need; i++) {
      const arm = p.clone().sub(hero).applyAxisAngle(up, -side * SIGHTLINE_STEP);
      p.copy(hero).add(arm);
    }
    this.clearance = gap();
  }

  /** The stance shot's own way to keep the opponent in view: slide out to
   * the right of the line (STANCE_SHOT.maxSide), the fighter kept on the left. */
  private clearStanceSightline(p: THREE.Vector3, hero: THREE.Vector3, enemy: THREE.Vector3, kh: number, ke: number): void {
    const heroChest = hero.clone().setY(hero.y + 1.3 * kh);
    const enemyChest = enemy.clone().setY(enemy.y + 1.3 * ke);
    const gap = (): number => new THREE.Line3(p, enemyChest).closestPointToPoint(heroChest, true, new THREE.Vector3()).distanceTo(heroChest);
    const need = SIGHTLINE_CLEAR_METERS * Math.max(1, kh);
    this.clearanceBefore = gap();
    const fwd = enemy.clone().sub(hero).setY(0);
    if (fwd.lengthSq() < 1e-6) { this.clearance = this.clearanceBefore; return; }
    fwd.normalize();
    const right = new THREE.Vector3(-fwd.z, 0, fwd.x);
    const step = .05 * FRAMING_REFERENCE_METERS * kh;
    const room = (STANCE_SHOT.maxSide - STANCE_SHOT.side) * FRAMING_REFERENCE_METERS * kh;
    for (let moved = 0; moved + step <= room + 1e-9 && gap() < need; moved += step) p.addScaledVector(right, step);
    this.clearance = gap();
  }

  setShot(shot: CameraShot): void {
    this.shot = shot;
  }
  /** The player's turn in a melee stance: its "decision" shot is framed
   * side-on (STANCE_SHOT) while this is on. */
  private idleStance = false;
  orbit=0;
  drawing=false;
  /** What the view is kept clear of (ViewClearance); null: nothing. */
  view: ViewScene | null = null;
  setIdleStance(on: boolean): void {
    this.idleStance = on;
  }
  /** The shot being framed (a decision in a melee stance frames "stance"). */
  get framedShot(): CameraShot {
    if(this.drawing)return "aim";
    return this.shot === "decision" && this.idleStance ? "stance" : this.shot;
  }

  /** Phase 6: a jolt along the blow (world, on the ground; m), decaying
   * at `decay` per second (CAMERA_PUNCH). */
  private readonly punchOffset = new THREE.Vector3();
  private punchDecay = 14;
  punch(direction: {x: number; z: number}, meters: number, decay = 14): void {
    if (this.reduceMotion || !(meters > 0)) return;
    const d = new THREE.Vector3(direction.x, 0, direction.z);
    if (d.lengthSq() < 1e-8) return;
    this.punchOffset.addScaledVector(d.normalize(), meters);
    if (this.punchOffset.length() > .25) this.punchOffset.setLength(.25);
    this.punchDecay = decay;
  }
  /** The punch's offset now (m; review). */
  get punchNow(): number { return this.punchOffset.length(); }

  impact(strength = 0.12,focus = 0): void {
    if (this.reduceMotion) return;
    this.shake = Math.max(this.shake, Math.min(.35,strength));
    this.strikeFocus=Math.max(this.strikeFocus,Math.min(1.5,focus));
  }
  anticipate(weight:number):void {
    if(!this.reduceMotion)this.windupTension=Math.max(this.windupTension,
      Math.min(1.5,Math.max(0,weight)));
  }
  resetAccents():void {
    this.drop=this.zoom=this.nextZoom=0;
    this.shake=0;this.strikeFocus=0;this.windupTension=0;
  }

  update(delta: number, immediate = false): void {
    this.elapsed += delta;
    this.hero.getWorldPosition(this.heroPosition);
    this.enemy.getWorldPosition(this.enemyPosition);

    const hero = this.heroPosition;
    const enemy = this.enemyPosition;
    const middle = this.scratch.copy(hero).add(enemy).multiplyScalar(0.5);
    // Each shot: the camera at an anchor plus an offset, looking at a focus
    // base plus a height. Offsets and heights were set for the proxies; they
    // scale by the fighters' measured heights (setFraming).
    const kh = this.heroScale, ke = this.enemyScale;
    const anchor = new THREE.Vector3(), offset = new THREE.Vector3();
    const focus = new THREE.Vector3(), lift = new THREE.Vector3();
    let anchorScale = kh, focusScale = ke;
    let fov = 47;
    let speed = 3.7;
    const focusBetween = (k: number): void => {
      focus.copy(enemy).lerp(hero, k);
      focusScale = ke + (kh - ke) * k;
    };
    const shot = this.framedShot;
    switch (shot) {
      case "stance": {
        const c = STANCE_SHOT;
        // Built on the fighters' line itself (not turned with the axis
        // reference): out on the hero's right (its weapon hand).
        const fwd = enemy.clone().sub(hero).setY(0);
        if (fwd.lengthSq() < 1e-6) fwd.set(0, 0, -1);
        fwd.normalize();
        const right = new THREE.Vector3(-fwd.z, 0, fwd.x);
        // Offsets in fighter heights (anchorScale turns them to metres).
        anchor.copy(hero);
        offset.copy(right).multiplyScalar(c.side).addScaledVector(fwd, c.ahead).setY(c.height)
          .multiplyScalar(FRAMING_REFERENCE_METERS);
        focusBetween(1 - c.focusToward); lift.set(0, c.focusHeight * FRAMING_REFERENCE_METERS, 0);
        anchorScale = focusScale = kh;
        fov = c.fov;
        speed = c.speed;
        break;
      }
      case "intro":
        anchor.copy(middle); offset.set(2.5, 8.0, 15.5);
        focus.copy(middle); lift.set(0, 1.25, 0);
        anchorScale = focusScale = (kh + ke) / 2;
        fov = 55;
        speed = 2.6;
        break;
      case "decision": {
        // Quiet breathing composition: never crosses the combat axis.
        // The camera pans a few centimeters, without chasing UI selection.
        const sway = this.reduceMotion ? 0 : Math.sin(this.elapsed * .43) * .19;
        const rise = this.reduceMotion ? 0 : Math.cos(this.elapsed * .31) * .055;
        anchor.copy(hero); offset.set(-3.2 + sway, 2.9 + rise, 6.4);
        focusBetween(0.16); lift.set(sway * .08, 1.5 + rise * .3, 0);
        fov = 44;
        speed = 3.5;
        break;
      }
      case "aim":
        anchor.copy(hero); offset.set(-1.0, 2.6, 4.3);
        focusBetween(0); lift.set(0, 1.76, 0);
        fov = 39;
        speed = 5.4;
        break;
      case "enemy_attack":
        // Never cross behind the opponent: player remains foreground.
        anchor.copy(hero); offset.set(-2.3, 2.7, 5.25);
        focusBetween(0.22); lift.set(0, 1.55, 0);
        fov = 44;
        speed = 5.2;
        break;
      case "counter":
        anchor.copy(middle); offset.set(1.1, 2.6, 4.7);
        focus.copy(middle); lift.set(0, 1.55, 0);
        anchorScale = focusScale = (kh + ke) / 2;
        fov = 43;
        speed = 7.1;
        break;
      case "attack":
        anchor.copy(hero); offset.set(-0.35, 2.15, 3.45);
        focusBetween(0); lift.set(0, 1.55, 0);
        fov = 41;
        speed = 5.2;
        break;
      case "windup":
        anchor.copy(hero); offset.set(-2.2, 3.05, 6.0);
        focusBetween(0.30); lift.set(0, 1.55, 0);
        fov = 48;
        speed = 4.6;
        break;
      case "defense":
        anchor.copy(hero); offset.set(-2.7, 2.7, 5.1);
        focusBetween(0.24); lift.set(0, 1.5, 0);
        fov = 44;
        speed = 6;
        break;
      case "reaction":
        anchor.copy(hero); offset.set(-1.4, 2.4, 4.4);
        focus.copy(middle); lift.set(0, 1.65, 0);
        focusScale = (kh + ke) / 2;
        fov = 43;
        speed = 6;
        break;
      case "victory":
        anchor.copy(hero); offset.set(2.7, 2.8, 6.4);
        focus.copy(hero); lift.set(0, 1.6, 0);
        anchorScale = focusScale = kh;
        fov = 46;
        speed = 2.7;
        break;
    }
    if (this.axisReference !== null && shot !== "stance") {
      const now = Math.atan2(enemy.x - hero.x, enemy.z - hero.z);
      const yaw = now - this.axisReference;
      offset.applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
      lift.applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw);
    }
    if(this.orbit)offset.applyAxisAngle(new THREE.Vector3(0,1,0),this.orbit);
    const p = this.desiredPosition.copy(anchor).addScaledVector(offset, anchorScale);
    const t = this.desiredFocus.copy(focus).addScaledVector(lift, focusScale);
    // Owner review: in melee the hero's body hid the opponent's windup (the
    // shots sit over the hero's shoulder; close in, the line to the
    // opponent ran through the hero). Shots that must show the opponent
    // swing the camera around the hero, away from the line, until the
    // hero's chest is clear of the sightline to the opponent's chest.
    if (OPPONENT_SHOTS.has(shot)||this.drawing) this.clearSightline(p, hero, enemy, kh, ke);
    else if (shot === "stance") this.clearStanceSightline(p, hero, enemy, kh, ke);
    else this.clearance = null;
    const factor = immediate || this.reduceMotion ? 1 : 1 - Math.exp(-speed * Math.min(delta, 0.1));
    const chest = hero.clone().setY(hero.y + 1.3 * kh);
    if (this.view) clearView(chest, p, this.view);
    this.camera.position.lerp(p, factor);
    this.focus.lerp(t, factor);
    if (this.view) {
      clearBody(hero, 1.8 * kh, this.camera.position);
      clearBody(enemy, 1.8 * ke, this.camera.position);
      clearView(chest, this.camera.position, this.view);
    }
    if (this.punchOffset.lengthSq() > 1e-8) {
      this.camera.position.add(this.punchOffset);
      this.punchOffset.multiplyScalar(Math.exp(-this.punchDecay * Math.max(0, delta)));
      if (this.punchOffset.lengthSq() < 1e-8) this.punchOffset.set(0, 0, 0);
    }
    if (this.shake > 0.0005) {
      this.camera.position.x += Math.sin(this.elapsed * 97) * this.shake;
      this.camera.position.y += Math.cos(this.elapsed * 71) * this.shake * 0.4;
      this.shake *= Math.exp(-11 * delta);
    }
    if(!this.reduceMotion){
      fov-=this.windupTension*1.1+this.strikeFocus*2.2;
      this.windupTension*=Math.exp(-6*Math.max(0,delta));
      this.strikeFocus*=Math.exp(-10*Math.max(0,delta));
    }
    this.camera.position.y-=this.drop;
    this.drop*=Math.exp(-18*delta);
    fov-=this.zoom;
    this.zoom*=Math.exp(-11*delta);
    this.camera.fov += (fov - this.camera.fov) * factor;
    this.camera.updateProjectionMatrix();
    this.camera.lookAt(this.focus);
  }
}
