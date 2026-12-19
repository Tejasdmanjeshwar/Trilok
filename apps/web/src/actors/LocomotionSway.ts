import {sampleAnimationRootTrajectory,type AnimationClipV1} from "@trilok/character-core";
import {travelScale} from "./LabRootMotion";

/**
 * F batch (owner, 18 Dec: "subtle slide during normal movement and walking,
 * strafing and idling ... for normal locomotion and strafing this shouldn't
 * happen").
 *
 * The cause, measured offline on the default body: the locomotion clips play
 * in place and the body travels at a steady speed, so the hips' own rhythm
 * in the clip is lost. A real walk surges and checks fore and aft and sways
 * over the planted foot (the axe forward walk: about 5 cm of sway either
 * side, the speed through a step varying by about a fifth). The clip's
 * planted foot is posed for hips that move that way; under steady hips it
 * travels over the ground, and the foot lock has to drag it back. Played
 * with the clip's own hip path, the same walks slid about half as much.
 *
 * The usual fix that keeps the body steered by the game (not root motion,
 * which would hand steering to the clip): the travel stays the game's, and
 * the clip's periodic deviation from its own mean velocity is shown on the
 * drawn body. Over a cycle it sums to zero, so the fighter's position, its
 * spacing and its physics are unchanged; within the cycle the hips move the
 * way the clip was authored, over feet that then stay where they land.
 * Vertical bob is left to the grounding (LabGrounding).
 */
export const LOCOMOTION_SWAY={
  enabled:true,
  /** The sway eases in and out over this when the walk starts or another
   * clip takes the legs (s); the foot lock holds the feet meanwhile. */
  easeSeconds:.15,
};

/** The clip's hip path at `seconds` less its mean travel, in its own frame
 * (m on this body: + left, + forward). Zero at the cycle's start and end. */
export function cyclicRootOffset(clip:AnimationClipV1,seconds:number,scale:number):{left:number;forward:number}{
  const d=clip.durationSeconds;
  const at=sampleAnimationRootTrajectory(clip,seconds),start=sampleAnimationRootTrajectory(clip,0),end=sampleAnimationRootTrajectory(clip,d);
  if(!at||!start||!end||!(d>0))return {left:0,forward:0};
  const k=Math.max(0,Math.min(1,seconds/d));
  const p=at.positionMeters,a=start.positionMeters,b=end.positionMeters;
  return {left:(p[0]-a[0]-(b[0]-a[0])*k)*scale,forward:(p[2]-a[2]-(b[2]-a[2])*k)*scale};
}

/** A blend's sway: each clip's deviation by its weight (the weights of the
 * locomotion sample sum to 1). */
export function blendedSway(parts:readonly {readonly clip:AnimationClipV1;readonly seconds:number;readonly weight:number}[],
  scale:(clip:AnimationClipV1)=>number):{left:number;forward:number}{
  let left=0,forward=0;
  for(const p of parts){
    const o=cyclicRootOffset(p.clip,p.seconds,scale(p.clip));
    left+=o.left*p.weight;forward+=o.forward*p.weight;
  }
  return {left,forward};
}

/** From the turned hips' frame (the frame the locomotion walked in) back to
 * the body's: the inverse of travelInTurnedHips. */
export function fromTurnedHips(forward:number,left:number,yaw:number):{forward:number;left:number}{
  const c=Math.cos(yaw),s=Math.sin(yaw);
  return {forward:forward*c-left*s,left:left*c+forward*s};
}

/** A looping clip's own hip path on this body over any number of cycles
 * (m, its frame: x left, y up, z forward; from its start): what a perfect
 * playback carries its feet on. */
export function clipTravel(clip:AnimationClipV1,hipHeightMeters:number):(seconds:number)=>{x:number;y:number;z:number}{
  const d=clip.durationSeconds,scale=travelScale(clip,hipHeightMeters);
  const p=(t:number)=>sampleAnimationRootTrajectory(clip,t)?.positionMeters??[0,0,0];
  const a=p(0),b=p(d);
  return seconds=>{
    if(!(d>0))return {x:0,y:0,z:0};
    const cycles=Math.floor(seconds/d),q=p(seconds-cycles*d);
    return {x:(q[0]-a[0]+(b[0]-a[0])*cycles)*scale,y:(q[1]-a[1])*scale,z:(q[2]-a[2]+(b[2]-a[2])*cycles)*scale};
  };
}
