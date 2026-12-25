/**
 * C6.6 Phase 5 (owner, 12 Dec): a bow answers an arrow only with an arrow
 * nocked and drawn. A defender who saw the shot coming readies its bow
 * (nock, then draw) and can loose a countershot the moment it is needed; one
 * caught empty must nock and draw first, so its countershot leaves late
 * (the rules' interception plan then decides whether it can still meet the
 * arrow). Loosing empties the bow: a quick second arrow can come before the
 * next is drawn. The same for both fighters; tunable.
 *
 * Owner (24 Dec, "they nock, draw and release faster despite getting hit"):
 * the nock and the draw both go at the archer's own pace (bowPace), and a
 * hit breaks either fighter's draw. Owner (25 Dec, "it feels very slow"):
 * about 0.7 s for an ordinary archer, 0.6 s for a skilled one and little
 * over 1 s for one spent and hurt in the arm.
 */
export const BOW_READINESS = {
  /** Taking an arrow and nocking it (ms). */
  nockMs: 300,
  /** Drawing the nocked arrow to full draw (ms). */
  drawMs: 400,
  /** How long a full draw can be held before it is eased (ms): readying is
   * a commitment, not a stance kept all fight. An eased draw keeps its arrow
   * nocked: drawing it again takes drawMs. */
  holdMs: 4000,
};

/** How much of its pace an archer keeps, by its skill (0-1), how tired it is
 * and its worse arm's injury (0-1 each). */
export const BOW_PACE = {unskilled: .85, skilled: 1.2, tired: .15, hurtArm: .2, min: .65, max: 1.35};
/** How fast this archer nocks and draws (1: BOW_READINESS's times): what its
 * body can draw now (`rate`, FighterEffort) by its skill, breath and arms. */
export function bowPace(rate: number, skill: number, fatigue: number, armInjury: number, c = BOW_PACE): number {
  const clamp = (v: number): number => Math.min(1, Math.max(0, v));
  return Math.min(c.max, Math.max(c.min, rate * (c.unskilled + (c.skilled - c.unskilled) * clamp(skill)) *
    (1 - c.tired * clamp(fatigue)) * (1 - c.hurtArm * clamp(armInjury))));
}

export type BowReadinessState = "empty" | "nocked" | "drawing" | "drawn";
/** Drawing or drawn: the bow is being readied (it shows the draw). */
export const isReadying = (state: BowReadinessState): boolean => state === "drawing" || state === "drawn";

export class BowReadiness {
  /** When the draw completes (ms); null while the bow is empty. */
  private readyAt: number | null = null;
  /** When it began, and when its arrow is on the string (ms). */
  private since = 0;
  private nockedAt = 0;
  /** An eased draw: the arrow stays on the string. */
  private nocked = false;
  constructor(readonly config = BOW_READINESS) {}

  /** Starts readying (nock and draw); a bow already readying keeps its time. */
  ready(now: number, rate=1): void {
    this.settle(now);
    if (this.readyAt !== null) return;
    this.since = now;
    this.nockedAt = now + (this.nocked ? 0 : this.config.nockMs / rate);
    this.readyAt = now + this.readyInMs(now,rate);
  }
  /** How long the draw has been there to see (ms). */
  shownMs(now: number): number { return isReadying(this.state(now)) ? now - this.since : 0; }
  /** Until the arrow is on the string (ms); one let go sooner leaves then. */
  nockInMs(now: number): number { return isReadying(this.state(now)) ? Math.max(0, this.nockedAt - now) : 0; }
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
  readyInMs(now: number,rate=1): number {
    this.settle(now);
    return this.readyAt === null ? Math.round(((this.nocked ? 0 : this.config.nockMs) + this.config.drawMs) / rate) : Math.max(0, this.readyAt - now);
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
