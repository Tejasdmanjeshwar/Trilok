import {actionLength,actionPhase,mayCancel,type ActionPhase,type ActionSpec} from "./ActionTimeline";
import {FighterStates,type FighterEvent,type FighterState,type FighterTransition} from "./FighterStates";

/**
 * State-machine rework, step 2: one authority per fighter. The gameplay
 * state (FighterStates: what it may do) and the action it performs (an
 * ActionTimeline: its phases, tags and cancel windows) live together, and
 * every request goes through `request`.
 *
 * Rules mode: "observe" applies the gameplay states exactly as before and
 * records where an action's cancel windows would have refused (to measure
 * before enforcing); "enforce" refuses those too.
 */
export type ActionRulesMode = "observe" | "enforce";
export interface ActionConflict {
  readonly at: number;
  readonly action: string;
  readonly phase: ActionPhase;
  readonly event: FighterEvent;
}
export interface FighterAction {
  readonly spec: ActionSpec;
  readonly startedAt: number;
}

export class Fighter {
  readonly states: FighterStates;
  private current: FighterAction | null = null;
  private lastPhase: ActionPhase | null = null;
  readonly conflicts: ActionConflict[] = [];
  private conflictCount = 0;
  /** Phase changes of the current action (event log). */
  onPhase?: (action: ActionSpec, phase: ActionPhase, at: number, first: boolean) => void;
  onConflict?: (c: ActionConflict) => void;
  constructor(readonly name: string, recovering: (now: number) => boolean,
    public mode: ActionRulesMode = "observe") {
    this.states = new FighterStates(recovering);
  }
  get state(): FighterState { return this.states.state; }
  get action(): FighterAction | null { return this.current; }
  get conflictTotal(): number { return this.conflictCount; }
  set onTransition(f: ((t: FighterTransition) => void) | undefined) { this.states.onTransition = f; }
  phase(now: number): ActionPhase | null {
    return this.current ? actionPhase(this.current.spec, now - this.current.startedAt) : null;
  }
  /** Would the current action let this event cut it now? */
  allows(event: FighterEvent, now: number): boolean {
    return !this.current || mayCancel(this.current.spec, now - this.current.startedAt, event);
  }
  /** A gameplay event (and, for an attack, defence or hit, the action it
   * starts). Returns whether it was applied. */
  request(event: FighterEvent, now: number, action?: ActionSpec): boolean {
    if (!this.allows(event, now)) {
      const c = {at: now, action: this.current!.spec.id, phase: this.phase(now)!, event};
      this.conflictCount++;
      this.conflicts.push(c);
      if (this.conflicts.length > 40) this.conflicts.shift();
      this.onConflict?.(c);
      if (this.mode === "enforce") return false;
    }
    if (!this.states.send(event, now)) return false;
    if (action) this.begin(action, now);
    else if (event === "reset" || event === "defeat" || event === "move") this.end();
    return true;
  }
  /** The action the fighter's current state performs, once its timing is
   * known (an attack's impacts are known after the combat commits it). */
  begin(action: ActionSpec, now: number): void {
    this.current = {spec: action, startedAt: now};
    this.lastPhase = null;
    this.tick(now);
  }
  end(): void { this.current = null; this.lastPhase = null; }
  /** Each frame: phase changes, and the action ends with its recovery. */
  tick(now: number): void {
    if (!this.current) return;
    const phase = actionPhase(this.current.spec, now - this.current.startedAt);
    if (phase !== this.lastPhase) {
      const first = this.lastPhase === null;
      this.lastPhase = phase;
      this.onPhase?.(this.current.spec, phase, this.current.startedAt +
        (phase === "startup" ? 0 : phase === "active" ? this.current.spec.startupMs :
          phase === "recovery" ? this.current.spec.startupMs + this.current.spec.activeMs : actionLength(this.current.spec)), first);
    }
    if (phase === "done") this.end();
  }
  settle(now: number, busy: boolean): void { this.states.settle(now, busy); }
  can(event: FighterEvent, now: number): boolean {
    return this.states.can(event, now) && (this.mode === "observe" || this.allows(event, now));
  }
  reset(now: number): void { this.request("reset", now); }
}
