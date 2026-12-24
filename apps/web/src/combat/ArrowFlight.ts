/** The draw sets nominal speed. The shot's fair impact window and actual
 * hand position constrain the ballistic trajectory at release. */
export const ARROW_FLIGHT_CONFIG = Object.freeze({
  /** Nominal launch speed (m/s): game arrows are ~40-60 (real ones 60-90, read as
   * a streak) before accounting for the draw. */
  speedMetersPerSecond: 45,
  /** The earliest release after the shot begins (ms): the draw's own
   * length (ARCHERY_ATTACK's authored release). */
  earliestReleaseMs: 715,
  /** The shortest flight (ms): an arrow is always seen leaving. */
  minFlightMs: 40,
});

/** Effective launch speed from draw capability and stored energy. A
 * partial draw retains the minimum needed to clear the bow. */
export function drawnFlight(rate:number,share=1){
  const draw=Math.max(0,Math.min(1,share));
  return {...ARROW_FLIGHT_CONFIG,speedMetersPerSecond:
    ARROW_FLIGHT_CONFIG.speedMetersPerSecond*rate*Math.sqrt(.36+.64*draw*draw)};
}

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
