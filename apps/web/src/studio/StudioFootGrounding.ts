import * as THREE from "three";
import type {SkinningSpike} from "../characters/geometry/SkinningSpike";

const CONTACT_ROLES=["ankle_right","ankle_left","toe_right","toe_left"] as const;

/**
 * Vertical shift (meters, mesh-local) that puts the lowest foot contact joint
 * back at its bind-pose height. Kevin full-body holds bend the knees into a
 * stance; without this the bent legs lift the feet off the Studio floor
 * because the pelvis height comes from Kevin's visual offset, not from the
 * legs. Positive means the feet are above their bind height (move down).
 */
export function footGroundingShiftMeters(spike:SkinningSpike):number{
  spike.character.root.updateWorldMatrix(true,true);
  const mesh=spike.mesh;
  const inverseMesh=new THREE.Matrix4().copy(mesh.matrixWorld).invert();
  let shift=Infinity;
  for(const role of CONTACT_ROLES){
    const id=spike.graph.joints.find(j=>j.role===role)?.id;
    const bone=id&&spike.bones.get(id);
    if(!bone)continue;
    const index=spike.skeleton.bones.indexOf(bone);
    const inverse=spike.skeleton.boneInverses[index];
    if(index<0||!inverse)continue;
    const rest=new THREE.Vector3().applyMatrix4(
      new THREE.Matrix4().copy(inverse).invert().premultiply(mesh.bindMatrix));
    const current=bone.getWorldPosition(new THREE.Vector3()).applyMatrix4(inverseMesh);
    shift=Math.min(shift,current.y-rest.y);
  }
  if(!Number.isFinite(shift))throw new Error("Missing foot contact joints for grounding");
  return shift;
}

/** Rest-pose height (mesh-local meters) of the pelvis above the lowest foot
 * contact joint: the body's own leg length for scaling a source hip path. */
export function restHipHeightMeters(spike:SkinningSpike):number{
  const restY=(id:string|undefined):number|undefined=>{
    const bone=id?spike.bones.get(id):undefined;
    if(!bone)return undefined;
    const index=spike.skeleton.bones.indexOf(bone);
    const inverse=spike.skeleton.boneInverses[index];
    if(index<0||!inverse)return undefined;
    return new THREE.Vector3().applyMatrix4(
      new THREE.Matrix4().copy(inverse).invert().premultiply(spike.mesh.bindMatrix)).y;
  };
  const pelvis=restY(spike.graph.joints.find(j=>j.parentId===null)?.id);
  let floor=Infinity;
  for(const role of CONTACT_ROLES){
    const y=restY(spike.graph.joints.find(j=>j.role===role)?.id);
    if(y!==undefined)floor=Math.min(floor,y);
  }
  if(pelvis===undefined||!Number.isFinite(floor)||pelvis-floor<=0)
    throw new Error("Missing pelvis or foot joints for hip height");
  return pelvis-floor;
}
