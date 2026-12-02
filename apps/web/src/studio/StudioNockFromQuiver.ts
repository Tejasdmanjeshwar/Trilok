import {sampleAnimationTrack,slerpAnimationQuaternion,
  type AnimationClipV1,type AnimationTrackV1,type Quat} from "@trilok/character-core";

/**
 * Bow · arrow from quiver, built from two authored clips rather than posed
 * (as the sword feint is). The free archer pack has no take-arrow clip, so:
 * - Bow arm and legs hold the first frame of Bow · draw (the archer ready to
 *   nock, bow up in the bow hand). Spine, neck and head take half of the
 *   reach's own lean and turn toward the quiver, easing back to Bow · draw's
 *   first frame as the arrow comes out, so the body moves with the arm.
 * - Reach: the draw arm plays the over-the-shoulder reach of Bow · take from
 *   back (draw-hand variant) up to the grab.
 * - Grab, lift, swing: the draw arm holds the grab pose and the Studio moves
 *   the hand along a path (StudioViewport \`nockReach\`): onto the quiver's
 *   arrow nocks, up the quiver's line to draw the arrow out, over and outside
 *   the draw-side shoulder past the head, and forward to the string.
 * - Settle: the draw arm eases into Bow · draw's first frame (the steering
 *   eases out), so Bow · draw plays on from the end.
 * Presentation only. The bow left-handed (draw hand right) is the authored
 * case; the reach comes from the right-hand take-from-back clip.
 */
export const NOCK_ID="archer-bow-nock-from-quiver";
export const NOCK_READY_ID="archer-bow-shot-load";
export const NOCK_REACH_ID="archer-unsheathe-back-01-r";
/** Phase lengths after the grab (the grab is the reach clip's swap time). */
export const NOCK_GRIP_SECONDS=.08;
export const NOCK_LIFT_SECONDS=.32;
export const NOCK_SWING_SECONDS=.72;
export const NOCK_SETTLE_SECONDS=.14;
/** Bow · draw's first part: the hand starts on the braced string (where the
 * arrow from quiver leaves it) and eases into the authored draw. */
export const NOCK_LEAD_SECONDS=.3;
/** Share by which the bow arm draws the bow in toward the body while
 * nocking (shoulder to bow hand), so the draw hand reaches the string. */
export const NOCK_BOW_IN=.3;
/** Share of the reach's spine, neck and head motion the body takes. */
export const NOCK_BODY_SHARE=.5;
const KEYS_PER_SECOND=30;
/** The reach takes this much longer than authored (Kevin's is a quick grab
 * for a bow; taking an arrow is unhurried), and is retimed to an even pace:
 * speeding up over the first quarter, steady, slowing over the last
 * quarter, instead of his snap in the middle. */
export const NOCK_REACH_SLOWDOWN=2.4;

export interface NockTiming {
  /** Fingers at the arrow nocks. */
  readonly grab:number;
  /** Arrow starts out of the quiver. */
  readonly lift:number;
  /** Arrow drawn out; it swings over the shoulder. */
  readonly swing:number;
  /** Arrow at the string (braced), held there to the end. */
  readonly settle:number;
  readonly duration:number;
}
export interface NockMarker {readonly kind:"grab"|"nock";readonly at:number}
export interface NockBuild {
  readonly clip:AnimationClipV1;
  readonly events:readonly NockMarker[];
  readonly timing:NockTiming;
}

/** Ease with a steady middle: constant acceleration over the first quarter,
 * constant speed, constant deceleration over the last quarter (peak speed
 * 4/3 of the average). */
export const steady=(x:number):number=>{
  const c=Math.min(1,Math.max(0,x)),a=.25,v=1/(1-a);
  if(c<a)return v*c*c/(2*a);
  if(c>1-a)return 1-v*(1-c)*(1-c)/(2*a);
  return v*(c-a/2);
};
const smooth=(x:number):number=>{const c=Math.min(1,Math.max(0,x));return c*c*(3-2*c);};
const dot=(a:Quat,b:Quat):number=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]+a[3]*b[3];
const near=(q:Quat,previous:Quat):Quat=>dot(q,previous)<0?[-q[0],-q[1],-q[2],-q[3]]:q;
/** Hamilton product a·b of [x,y,z,w] quaternions. */
const mul=(a:Quat,b:Quat):Quat=>[
  a[3]*b[0]+a[0]*b[3]+a[1]*b[2]-a[2]*b[1],
  a[3]*b[1]-a[0]*b[2]+a[1]*b[3]+a[2]*b[0],
  a[3]*b[2]+a[0]*b[1]-a[1]*b[0]+a[2]*b[3],
  a[3]*b[3]-a[0]*b[0]-a[1]*b[1]-a[2]*b[2]];
const inverse=(q:Quat):Quat=>[-q[0],-q[1],-q[2],q[3]];
const IDENTITY:Quat=[0,0,0,1];
/** Draw-arm joints: the right clavicle and everything down the right arm. */
export const isDrawArmJoint=(jointId:string):boolean=>
  jointId.includes("clavicle[right,0]")||jointId.includes("arm[right,0]");
/** Joints that lean and turn with the reach. */
export const isNockBodyJoint=(jointId:string):boolean=>
  /\/(spine\/lower|spine\/chest|neck|head\[0\])\/joint$/.test(jointId);

/**
 * How much the Studio steers the draw hand along its path (0 = as authored):
 * easing in over the whole reach (Kevin's reach ends 20-40 cm above and
 * outside the arrow nocks, at his bow handle), then full to
 * the end; Bow · draw eases it out (nockLeadWeight).
 */
export function nockSteerWeight(t:number,m:NockTiming):number{
  return smooth(t/m.grab);
}
/** How far the bow arm has drawn the bow in (0..1 of NOCK_BOW_IN). */
export function nockBowInWeight(t:number,m:NockTiming):number{
  return smooth((t-m.lift)/(m.swing-m.lift));
}
/** Bow · draw's lead-in: steering from 1 (hand on the braced string) to 0. */
export function nockLeadWeight(t:number):number{
  return 1-smooth(t/NOCK_LEAD_SECONDS);
}
/** The share of the reach's body motion at time t (0..NOCK_BODY_SHARE). */
export function nockBodyWeight(t:number,m:NockTiming):number{
  if(t<=m.grab)return NOCK_BODY_SHARE*smooth(t/m.grab);
  return NOCK_BODY_SHARE*(1-smooth((t-m.lift)/(m.swing-m.lift)));
}

/** Build the clip from the reach (take from back, right hand) and the draw. */
export function buildNockClip(reach:AnimationClipV1,reachEvents:readonly {kind:string;at:number}[],
  ready:AnimationClipV1):NockBuild{
  if(reach.id!==NOCK_REACH_ID)throw new Error("Nock reach must be "+NOCK_REACH_ID);
  if(ready.id!==NOCK_READY_ID)throw new Error("Nock must end in "+NOCK_READY_ID);
  const swap=reachEvents.find(e=>e.kind==="swap");
  if(!swap)throw new Error("Nock reach needs its swap marker");
  const reachGrab=reach.durationSeconds*swap.at;
  const grab=reachGrab*NOCK_REACH_SLOWDOWN;
  const reachAt=(source:AnimationTrackV1,t:number)=>sampleAnimationTrack(source,warp(Math.min(t,grab))) as Quat;
  const lift=grab+NOCK_GRIP_SECONDS,swing=lift+NOCK_LIFT_SECONDS;
  const settle=swing+NOCK_SWING_SECONDS,duration=settle+NOCK_SETTLE_SECONDS;
  const timing:NockTiming={grab,lift,swing,settle,duration};
  const keys=Math.round(duration*KEYS_PER_SECOND);
  const times=Array.from({length:keys+1},(_,k)=>duration*k/keys);
  const readyFirst=new Map<string,Quat>();
  for(const t of ready.tracks)if(t.channel==="rotation")readyFirst.set(t.jointId,t.values[0] as Quat);
  const reachTrack=new Map(reach.tracks.filter(t=>t.channel==="rotation").map(t=>[t.jointId,t]));
  // Even pace: the arm's summed joint turning (a proxy for hand travel)
  // follows a steady ease in time.
  const armTracks=[...reachTrack.values()].filter(t=>isDrawArmJoint(t.jointId));
  const SAMPLES=120,travel=[0];
  for(let i=1;i<=SAMPLES;i++){
    const a=reachGrab*(i-1)/SAMPLES,b=reachGrab*i/SAMPLES;
    let turn=0;
    for(const track of armTracks){
      const d=Math.abs(dot(sampleAnimationTrack(track,a) as Quat,sampleAnimationTrack(track,b) as Quat));
      turn+=2*Math.acos(Math.min(1,d));
    }
    travel.push(travel[i-1]!+turn);
  }
  const total=travel[SAMPLES]!;
  const warp=(t:number):number=>{
    if(!(total>0))return reachGrab*t/grab;
    const goal=total*steady(t/grab);
    let i=1;while(i<SAMPLES&&travel[i]!<goal)i++;
    const lo=travel[i-1]!,hi=travel[i]!;
    return reachGrab*(i-1+(hi>lo?(goal-lo)/(hi-lo):0))/SAMPLES;
  };
  const tracks:AnimationTrackV1[]=[];
  const keyed=(jointId:string,at:(t:number)=>Quat):AnimationTrackV1=>{
    const values:Quat[]=[];
    for(const t of times){const q=at(t);values.push(values.length?near(q,values[values.length-1]!):q);}
    return {jointId,channel:"rotation",timesSeconds:times,values};
  };
  for(const [jointId,first] of readyFirst){
    const source=reachTrack.get(jointId);
    if(source&&isDrawArmJoint(jointId)){
      // Reach to the grab, then ease into Bow · draw's first frame while the
      // hand is steered along its path (the steering picks the hand point,
      // the authored arm the shoulder and elbow it bends from).
      const atGrab=reachAt(source,grab);
      tracks.push(keyed(jointId,t=>t<grab?reachAt(source,t):
        slerpAnimationQuaternion(atGrab,first,smooth((t-lift)/(duration-lift)))));
    }else if(source&&isNockBodyJoint(jointId)){
      // The reach's own motion from its first frame (its lean and turn),
      // a share of it on top of Bow · draw's first frame.
      const start=inverse(sampleAnimationTrack(source,0) as Quat);
      tracks.push(keyed(jointId,t=>{
        const motion=mul(start,reachAt(source,t));
        return mul(first,slerpAnimationQuaternion(IDENTITY,near(motion,IDENTITY),nockBodyWeight(t,timing)));
      }));
    }else{
      tracks.push({jointId,channel:"rotation",timesSeconds:[0,duration],values:[first,first]});
    }
  }
  const trajectory=ready.rootTrajectory;
  if(!trajectory)throw new Error("Nock ready clip has no hip path");
  const clip:AnimationClipV1={...ready,id:NOCK_ID,durationSeconds:duration,tracks,contacts:[],
    rootTrajectory:{...trajectory,behavior:"one_shot",timesSeconds:[0,duration],
      positionsMeters:[trajectory.positionsMeters[0]!,trajectory.positionsMeters[0]!],
      rotations:[trajectory.rotations[0]!,trajectory.rotations[0]!]}};
  return {clip,timing,events:[{kind:"grab",at:grab/duration},{kind:"nock",at:settle/duration}]};
}
