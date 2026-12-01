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
  return shareJointBend(graph,restOf,samples,"spine_lower","chest",share);
}

/** Share of the head's bend moved to the neck on C6.5 full-body clips. */
export const STUDIO_NECK_SHARE=.5;
/** `?neck-share=off` shows the clips with the whole nod on the head (A/B). */
export function studioNeckShare(search=typeof location==="undefined"?"":location.search):number {
  return new URLSearchParams(search).get("neck-share")==="off"?0:STUDIO_NECK_SHARE;
}
/**
 * Same cause one level up: the source nods its head up to about 60° at the
 * skull joint, while a real neck spreads flexion through the cervical spine
 * (the skull joint alone manages about 20-25°). At one pivot the skin under
 * the chin is driven into the front of the neck and the jaw pokes out at the
 * side. Moving `share` of the head's bend onto the neck keeps the head's
 * final orientation exactly; only the head joint's position moves.
 */
export function shareNeckBend(graph:AnatomicalGraphV1,
  restOf:(jointId:string)=>THREE.Quaternion|undefined,
  samples:readonly SampledJointV1[],share:number):readonly SampledJointV1[] {
  return shareJointBend(graph,restOf,samples,"neck","head",share);
}

/** Move `share` of a child joint's rest-relative bend onto its parent,
 * conjugated by the child's rest so the child's final orientation is unchanged. */
export function shareJointBend(graph:AnatomicalGraphV1,
  restOf:(jointId:string)=>THREE.Quaternion|undefined,
  samples:readonly SampledJointV1[],parentRole:string,childRole:string,
  share:number):readonly SampledJointV1[] {
  if(!(share>0))return samples;
  if(share>1)throw new Error("Invalid bend share");
  const lowerId=graph.joints.find(j=>j.role===parentRole&&!/\[(left|right),/.test(j.id))?.id;
  const chest=graph.joints.find(j=>j.role===childRole&&j.parentId===lowerId);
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
