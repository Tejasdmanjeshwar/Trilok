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
  /** C6.6 strike gesture: the archer held the draw and let go itself: the
   * arrow leaves now (no settle: it already aimed, its draw is done). */
  readonly letGo?: boolean;
  /** Let go before the arrow is on the string: how long until it is (ms);
   * it leaves then. */
  readonly nockInMs?: number;
  /** Owner (16 Dec): how long the body needs to turn to its target (ms):
   * an arrow never leaves before the archer faces what it shoots. */
  readonly faceInMs?: number;
}, flight: Pick<typeof ARROW_FLIGHT_CONFIG,"minFlightMs"> & {speedMetersPerSecond:number} = ARROW_FLIGHT_CONFIG): ShotPlan {
  const timed = input.letGo ? input.releaseLeadMs + (input.nockInMs ?? 0) : Math.max(0, Math.min(input.authoredReleaseMs,
    input.readyInMs + SHOT_TIMING.settleMs + input.releaseLeadMs));
  const releaseMs = Math.max(timed, input.faceInMs ?? 0);
  const flightMs = Math.max(flight.minFlightMs, input.distanceMeters / flight.speedMetersPerSecond * 1000);
  const landsMs = Math.round(releaseMs + flightMs);
  return {releaseMs, impactMs: releaseMs > timed ? landsMs : Math.min(input.authoredImpactMs, landsMs)};
}

/**
 * C6.6 Phase 6b (owner, 13 Dec): loosing on the move is a skill, the same
 * for the player and the opponent. Below `minSkill` an archer plants its
 * feet to shoot (it stops first); at or above it, it keeps moving at up to
 * `maxMps` x skill, and its arrow strays by how fast it moves and how little
 * skill it has. Tunable.
 */
/**
 * C6.6 strike gesture: a draw held and let go. Its beat is full draw plus
 * the aim settling (SHOT_TIMING.settleMs); let go before full draw, the
 * arrow leaves weak and strays by how much of the draw was left
 * (underDrawSpreadMeters at none). Tunable.
 */
export const HELD_DRAW = {underDrawSpreadMeters: .6};
/** How much a draw let go early strays (m), by the share of it drawn. */
export const underDrawSpread = (drawnShare: number, config = HELD_DRAW): number =>
  (1 - Math.max(0, Math.min(1, drawnShare))) * config.underDrawSpreadMeters;

/** What a bow shot on the move demands of the archer's composure (a
 * general trait, @trilok/combat-ai nature): below minSkill it plants its
 * feet; its pace and stray scale with it. */
export const MOVING_SHOT = {minSkill: .5, maxMps: 2.6, spreadPerMps: .14};
export interface MovingShot {
  /** It keeps moving while it shoots. */
  readonly onTheMove: boolean;
  /** Its pace while it shoots (m/s; 0: planted). */
  readonly paceMps: number;
  /** How far its arrow strays at the target (m). */
  readonly spreadMeters: number;
}
export function movingShot(composure: number, speedMps: number, config = MOVING_SHOT): MovingShot {
  const s = Math.max(0, Math.min(1, composure));
  const onTheMove = s >= config.minSkill && speedMps > .05;
  const paceMps = onTheMove ? Math.min(speedMps, config.maxMps * s) : 0;
  return {onTheMove, paceMps, spreadMeters: (1 - s) * paceMps * config.spreadPerMps};
}
