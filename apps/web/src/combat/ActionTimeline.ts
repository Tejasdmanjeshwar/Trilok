import type {FighterEvent} from "./FighterStates";
import {HIT_STUN_MS,type HitWeight} from "./HitReactions";

/**
 * State-machine rework, step 2: an action as data. Every attack, defence
 * and hit reaction a fighter performs is a timeline of phases
 *
 *   startup   committed, not yet dangerous (windup, the run in)
 *   active    its strikes land (or its defence counts)
 *   recovery  after the last strike, until the fighter may act freely
 *
 * with tags (what it is: melee, ranged, multi-hit, armoured...) and cancel
 * windows (which events may cut it short, from which phase on). A new
 * action, a new rule (armour in startup, a dodge cancel in recovery) is a
 * row of data, not a branch in the presenter.
 *
 * The timelines are built from the combat's own impact ticks, so they agree
 * with the reaction windows and the damage by construction.
 */
export type ActionPhase = "startup" | "active" | "recovery" | "done";
export type ActionKind = "attack" | "defence" | "reaction";
export type ActionTag = "melee" | "ranged" | "multi-hit" | "armoured" | "evade" | "guard" | "heavy";

export interface CancelWindow {
  /** The earliest phase the events may cut the action in. */
  readonly from: Exclude<ActionPhase, "done">;
  readonly into: readonly FighterEvent[];
}
export interface ActionSpec {
  readonly id: string;
  readonly kind: ActionKind;
  /** Phase lengths (ms); recovery ends the action. */
  readonly startupMs: number;
  readonly activeMs: number;
  readonly recoveryMs: number;
  /** Each strike's impact, from the action's start (ms). */
  readonly impactsMs: readonly number[];
  readonly tags: readonly ActionTag[];
  readonly cancels: readonly CancelWindow[];
}

const PHASE_ORDER: readonly ActionPhase[] = ["startup", "active", "recovery", "done"];
/** An active phase opens this long before the first impact and closes this
 * long after the last (ms): the blade is moving at the body. */
export const ACTIVE_LEAD_MS = 80;
export const ACTIVE_TRAIL_MS = 60;

export function actionPhase(spec: ActionSpec, elapsedMs: number): ActionPhase {
  if (elapsedMs < spec.startupMs) return "startup";
  if (elapsedMs < spec.startupMs + spec.activeMs) return "active";
  if (elapsedMs < spec.startupMs + spec.activeMs + spec.recoveryMs) return "recovery";
  return "done";
}
export function actionLength(spec: ActionSpec): number {
  return spec.startupMs + spec.activeMs + spec.recoveryMs;
}
/** May this event cut the action short at this point? A finished action
 * never holds anything. */
export function mayCancel(spec: ActionSpec, elapsedMs: number, event: FighterEvent): boolean {
  const phase = actionPhase(spec, elapsedMs);
  if (phase === "done" || event === "reset" || event === "defeat") return true;
  const at = PHASE_ORDER.indexOf(phase);
  return spec.cancels.some(w => w.into.includes(event) && PHASE_ORDER.indexOf(w.from) <= at);
}

function validate(spec: ActionSpec): ActionSpec {
  for (const ms of [spec.startupMs, spec.activeMs, spec.recoveryMs])
    if (!Number.isFinite(ms) || ms < 0) throw new Error(`Invalid action timeline ${spec.id}.`);
  for (const t of spec.impactsMs)
    if (t < spec.startupMs || t > spec.startupMs + spec.activeMs)
      throw new Error(`Impact outside the active phase of ${spec.id}.`);
  return Object.freeze(spec);
}

/**
 * An attack from its impacts (ms from its start) and its whole length.
 * As the combat plays now: a defence or a hit may cut an attack in any
 * phase (a counter, a combination's defence), another attack only in its
 * recovery (a chain).
 */
export function attackTimeline(id: string, impactsMs: readonly number[], durationMs: number,
  tags: readonly ActionTag[]): ActionSpec {
  const sorted = impactsMs.map(t => Math.max(0, t)).sort((a, b) => a - b);
  const first = sorted[0] ?? durationMs;
  const last = sorted[sorted.length - 1] ?? durationMs;
  const startupMs = Math.max(0, first - ACTIVE_LEAD_MS);
  const activeEnd = Math.max(last + ACTIVE_TRAIL_MS, startupMs);
  return validate({
    id, kind: "attack", startupMs, activeMs: activeEnd - startupMs,
    recoveryMs: Math.max(0, durationMs - activeEnd), impactsMs: sorted,
    tags: sorted.length > 1 && !tags.includes("multi-hit") ? [...tags, "multi-hit"] : tags,
    cancels: [
      {from: "startup", into: ["defend", "hit", "move"]},
      {from: "recovery", into: ["attack"]},
    ],
  });
}
/** A dodge, parry or intercept: active from the press for its window. */
export function defenceTimeline(id: string, activeMs: number, recoveryMs: number,
  tags: readonly ActionTag[]): ActionSpec {
  return validate({
    id, kind: "defence", startupMs: 0, activeMs, recoveryMs, impactsMs: [], tags,
    cancels: [{from: "startup", into: ["defend", "hit", "attack", "move"]}],
  });
}
/** A hit reaction, held for its weight's stun; armour shortens nothing
 * here (HitReactions lowers the weight before). It may defend the next
 * strike of a combination at once; it may act or move once recovered. */
export function reactionTimeline(weight: HitWeight): ActionSpec {
  return validate({
    id: "hit-" + weight, kind: "reaction", startupMs: 0, activeMs: 0, recoveryMs: HIT_STUN_MS[weight], impactsMs: [],
    tags: weight === "heavy" ? ["heavy"] : [],
    cancels: [{from: "startup", into: ["defend", "hit"]}],
  });
}
