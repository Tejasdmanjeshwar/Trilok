/**
 * Kevin Iglesias FBX 7700 offline import conventions (Three.js r180).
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
  if(byName.size!==expected)
    throw Error("Unexpected imported Kevin bone count "+byName.size+"; expected "+expected);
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
export function normalizeKevinFBXScene(scene, {
  expectedBoneCount=56,fbxVersion=7700,validateMaleRest=true,
}={}) {
  const initial=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1,0,0),
    fbxVersion===7300?Math.PI/2:0);
  if(!scene?.isGroup || scene.quaternion.angleTo(initial)>1e-8 ||
    scene.scale.distanceTo(new THREE.Vector3(1,1,1))>1e-8)
    throw Error("Unexpected FBXLoader scene transform for FBX "+fbxVersion);
  // FBX r180 adds a +90° X wrapper to this 7300 animation family.
  // Its source bone coordinates are already Y-up once that wrapper is removed.
  // The 7700 Melee family retains the earlier Z-up -> Y-up convention.
  scene.rotation.set(fbxVersion===7300?0:-Math.PI/2,0,0);
  scene.scale.setScalar(.01); // FBX UnitScaleFactor=1 (centimeter), C1 meter.
  scene.updateMatrixWorld(true);
  const byName=indexKevinBones(scene,expectedBoneCount);
  if(validateMaleRest){
    const named=name=>{
      const bone=byName.get(name);
      if(!bone)throw Error("Missing source landmark "+name);
      return getKevinWorldPosition(bone);
    };
    const hips=named("B-hips"),head=named("B-head");
    const handL=named("B-hand.L"),handR=named("B-hand.R");
    const footL=named("B-foot.L");
    // These are intentionally broad REAL-METER/side sanity bounds for this
    // exact archived male skeleton, not fitted rotational offsets.
    if(!(hips.y>.8&&hips.y<1.2 && head.y>hips.y+.35 &&
      handL.y>hips.y && handR.y>hips.y &&
      handL.x>.5 && handR.x<-.5 &&
      footL.y>0&&footL.y<.3))
      throw Error("Kevin FBXLoader source axes/units or rest layout do not match original bind pose");
  }
  return byName;
}

function maxDifference(a,b) {
  return Math.max(...a.elements.map((n,i)=>Math.abs(n-b.elements[i])));
}

/** The separately supplied male source mesh has 52 real clusters.
 * Source model has 55 bones: B-spineProxy is an animation-only control.
 * Check actual skin inverse binds and rest agreement before calibration.
 */
export function verifyKevinModelBind(modelScene, modelBones, animatedBones) {
  const absent=[...animatedBones.keys()].filter(name=>!modelBones.has(name));
  if(absent.length!==1||absent[0]!=="B-spineProxy" || modelBones.size!==55)
    throw Error("Kevin model/source hierarchy mismatch (expected only B-spineProxy omitted)");
  let maximumRestTranslationMeters=0,maximumRestAngleRadians=0;
  for(const [name,bone] of modelBones) {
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
  if(skin.bones.length!==52||skin.boneInverses.length!==52)
    throw Error("Expected 52 Kevin source skin clusters/bind transforms");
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
  return {skinClusterCount:52,maximumBindResidual,
    maximumRestTranslationMeters,maximumRestAngleRadians};
}


/**
 * The Kevin 7300 combat packs ship a DIFFERENT source display model from
 * Basic Motions: 52 skeletal bones, omitting source control nodes B-root,
 * B-spineProxy and B-handProp.L/R. The animated FBXs still carry all
 * 56 semantic/control nodes. Verify shared local bind transforms and genuine
 * inverse skin matrices rather than incorrectly requiring 55 model bones.
 * Both 52/55 model families use the same C1 49-joint target retargeter.
 */
export function verifyKevinCombatModelBind(modelScene, animatedBones,
  {modelBoneCount=52,fbxVersion=7300}={}) {
  if(![52,55].includes(modelBoneCount))
    throw Error("Unsupported Kevin combat male model variant");
  // Unlike the 7300 animation scenes, separately exported display models
  // carry no +90° wrapper. Validate that distinction before calibrating.
  if(!modelScene?.isGroup||
     modelScene.quaternion.angleTo(new THREE.Quaternion())>1e-8||
     modelScene.scale.distanceTo(new THREE.Vector3(1,1,1))>1e-8)
    throw Error("Unexpected Kevin combat model FBX "+fbxVersion+" axes");
  modelScene.rotation.set(fbxVersion===7300?0:-Math.PI/2,0,0);
  modelScene.scale.setScalar(.01);
  modelScene.updateMatrixWorld(true);
  const modelBones=indexKevinBones(modelScene,modelBoneCount);
  const missing=[...animatedBones.keys()].filter(name=>!modelBones.has(name)).sort();
  const expectedMissing=modelBoneCount===55?["B-spineProxy"]:
    ["B-handProp.L","B-handProp.R","B-root","B-spineProxy"];
  if(missing.length!==expectedMissing.length||
     missing.some((name,i)=>name!==expectedMissing[i]))
    throw Error("Kevin combat model animation bones differ: "+missing.join(","));
  let maxLocalRestTranslationMeters=0,maxLocalRestAngleRadians=0;
  for(const [name,bone] of modelBones) {
    const source=animatedBones.get(name);
    if(!source)throw Error("Missing source bone "+name);
    // Only source-level control nodes may be absent from the source mesh.
    // Every anatomical bone must agree with its animated source rest.
    const modelLocal=bone.position.clone();
    const sourceLocal=source.position.clone();
    maxLocalRestTranslationMeters=Math.max(maxLocalRestTranslationMeters,
      modelLocal.distanceTo(sourceLocal)*.01);
    maxLocalRestAngleRadians=Math.max(maxLocalRestAngleRadians,
      bone.quaternion.angleTo(source.quaternion));
  }
  // r180 FBXLoader's float32 source meshes may introduce millimetric
  // errors before the unit conversion. Do not accept structural changes.
  if(maxLocalRestTranslationMeters>1e-4||maxLocalRestAngleRadians>2e-3)
    throw Error("Kevin combat model local rest differs from animation: "+
      maxLocalRestTranslationMeters+"m / "+maxLocalRestAngleRadians+"rad");
  const meshes=[];
  modelScene.traverse(o=>{if(o.isSkinnedMesh)meshes.push(o);});
  if(meshes.length!==1)
    throw Error("Expected one Kevin male combat skin source mesh");
  const skin=meshes[0].skeleton;
  if(skin.bones.length<40||skin.bones.length>modelBoneCount||
     skin.boneInverses.length!==skin.bones.length)
    throw Error("Unexpected Kevin combat source skin clusters "+
      skin.bones.length);
  let bind=null,maxBindResidual=0;
  for(let i=0;i<skin.bones.length;i++){
    const matrix=skin.bones[i].matrixWorld.clone()
      .multiply(skin.boneInverses[i]);
    if(!bind)bind=matrix;
    maxBindResidual=Math.max(maxBindResidual,maxDifference(matrix,bind));
  }
  if(!Number.isFinite(maxBindResidual)||maxBindResidual>1e-3)
    throw Error("Kevin combat inverse bind-space residual "+maxBindResidual);
  return {modelBoneCount,sourceSkinClusterCount:skin.bones.length,
    maxBindResidual,maxLocalRestTranslationMeters,maxLocalRestAngleRadians,
    expectedSourceOnlyControls:missing};
}
/** Remove FBXLoader's constant unit-scale wrapper curve when it would
 * overwrite the imported Rig node's centimeter-to-meter rest scale.
 * This is a loader representation mismatch, not authored character scaling.
 * Only an exact non-bone Rig.scale track of constant (1,1,1) is eligible.
 */
export function stripKevinUnitScaleWrapperTrack(animation, scene) {
  const rig=scene.getObjectByName("Rig");
  if(!rig||rig.isBone||rig.scale.distanceTo(new THREE.Vector3(.01,.01,.01))>1e-7)
    return {animation,removed:[]};
  const removed=[],kept=[];
  for(const track of animation.tracks){
    if(track.name!=="Rig.scale"){kept.push(track);continue;}
    const values=Array.from(track.values);
    if(values.length===0||values.length%3!==0||
       values.some((value,index)=>Math.abs(value-1)>1e-7)){
      throw Error("Kevin Rig.scale curve is not a constant unit-scale wrapper: "+track.name);
    }
    removed.push({track:track.name,keyCount:values.length/3,
      importedRestScale:rig.scale.toArray()});
  }
  if(removed.length===0)return {animation,removed};
  return {animation:new THREE.AnimationClip(animation.name,
    animation.duration,kept,animation.blendMode),removed};
}
