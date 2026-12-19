import { AimCursor, type AimDevice } from "@trilok/input";
import { normalizedPointer } from "../combat/CombatHitVolumes";

/**
 * C6.6 strike gesture (owner, 13 Dec): one input for every attack on every
 * device: hold to commit, aim while held (an aimed move), let go on the
 * tell. This adapter only reports press, release and cancel, and moves the
 * aim cursor; the game decides what they mean.
 *
 *  - mouse: hold the left button on the view (it aims where it points);
 *    the right button lets the hold go without acting
 *  - touch: hold anywhere on the view and drag to aim; a tap is not a
 *    shot; a second finger lets the hold go
 *  - keyboard: hold Space, arrows aim, Escape lets go without acting
 *  - gamepad: hold the right trigger, the right stick aims, B lets go
 */
export interface AimBrowserBindings {
  /** Whether a hold is accepted now (the hero's decision, an attack's next
   * beat, an opening). A release is always reported. */
  readonly active: () => boolean;
  /** Whether the cursor follows the aim (an aimed move is chosen). */
  readonly aiming: () => boolean;
  readonly press: (device: AimDevice) => void;
  readonly release: (device: AimDevice) => void;
  readonly cancel: () => void;
}
/** A touch let go sooner than this is a tap, not a shot (ms). */
export const TOUCH_TAP_MS = 150;

export class BrowserAimInput {
  private touch: { id: number; x: number; y: number; at: number } | null = null;
  private readonly heldKeys = new Set<string>();
  private padTrigger = false;
  private padCancel = false;
  private lastAiming = false;

  constructor(readonly canvas: HTMLCanvasElement, readonly cursor: AimCursor,
    readonly bindings: AimBrowserBindings) {
    canvas.addEventListener("pointerdown", this.pointerDown);
    canvas.addEventListener("pointermove", this.pointerMove);
    canvas.addEventListener("pointerup", this.pointerUp);
    canvas.addEventListener("pointercancel", this.pointerCancel);
    canvas.addEventListener("contextmenu", this.contextMenu);
    window.addEventListener("keydown", this.keyDown);
    window.addEventListener("keyup", this.keyUp);
    window.addEventListener("blur", this.blur);
    // The bindings are first read on update (the game may still be setting up).
  }

  private readonly contextMenu = (event: MouseEvent): void => {
    if (this.bindings.active()) event.preventDefault();
  };
  private static typing(event: Event): boolean {
    return event.target instanceof HTMLInputElement || event.target instanceof HTMLSelectElement ||
      event.target instanceof HTMLTextAreaElement;
  }
  private readonly keyDown = (event: KeyboardEvent): void => {
    if (BrowserAimInput.typing(event) || event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.code === "Space") {
      event.preventDefault();
      if (!event.repeat && this.bindings.active()) this.bindings.press("keyboard");
      return;
    }
    if (event.code === "Escape") { this.bindings.cancel(); return; }
    if (!this.bindings.aiming()) return;
    if (["ArrowUp","ArrowDown","ArrowLeft","ArrowRight"].includes(event.code)) {
      this.heldKeys.add(event.code);
      event.preventDefault();
    }
  };
  private readonly keyUp = (event: KeyboardEvent): void => {
    this.heldKeys.delete(event.code);
    if (event.code === "Space") this.bindings.release("keyboard");
  };
  private readonly blur = (): void => {
    this.heldKeys.clear();
    this.touch = null;
    this.padTrigger = false;
    this.bindings.cancel();
  };
  private readonly pointerDown = (event: PointerEvent): void => {
    if (event.pointerType === "touch" || event.pointerType === "pen") {
      // A second finger lets the hold go without acting.
      if (this.touch) { this.touch = null; this.bindings.cancel(); event.preventDefault(); return; }
      if (!this.bindings.active()) return;
      this.touch = {id: event.pointerId, x: event.clientX, y: event.clientY, at: event.timeStamp};
      this.canvas.setPointerCapture(event.pointerId);
      this.bindings.press("touch");
      event.preventDefault();
    } else if (event.pointerType === "mouse") {
      if (event.button === 2) { this.bindings.cancel(); return; }
      if (event.button !== 0 || !this.bindings.active()) return;
      this.moveMouse(event);
      this.bindings.press("mouse");
      event.preventDefault();
    }
  };
  private moveMouse(event: PointerEvent): void {
    if (!this.bindings.aiming()) return;
    const point = normalizedPointer(this.canvas, event.clientX, event.clientY);
    if (point) this.cursor.absolute(point.x, point.y);
  }
  private readonly pointerMove = (event: PointerEvent): void => {
    if (this.touch && event.pointerId === this.touch.id) {
      if (this.bindings.aiming()) {
        const rect = this.canvas.getBoundingClientRect();
        this.cursor.relative(event.clientX - this.touch.x, event.clientY - this.touch.y, rect.width, rect.height, "touch");
      }
      this.touch.x = event.clientX;
      this.touch.y = event.clientY;
      event.preventDefault();
    } else if (event.pointerType === "mouse") {
      this.moveMouse(event);
    }
  };
  private readonly pointerUp = (event: PointerEvent): void => {
    if (event.pointerType === "mouse") { if (event.button === 0) this.bindings.release("mouse"); return; }
    if (this.touch?.id !== event.pointerId) return;
    const tap = event.timeStamp - this.touch.at < TOUCH_TAP_MS;
    this.touch = null;
    if (this.canvas.hasPointerCapture(event.pointerId)) this.canvas.releasePointerCapture(event.pointerId);
    if (tap) this.bindings.cancel();
    else this.bindings.release("touch");
  };
  private readonly pointerCancel = (event: PointerEvent): void => {
    if (this.touch?.id !== event.pointerId) return;
    this.touch = null;
    this.bindings.cancel();
  };

  private syncAiming(): void {
    const aiming = this.bindings.aiming() || this.bindings.active();
    if (aiming === this.lastAiming) return;
    this.lastAiming = aiming;
    this.canvas.style.touchAction = aiming ? "none" : "";
  }

  update(deltaSeconds: number): void {
    this.syncAiming();
    const aiming = this.bindings.aiming();
    if (aiming) {
      const horizontal = Number(this.heldKeys.has("ArrowRight")) - Number(this.heldKeys.has("ArrowLeft"));
      const vertical = Number(this.heldKeys.has("ArrowDown")) - Number(this.heldKeys.has("ArrowUp"));
      if (horizontal || vertical) this.cursor.axis(horizontal, vertical, deltaSeconds, "keyboard");
    }
    // Web Gamepad API is optional; native ports feed the same bindings.
    const pads = typeof navigator.getGamepads === "function" ? navigator.getGamepads() : [];
    const pad = Array.from(pads).find(item => item?.connected);
    if (!pad) { if (this.padTrigger) this.bindings.release("gamepad"); this.padTrigger = false; return; }
    if (aiming) this.cursor.axis(pad.axes[2] ?? 0, pad.axes[3] ?? 0, deltaSeconds, "gamepad");
    const trigger = (pad.buttons[7]?.value ?? 0) > .5;
    if (trigger && !this.padTrigger && this.bindings.active()) this.bindings.press("gamepad");
    if (!trigger && this.padTrigger) this.bindings.release("gamepad");
    this.padTrigger = trigger;
    const cancel = pad.buttons[1]?.pressed === true;
    if (cancel && !this.padCancel) this.bindings.cancel();
    this.padCancel = cancel;
  }

  dispose(): void {
    this.canvas.removeEventListener("pointerdown", this.pointerDown);
    this.canvas.removeEventListener("pointermove", this.pointerMove);
    this.canvas.removeEventListener("pointerup", this.pointerUp);
    this.canvas.removeEventListener("pointercancel", this.pointerCancel);
    this.canvas.removeEventListener("contextmenu", this.contextMenu);
    window.removeEventListener("keydown", this.keyDown);
    window.removeEventListener("keyup", this.keyUp);
    window.removeEventListener("blur", this.blur);
    this.canvas.style.touchAction = "";
    this.heldKeys.clear();
    this.touch = null;
  }
}
