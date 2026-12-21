/**
 * The combat's event log: every phase, fighter state, animation, cue,
 * input, defence, movement, contact and outcome, on one clock, in the order
 * they happened. Kept in memory (bounded) and downloaded on request
 * (Shift+L or the LOG button) as plain text the owner can read and share, to
 * diagnose timing and sync issues that a single frame can't show.
 *
 * A line: `+12.345s  f1234  dt16  kind  who  detail`. `+s` is the battle
 * clock since the log began. f is the draw number. dt is the real interval
 * from the previous draw start. All catch-up ticks share that frame.
 */
export type CombatLogKind =
  | "session" | "turn" | "phase" | "fighter" | "action" | "anim" | "cue" | "input" | "defence"
  | "attack" | "move" | "contact" | "miss" | "outcome" | "invariant" | "frame" | "camera" | "error" | "note" | "perceive" | "counter" | "reaction" | "effect" | "stance";

export interface CombatLogEvent {
  readonly atMs: number;
  readonly frame: number;
  readonly dtMs: number;
  readonly kind: CombatLogKind;
  readonly who: string;
  readonly detail: string;
}

/** Hitches worth a line of their own (ms); every line carries its frame's dt. */
export const COMBAT_LOG_SLOW_FRAME_MS = 100;

export class CombatEventLog {
  private readonly events: CombatLogEvent[] = [];
  private originMs: number | null = null;
  private frameNo = 0;
  private lastDraw:number|null=null;
  get frameId():number { return this.frameNo; }
  reanchor():void { this.lastDraw=null; }
  beginDraw(gameMs:number,wallMs:number):void {
    this.frame(gameMs,this.lastDraw===null?0:Math.max(0,wallMs-this.lastDraw));
    this.lastDraw=wallMs;
  }
  private lastDt = 0;
  private dropped = 0;
  private readonly header: string[] = [];
  constructor(private readonly capacity = 20000) {
    if (!Number.isSafeInteger(capacity) || capacity < 16)
      throw new Error("Invalid combat log capacity.");
  }
  /** Lines describing the session (build, opponent, viewport...), kept on reset. */
  describe(lines: readonly string[]): void {
    this.header.length = 0;
    this.header.push(...lines);
  }
  /** Called once per rendered frame, before the frame's events. */
  frame(nowMs: number, dtMs: number): void {
    this.frameNo++;
    this.lastDt = dtMs;
    if (dtMs >= COMBAT_LOG_SLOW_FRAME_MS && this.events.length)
      this.add(nowMs, "frame", "", `slow frame ${Math.round(dtMs)} ms`);
  }
  add(atMs: number, kind: CombatLogKind, who: string, detail: string): void {
    if (!Number.isFinite(atMs)) return;
    if (this.originMs === null) this.originMs = atMs;
    this.events.push({atMs, frame: this.frameNo, dtMs: this.lastDt, kind, who, detail: detail.slice(0, 400)});
    if (this.events.length > this.capacity) {
      this.events.shift();
      this.dropped++;
    }
  }
  /** A new encounter: the clock starts again from its first event. */
  reset(): void {
    this.events.length = 0;
    this.originMs = null;
    this.reanchor();
    this.lastDt=this.frameNo=0;
    this.dropped = 0;
  }
  get size(): number { return this.events.length; }
  recent(count = 20): readonly CombatLogEvent[] { return this.events.slice(-count); }
  /** Counts by kind (for review state and tests). */
  counts(): Record<string, number> {
    const out: Record<string, number> = {};
    for (const e of this.events) out[e.kind] = (out[e.kind] ?? 0) + 1;
    return out;
  }
  /** The whole log as text. */
  text(): string {
    const origin = this.originMs ?? 0;
    const errors = this.events.filter(e => e.kind === "error" || e.kind === "invariant").length;
    const lines = ["# Trilok combat event log", "# f = draw number, dt = wall ms since prior draw, +s = battle time", ...this.header.map(h => "# " + h),
      `# errors and invariant breaches: ${errors}${errors ? " (search for ' error ' and ' invariant ')" : ""}`,
      `# events ${this.events.length}${this.dropped ? ` (oldest ${this.dropped} dropped)` : ""}`,
      "# time      frame  dt   kind       who    detail"];
    for (const e of this.events) {
      const t = ((e.atMs - origin) / 1000).toFixed(3);
      lines.push(["+" + t.padStart(8) + "s", ("f" + e.frame).padEnd(6), ("dt" + Math.round(e.dtMs)).padEnd(5),
        e.kind.padEnd(10), (e.who || "-").padEnd(6), e.detail].join(" "));
    }
    return lines.join("\n") + "\n";
  }
}
