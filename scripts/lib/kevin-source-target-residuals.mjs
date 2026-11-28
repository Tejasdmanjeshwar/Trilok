import * as THREE from "three";

const quat=value=>new THREE.Quaternion(...value).normalize();
const angleDegrees=(a,b)=>THREE.MathUtils.radToDeg(a.angleTo(b));
const vector=value=>new THREE.Vector3(...value);

/**
 * Independently reconstruct target FK from canonical local samples and compare
 * it with the normalized FBXLoader source hierarchy at the same source time.
 * Segment lengths are reported, not forced to match: source/target proportions
 * differ. No source skin surface is inferred from animation-only FBXs.
 */
export function measureKevinSourceTargetResiduals({
  sourceJoints,sourceParents,targetRig,mappings,calibrations,samples,
  rootTranslation=[0,0,0],
}) {
  if(!Array.isArray(mappings)||mappings.length===0||mappings.length>49||
    !Array.isArray(targetRig?.joints)||!Array.isArray(calibrations)||
    !Array.isArray(samples)||rootTranslation.length!==3||
    !rootTranslation.every(Number.isFinite))
    throw new Error("Invalid Kevin source/target residual inputs");

  const targetNodes=new Map(targetRig.joints.map(j=>[j.id,j]));
  const targetSamples=new Map(samples.map(s=>[s.jointId,s.rotation]));
  const sourceToTarget=new Map(mappings.map(m=>[m.sourceId,m.targetId]));
  const targetToSource=new Map(mappings.map(m=>[m.targetId,m.sourceId]));
  const calibrationByTarget=new Map(calibrations.map(c=>[c.targetId,c]));
  if(sourceToTarget.size!==mappings.length||targetToSource.size!==mappings.length)
    throw new Error("Duplicate Kevin source/target residual mapping");

  const targetWorld=new Map(),visiting=new Set();
  const resolveTarget=id=>{
    const cached=targetWorld.get(id);
    if(cached)return cached;
    const joint=targetNodes.get(id);
    if(!joint||visiting.has(id))throw new Error("Invalid target FK hierarchy "+id);
    visiting.add(id);
    const restWorld=quat(joint.restWorldRotation);
    const sample=targetSamples.get(id);
    const delta=sample?quat(sample):new THREE.Quaternion();
    let result;
    if(joint.parentId){
      const parent=resolveTarget(joint.parentId);
      const restParent=quat(targetNodes.get(joint.parentId).restWorldRotation);
      const restLocal=restParent.clone().invert().multiply(restWorld);
      const local=restLocal.multiply(delta);
      const rotation=parent.rotation.clone().multiply(local).normalize();
      const restOffset=vector(joint.restWorldPosition)
        .sub(vector(targetNodes.get(joint.parentId).restWorldPosition))
        .applyQuaternion(restParent.clone().invert());
      const position=parent.position.clone().add(
        restOffset.applyQuaternion(parent.rotation));
      result={position,rotation};
    }else{
      result={position:vector(joint.restWorldPosition).add(vector(rootTranslation)),
        rotation:restWorld.multiply(delta).normalize()};
    }
    visiting.delete(id);
    targetWorld.set(id,result);
    return result;
  };
  for(const joint of targetRig.joints)resolveTarget(joint.id);

  const nearestSourceMappedParent=sourceId=>{
    let parent=sourceParents.get(sourceId)??null;
    const seen=new Set([sourceId]);
    while(parent&&!sourceToTarget.has(parent)){
      if(seen.has(parent))throw new Error("Cyclic source hierarchy "+sourceId);
      seen.add(parent);
      parent=sourceParents.get(parent)??null;
    }
    return parent;
  };
  const nearestTargetMappedParent=targetId=>{
    let parent=targetNodes.get(targetId)?.parentId??null;
    const seen=new Set([targetId]);
    while(parent&&!targetToSource.has(parent)){
      if(seen.has(parent))throw new Error("Cyclic target hierarchy "+targetId);
      seen.add(parent);
      parent=targetNodes.get(parent)?.parentId??null;
    }
    return parent;
  };

  const joints=[];
  for(const mapping of mappings){
    const source=sourceJoints.get(mapping.sourceId);
    const target=targetWorld.get(mapping.targetId);
    const calibration=calibrationByTarget.get(mapping.targetId);
    if(!source||!target||!calibration)
      throw new Error("Missing mapped source/target transform "+mapping.sourceId);

    const sourceNow=quat(source.rotation);
    const sourceRest=quat(calibration.sourceRestWorldRotation);
    const expectedWorld=sourceNow.clone().multiply(sourceRest.clone().invert())
      .multiply(quat(calibration.sourceAnatomicalFrameWorld))
      .multiply(quat(calibration.targetAnatomicalFrameWorld).invert())
      .multiply(quat(calibration.targetRestWorldRotation)).normalize();
    const worldOrientationResidualDegrees=angleDegrees(target.rotation,expectedWorld);

    const sourceParentId=nearestSourceMappedParent(mapping.sourceId);
    const targetParentId=nearestTargetMappedParent(mapping.targetId);
    const expectedTargetParentId=sourceParentId?
      sourceToTarget.get(sourceParentId)??null:null;
    const parentMappingConsistent=expectedTargetParentId===targetParentId;
    let sourceSegmentLengthMeters=null,targetSegmentLengthMeters=null;
    let segmentLengthDeltaMeters=null,segmentAxisResidualDegrees=null;
    if(sourceParentId&&targetParentId){
      const sourceParent=sourceJoints.get(sourceParentId);
      const targetParent=targetWorld.get(targetParentId);
      const parentCalibration=calibrationByTarget.get(targetParentId);
      if(!sourceParent||!targetParent||!parentCalibration)
        throw new Error("Missing mapped parent transform "+mapping.sourceId);
      const sourceVector=vector(source.position).sub(vector(sourceParent.position));
      const targetVector=target.position.clone().sub(targetParent.position);
      sourceSegmentLengthMeters=sourceVector.length();
      targetSegmentLengthMeters=targetVector.length();
      segmentLengthDeltaMeters=targetSegmentLengthMeters-sourceSegmentLengthMeters;
      if(sourceSegmentLengthMeters>1e-8&&targetSegmentLengthMeters>1e-8){
        // Compare the segment in the current source/target anatomical frames.
        // This accounts for the measured T/A rest-frame conversion and the
        // animated parent orientation without assuming equal bone lengths.
        const sourceParentRotation=quat(sourceParent.rotation);
        const sourceFrameCurrent=sourceParentRotation
          .multiply(quat(parentCalibration.sourceRestWorldRotation).invert())
          .multiply(quat(parentCalibration.sourceAnatomicalFrameWorld));
        const targetFrameCurrent=targetParent.rotation.clone()
          .multiply(quat(parentCalibration.targetRestWorldRotation).invert())
          .multiply(quat(parentCalibration.targetAnatomicalFrameWorld));
        const expectedVector=sourceVector.clone()
          .applyQuaternion(sourceFrameCurrent.invert())
          .applyQuaternion(targetFrameCurrent);
        segmentAxisResidualDegrees=angleDegrees(expectedVector,targetVector);
      }
    }else if(sourceParentId!==null||targetParentId!==null){
      segmentAxisResidualDegrees=null;
    }
    joints.push({
      sourceId:mapping.sourceId,targetId:mapping.targetId,
      sourceParentId,targetParentId,parentMappingConsistent,
      worldOrientationResidualDegrees,
      sourceSegmentLengthMeters,targetSegmentLengthMeters,
      segmentLengthDeltaMeters,segmentAxisResidualDegrees,
    });
  }
  const numeric=(key)=>joints.map(j=>j[key]).filter(Number.isFinite);
  const maximum=values=>values.length?Math.max(...values):null;
  return {
    mappedJointCount:joints.length,
    hierarchyMismatches:joints.filter(j=>!j.parentMappingConsistent)
      .map(j=>({sourceId:j.sourceId,targetId:j.targetId,
        sourceParentId:j.sourceParentId,targetParentId:j.targetParentId})),
    maxWorldOrientationResidualDegrees:maximum(numeric("worldOrientationResidualDegrees")),
    maxSegmentAxisResidualDegrees:maximum(numeric("segmentAxisResidualDegrees")),
    maxAbsSegmentLengthDeltaMeters:maximum(numeric("segmentLengthDeltaMeters")
      .map(Math.abs)),
    joints,
  };
}
