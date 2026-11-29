import {sampleAnimationRootTrajectory,type AnimationClipV1} from "@trilok/character-core";

/**
 * Studio presentation of a clip's reference-only hip path (C6.5 full-body
 * actions: rolls, falls, jumps, crouches). The pelvis track of these clips is
 * locked, so without this the body would stay at standing height while the
 * legs fold. The vertical and sideways part of the path becomes a visual
 * offset of the whole rendered character; forward travel is dropped (it
 * belongs to gameplay in C6.6) and nothing here touches an actor, combat or
 * the 0.35 m FK pelvis limit used by stances and foot grounding.
 */

/** Owner-approved floor for the visual offset bound (C6.5 clip plan). */
export const STUDIO_TRAJECTORY_MIN_BOUND_METERS=1;
/** Bodies taller than the source scale the bound with their legs, so a fall
 * on a tall body still reaches the floor instead of hovering. */
export const STUDIO_TRAJECTORY_BOUND_HIP_RATIO=1.15;

export interface StudioTrajectoryOffset {
  readonly offset:readonly [number,number,number];
  readonly clamped:boolean;
}

/** True when the clip carries the C6.5 rest-relative hip path. */
export function hasStudioTrajectory(clip:AnimationClipV1):boolean {
  const t=clip.rootTrajectory;
  return !!t&&clip.rootMotion==="locked"&&t.restOffsetMeters!==undefined&&
    t.sourceHipHeightMeters!==undefined;
}

/**
 * Visual offset (meters, character space) at `seconds`, scaled from the
 * source rest hip height to the target body's rest hip height.
 */
export function studioTrajectoryOffset(clip:AnimationClipV1,seconds:number,
  targetHipHeightMeters:number):StudioTrajectoryOffset {
  const trajectory=clip.rootTrajectory;
  if(!trajectory||!hasStudioTrajectory(clip))return {offset:[0,0,0],clamped:false};
  if(!(targetHipHeightMeters>0)||!Number.isFinite(targetHipHeightMeters))
    throw new Error("Invalid target hip height");
  const sample=sampleAnimationRootTrajectory(clip,seconds);
  if(!sample)return {offset:[0,0,0],clamped:false};
  const rest=trajectory.restOffsetMeters!;
  const scale=targetHipHeightMeters/trajectory.sourceHipHeightMeters!;
  const bound=Math.max(STUDIO_TRAJECTORY_MIN_BOUND_METERS,
    STUDIO_TRAJECTORY_BOUND_HIP_RATIO*targetHipHeightMeters);
  const x=(rest[0]+sample.positionMeters[0])*scale;
  const y=(rest[1]+sample.positionMeters[1])*scale;
  const length=Math.hypot(x,y);
  if(length<=bound)return {offset:[x,y,0],clamped:false};
  const k=bound/length;
  return {offset:[x*k,y*k,0],clamped:true};
}
