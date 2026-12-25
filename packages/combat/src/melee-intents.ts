/**
 * C6.6 Phase 3b: intents and contextual resolution (combat design plan
 * §7, §8, §12). A choice is an intent ("slash", "thrust", ...); the
 * resolver works out from the live situation whether and how the fighter
 * can attempt it: validity, range and angle, the footwork that can fix it
 * before commitment, and which attack line (and so which clip) fits.
 * Pure data and functions shared by every fighter: the same rules for the
 * player and the opponent. All numbers here are tunable.
 */
import type { MeleeExecutionSpec } from "./melee-execution";

/** The two weapons of the first duel (Tejas, 11 Dec). Other one-handed
 * weapons use the sword-and-shield set without the shield's intents;
 * other two-handed ones the greatsword's. */
export type WeaponStyle = "sword_shield" | "greatsword";
export type IntentKind = "slash" | "thrust" | "heavy_strike" | "kick" | "feint" | "guard" | "counter";
/** An attack line read from the blade (Phase 2 StrikeLine). */
export type AttackLine = "sweep" | "thrust" | "overhead";

export interface MeleeIntentSpec {
  readonly kind: IntentKind;
  readonly label: string;
  readonly purpose: string;
  /** "now", or the phase of the plan that brings it (and why). */
  readonly available: "now" | {readonly phase: number; readonly why: string};
  /** Attack lines that carry this intent, best first. */
  readonly lines: readonly AttackLine[];
  /** The effective envelope between the two bodies' centres (m): closer
   * than min the blow is cramped, farther than max it can't arrive
   * without footwork first. */
  readonly rangeMeters: {readonly min: number; readonly max: number};
  /** Footwork the fighter may take before commitment to fix range and
   * angle: an advance (m), a step back (m) and a turn (deg). */
  readonly footwork: {readonly advanceMeters: number; readonly retreatMeters: number; readonly turnDegrees: number};
  /** Arc and tracking once committed (MeleeExecutionSpec): a thrust is
   * narrow and stiff, a sweep wide. */
  readonly execution: MeleeExecutionSpec;
  /** Can the fighter abandon it? Before its commitment point, or never. */
  readonly cancel: "before_commit" | "never";
  /** How long an intent chosen during recovery may wait to start (ms);
   * longer and it is refused rather than queued. */
  readonly queueMs: number;
  /** How far a landed blow drives the target back (m): the intent's own
   * space-making (a kick). Absent: the blow's weight decides (ImpactFeel). */
  readonly pushMeters?: number;
}

/** Tunable: a clip is an execution only if its blade reaches the body at
 * this share of the intent's closest range or farther (a greatsword leap
 * reaching 0.2 m, picked for its line, fell 0.3 m short every time). */
export const INTENT_CONFIG = Object.freeze({minReachShare: .85});

const SLASH: MeleeIntentSpec = {
  kind: "slash", label: "Slash", purpose: "Standard offensive pressure: a cut from the line that fits",
  available: "now", lines: ["sweep", "overhead", "thrust"],
  rangeMeters: {min: .7, max: 2.2}, footwork: {advanceMeters: 12, retreatMeters: .5, turnDegrees: 180},
  execution: {arcDegrees: 120}, cancel: "before_commit", queueMs: 600,
};
const THRUST: MeleeIntentSpec = {
  kind: "thrust", label: "Thrust", purpose: "Attack through an opening: the point aligned with the target",
  available: "now", lines: ["thrust", "sweep"],
  rangeMeters: {min: .8, max: 2.4}, footwork: {advanceMeters: 12, retreatMeters: .6, turnDegrees: 180},
  // A point attack: narrow, and it hardly turns once committed.
  execution: {arcDegrees: 60, tracking: {degreesPerSecond: 40, maxDegrees: 8, maxMeters: .25}},
  cancel: "before_commit", queueMs: 600,
};
const HEAVY: MeleeIntentSpec = {
  kind: "heavy_strike", label: "Heavy strike", purpose: "High commitment, high damage: overhead or diagonal",
  available: "now", lines: ["overhead", "sweep"],
  rangeMeters: {min: .8, max: 2.4}, footwork: {advanceMeters: 12, retreatMeters: .4, turnDegrees: 180},
  // Committed early and stiff: the price of its damage.
  execution: {arcDegrees: 100, commitLeadTicks: 450, tracking: {degreesPerSecond: 40, maxDegrees: 10, maxMeters: .15}},
  cancel: "never", queueMs: 400,
};
// Phase 4: available. A short, quick front kick that drives the target back
// (pushMeters): it makes room for a long weapon or a step away; it barely
// hurts. Its contact is the foot (the body's own kick clip), not the blade.
const KICK: MeleeIntentSpec = {
  kind: "kick", label: "Kick", purpose: "Disrupt and create space",
  available: "now",
  lines: ["thrust", "sweep"], rangeMeters: {min: .4, max: 1.5}, footwork: {advanceMeters: 1, retreatMeters: .3, turnDegrees: 90},
  execution: {arcDegrees: 70, tracking: {degreesPerSecond: 50, maxDegrees: 10, maxMeters: .15}}, cancel: "never", queueMs: 300,
  pushMeters: 1.1,
};
const FEINT: MeleeIntentSpec = {
  kind: "feint", label: "Feint", purpose: "Begin a credible threat to draw a defence, then withdraw",
  available: {phase: 5, why: "a feint only works against an opponent that reads visible cues"},
  lines: ["sweep", "overhead"], rangeMeters: {min: .7, max: 2.2}, footwork: {advanceMeters: 12, retreatMeters: .5, turnDegrees: 180},
  execution: {}, cancel: "before_commit", queueMs: 600,
};
const COUNTER: MeleeIntentSpec = {
  kind: "counter", label: "Counter", purpose: "Punish a readable attack after a successful defence",
  available: {phase: 5, why: "counter windows arrive with perception; today a perfect defence ripostes"},
  lines: ["sweep", "thrust"], rangeMeters: {min: .6, max: 2}, footwork: {advanceMeters: 1, retreatMeters: 0, turnDegrees: 60},
  execution: {}, cancel: "never", queueMs: 0,
};
const guard = (label: string, purpose: string): MeleeIntentSpec => ({
  kind: "guard", label, purpose,
  available: {phase: 7, why: "blocking needs the shields' and blades' own hit volumes"},
  lines: [], rangeMeters: {min: 0, max: Infinity}, footwork: {advanceMeters: 0, retreatMeters: .5, turnDegrees: 180},
  execution: {}, cancel: "before_commit", queueMs: 0,
});

/** Seven intents per weapon (design plan §7.1, §7.2). */
export const WEAPON_INTENTS: Readonly<Record<WeaponStyle, readonly MeleeIntentSpec[]>> = Object.freeze({
  sword_shield: [SLASH, THRUST, HEAVY,
    // (The pack's own clip is a front kick, not a shield bash: named for
    // what it shows.)
    KICK,
    FEINT, guard("Shield guard", "Cover a threat line and protect the body"), COUNTER],
  greatsword: [
    {...SLASH, rangeMeters: {min: .9, max: 2.6}, execution: {arcDegrees: 140}},
    {...THRUST, rangeMeters: {min: 1, max: 2.8}},
    {...HEAVY, rangeMeters: {min: 1, max: 2.8}},
    KICK, FEINT, guard("Guard", "Adjust guard and facing toward the threat"), COUNTER],
});

export function meleeIntent(style: WeaponStyle, kind: IntentKind): MeleeIntentSpec | undefined {
  return WEAPON_INTENTS[style].find(i => i.kind === kind);
}

/** One way to execute it: a clip of the fighter's, with its attack line,
 * how far its blade reaches the body (m, between centres) and the facing
 * offset (deg, + to the left) that puts its blade through the target. */
export interface IntentCandidate {
  readonly id: string;
  readonly line: AttackLine | null;
  readonly reachMeters: number | null;
  readonly aimDegrees?: number;
  /** C6.6: when its first swing lands at its own speed (ms). */
  readonly strikeMs?: number;
}

export interface IntentContext {
  /** Owner (15 Dec): the clip this fighter swung last. It is chosen again
   * only when no other clip whose line fits the intent can execute it, so
   * the same swing never plays twice running while another fits. */
  readonly avoidId?: string;
  /** A follow-up out of a swing: every line the intent accepts counts the
   * same, and the caller's order (the swing that links on from where the
   * weapon is) decides. Absent: the intent's preferred line first. */
  readonly anyFittingLine?: boolean;
  readonly separationMeters: number;
  /** The target's bearing from the attacker's facing (deg, + left). */
  readonly bearingDegrees: number;
  /** Still recovering from its last action: ready in this long (ms). */
  readonly recoveringMs: number;
  /** Already committed to another action. */
  readonly committed: boolean;
  readonly candidates: readonly IntentCandidate[];
}

export type IntentRejection = "unavailable" | "committed" | "recovering" | "out_of_range" | "too_close" |
  "outside_arc" | "no_execution";

export type IntentResolution =
  | {readonly status: "execute"; readonly candidateId: string; readonly line: AttackLine | null;
     readonly lineFits: boolean; readonly advanceMeters: number; readonly retreatMeters: number;
     readonly turnDegrees: number; readonly aimDegrees: number; readonly stages: readonly string[]}
  | {readonly status: "queued"; readonly afterMs: number; readonly stages: readonly string[]}
  | {readonly status: "rejected"; readonly reason: IntentRejection; readonly stages: readonly string[]};

/**
 * The resolver (design plan §8.2): validity, target and range, footwork,
 * commitment, execution selection. The outcome itself is the blade's
 * (melee-execution). It never turns a poor situation into a perfect
 * attack silently: what it changed is in `stages`.
 */
export function resolveMeleeIntent(intent: MeleeIntentSpec, c: IntentContext): IntentResolution {
  const stages: string[] = [];
  // 1. Validity.
  if (intent.available !== "now") {
    stages.push(`validity: ${intent.label} arrives in Phase ${intent.available.phase} (${intent.available.why})`);
    return {status: "rejected", reason: "unavailable", stages};
  }
  if (c.committed) {
    stages.push("validity: committed to another action");
    return {status: "rejected", reason: "committed", stages};
  }
  // 5 (early). Commitment and recovery: wait, if it is soon enough.
  if (c.recoveringMs > 0) {
    if (c.recoveringMs <= intent.queueMs) {
      stages.push(`recovery: queued, starts in ${Math.round(c.recoveringMs)} ms`);
      return {status: "queued", afterMs: c.recoveringMs, stages};
    }
    stages.push(`recovery: ${Math.round(c.recoveringMs)} ms left, longer than ${intent.queueMs} ms`);
    return {status: "rejected", reason: "recovering", stages};
  }
  // 2-3. Target, range and angle; 4. footwork that fixes them before
  // commitment (a turn, an advance, a step back), within its limits.
  const turn = Math.abs(c.bearingDegrees);
  if (turn > intent.footwork.turnDegrees) {
    stages.push(`angle: target ${turn.toFixed(0)} deg round, more than ${intent.footwork.turnDegrees} deg`);
    return {status: "rejected", reason: "outside_arc", stages};
  }
  const {min, max} = intent.rangeMeters;
  let advance = 0, retreat = 0;
  if (c.separationMeters > max) {
    advance = c.separationMeters - max;
    if (advance > intent.footwork.advanceMeters) {
      stages.push(`range: ${c.separationMeters.toFixed(2)} m, ${advance.toFixed(2)} m beyond what footwork closes`);
      return {status: "rejected", reason: "out_of_range", stages};
    }
  } else if (c.separationMeters < min) {
    retreat = min - c.separationMeters;
    if (retreat > intent.footwork.retreatMeters) {
      stages.push(`range: ${c.separationMeters.toFixed(2)} m, too close by ${retreat.toFixed(2)} m`);
      return {status: "rejected", reason: "too_close", stages};
    }
  }
  stages.push(`range ${c.separationMeters.toFixed(2)} m in ${min}-${max} m` +
    (advance ? `, advance ${advance.toFixed(2)} m` : retreat ? `, step back ${retreat.toFixed(2)} m` : "") +
    (turn > 1 ? `, turn ${turn.toFixed(0)} deg` : ""));
  // 6. Execution selection: the intent's preferred line first; among
  // equals the caller's order (the fighter's own pick first, so its style
  // and variety hold). A clip whose blade never meets the body is no
  // execution.
  const usable = c.candidates.filter(k => k.reachMeters !== null && k.reachMeters >= min * INTENT_CONFIG.minReachShare);
  if (!usable.length) {
    stages.push(`execution: no clip whose blade reaches ${(min * INTENT_CONFIG.minReachShare).toFixed(2)} m`);
    return {status: "rejected", reason: "no_execution", stages};
  }
  const rank = (k: IntentCandidate): number => {
    const i = k.line ? intent.lines.indexOf(k.line) : -1;
    if (i < 0) return intent.lines.length + 1;
    const base = c.anyFittingLine ? 0 : i;
    // The last swing again only after every other fitting line.
    return k.id === c.avoidId ? intent.lines.length + .5 : base;
  };
  const best = [...usable].sort((a, b) => rank(a) - rank(b))[0]!;
  const lineFits = best.line !== null && intent.lines.includes(best.line);
  stages.push(`execution: ${best.id} (${best.line ?? "unknown"} line${lineFits ? "" : ", not this intent's"}` +
    `, reach ${best.reachMeters!.toFixed(2)} m, aim ${(best.aimDegrees ?? 0).toFixed(0)} deg)`);
  return {status: "execute", candidateId: best.id, line: best.line, lineFits, advanceMeters: advance,
    retreatMeters: retreat, turnDegrees: c.bearingDegrees, aimDegrees: best.aimDegrees ?? 0, stages};
}

/** Load-time check of authored intent data. */
export function validateMeleeIntents(table: Readonly<Record<WeaponStyle, readonly MeleeIntentSpec[]>> = WEAPON_INTENTS): void {
  for (const [style, intents] of Object.entries(table)) {
    if (intents.length < 5 || intents.length > 7) throw new Error(`Weapon ${style} needs five to seven intents`);
    const kinds = new Set(intents.map(i => i.kind));
    if (kinds.size !== intents.length) throw new Error(`Duplicate intent on ${style}`);
    for (const i of intents) {
      const r = i.rangeMeters, f = i.footwork;
      if (!(r.min >= 0 && r.max > r.min) || [f.advanceMeters, f.retreatMeters, f.turnDegrees, i.queueMs].some(v => !(v >= 0)))
        throw new Error(`Invalid intent ${style}/${i.kind}`);
      if (i.available === "now" && !i.lines.length) throw new Error(`Intent ${style}/${i.kind} has no attack line`);
    }
  }
}

/** The execution data a melee attack runs with: its intent's (for the
 * attacker's weapon), the move's own on top. */
export function intentExecution(style: WeaponStyle, move: {readonly intent?: IntentKind;
  readonly execution?: MeleeExecutionSpec}): MeleeExecutionSpec | undefined {
  const base = move.intent ? meleeIntent(style, move.intent)?.execution : undefined;
  if (!base) return move.execution;
  const own = move.execution ?? {};
  const tracking = base.tracking || own.tracking ? {...base.tracking, ...own.tracking} : undefined;
  return {...base, ...own, ...(tracking ? {tracking} : {})};
}
