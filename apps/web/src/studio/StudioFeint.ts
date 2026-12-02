import {sampleAnimationRootTrajectory,sampleAnimationTrack,slerpAnimationQuaternion,
  type AnimationClipV1,type AnimationRootTrajectoryV1,type AnimationTrackV1,
  type Quat,type Vec3} from "@trilok/character-core";

/**
 * Sword feint, built from authored clips rather than posed: the wind-up of
 * Sword · light 1 plays up to a commit point short of its strike marker, then
 * every joint eases into the first frame of the authored Sword · ready stance
 * (light 1's own first frame is a relaxed stand with the sword hanging). The
 * hip path eases back to its start; the Studio grounds the feet over the
 * return (`feintReturnWeight`), because the ready stance bends the knees.
 * Presentation only: a feint never creates an attack, hit or block window.
 */
export const FEINT_SOURCE_ID="ual2-sword-regular-a";
export const FEINT_ID="ual2-sword-regular-a-feint";
/** The authored one-hand sword ready stance the feint returns to. */
export const FEINT_READY_ID="melee-combat-idle-1h";
/** How far from wind-up to strike the swing gets before it is pulled back.
 * Stopping short of contact keeps it readable as a feint, not a retracted hit. */
export const FEINT_COMMIT=.8;
/** Time to ease back to the ready frame, and the keys written for it. */
export const FEINT_RETURN_SECONDS=.35;
const RETURN_KEYS=8;

export interface FeintMarker {readonly kind:"windup"|"recover";readonly at:number}
export interface FeintBuild {
  readonly clip:AnimationClipV1;readonly events:readonly FeintMarker[];
  /** Clip time where the swing stops and the return begins. */
  readonly commitSeconds:number;
}
/** 0 before the commit point, easing to 1 at the end of the return. */
export function feintReturnWeight(build:FeintBuild,seconds:number):number {
  const x=(seconds-build.commitSeconds)/FEINT_RETURN_SECONDS;
  return x<=0?0:x>=1?1:smooth(x);
}

const smooth=(x:number):number=>x*x*(3-2*x);
const dot=(a:Quat,b:Quat):number=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]+a[3]*b[3];
/** Keep consecutive keys in the same hemisphere (the clip validator requires it). */
const near=(q:Quat,previous:Quat):Quat=>dot(q,previous)<0?[-q[0],-q[1],-q[2],-q[3]]:q;
const lerp3=(a:Vec3,b:Vec3,t:number):Vec3=>
  [a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t];

/** Commit time in seconds from the source's wind-up and strike markers. */
export function feintCommitSeconds(source:AnimationClipV1,
  events:readonly {kind:string;at:number}[]):number {
  const windup=events.find(e=>e.kind==="windup");
  const strike=events.find(e=>e.kind==="strike");
  if(!windup||!strike||!(strike.at>windup.at))
    throw new Error("Feint source needs a wind-up before its strike");
  return source.durationSeconds*(windup.at+FEINT_COMMIT*(strike.at-windup.at));
}

/** Times: source keys before the commit, the commit itself, then the return. */
function feintTimes(sourceTimes:readonly number[],commit:number):number[] {
  const times=sourceTimes.filter(t=>t<commit);
  times.push(commit);
  for(let k=1;k<=RETURN_KEYS;k++)times.push(commit+FEINT_RETURN_SECONDS*k/RETURN_KEYS);
  return times;
}

function feintTrack(track:AnimationTrackV1,commit:number,
  readyRotations:ReadonlyMap<string,Quat>):AnimationTrackV1 {
  const timesSeconds=feintTimes(track.timesSeconds,commit);
  const kept=track.timesSeconds.filter(t=>t<commit).length;
  if(track.channel==="rotation"){
    const ready=readyRotations.get(track.jointId)??track.values[0]!;
    const atCommit=sampleAnimationTrack(track,commit) as Quat;
    const values:Quat[]=track.values.slice(0,kept);
    const push=(q:Quat)=>values.push(values.length?near(q,values[values.length-1]!):q);
    push(atCommit);
    for(let k=1;k<=RETURN_KEYS;k++)
      push(slerpAnimationQuaternion(atCommit,ready,smooth(k/RETURN_KEYS)));
    return {jointId:track.jointId,channel:"rotation",timesSeconds,values};
  }
  const ready=track.values[0]!;
  const atCommit=sampleAnimationTrack(track,commit) as Vec3;
  const values:Vec3[]=[...track.values.slice(0,kept),atCommit];
  for(let k=1;k<=RETURN_KEYS;k++)values.push(lerp3(atCommit,ready,smooth(k/RETURN_KEYS)));
  return {jointId:track.jointId,channel:"translation",timesSeconds,values};
}

function feintTrajectory(source:AnimationClipV1,commit:number):AnimationRootTrajectoryV1 {
  const trajectory=source.rootTrajectory;
  if(!trajectory)throw new Error("Feint source has no hip path");
  const kept=trajectory.timesSeconds.filter(t=>t<commit).length;
  const at=sampleAnimationRootTrajectory(source,commit)!;
  const positions:Vec3[]=[...trajectory.positionsMeters.slice(0,kept),at.positionMeters];
  const rotations:Quat[]=trajectory.rotations.slice(0,kept);
  rotations.push(kept?near(at.rotation,rotations[kept-1]!):at.rotation);
  for(let k=1;k<=RETURN_KEYS;k++){
    const t=smooth(k/RETURN_KEYS);
    positions.push(lerp3(at.positionMeters,trajectory.positionsMeters[0]!,t));
    rotations.push(near(slerpAnimationQuaternion(at.rotation,trajectory.rotations[0]!,t),
      rotations[rotations.length-1]!));
  }
  return {...trajectory,behavior:"one_shot",
    timesSeconds:feintTimes(trajectory.timesSeconds,commit),
    positionsMeters:positions,rotations};
}

/** Derive the feint clip and its timeline markers. Source bytes are untouched. */
export function buildFeintClip(source:AnimationClipV1,
  events:readonly {kind:string;at:number}[],ready:AnimationClipV1):FeintBuild {
  if(source.id!==FEINT_SOURCE_ID)throw new Error("Feint must be built from "+FEINT_SOURCE_ID);
  if(ready.id!==FEINT_READY_ID)throw new Error("Feint must return to "+FEINT_READY_ID);
  const commit=feintCommitSeconds(source,events);
  // The ready stance's first frame; its pelvis offset track is not used.
  const readyRotations=new Map<string,Quat>();
  for(const track of ready.tracks)
    if(track.channel==="rotation")readyRotations.set(track.jointId,track.values[0]!);
  const tracks=source.tracks.map(track=>feintTrack(track,commit,readyRotations));
  // Every track ends at the same last key; use it exactly as the duration.
  const durationSeconds=tracks[0]!.timesSeconds[tracks[0]!.timesSeconds.length-1]!;
  const rootTrajectory=feintTrajectory(source,commit);
  const clip:AnimationClipV1={...source,id:FEINT_ID,durationSeconds,tracks,
    contacts:source.contacts.filter(c=>c.atSeconds<=commit),rootTrajectory};
  return {clip,events:[{kind:"windup",at:0},{kind:"recover",at:1}],commitSeconds:commit};
}
