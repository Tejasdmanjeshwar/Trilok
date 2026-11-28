import * as THREE from "three";
import type {AnatomicalGraphV1,SampledJointV1} from "@trilok/character-core";
import type {JointFrame} from "../characters/geometry/AnatomicalFK";

/**
 * Kevin upper-body poses over LOCOMOTION.
 *
 * Kevin's spine/arm locals are relative to Kevin's own pelvis, but during a
 * walk/run the pelvis must stay the locomotion pelvis (it parents the legs
 * and carries the gait's sway, bob and travel direction). Applying Kevin's
 * pelvis there turns the legs away from the travel direction. Instead keep
 * the locomotion pelvis and fold the difference into the lower spine:
 *
 *   spineDelta' = Rs^-1 (Rp dpBase)^-1 (Rp dpKevin) Rs  spineDelta
 *
 * so the lower spine (and everything above it) ends up with the same
 * character-space orientation it has in Kevin's pose. `weight` fades the
 * compensation with the upper-body layer weight.
 */
export function compensateUpperBodyForBasePelvis(graph:AnatomicalGraphV1,
  frames:ReadonlyMap<string,JointFrame>,samples:readonly SampledJointV1[],
  kevinRoot:SampledJointV1|undefined,weight:number):readonly SampledJointV1[]{
  const root=graph.joints.find(j=>j.parentId===null);
  const spine=graph.joints.find(j=>j.role==="spine_lower");
  if(!root||!spine||!kevinRoot?.rotation||!(weight>0))return samples;
  const rootRest=frames.get(root.id)?.rest,spineRest=frames.get(spine.id)?.rest;
  if(!rootRest||!spineRest)throw new Error("Missing rest frames for pelvis compensation");
  const baseRoot=samples.find(s=>s.jointId===root.id)?.rotation;
  const base=rootRest.clone().multiply(baseRoot?new THREE.Quaternion(...baseRoot):new THREE.Quaternion());
  const kevin=rootRest.clone().multiply(new THREE.Quaternion(...kevinRoot.rotation));
  const compensation=spineRest.clone().invert().multiply(base.invert()).multiply(kevin)
    .multiply(spineRest).normalize();
  const weighted=new THREE.Quaternion().slerp(compensation,Math.min(1,weight));
  let found=false;
  const out:SampledJointV1[]=samples.map(sample=>{
    if(sample.jointId!==spine.id)return sample;
    found=true;
    const delta=sample.rotation?new THREE.Quaternion(...sample.rotation):new THREE.Quaternion();
    const rotation=weighted.clone().multiply(delta).normalize();
    return {...sample,rotation:[rotation.x,rotation.y,rotation.z,rotation.w] as const};
  });
  if(!found){
    const rotation=weighted.normalize();
    out.push({jointId:spine.id,rotation:[rotation.x,rotation.y,rotation.z,rotation.w] as const});
  }
  return out;
}
