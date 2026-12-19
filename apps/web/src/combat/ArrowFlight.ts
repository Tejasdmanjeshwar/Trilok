/**
 * Phase 3b (Tejas, 12 Dec): how an arrow flies, as most action games do it.
 * An arrow leaves the bow at one speed (no slower for a near target) from
 * the bow hand at full draw, on a ballistic line to its aim point. The
 * combat's hit time (the blow's impact tick, its defence windows) stays;
 * the archer holds full draw and looses by the flight's time before it.
 * A far shot that the draw cannot release early enough for flies faster
 * instead (never slower than the configured speed).
 */
export const ARROW_FLIGHT_CONFIG = Object.freeze({
  /** Launch speed (m/s): game arrows are ~40-60 (real ones 60-90, read as
   * a streak); one speed for every arrow, player and opponent alike. */
  speedMetersPerSecond: 45,
  /** The earliest release after the shot begins (ms): the draw's own
   * length (ARCHERY_ATTACK's authored release). */
  earliestReleaseMs: 715,
  /** The shortest flight (ms): an arrow is always seen leaving. */
  minFlightMs: 40,
});

/** When the arrow leaves, after the shot begins (ms), for a target
 * `distanceMeters` away hit at `impactMs`. */
export function arrowReleaseMs(distanceMeters: number, impactMs: number,
  config: {readonly speedMetersPerSecond: number; readonly earliestReleaseMs: number; readonly minFlightMs: number} = ARROW_FLIGHT_CONFIG): number {
  const latest = Math.max(0, impactMs - config.earliestReleaseMs);
  const flight = Math.max(config.minFlightMs, distanceMeters / config.speedMetersPerSecond * 1000);
  // The arrow is always seen leaving (minFlightMs), even when the fair
  // window ends before the earliest release asked for (a long turn to face
  // the target: owner's fault report, 19 Dec, "Invalid ballistic aim").
  return Math.min(impactMs - Math.min(flight, latest), impactMs - config.minFlightMs);
}

/** The bow hand at full draw, in the archer's own frame (m): `ahead` along
 * its line to the target, `up` above its root, `side` to its left. */
export interface DrawOffset {readonly ahead: number; readonly up: number; readonly side: number}
/** Before an archer's own release was measured: a share of its height. */
export function defaultDrawOffset(heightMeters: number): DrawOffset {
  // Measured at the hero archer's release (12 Dec): 0.83 ahead, 1.67 up,
  // 0.19 right, at 2.12 m tall.
  return {ahead: .39 * heightMeters, up: .79 * heightMeters, side: -.09 * heightMeters};
}
