/**
 * Device-independent tactical aim state. No DOM, WebGL, or combat dependencies.
 * Platform adapters submit absolute pointers, relative drags, or analog axes.
 * A future console adapter can feed the same normalized actions.
 */
export interface AimPoint {
  readonly x: number;
  readonly y: number;
}
export type AimDevice = "mouse" | "touch" | "keyboard" | "gamepad" | "programmatic";
export interface AimInputFrame extends AimPoint {
  readonly device: AimDevice;
}
export interface AimPreferences {
  readonly touchSensitivity: number;
  readonly analogSpeed: number;
  readonly deadzone: number;
}
export const DEFAULT_AIM_PREFERENCES: AimPreferences = {
  touchSensitivity: 1.25,
  analogSpeed: 1.45,
  deadzone: .18,
};
function clamp(value: number): number {
  if (!Number.isFinite(value)) throw new Error("Aim input must be finite.");
  return Math.max(-1,Math.min(1,value));
}
export class AimCursor {
  private point: AimInputFrame = {x:0,y:0,device:"programmatic"};
  constructor(readonly preferences: AimPreferences = DEFAULT_AIM_PREFERENCES) {
    if (![preferences.touchSensitivity,preferences.analogSpeed,preferences.deadzone].every(
      value => Number.isFinite(value) && value >= 0 && value <= 10
    ) || preferences.deadzone >= 1) throw new Error("Invalid aim preferences.");
  }
  get value(): AimInputFrame { return this.point; }
  recenter(x = 0, y = 0): void {
    this.point = {x:clamp(x),y:clamp(y),device:"programmatic"};
  }
  absolute(x: number, y: number, device: AimDevice = "mouse"): void {
    this.point = {x:clamp(x),y:clamp(y),device};
  }
  relative(dx: number, dy: number, width: number, height: number, device: AimDevice = "touch"): void {
    if (!Number.isFinite(width) || width <= 0 || !Number.isFinite(height) || height <= 0) {
      throw new Error("Invalid aim viewport.");
    }
    const factor = device === "touch" ? this.preferences.touchSensitivity : 1;
    this.absolute(
      this.point.x + dx * 2 / width * factor,
      this.point.y - dy * 2 / height * factor, device,
    );
  }
  axis(horizontal: number, vertical: number, deltaSeconds: number,
    device: AimDevice = "gamepad"): void {
    if (!Number.isFinite(deltaSeconds) || deltaSeconds < 0) throw new Error("Invalid aim timestep.");
    const dead = this.preferences.deadzone;
    const normalized = (v: number) => {
      if (!Number.isFinite(v)) throw new Error("Invalid analog input.");
      const magnitude = Math.abs(v);
      return magnitude <= dead ? 0 : Math.sign(v) *
        Math.min(1,(magnitude-dead)/(1-dead));
    };
    const dx = normalized(horizontal), dy = normalized(vertical);
    if (!dx && !dy) return;
    // Time-based (not framerate-based). Clamp slow-frame spikes to keep input usable.
    const dt = Math.min(deltaSeconds,.05);
    this.absolute(this.point.x + dx * dt * this.preferences.analogSpeed,
      this.point.y - dy * dt * this.preferences.analogSpeed, device);
  }
}

/**
 * C6.6 (owner, 13 Dec): one input for every attack, on every device: hold to
 * commit (a bow draws, a blade winds up), aim while held when the move is
 * aimed, let go on the tell (the bow looses, the swing goes). The moment it
 * is let go is the precision beat. Adapters (touch, mouse, keyboard,
 * gamepad) report press, release and cancel; nothing here knows a move.
 */
export class StrikeGesture {
  private since: number | null = null;
  private by: AimDevice | null = null;
  get held(): boolean { return this.since !== null; }
  get device(): AimDevice | null { return this.by; }
  /** How long it has been held (ms; 0 when not held). */
  heldMs(now: number): number { return this.since === null ? 0 : Math.max(0, now - this.since); }
  /** Starts the hold; false when one is already held (another device's press is ignored). */
  press(now: number, device: AimDevice): boolean {
    if (!Number.isFinite(now)) throw new Error("Invalid gesture time.");
    if (this.since !== null) return false;
    this.since = now; this.by = device;
    return true;
  }
  /** Ends the hold; how long it was held (ms), or null when nothing was held
   * or another device let go. */
  release(now: number, device: AimDevice): number | null {
    if (this.since === null || device !== this.by) return null;
    const held = Math.max(0, now - this.since);
    this.since = null; this.by = null;
    return held;
  }
  /** Lets the hold go without acting (the bow is lowered): true when one was held. */
  cancel(): boolean {
    const was = this.since !== null;
    this.since = null; this.by = null;
    return was;
  }
}

/**
 * Slight aim assist, by device: while aiming, the reticle drifts toward the
 * nearest target point within `radius` (normalized screen units), faster
 * the nearer it is. A mouse gets none (it is precise); a thumb and a stick
 * get a little. It never moves the aim onto a target that is not offered.
 */
export interface AimAssistConfig {
  /** Drift rate toward the target (1/s) by device; 0: none. */
  readonly rate: Readonly<Record<AimDevice, number>>;
  /** How far a target pulls from (normalized screen units, -1..1 space). */
  readonly radius: number;
}
export const AIM_ASSIST: AimAssistConfig = {
  rate: {mouse: 0, keyboard: 2, touch: 3, gamepad: 4, programmatic: 0},
  radius: .12,
};
export function assistAim(point: AimInputFrame, targets: readonly AimPoint[], deltaSeconds: number,
  config: AimAssistConfig = AIM_ASSIST): AimInputFrame {
  if (!Number.isFinite(deltaSeconds) || deltaSeconds < 0) throw new Error("Invalid aim timestep.");
  const rate = config.rate[point.device];
  if (!rate || !targets.length) return point;
  let best: AimPoint | null = null, bestD = config.radius;
  for (const t of targets) {
    const d = Math.hypot(t.x - point.x, t.y - point.y);
    if (d <= bestD) { best = t; bestD = d; }
  }
  if (!best) return point;
  // Stronger near the centre, fading to nothing at the radius.
  const k = (1 - Math.exp(-rate * Math.min(deltaSeconds, .05))) * (1 - bestD / config.radius);
  return {x: clamp(point.x + (best.x - point.x) * k), y: clamp(point.y + (best.y - point.y) * k), device: point.device};
}
