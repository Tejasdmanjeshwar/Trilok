/**
 * B (owner, C6.6): each fighter's stamina through a fight (the rules are
 * @trilok/combat-ai stamina.ts). This turns what the body does into what it
 * costs: ground covered faster than a walk and dodge bursts (as the
 * movement plays them), melee blows (by intent) and a drawn bow held; and it rests a
 * fighter standing still. Pure (no Three.js, no DOM); the same for both.
 */
import { AVERAGE_PHYSIQUE, backCost, bodyCostShare, dodgeCost, drawHeldCost, effectiveEndurance, runCost, shotCost, StaminaPool, STAMINA, swingCost,
  type Effort, type Mobility, type Physique, type StaminaBuild, type StaminaConfig } from "@trilok/combat-ai";

export type StaminaFighter = "hero" | "enemy";
export interface StaminaNature { readonly endurance: number; readonly build: StaminaBuild; readonly body?: Physique }
/** What each fighter is doing this frame. */
export interface StaminaFrame {
  /** Standing: no move under way and free to act (it rests). */
  readonly standing: boolean;
  /** Walking at a pace that costs nothing: its breath comes back slower. */
  readonly strolling?: boolean;
  /** A drawn bow held. */
  readonly drawHeld: boolean;
  /** Its standing rest's rate (its stance: x2 catching its breath, 0 on its toes). */
  readonly restRate?: number;
  /** The share of its health it has lost: its breath comes back slower. */
  readonly wounds?: number;
}
/** Ground covered (as the movement controller reports it). */
export type StaminaTravelKind = "approach" | "retreat" | "dodge" | "step" | "evade" | "knockback" | "carried";

/** Out of breath at `atShare` of the reserve, until `untilShare` is back
 * (a gap, or the sprint flickered on and off at the mark). */
export const WINDED = { atShare: .03, untilShare: .22, walkRestShare: .5, walkMps: 1.7 };

export class FighterStamina {
  private readonly pools: Record<StaminaFighter, StaminaPool>;
  private readonly spent: Record<StaminaFighter, Record<string, number>> = { hero: {}, enemy: {} };
  private readonly tired: Record<StaminaFighter, boolean> = { hero: false, enemy: false };
  private readonly spentOut: Record<StaminaFighter, boolean> = { hero: false, enemy: false };
  private readonly lowest: Record<StaminaFighter, number> = { hero: 1, enemy: 1 };
  private lastFrameAt: number | null = null;
  constructor(readonly natures: Readonly<Record<StaminaFighter, StaminaNature>>,
    private readonly log: (now: number, who: StaminaFighter, text: string) => void,
    readonly config: StaminaConfig = STAMINA) {
    const pool = (n: StaminaNature) => new StaminaPool(effectiveEndurance(n.endurance, n.build, n.body, config), config);
    this.pools = { hero: pool(natures.hero), enemy: pool(natures.enemy) };
  }
  /** How it was made, for the log. */
  describe(who: StaminaFighter): string {
    const n = this.natures[who], p = this.pools[who];
    return `stamina ${Math.round(p.max)} (endurance ${n.endurance.toFixed(2)}, ${n.build} body: ${p.endurance.toFixed(2)}; fresh, ${p.recoveryRate().toFixed(1)}/s back standing)`;
  }
  share(who: StaminaFighter): number { return this.pools[who].share; }
  fatigue(who: StaminaFighter): number { return this.pools[who].fatigue; }
  /** Out of breath: from an empty reserve until some of it is back. It can
   * only walk meanwhile (the caller's drive). */
  winded(who: StaminaFighter): boolean { return this.spentOut[who]; }
  mobility(who: StaminaFighter): Mobility { return this.pools[who].mobility; }
  /** Points spent so far, by cause. */
  spentBy(who: StaminaFighter): Readonly<Record<string, number>> { return this.spent[who]; }

  travel(who: StaminaFighter, kind: StaminaTravelKind, meters: number, speedMps: number, now: number): void {
    // Driven by a blow (a push, a reaction's steps): no effort of its own.
    if (kind === "knockback" || kind === "carried") return;
    if (kind === "dodge" || kind === "evade") this.spend(who, "dodge", dodgeCost(meters, this.config), now, "dodge");
    else this.spend(who, "run", runCost(meters, speedMps, this.config), now, "run");
  }
  /** Owner (16 Dec): ground covered backing away from a blade (keeping its
   * range, making room): work at any pace. */
  backAway(who: StaminaFighter, meters: number, speedMps: number, now: number): void {
    this.spend(who, "backing away", backCost(meters, speedMps, this.config), now, "run");
  }
  /** An arrow loosed. */
  shot(who: StaminaFighter, now: number): void { this.spend(who, "shots", shotCost(this.config), now, "draw"); }
  /** 7a / 6c close-out: an effort that is not travel or a swing (a blow
   * taken on the guard, a jump), in points. */
  effort(who: StaminaFighter, cause: "guard" | "jump" | "charge" | "bind" | "surge" | "slide", points: number, now: number): void { this.spend(who, cause, points, now, cause === "bind" ? "guard" : cause === "charge" || cause === "slide" ? "jump" : cause); }
  /** A melee blow starting, by its intent. */
  swing(who: StaminaFighter, intent: string | undefined, now: number): void { this.spend(who, "swings", swingCost(intent, this.config), now, intent === "heavy_strike" ? "heavy" : "swing"); }

  frame(now: number, frames: Readonly<Record<StaminaFighter, StaminaFrame>>): void {
    const dt = this.lastFrameAt === null ? 0 : Math.max(0, now - this.lastFrameAt);
    this.lastFrameAt = now;
    if (dt <= 0) return;
    for (const who of ["hero", "enemy"] as const) {
      const f = frames[who];
      if (f.drawHeld) this.spend(who, "held draw", drawHeldCost(dt, this.config), now, "draw");
      else if (f.standing || f.strolling) this.pools[who].rest(dt, now, (f.restRate ?? 1) * (f.standing ? 1 : WINDED.walkRestShare), f.wounds);
      this.note(who, now);
    }
  }
  /** The fight's totals, for the log. */
  summary(who: StaminaFighter): string {
    const parts = Object.entries(this.spent[who]).map(([k, v]) => `${k} ${v.toFixed(0)}`).join(", ");
    return `stamina ${Math.round(this.pools[who].current)}/${Math.round(this.pools[who].max)}, lowest ${(this.lowest[who] * 100).toFixed(0)}% (spent: ${parts || "none"})`;
  }
  reset(): void {
    for (const who of ["hero", "enemy"] as const) { this.pools[who].reset(); this.spent[who] = {}; this.tired[who] = this.spentOut[who] = false; this.lowest[who] = 1; }
    this.lastFrameAt = null;
  }

  private spend(who: StaminaFighter, cause: string, price: number, now: number, effort: Effort): void {
    if (!(price > 0)) return;
    const points = price * bodyCostShare(effort, this.natures[who].body ?? AVERAGE_PHYSIQUE, this.config);
    this.pools[who].spend(points, now, effort);
    this.spent[who][cause] = (this.spent[who][cause] ?? 0) + points;
    this.note(who, now);
  }
  /** Logs crossing into tiredness, and back once this share above it
   * (so it does not flicker at the mark). */
  static readonly logHysteresis = .05;
  private note(who: StaminaFighter, now: number): void {
    this.lowest[who] = Math.min(this.lowest[who], this.pools[who].share);
    const out = this.share(who) <= (this.spentOut[who] ? WINDED.untilShare : WINDED.atShare);
    if (out !== this.spentOut[who]) {
      this.spentOut[who] = out;
      this.log(now, who, out ? "out of breath: it can only walk" : "can run again");
    }
    const tired = this.tired[who] ? this.share(who) < this.config.effect.fromShare + FighterStamina.logHysteresis
      : this.pools[who].fatigue > 0;
    if (tired === this.tired[who]) return;
    this.tired[who] = tired;
    const m = this.pools[who].mobility;
    this.log(now, who, tired ? `tires: stamina ${Math.round(this.pools[who].current)} (${(this.share(who) * 100).toFixed(0)}%), `+
      `speed x${m.speed.toFixed(2)}, dodge x${m.dodgeDistance.toFixed(2)}, recovery x${m.recoveryTime.toFixed(2)}`
      : `gets its breath back: stamina ${Math.round(this.pools[who].current)}`);
  }
}
