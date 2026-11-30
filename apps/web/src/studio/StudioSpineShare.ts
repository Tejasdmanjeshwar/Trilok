import * as THREE from "three";
import type {AnatomicalGraphV1,SampledJointV1} from "@trilok/character-core";

/** Share of the chest's bend moved to the lower spine on C6.5 full-body clips. */
export const STUDIO_SPINE_SHARE=.5;
/** `?spine-share=off` shows the clips with the whole bend on the chest (A/B). */
export function studioSpineShare(search=typeof location==="undefined"?"":location.search):number {
  return new URLSearchParams(search).get("spine-share")==="off"?0:STUDIO_SPINE_SHARE;
}

/**
 * The source rig bends through three spine bones; the canonical body has two,
 * and the retarget leaves the middle source bone unmapped, so the whole bend
 * lands on the chest joint (up to about 80° in tucks and rolls). Linear-blend
 * skinning cannot follow that at one joint and the side of the ribcage folds.
 *
 * This moves `share` of the chest's rotation (rest-relative delta) onto the
 * lower spine, conjugated by the chest's rest rotation so that the chest's
 * final orientation, and so the head and arms, are exactly unchanged. Only
 * the chest joint's position moves, the way a real spine bends lower down.
 * FK composes each bone as rest · delta:
 *   lower' = dL · (rC · p · rC⁻¹),  chest' = p⁻¹ · dC,  p = slerp(1, dC, share).
 */
export function shareSpineBend(graph:AnatomicalGraphV1,
  restOf:(jointId:string)=>THREE.Quaternion|undefined,
  samples:readonly SampledJointV1[],share:number):readonly SampledJointV1[] {
  if(!(share>0))return samples;
  if(share>1)throw new Error("Invalid spine share");
  const lowerId=graph.joints.find(j=>j.role==="spine_lower")?.id;
  const chest=graph.joints.find(j=>j.role==="chest");
  if(!lowerId||!chest||chest.parentId!==lowerId)return samples;
  const lower=samples.find(j=>j.jointId===lowerId);
  const upper=samples.find(j=>j.jointId===chest.id);
  const rest=restOf(chest.id);
  if(!upper?.rotation||!rest)return samples;
  const dC=new THREE.Quaternion(...upper.rotation);
  const dL=lower?.rotation?new THREE.Quaternion(...lower.rotation):new THREE.Quaternion();
  const part=new THREE.Quaternion().slerp(dC,share);
  const inLower=rest.clone().multiply(part).multiply(rest.clone().invert());
  const newLower=dL.multiply(inLower).normalize().toArray() as [number,number,number,number];
  const newChest=part.invert().multiply(dC).normalize().toArray() as [number,number,number,number];
  const out=samples.map(j=>j.jointId===chest.id?{...j,rotation:newChest}:
    j.jointId===lowerId?{...j,rotation:newLower}:j);
  return lower?out:[...out,{jointId:lowerId,rotation:newLower}];
}
