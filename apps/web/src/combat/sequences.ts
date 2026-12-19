import type { Sequence } from "@trilok/choreography";

export type CombatCue =
  | "camera_draw" | "bow_release" | "arrow_hit"
  | "melee_draw" | "melee_swing" | "melee_impact" | "melee_recover" | "feint_flash"
  | "camera_defense" | "enemy_swing" | "enemy_impact"
  | "reaction_close" | "camera_recover"
  | "counter_impact";

/** Authored events are independent of frame count or actual asset format. */
export const ARCHERY_ATTACK: Sequence<CombatCue> = {
  id: "archer_precision_shot", durationMs: 1500,
  cues: [
    { id: "draw", atMs: 0, type: "camera_draw" },
    { id: "release", atMs: 715, type: "bow_release" },
    { id: "impact", atMs: 1150, type: "arrow_hit" },
  ],
};

/** C6.6 Phase 6b: a shot authored to land at `impactMs` (a quick draw, 650):
 * the precision shot's beats in proportion, its follow-through kept. */
export function archeryAttackAt(impactMs: number): Sequence<CombatCue> {
  const authored = ARCHERY_ATTACK.cues.find(c => c.type === "arrow_hit")!.atMs;
  if (impactMs === authored) return ARCHERY_ATTACK;
  const k = impactMs / authored;
  return {...ARCHERY_ATTACK, id: ARCHERY_ATTACK.id + "@" + impactMs,
    durationMs: ARCHERY_ATTACK.durationMs - authored + impactMs,
    cues: ARCHERY_ATTACK.cues.map(c => ({...c, atMs: Math.round(c.atMs * k)}))};
}
/** The shot with its release at `releaseMs` (ArrowFlight: the archer
 * holds full draw and looses by the flight's time before the impact). */
export function archeryAttackFor(releaseMs: number, followThroughMs = 0,
  base: Sequence<CombatCue> = ARCHERY_ATTACK): Sequence<CombatCue> {
  return {...base, durationMs: Math.max(base.durationMs, Math.ceil(releaseMs + followThroughMs)), cues: base.cues.map(cue =>
    cue.type === "bow_release" ? {...cue, atMs: Math.round(releaseMs)} : cue)};
}

export const RAPID_MELEE_ATTACK: Sequence<CombatCue> = {
  id: "rapid_melee_opener", durationMs: 1190,
  cues: [
    { id: "rapid-approach", atMs: 0, type: "melee_draw" },
    { id: "rapid-swing", atMs: 560, type: "melee_swing" },
    { id: "rapid-impact", atMs: 720, type: "melee_impact" },
    { id: "rapid-retreat", atMs: 890, type: "melee_recover" },
  ],
};
/** Phase 4: a front kick (its foot lands at 650 ms, the core's impact). */
export const KICK_ATTACK: Sequence<CombatCue> = {
  id: "front_kick", durationMs: 1250,
  cues: [
    { id: "kick-approach", atMs: 0, type: "melee_draw" },
    { id: "kick-swing", atMs: 500, type: "melee_swing" },
    { id: "kick-impact", atMs: 650, type: "melee_impact" },
    { id: "kick-retreat", atMs: 820, type: "melee_recover" },
  ],
};
export const MELEE_ATTACK: Sequence<CombatCue> = {
  id: "warrior_melee_lunge", durationMs: 2350,
  cues: [
    { id: "approach", atMs: 0, type: "melee_draw" },
    { id: "sword-swing", atMs: 1240, type: "melee_swing" },
    { id: "strike", atMs: 1450, type: "melee_impact" },
    { id: "return", atMs: 1650, type: "melee_recover" },
  ],
};

/** Heavy move uses its own 1850ms hit marker from the core catalog. */
export const HEAVY_ATTACK: Sequence<CombatCue> = {
  id: "hero_heavy_crush", durationMs: 2750,
  cues: [
    { id: "heavy-approach", atMs: 0, type: "melee_draw" },
    { id: "heavy-swing", atMs: 1590, type: "melee_swing" },
    { id: "heavy-impact", atMs: 1850, type: "melee_impact" },
    { id: "heavy-retreat", atMs: 2060, type: "melee_recover" },
  ],
};

export const ENEMY_STRIKE: Sequence<CombatCue> = {
  id: "rakshasa_overhead_strike", durationMs: 2180,
  cues: [
    { id: "defense", atMs: 0, type: "camera_defense" },
    { id: "swing", atMs: 1590, type: "enemy_swing" },
    { id: "impact", atMs: 1850, type: "enemy_impact" },
    { id: "close", atMs: 2130, type: "reaction_close" },
  ],
};

export const ARCHERY_REACTION: Sequence<CombatCue> = {
  id: "defense_recovery", durationMs: 730,
  cues: [{ id: "camera-recover", atMs: 250, type: "camera_recover" }],
};

/** Separate melee riposte only. Ranged interception never fires twice. */
export const SWORD_RIPOSTE_COUNTER: Sequence<CombatCue> = {
  id: "counter_strong_sword_riposte", durationMs: 950,
  cues: [{ id: "counter-hit", atMs: 560, type: "counter_impact" }],
};
