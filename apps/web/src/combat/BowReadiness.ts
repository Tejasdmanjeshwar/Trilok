/**
 * C6.6 Phase 5 (owner, 12 Dec): a bow answers an arrow only with an arrow
 * nocked and drawn. A defender who saw the shot coming readies its bow
 * (nock, then draw) and can loose a countershot the moment it is needed; one
 * caught empty must nock and draw first, so its countershot leaves late
 * (the rules' interception plan then decides whether it can still meet the
 * arrow). Loosing empties the bow: a quick second arrow can come before the
 * next is drawn. The same for both fighters; tunable.
 */
export const BOW_READINESS = {
  /** Taking an arrow and nocking it (ms). */
  nockMs: 450,
  /** Drawing the nocked arrow to full draw (ms). */
  drawMs: 450,
  /** How long a full draw can be held before it is eased (ms): readying is
   * a commitment, not a stance kept all fight. An eased draw keeps its arrow
   * nocked: drawing it again takes drawMs. */
  holdMs: 4000,
};

export type BowReadinessState = "empty" | "nocked" | "drawing" | "drawn";
/** Drawing or drawn: the bow is being readied (it shows the draw). */
export const isReadying = (state: BowReadinessState): boolean => state === "drawing" || state === "drawn";

export class BowReadiness {
  /** When the draw completes (ms); null while the bow is empty. */
  private readyAt: number | null = null;
  /** An eased draw: the arrow stays on the string. */
  private nocked = false;
  constructor(readonly config = BOW_READINESS) {}
  private get fullMs(): number { return this.config.nockMs + this.config.drawMs; }
  /** Starts readying (nock and draw); a bow already readying keeps its time. */
  ready(now: number): void {
    this.settle(now);
    if (this.readyAt === null) this.readyAt = now + (this.nocked ? this.config.drawMs : this.fullMs);
  }
  /** A draw held past holdMs is eased (its arrow stays nocked). */
  private settle(now: number): void {
    if (this.readyAt !== null && now > this.readyAt + this.config.holdMs) { this.readyAt = null; this.nocked = true; }
  }
  /** An archer aiming its own shot holds its draw as long as it aims: the
   * hold limit is for a bow readied against the opponent's shot. */
  holdAim(now: number): void {
    if (this.state(now) === "drawn") this.readyAt = now;
  }
  /** Owner (16 Dec): the draw is let down without a shot (a hold cut
   * short): the arrow stays on the string, the bow no longer drawn (no held
   * draw's cost, no aiming walk). */
  ease(): void { if (this.readyAt !== null) { this.readyAt = null; this.nocked = true; } }
  /** The arrow is loosed (a shot or a countershot): the bow is empty. */
  loose(): void { this.readyAt = null; this.nocked = false; }
  state(now: number): BowReadinessState {
    this.settle(now);
    return this.readyAt === null ? (this.nocked ? "nocked" : "empty") : now >= this.readyAt ? "drawn" : "drawing";
  }
  /** How long until an arrow could leave, from now (ms). */
  readyInMs(now: number): number {
    this.settle(now);
    return this.readyAt === null ? (this.nocked ? this.config.drawMs : this.fullMs) : Math.max(0, this.readyAt - now);
  }
}

/** One nocked arrow. A dodge may postpone firing, but never improves the
 * timing grade or draw strength of an input already released. */
export class HeldArrow {
  releasedAt:number|null=null;
  constructor(readonly moveId:string,readonly since:number,readonly fullAt:number){}
  release(now:number):void { this.releasedAt??=now; }
  get share():number {
    return Math.min(1,Math.max(0,((this.releasedAt??this.since)-this.since)/Math.max(1,this.fullAt-this.since)));
  }
}
