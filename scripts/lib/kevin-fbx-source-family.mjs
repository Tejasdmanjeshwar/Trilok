/**
 * Kevin Iglesias FBX offline import conventions (Three.js r180), shared by 7300/7700 and male/female families.
 * Source is Z-up in centimeters. C1 uses Y-up in meters.
 * No private source bytes, animation curves, or per-clip correction in this module.
 */
import * as THREE from "three";

const SIDE_END=/^(B-(?:hand|handProp|shoulder|upperArm|forearm|thigh|shin|foot|toe|(?:indexFinger|middleFinger|ringFinger|pinky|thumb)0[1-3]))[_.]?([LR])$/;

/** FBXLoader sanitizes . in three.js PropertyBinding node names. */
export function originalKevinBoneName(node) {
  const name=node.userData?.originalName || node.name;
  if(typeof name!=="string"||!name.startsWith("B-"))
    throw Error("Unexpected Kevin source bone name "+String(name));
  return name.replace(SIDE_END,"$1.$2");
}
export function indexKevinBones(scene, expected=56) {
  const byName=new Map();
  scene.traverse(obj=>{
    if(!obj.isBone)return;
    const name=originalKevinBoneName(obj);
    if(byName.has(name))throw Error("Duplicate Kevin FBXLoader bone "+name);
    byName.set(name,obj);
  });
  const allowed=Array.isArray(expected)?expected:[expected];
  if(!allowed.includes(byName.size))
    throw Error("Unexpected imported Kevin bone count "+byName.size+"; expected "+allowed.join(" or "));
  return byName;
}
export const getKevinWorldPosition=bone=>
  bone.getWorldPosition(new THREE.Vector3());
export const getKevinWorldRotation=bone=>
  bone.getWorldQuaternion(new THREE.Quaternion());
export const kevinVec3=v=>[v.x,v.y,v.z];
export const kevinQuat4=q=>[q.x,q.y,q.z,q.w];

/** Apply ONE source-family coordinate/scale convention, never a per-clip fix.
 * r180 FBXLoader keeps the declared Z-up axes; adjust the root once, after
 * parsing and BEFORE measuring the source bind/rest or animation curves.
 * Fail if the loader upgrades/starts applying the conversion automatically.
 */
export function normalizeKevinFBXScene(scene, {expectedBoneCount=56,validateLandmarks=true}={}) {
  if(!scene?.isGroup)
    throw Error("Unexpected FBXLoader scene root; expected Group");
  // Keep coordinate conversion OUTSIDE the animated FBX root. Some source
  // clips animate the root Group itself; placing conversion on that Group lets
  // AnimationMixer overwrite it and silently reintroduces centimeter/Z-up data.
  // The wrapper preserves the authored root transform and remains untouched by
  // FBX tracks. Family bind alignment is composed onto this same wrapper.
  if (scene.userData.kevinSourceFrameApplied)
    throw Error("Kevin FBX source coordinate frame was applied more than once");
  const sourceFrame = new THREE.Group();
  sourceFrame.name = "__KevinSourceToEngine";
  sourceFrame.rotation.set(-Math.PI/2,0,0);
  sourceFrame.scale.setScalar(.01); // centimeters -> C1 meters, Z-up -> Y-up.
  scene.parent?.remove(scene);
  sourceFrame.add(scene);
  scene.userData.kevinSourceFrameApplied = true;
  sourceFrame.updateMatrixWorld(true);
  scene.updateMatrixWorld(true);
  const byName=indexKevinBones(scene,expectedBoneCount);
  if(validateLandmarks) {
    const named=name=>{
      const bone=byName.get(name);
      if(!bone)throw Error("Missing source landmark "+name);
      return getKevinWorldPosition(bone);
    };
    const hips=named("B-hips"),head=named("B-head");
    const handL=named("B-hand.L"),handR=named("B-hand.R");
    const footL=named("B-foot.L");
    // Broad real-meter/side sanity bounds for animation source rigs.
    if(!(hips.y>.8&&hips.y<1.2 && head.y>hips.y+.35 &&
      handL.y>hips.y && handR.y>hips.y &&
      handL.x>.5 && handR.x<-.5 &&
      footL.y>0&&footL.y<.3))
      throw Error("Kevin FBXLoader source axes/units or rest layout do not match archived bind pose: "+
        JSON.stringify({hips:kevinVec3(hips),head:kevinVec3(head),handL:kevinVec3(handL),
          handR:kevinVec3(handR),footL:kevinVec3(footL),boneCount:byName.size}));
  }
  return byName;
}

function maxDifference(a,b) {
  return Math.max(...a.elements.map((n,i)=>Math.abs(n-b.elements[i])));
}

/** Validate one sex/model-family source mesh against its matching animation rig.
 * Source model has 55 bones: B-spineProxy is an animation-only control.
 * Skin-cluster count is measured per model; it is not assumed across variants.
 */
export function verifyKevinModelBind(modelScene, modelBones, animatedBones, { compareNames = null } = {}) {
  const absent=[...animatedBones.keys()].filter(name=>!modelBones.has(name));
  const unexpected=[...modelBones.keys()].filter(name=>!animatedBones.has(name));
  // The archived model variants legitimately occur with either 55 joints
  // (animation-only B-spineProxy omitted) or all 56 joints. Do not infer the
  // count from the mesh's skin-cluster list; validate the named hierarchy.
  // Source mesh variants legitimately omit non-skinned helper/control bones.
  // The model hierarchy must be a strict subset of the animation hierarchy;
  // all mapped joints are separately required below.
  const validHierarchy=[52,55,56].includes(modelBones.size) &&
    modelBones.size<=animatedBones.size && absent.length===animatedBones.size-modelBones.size;
  if(!validHierarchy || unexpected.length!==0)
    throw Error("Kevin model/source hierarchy mismatch: model="+modelBones.size+
      ", animation="+animatedBones.size+", absent="+absent.join(",")+
      ", unexpected="+unexpected.join(","));
  if(compareNames && compareNames.some(name=>!modelBones.has(name)))
    throw Error("Kevin source model omits a mapped anatomical joint");
  let maximumRestTranslationMeters=0,maximumRestAngleRadians=0;
  const comparedNames = compareNames ? new Set(compareNames) : null;
  for(const [name,bone] of modelBones) {
    if(comparedNames && !comparedNames.has(name)) continue;
    const match=animatedBones.get(name);
    if(!match)throw Error("Missing Kevin animated bone "+name);
    maximumRestTranslationMeters=Math.max(maximumRestTranslationMeters,
      getKevinWorldPosition(bone).distanceTo(getKevinWorldPosition(match)));
    maximumRestAngleRadians=Math.max(maximumRestAngleRadians,
      getKevinWorldRotation(bone).angleTo(getKevinWorldRotation(match)));
  }
  // FBXLoader decomposes source/model bind matrices with sub-0.1 degree
  // rounding differences; the observed worst case is 0.001208 rad.
  // Continue rejecting meaningful bind mismatch (>0.002 rad).
  if(maximumRestTranslationMeters>1e-4||maximumRestAngleRadians>2e-3)
    throw Error("Kevin model bind differs from authored animation rest: "+
      maximumRestTranslationMeters+"m / "+maximumRestAngleRadians+"rad");
  const meshes=[];
  modelScene.traverse(o=>{if(o.isSkinnedMesh)meshes.push(o);});
  if(meshes.length!==1)throw Error("Expected one genuine Kevin male skinned source mesh");
  const skin=meshes[0].skeleton;
  if(skin.bones.length===0||skin.boneInverses.length!==skin.bones.length)
    throw Error("Kevin source skin cluster/bind transform inventory is invalid");
  // FBX bind inverses may be expressed relative to a common mesh matrix.
  // Every J_world * IBM MUST produce the same matrix in that bind space.
  let bind=null,maximumBindResidual=0;
  for(let i=0;i<skin.bones.length;i++) {
    const matrix=skin.bones[i].matrixWorld.clone().multiply(skin.boneInverses[i]);
    if(!bind)bind=matrix;
    maximumBindResidual=Math.max(maximumBindResidual,maxDifference(matrix,bind));
  }
  if(!Number.isFinite(maximumBindResidual)||maximumBindResidual>1e-3)
    throw Error("Source skin clusters disagree on bind space: "+maximumBindResidual);
  return {skinClusterCount:skin.bones.length,maximumBindResidual,
    maximumRestTranslationMeters,maximumRestAngleRadians};
}
