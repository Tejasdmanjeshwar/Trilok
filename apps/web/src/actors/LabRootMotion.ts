import {sampleAnimationRootTrajectory,type AnimationClipV1} from "@trilok/character-core";
import type {Motion} from "./AnimatedWarrior";

/**
 * C6.6 rework R3: root motion with a warp target (the industry's "motion
 * warping"). The melee clips carry their own step, lunge or leap in their
 * reference hip path; the Lab used to drop it and slide the actor in by a
 * timed lerp instead, so the feet skated while the body swung in place.
 *
 * Now the clip's forward travel moves the actor, scaled so its strike lands
 * at the contact distance; the locomotion only covers what the clip can't,
 * with walking legs when it overlaps the swing. Combat timing (impact
 * ticks, reaction windows) is not changed: the clip is still timed onto the
 * domain's impact (labWarp), so a move's tell stays the same every time.
 */

/** Motions whose clip travel moves the actor (melee attacks). */
export const LAB_ROOT_MOTIONS:ReadonlySet<Motion>=new Set<Motion>([
  "melee","rapid_melee","heavy_melee","windup","flurry_melee","feint_melee",
  "delayed_melee","riposte",
]);
/** Only these compact swings (one swing, under half a metre of their own
 * travel to the strike) can give their legs to the gait. A new
 * clip keeps its authored footwork until reviewed. In particular the
 * kicking leg, support leg, spin pivot and travelling lunges stay paired.
 * Check the current clip, since a feint can switch clips mid-action. */
const walkingSwings=new Set(["axe-downward","axe-horizontal","greatsword-attack",
  "ual2-sword-regular-a","ual2-sword-regular-b","ual2-sword-regular-c",
  "sword-shield-slash-1","sword-shield-slash-3","sword-shield-slash-5",
  "greatsword-slash-1","greatsword-slash-5"]);
export function walkDuringStrike(motion:Motion,clip:string,stepping:boolean):boolean{
  return stepping&&LAB_ROOT_MOTIONS.has(motion)&&walkingSwings.has(clip);
}
/** How far past the strike's contact distance a follow-through may carry
 * the attacker (m): a step through, never through the target. */
export const LAB_FOLLOW_THROUGH_METERS=.3;
/** Unplanned attacks (a counter, a riposte): the clip's own step, capped. */
export const LAB_UNPLANNED_TRAVEL_METERS=.35;
/** Fastest closing run the gait can show without skating (m/s, the
 * measured sprint is ~7.5). */
export const LAB_MAX_CLOSE_SPEED=7;
/** A closing run peaks this much above its average (its acceleration
 * curve): the planned average stays under LAB_MAX_CLOSE_SPEED / this, so
 * the peak stays under the attacking speed limit (a 1.05 m run in 150 ms
 * averaged 7 m/s and peaked at 9.3; a short 1.5 m one at 4/3 peaked 7.3). */
export const LAB_CLOSE_PEAK_FACTOR=1.45;
/** The closing run's average speed (m/s). */
export const AVERAGE_CLOSE_SPEED=LAB_MAX_CLOSE_SPEED/LAB_CLOSE_PEAK_FACTOR;
/** Owner (16 Dec): the slowest a closing run into a blow may be (m/s): a
 * short gap spread over the whole windup walked in at 0.6-0.7 m/s ("moves
 * slowly while attacking"). It arrives sooner and stands set to swing. */
export const MIN_CLOSE_SPEED=2.5;
/** A run of `meters` done by `latestMs`, brisk (MIN_CLOSE_SPEED) where
 * that time allows, never faster than AVERAGE_CLOSE_SPEED. */
const briskMs=(meters:number,latestMs:number):number=>
  Math.max(meters/AVERAGE_CLOSE_SPEED*1000,Math.min(latestMs,meters/MIN_CLOSE_SPEED*1000));
/** Most a clip's lunge may be stretched (and least it may shrink to when
 * the attacker is already close: any amount). */
export const LAB_MAX_TRAVEL_SCALE=1.5;

/** Forward travel (source meters) of a clip's reference hip path at `seconds`,
 * from its first key. 0 for clips without one. */
export function clipForward(clip:AnimationClipV1,seconds:number):number{
  const sample=sampleAnimationRootTrajectory(clip,seconds);
  return sample?sample.positionMeters[2]:0;
}
/** Sideways travel (source meters, + = the body's left) at `seconds`. */
export function clipLateral(clip:AnimationClipV1,seconds:number):number{
  const sample=sampleAnimationRootTrajectory(clip,seconds);
  return sample?sample.positionMeters[0]:0;
}
/** A dodge whose clip travels at least this far moves the actor by its own
 * root motion (m); shorter ones are in-place sways the caller steps. */
export const LAB_DODGE_ROOT_METERS=.3;
/** Source meters to this body's meters (hip height ratio). */
export function travelScale(clip:AnimationClipV1,hipHeightMeters:number):number{
  const source=clip.rootTrajectory?.sourceHipHeightMeters;
  return source&&source>0&&hipHeightMeters>0?hipHeightMeters/source:1;
}

/**
 * 6c close-out: where a travelling one-shot clip (an escape roll) starts so
 * that what is left of it covers `meters` on this body (source travel times
 * `scale`), never later than `maxStartSeconds`; and its own travel curve
 * from there, normalised (0..1 over 0..1 of the time left), for the body's
 * movement to follow. Trimmed rather than stretched: a 1.95 m roll on the
 * whole 3.6 m dive moved the body at 54% of the clip's travel (slip).
 */
export function clipTravelFrom(clip:AnimationClipV1,meters:number,scale:number,maxStartSeconds:number):
  {startSeconds:number;meters:number;profile:(t:number)=>number}{
  const end=clip.durationSeconds,total=clipForward(clip,end);
  const want=meters/Math.max(1e-6,scale);
  let lo=0,hi=Math.max(0,Math.min(maxStartSeconds,end));
  if(total-clipForward(clip,hi)>=want)lo=hi;
  else for(let i=0;i<40;i++){const mid=(lo+hi)/2;if(total-clipForward(clip,mid)>want)lo=mid;else hi=mid;}
  const start=lo,from=clipForward(clip,start),span=Math.max(1e-6,total-from);
  return {startSeconds:start,meters:span*scale,
    profile:t=>Math.max(0,Math.min(1,(clipForward(clip,start+Math.max(0,Math.min(1,t))*(end-start))-from)/span))};
}

/** Physics stage 1: samples of a clip's travel curve, and the share of its
 * travel at which its carrying is done. */
export const CLIP_TRAVEL_CURVE={samples:48,doneShare:.995};
/**
 * Physics stage 1: the ground a travelling clip (a dodge, a stepping
 * reaction) carries the body, played from `startSeconds` at `rate`: how far
 * (body m: source travel times `scale`), over how long (ms), and its curve
 * (share of the meters at a share of the time). Along the way it ends up
 * going, never backing up on a sway (a running max), and ending where the
 * clip's feet stop carrying it (its recovery plays in place). Null without
 * a hip path.
 */
export function clipTravelCurve(clip:AnimationClipV1,startSeconds:number,rate:number,scale:number,
  config=CLIP_TRAVEL_CURVE,untilSeconds=Infinity):{meters:number;ms:number;profile:(t:number)=>number}|null{
  if(!clip.rootTrajectory)return null;
  const n=config.samples,start=Math.max(0,startSeconds),end=Math.min(clip.durationSeconds,untilSeconds)-1e-3;
  if(end<=start||!(rate>0))return null;
  const at=(t:number):[number,number]=>[clipLateral(clip,t),clipForward(clip,t)];
  const [x0,z0]=at(start),[x1,z1]=at(end),len=Math.hypot(x1-x0,z1-z0);
  if(len<1e-6)return {meters:0,ms:(end-start)/rate*1000,profile:t=>Math.max(0,Math.min(1,t))};
  const ux=(x1-x0)/len,uz=(z1-z0)/len,share:number[]=[];
  let most=0;
  for(let i=0;i<=n;i++){
    const [x,z]=at(start+(end-start)*i/n);
    most=Math.max(most,Math.min(1,((x-x0)*ux+(z-z0)*uz)/len));share.push(most);
  }
  share[n]=1;
  const last=Math.max(1,share.findIndex(x=>x>=config.doneShare));
  const span=last/n;
  const shareAt=(t:number)=>{
    const f=Math.max(0,Math.min(1,t))*n,i=Math.min(n-1,Math.floor(f));
    return share[i]!+(share[i+1]!-share[i]!)*(f-i);
  };
  const top=shareAt(span);
  return {meters:len*scale*top,ms:(end-start)/rate*1000*span,
    profile:t=>Math.min(1,shareAt(Math.max(0,Math.min(1,t))*span)/top)};
}

export interface StrikeWarpPlan {
  /** What the locomotion covers before the clip starts (m). */
  readonly approachMeters:number;
  /** How long that run takes (ms): until the clip starts. */
  readonly approachMs:number;
  /** Factor on the clip's forward travel (0 = in place). */
  readonly scale:number;
  /** The clip's warped travel to its strike (m). */
  readonly strikeTravelMeters:number;
  /** Most forward travel the clip may carry the actor (m). */
  readonly capMeters:number;
}
/**
 * Splits the closing between a run and the clip's own lunge.
 * - gap: distance still to cover to the contact distance (m).
 * - travel: the clip's forward travel at its first strike (body meters).
 * - clipStartMs: when the clip starts (its windup held until then).
 * - fallbackApproachMs: the old approach time, used when the clip starts at
 *   once and there's still ground to cover (the run and swing overlap).
 */
export function planStrikeWarp(input:{gapMeters:number;travelMeters:number;
  clipStartMs:number;fallbackApproachMs:number}):StrikeWarpPlan{
  const gap=Math.max(0,input.gapMeters);
  const travel=Math.max(0,input.travelMeters);
  const start=Math.max(0,input.clipStartMs);
  const plan=(approach:number,ms:number,scale:number):StrikeWarpPlan=>({
    approachMeters:approach,approachMs:Math.max(100,ms),scale,
    strikeTravelMeters:scale*travel,capMeters:scale*travel+LAB_FOLLOW_THROUGH_METERS});
  // An in-place swing (no lunge worth warping): the run covers the gap.
  // (Never faster than the closing speed: a 1.67 m run in 270 ms peaked
  // at 8 m/s.)
  if(travel<.15)return plan(gap,briskMs(gap,start>=150?start:input.fallbackApproachMs),
    travel>0?1:0);
  // Already close: shorten the lunge (to nothing if inside reach).
  if(gap<=travel)return plan(0,start,gap/travel);
  // No time to run before the swing starts: the lunge does what it can.
  if(start<150){
    const scale=Math.min(LAB_MAX_TRAVEL_SCALE,gap/travel);
    const rest=gap-scale*travel;
    return rest>.05?plan(rest,briskMs(rest,input.fallbackApproachMs),scale):plan(0,start,scale);
  }
  const run=gap-travel;
  if(run<=AVERAGE_CLOSE_SPEED*start/1000)return plan(run,briskMs(run,start),1);
  // Too far for the run alone: stretch the lunge, the run takes the rest;
  // a run still too long for the time takes longer (never faster).
  const scale=Math.min(LAB_MAX_TRAVEL_SCALE,(gap-AVERAGE_CLOSE_SPEED*start/1000)/travel);
  const rest=gap-scale*travel;
  return plan(rest,briskMs(rest,start),scale);
}
