import type { CombatCatalog } from "./encounter-types";

/** Phase C, Slice 3 and Slice 4. An observation, never a prediction of a
 * successful hit. Supply only actions admitted by the encounter. */
export interface CombatRead {
  readonly distance: number;
  readonly separatingMps: number;
  readonly facingError: number;
  readonly targetGuarded: boolean;
  readonly targetRanged: boolean;
  /** Out of breath, as anyone can see: it can only walk. */
  readonly targetWinded?: boolean;
  /** On the ground or getting up off it: only a blow that reaches down. */
  readonly targetDown?: boolean;
  /** Taking its opening for the heaviest blow that lands in it (true), or
   * the soonest worth striking (false); absent, no thought given. */
  readonly finish?: boolean;
  readonly targetFacingError: number;
  readonly stamina: number;
  readonly guarded: boolean;
  readonly openingMs: number;
  readonly incomingMs: number | null;
  /** Each melee move as this body would perform it now: its blow lands
   * this long after it starts, from this far. The catalog's otherwise. */
  readonly strikes?: Readonly<Record<string, { readonly landsMs: number; readonly reachM: number }>>;
}
export type StrikeGoal = "attack" | "interrupt" | "exploit" | "conserve";
export const STRIKE_GOALS: readonly StrikeGoal[] = ["attack", "interrupt", "exploit", "conserve"];
export interface StrikeChoice {
  readonly goal: StrikeGoal;
  readonly moveId: string;
  readonly reason: string;
  readonly contactMs: number;
}
export const INTENT_TUNING = {
  approachMps: 4, turnDegPerSecond: 360, lookAheadSeconds: .25,
  tired: .28, flankDegrees: 65, deliberateMs: 650, guardAngle: 75,
  rethinkMs: 150, bufferMs: 180,
} as const;

export function resolveStrikeGoal(goal: StrikeGoal, read: CombatRead, catalog: CombatCatalog,
  legal: readonly string[], cost: (id: string) => number): StrikeChoice | null {
  const t = INTENT_TUNING;
  const distance = Math.max(0, read.distance + read.separatingMps * t.lookAheadSeconds);
  const exposed = read.openingMs >= t.deliberateMs || read.targetFacingError >= t.flankDegrees;
  const urgent = read.incomingMs !== null;
  let best: StrikeChoice | null = null, high = -Infinity;
  for (const id of legal) {
    const move = catalog.attacks[id];
    if (!move) continue;
    const melee = move.delivery === "melee_contact";
    const gap = Math.max(0, distance - (read.strikes?.[id]?.reachM ?? move.reachMeters));
    const contactMs = (read.strikes?.[id]?.landsMs ?? move.impactOffsetTicks) +
      Math.round(1000 * Math.max(gap / t.approachMps, read.facingError / t.turnDegPerSecond));
    const quick = move.turnPolicy?.freeAction;
    const kick = move.intent === "kick";
    const heavy = move.intent === "heavy_strike" || move.pattern?.kind === "delayed";
    const feint = move.pattern?.kind === "feint";
    const inTime = contactMs <= read.openingMs || read.targetFacingError >= t.flankDegrees;
    if (read.targetDown && kick) continue;
    const effort = cost(id);
    let score: number, reason: string;
    if (goal === "conserve" || goal === "attack" && read.stamina < t.tired && !urgent) {
      if (effort > 0) continue;
      score = move.staminaFree ? 100 : move.damage;
      reason = move.staminaFree ? "save stamina" : "save Energy";
    } else if (goal === "interrupt" || goal === "attack" && urgent && melee) {
      if (kick && gap > .25) continue;
      score = -contactMs;
      reason = read.incomingMs !== null && contactMs >= read.incomingMs ? "trade risk" :
        kick ? "make space" : "fastest contact";
    } else if (goal === "exploit" || goal === "attack" && exposed && melee && !read.guarded) {
      score = move.damage - gap * 4;
      if (read.incomingMs !== null && contactMs >= read.incomingMs) score -= 30;
      if (!exposed && read.targetGuarded && feint && !urgent) score += 20;
      const finisher = exposed && heavy && inTime && read.finish !== false;
      if (finisher) score += 10;
      if (exposed && read.finish === false) score -= contactMs / 100;
      reason = feint ? "draw guard" : finisher && read.finish ? "finishing blow" : exposed ? "punish opening" : "power";
    } else {
      const extend = move.intent === "thrust" && distance > 1.9 && (distance < 3.5 || read.targetRanged && read.separatingMps > .5);
      score = kick || feint || heavy ? -100 : extend ? 60 : melee && quick && !read.guarded ? 50 : move.damage - effort * 3;
      reason = extend ? "reach" : melee ? quick ? "pressure" : "measured cut" : "aim";
    }
    // Catalog order breaks equal scores, including identical hit markers.
    if (score > high) {
      high = score;
      best = {goal, moveId: id, reason, contactMs};
    }
  }
  return best;
}
