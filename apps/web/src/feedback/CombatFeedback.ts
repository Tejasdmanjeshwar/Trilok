import * as THREE from "three";

export type FeedbackKind = "hit" | "parry" | "dodge" | "miss" | "armor" | "critical" | "weakpoint" | "intercept" | "blood";

interface DamageView {
  readonly element: HTMLDivElement;
  readonly world: THREE.Vector3;
  beganAt: number;
  amount: number;
}

const MAX_NUMBERS = 6;

export function falloff(elapsedMs: number, durationMs: number): number {
  if (!Number.isFinite(elapsedMs) || !Number.isFinite(durationMs) || durationMs <= 0) return 0;
  const t = Math.max(0, Math.min(1, elapsedMs / durationMs));
  return (1 - t) * (1 - t);
}

/**
 * Presentation-only, pooled impact feedback. Gameplay damage is received as
 * an argument and never calculated here. No per-frame geometry allocations.
 */
export class CombatFeedback {
  private readonly overlay = document.createElement("div");
  private readonly damageViews: DamageView[] = [];
  private readonly projected = new THREE.Vector3();
  private nextDamage = 0;
  private flashAt = -1;
  private flashDuration = 1;
  private flashStrength = 0;
  private holdUntil = -1;
  private scale = 1;
  setScale(scale: number): void {
    if (!(scale > 0)) throw new Error("Invalid feedback scale.");
    this.scale = scale;
  }

  constructor(
    _scene: THREE.Scene,
    private readonly screen: HTMLElement,
    private readonly reducedMotion: boolean,
  ) {
    this.overlay.className = "combat-impact-overlay";
    this.overlay.setAttribute("aria-hidden", "true");
    this.screen.appendChild(this.overlay);

    for (let i = 0; i < MAX_NUMBERS; i++) {
      const element = document.createElement("div");
      element.className = "combat-damage-number";
      element.setAttribute("aria-hidden", "true");
      element.style.opacity = "0";
      this.screen.appendChild(element);
      this.damageViews.push({
        element, world: new THREE.Vector3(), beganAt: -1, amount: 0,
      });
    }
  }

  emit(
    kind: FeedbackKind,
    position: THREE.Vector3,
    nowMs: number,
    amount = 0,
    isHeroDamage = false,
  ): void {
    if (kind !== "blood") {
      this.flashAt = nowMs;
      this.flashDuration = kind === "critical" ? 390 : kind === "hit" || kind === "miss" ? 290 : 200;
      this.flashStrength = kind === "critical" ? .55 : kind === "hit" ? .44 : kind === "parry" ? .38 : .25;
      this.overlay.className = "combat-impact-overlay " + kind;
      if (!this.reducedMotion && (kind === "hit" || kind === "critical" || kind === "parry")) {
        this.holdUntil = Math.max(this.holdUntil, nowMs + (kind === "parry" ? 55 : 45));
      }
    }

    if (amount > 0) {
      const view = this.damageViews[this.nextDamage++ % MAX_NUMBERS]!;
      view.beganAt = nowMs;
      view.amount = amount;
      view.world.copy(position);
      view.element.textContent = String(amount);
      view.element.className = "combat-damage-number " +
        (isHeroDamage ? "hero-damage" : "enemy-damage") +
        (kind === "critical" ? " critical-damage" : kind === "armor" ? " armor-damage" : "");
    }
  }

  /** Presentation-only hit-stop: never blocks the authoritative combat clock. */
  holdImpact(nowMs:number,durationMs:number):void {
    if(this.reducedMotion)return;
    if(!Number.isFinite(nowMs)||!Number.isFinite(durationMs)||durationMs<0||durationMs>120)
      throw new Error("Invalid presentation-only hit stop.");
    this.holdUntil=Math.max(this.holdUntil,nowMs+durationMs);
  }
  get frozenUntil(): number { return this.holdUntil; }

  update(nowMs: number, camera: THREE.Camera): void {
    const flash = this.flashAt < 0 ? 0
      : this.flashStrength * falloff(nowMs - this.flashAt, this.flashDuration);
    this.overlay.style.opacity = String(flash);

    const width = this.screen.clientWidth;
    const height = this.screen.clientHeight;
    for (const view of this.damageViews) {
      const age = nowMs - view.beganAt;
      if (view.beganAt < 0 || age < 0 || age >= 950) {
        view.element.style.opacity = "0";
        continue;
      }
      this.projected.copy(view.world).project(camera);
      if (this.projected.z < -1 || this.projected.z > 1) {
        view.element.style.opacity = "0";
        continue;
      }
      const x = (this.projected.x * .5 + .5) * width;
      const y = (1 - (this.projected.y * .5 + .5)) * height - age * .060;
      view.element.style.left = x.toFixed(1) + "px";
      view.element.style.top = y.toFixed(1) + "px";
      view.element.style.opacity = String(Math.min(1, age / 80, (950 - age) / 360));
      view.element.style.transform = "translate(-50%, -50%) scale(" +
        ((1 + .19 * falloff(age, 330)) * Math.max(.35, Math.min(1, this.scale))).toFixed(3) + ")";
    }
  }

  reset(): void {
    this.holdUntil = -1;
    this.flashAt = -1;
    this.flashStrength = 0;
    this.overlay.style.opacity = "0";
    for (const view of this.damageViews) {
      view.beganAt = -1;
      view.element.style.opacity = "0";
    }
  }

  dispose(): void {
    this.overlay.remove();
    for (const view of this.damageViews) view.element.remove();
  }
}
