import type { AttackSpec } from "@trilok/combat";
import { buildPatternSequence } from "./enemy-pattern-sequence";
import type { Motion } from "../actors/AnimatedWarrior";
import { MELEE_FEEL, type MeleeFeelProfile, type MeleeStyle } from "./MeleeFeel";
import type { Sequence } from "@trilok/choreography";
import {
  archeryAttackAt, RAPID_MELEE_ATTACK, MELEE_ATTACK, HEAVY_ATTACK, KICK_ATTACK,
  ENEMY_STRIKE, type CombatCue,
} from "./sequences";

export interface AttackPresentationPlan {
  readonly sequence: Sequence<CombatCue>;
  readonly motion: Motion;
  readonly feel: MeleeFeelProfile | null;
  /** Finish closing to melee reach before the authored impact marker. */
  readonly approachDurationMs: number;
}

const meleeOverrides: Readonly<Record<string, {
  sequence: Sequence<CombatCue>; motion: Motion; style: MeleeStyle;
}>> = {
  overhead_slash: { sequence: ENEMY_STRIKE, motion: "windup", style:"heavy" },
  heavy_crush: { sequence: HEAVY_ATTACK, motion: "heavy_melee", style:"heavy" },
  charged_crush: { sequence: HEAVY_ATTACK, motion: "heavy_melee", style:"heavy" },
  rakshasa_heavy: { sequence: HEAVY_ATTACK, motion: "heavy_melee", style:"heavy" },
  kick: { sequence: KICK_ATTACK, motion: "rapid_melee", style:"rapid" },
  rakshasa_kick: { sequence: KICK_ATTACK, motion: "rapid_melee", style:"rapid" },
};

/**
 * One choreography contract for both combatants. Never pair a rapid attack's
 * 720ms impact with a standard 1450ms animation or a 1050ms approach.
 * Every authored sequence must strike on the same tick as the domain move.
 */
export function presentationForAttack(move: AttackSpec): AttackPresentationPlan {
  const authored = meleeOverrides[move.id];
  const sequence = move.delivery === "ranged_projectile" ? archeryAttackAt(move.impactOffsetTicks)
    : move.pattern ? buildPatternSequence(move)
    : authored?.sequence ?? (move.turnPolicy?.freeAction ? RAPID_MELEE_ATTACK : MELEE_ATTACK);
  const motion: Motion = move.delivery === "ranged_projectile" ? "attack"
    : move.pattern?.kind==="flurry" ? "flurry_melee"
    : move.pattern?.kind==="feint" ? "feint_melee"
    : move.pattern?.kind==="delayed" ? "delayed_melee"
    : authored?.motion ?? (move.turnPolicy?.freeAction ? "rapid_melee" : "melee");
  const impacts=sequence.cues.filter(cue =>
    cue.type === "melee_impact" || cue.type === "enemy_impact" ||
    cue.type === "arrow_hit");
  const impact = impacts[0];
  const expected = move.hits?.map(hit=>hit.offsetTicks) ?? [move.impactOffsetTicks];
  if(impacts.length!==expected.length ||
     impacts.some((cue,i)=>cue.atMs!==expected[i])) {
    throw new Error("Combat sequence must match every authored hit: "+move.id);
  }
  if (impact?.atMs !== move.impactOffsetTicks) {
    throw new Error("Combat presentation must match authored impact tick: " + move.id);
  }
  const style: MeleeStyle = move.pattern?.kind==="delayed" ? "heavy"
    : authored?.style ??
    (move.turnPolicy?.freeAction ? "rapid" : "standard");
  return {
    sequence, motion,
    feel:move.delivery === "melee_contact" ? MELEE_FEEL[style] : null,
    approachDurationMs: Math.max(100, Math.min(1100, move.impactOffsetTicks - 100)),
  };
}

/**
 * C6.6: the plan retimed to the hits as performed (`impactsMs`, from the
 * attack's start, as the rules took them): every cue keeps its place
 * between the hits (a piecewise-linear map anchored at the start and each
 * hit). Scale the tail separately by recovery effort. The approach ends
 * before the first hit and fairHitOffsets still bounds the markers.
 */
export function retimePresentation(plan: AttackPresentationPlan, impactsMs: readonly number[], recovery=1): AttackPresentationPlan {
  const marked = plan.sequence.cues.filter(cue =>
    cue.type === "melee_impact" || cue.type === "enemy_impact" || cue.type === "arrow_hit")
    .map(cue => cue.atMs).sort((a, b) => a - b);
  if (marked.length !== impactsMs.length || !marked.length || recovery===1 && marked.every((t, i) => t === impactsMs[i])) return plan;
  const from = [0, ...marked], to = [0, ...impactsMs];
  const last = marked[marked.length - 1]!, shift = impactsMs[impactsMs.length - 1]! - last;
  const map = (t: number): number => {
    if (t >= last) return Math.max(0, last + shift + Math.round((t-last)*recovery));
    for (let i = 1; i < from.length; i++) {
      if (t <= from[i]!) {
        const a = from[i - 1]!, b = from[i]!;
        return Math.round(to[i - 1]! + (to[i]! - to[i - 1]!) * (b > a ? (t - a) / (b - a) : 1));
      }
    }
    return t;
  };
  return {
    ...plan,
    sequence: { ...plan.sequence, durationMs: Math.max(1, map(plan.sequence.durationMs)),
      cues: plan.sequence.cues.map(cue => ({ ...cue, atMs: map(cue.atMs) })) },
    approachDurationMs: Math.max(100, Math.min(plan.approachDurationMs, impactsMs[0]! - 100)),
  };
}
