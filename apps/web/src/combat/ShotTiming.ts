import { ARROW_FLIGHT_CONFIG } from "./ArrowFlight";

/**
 * C6.6 Phase 6b (owner, 13 Dec): a bow already drawn looses at once: the
 * shot's release comes when the bow is drawn plus the release's own lead,
 * never later than the move authors it (a quick draw's snap release, a
 * precision shot's full draw). The rules keep the hit within its fair
 * bounds (fairHitOffsets: never sooner than the defender can answer).
 */
export const SHOT_TIMING = {
  /** A drawn archer settles its aim on the target before it looses (ms):
   * a held draw is a threat the defender has seen, its release still a
   * moment it can read (~a perception delay before the arrow lands). */
  settleMs: 220,
};
export interface ShotPlan {
  /** When the arrow leaves (ms after the shot starts). */
  readonly releaseMs: number;
  /** When it would land, before the rules' fairness floor (ms). */
  readonly impactMs: number;
}
export function shotPlan(input: {
  readonly authoredImpactMs: number;
  readonly authoredReleaseMs: number;
  /** How long until the bow is drawn (BowReadiness; 0: drawn). */
  readonly readyInMs: number;
  /** From full draw to the arrow leaving (the release clip's lead, ms);
   * the aim settles first (SHOT_TIMING.settleMs). */
  readonly releaseLeadMs: number;
  readonly distanceMeters: number;
}, flight = ARROW_FLIGHT_CONFIG): ShotPlan {
  const releaseMs = Math.max(0, Math.min(input.authoredReleaseMs,
    input.readyInMs + SHOT_TIMING.settleMs + input.releaseLeadMs));
  const flightMs = Math.max(flight.minFlightMs, input.distanceMeters / flight.speedMetersPerSecond * 1000);
  return {releaseMs, impactMs: Math.min(input.authoredImpactMs, Math.round(releaseMs + flightMs))};
}

/**
 * C6.6 Phase 6b (owner, 13 Dec): loosing on the move is a skill, the same
 * for the player and the opponent. Below `minSkill` an archer plants its
 * feet to shoot (it stops first); at or above it, it keeps moving at up to
 * `maxMps` x skill, and its arrow strays by how fast it moves and how little
 * skill it has. Tunable.
 */
export const MOVING_SHOT = {minSkill: .5, maxMps: 2.6, spreadPerMps: .14};
export interface MovingShot {
  /** It keeps moving while it shoots. */
  readonly onTheMove: boolean;
  /** Its pace while it shoots (m/s; 0: planted). */
  readonly paceMps: number;
  /** How far its arrow strays at the target (m). */
  readonly spreadMeters: number;
}
export function movingShot(skill: number, speedMps: number, config = MOVING_SHOT): MovingShot {
  const s = Math.max(0, Math.min(1, skill));
  const onTheMove = s >= config.minSkill && speedMps > .05;
  const paceMps = onTheMove ? Math.min(speedMps, config.maxMps * s) : 0;
  return {onTheMove, paceMps, spreadMeters: (1 - s) * paceMps * config.spreadPerMps};
}
/** The player's archery skill (tunable; `?moving-shot=0..1`). */
export const HERO_ARCHERY = {movingShot: .7};
