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
  /** How long a full draw can be held before the arrow is let down (ms):
   * readying is a commitment, not a stance kept all fight. */
  holdMs: 4000,
};

export type BowReadinessState = "empty" | "drawing" | "drawn";

export class BowReadiness {
  /** When the draw completes (ms); null while the bow is empty. */
  private readyAt: number | null = null;
  constructor(private readonly config = BOW_READINESS) {}
  private get fullMs(): number { return this.config.nockMs + this.config.drawMs; }
  /** Starts readying (nock and draw); a bow already readying keeps its time. */
  ready(now: number): void {
    this.settle(now);
    if (this.readyAt === null) this.readyAt = now + this.fullMs;
  }
  /** A draw held past holdMs is let down. */
  private settle(now: number): void {
    if (this.readyAt !== null && now > this.readyAt + this.config.holdMs) this.readyAt = null;
  }
  /** The arrow is loosed (a shot or a countershot): the bow is empty. */
  loose(): void { this.readyAt = null; }
  state(now: number): BowReadinessState {
    this.settle(now);
    return this.readyAt === null ? "empty" : now >= this.readyAt ? "drawn" : "drawing";
  }
  /** How long until an arrow could leave, from now (ms). */
  readyInMs(now: number): number {
    this.settle(now);
    return this.readyAt === null ? this.fullMs : Math.max(0, this.readyAt - now);
  }
}
