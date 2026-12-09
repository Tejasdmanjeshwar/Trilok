import * as THREE from "three";

export type CameraShot = "intro" | "decision" | "attack" | "aim" | "enemy_attack" | "counter" | "windup" | "defense" | "reaction" | "victory";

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
  setFraming(hero: number | undefined, enemy: number | undefined): void {
    for (const v of [hero, enemy]) if (v !== undefined && !(v > .2 && v < 3))
      throw new Error("Invalid camera framing scale");
    if (hero !== undefined) this.heroScale = hero;
    if (enemy !== undefined) this.enemyScale = enemy;
  }

  setShot(shot: CameraShot): void {
    this.shot = shot;
  }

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
    switch (this.shot) {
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
    const p = this.desiredPosition.copy(anchor).addScaledVector(offset, anchorScale);
    const t = this.desiredFocus.copy(focus).addScaledVector(lift, focusScale);
    if (kh !== 1 || ke !== 1) {
      // The player keeps its screen share (offsets scale with it); the
      // opponent, at the combat's own distance, would shrink. Split the
      // difference with the field of view: each is off by the same factor.
      const oldCamera = anchor.clone().add(offset);
      const oldEnemy = enemy.clone().add(new THREE.Vector3(0, 1.5, 0));
      const newEnemy = enemy.clone().add(new THREE.Vector3(0, 1.5 * ke, 0));
      const ratio = ke * oldCamera.distanceTo(oldEnemy) / Math.max(.5, p.distanceTo(newEnemy));
      const half = THREE.MathUtils.degToRad(fov / 2);
      fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(half) *
        THREE.MathUtils.clamp(Math.sqrt(ratio), .6, 1.2)));
    }
    const factor = immediate || this.reduceMotion ? 1 : 1 - Math.exp(-speed * Math.min(delta, 0.1));
    this.camera.position.lerp(p, factor);
    this.focus.lerp(t, factor);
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
    this.camera.fov += (fov - this.camera.fov) * factor;
    this.camera.updateProjectionMatrix();
    this.camera.lookAt(this.focus);
  }
}
