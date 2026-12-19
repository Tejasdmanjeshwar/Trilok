/**
 * C6.6 rework R1: locomotion matched to the ground speed.
 *
 * The Lab's locomotion clips are in place (the Kevin library); each has an
 * authored ground speed: how fast its planted feet move back under the body
 * (measured offline with the default body, tests/lab-gait.test.ts measures
 * it again). The gait shown and its cycle rate follow the actor's real
 * travel, so planted feet keep pace with the ground instead of sliding:
 * - below a walk the walk plays slower (down to 45 %), then fades to idle;
 * - between authored speeds the neighbouring gaits blend, and the cycle
 *   rate is the real speed over the blend's authored speed (60-160 %);
 * - there is no backward sprint: backward travel tops out at the jog,
 *   played faster.
 */
export const LAB_GAIT_SPEEDS=Object.freeze({
  /** The default body's hip height (m) the speeds were measured on. */
  hipHeight:.977,
  walk:2.27,walkBackward:1.78,jog:4.6,sprint:7.5,
});
/** The mixer's gait bands (DEFAULT_LOCOMOTION_TUNING.speedBands). */
const BANDS=[.32,.65,1] as const;
const IDLE_BELOW=.12;
const MIN_WALK_RATE=.45,MIN_RATE=.6,MAX_RATE=1.6;

export interface LabGaitResult {
  /** Locomotion intent for the mixer (direction and gait magnitude). */
  readonly forward:number;
  readonly lateral:number;
  /** Gait cycle rate (1: the clips' own). */
  readonly rate:number;
  /** Ground speed (m/s) and the authored speed of the gait shown. */
  readonly speed:number;
  readonly authored:number;
}
/** `forward`/`lateral`: ground velocity in the actor's frame (m/s). */
export function labGait(forward:number,lateral:number,hipHeight:number):LabGaitResult{
  const speed=Math.hypot(forward,lateral);
  if(!(speed>IDLE_BELOW))return {forward:0,lateral:0,rate:1,speed:Number.isFinite(speed)?speed:0,authored:0};
  const k=Math.max(.5,Math.min(1.6,hipHeight/LAB_GAIT_SPEEDS.hipHeight));
  const back=Math.max(0,-forward/speed);
  const walk=k*(LAB_GAIT_SPEEDS.walk+(LAB_GAIT_SPEEDS.walkBackward-LAB_GAIT_SPEEDS.walk)*back);
  const jog=k*LAB_GAIT_SPEEDS.jog,sprint=k*LAB_GAIT_SPEEDS.sprint;
  // Sprints are authored from forward round to straight left and right
  // only: travel with any backward part blends a backward-diagonal
  // neighbour, which has no sprint clip (a sideways dash leaning back threw
  // "No verified authored clip for sprint left"). It stays a jog.
  const noSprint=forward<0;
  let magnitude:number,authored:number;
  if(speed<=walk){
    const slowest=MIN_WALK_RATE*walk;
    magnitude=speed>=slowest?BANDS[0]:BANDS[0]*speed/slowest;
    authored=walk;
  }else if(speed<=jog||noSprint){
    const t=Math.min(1,(speed-walk)/(jog-walk));
    magnitude=BANDS[0]+(BANDS[1]-BANDS[0])*t;
    authored=walk+(jog-walk)*t;
  }else{
    const t=Math.min(1,(speed-jog)/(sprint-jog));
    magnitude=BANDS[1]+(BANDS[2]-BANDS[1])*t;
    authored=jog+(sprint-jog)*t;
  }
  const raw=speed/authored;
  const rate=Math.max(authored===walk?MIN_WALK_RATE:MIN_RATE,Math.min(MAX_RATE,raw));
  return {forward:forward/speed*magnitude,lateral:lateral/speed*magnitude,rate,speed,authored};
}
