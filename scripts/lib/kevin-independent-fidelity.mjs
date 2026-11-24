/**
 * Independent, source/target-space fidelity measurements.
 *
 * This module deliberately does not import or call the production retargeter.
 * It compares the resulting sampled world transforms against each rig's own
 * immutable rest transforms. Position motion is pelvis-relative and normalized
 * by each rig's measured rest torso height, so morphology differences do not
 * masquerade as animation error. Quaternion motion compares world-space
 * rest-relative deltas, independently of the retarget calibration equation.
 */
const EPSILON = 1e-9;

function finiteVector(value, size, label) {
  if (!Array.isArray(value) || value.length !== size ||
      value.some(component => !Number.isFinite(component))) {
    throw new Error("Independent fidelity: invalid " + label);
  }
  return value;
}
function subtract(a, b) {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}
function add(a, b) {
  return [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
}
function scale(a, scalar) {
  return [a[0] * scalar, a[1] * scalar, a[2] * scalar];
}
function length(a) { return Math.hypot(...a); }
function distance(a, b) { return length(subtract(a, b)); }
function normalizeQuaternion(q, label) {
  finiteVector(q, 4, label);
  const magnitude = Math.hypot(...q);
  if (magnitude < EPSILON) throw new Error("Independent fidelity: zero " + label);
  return q.map(value => value / magnitude);
}
function multiplyQuaternion(a, b) {
  return [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
  ];
}
function inverseQuaternion(q) { return [-q[0], -q[1], -q[2], q[3]]; }
function quaternionAngle(a, b) {
  const qa = normalizeQuaternion(a, "current quaternion");
  const qb = normalizeQuaternion(b, "reference quaternion");
  const dot = Math.min(1, Math.abs(qa.reduce((sum, value, i) => sum + value * qb[i], 0)));
  return 2 * Math.acos(dot);
}
function restDelta(current, rest) {
  return normalizeQuaternion(
    multiplyQuaternion(normalizeQuaternion(current, "current rotation"),
      inverseQuaternion(normalizeQuaternion(rest, "rest rotation"))),
    "rest-relative rotation",
  );
}
function rotateVectorByQuaternion(vector, quaternion) {
  const q = normalizeQuaternion(quaternion, "vector rotation");
  const value = [vector[0], vector[1], vector[2], 0];
  return multiplyQuaternion(multiplyQuaternion(q, value), inverseQuaternion(q)).slice(0, 3);
}
function dot(a, b) { return a[0] * b[0] + a[1] * b[1] + a[2] * b[2]; }
function cross(a, b) {
  return [a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0]];
}
function unitVector(value, label) {
  finiteVector(value, 3, label);
  const magnitude = length(value);
  if (magnitude < EPSILON) throw new Error("Independent fidelity: zero " + label);
  return scale(value, 1 / magnitude);
}
function quaternionFromBasis(x, y, z) {
  const m00=x[0],m01=y[0],m02=z[0];
  const m10=x[1],m11=y[1],m12=z[1];
  const m20=x[2],m21=y[2],m22=z[2];
  const trace=m00+m11+m22;
  let q;
  if (trace > 0) {
    const s=2*Math.sqrt(trace+1);
    q=[(m21-m12)/s,(m02-m20)/s,(m10-m01)/s,s/4];
  } else if (m00>m11 && m00>m22) {
    const s=2*Math.sqrt(1+m00-m11-m22);
    q=[s/4,(m01+m10)/s,(m02+m20)/s,(m21-m12)/s];
  } else if (m11>m22) {
    const s=2*Math.sqrt(1+m11-m00-m22);
    q=[(m01+m10)/s,s/4,(m12+m21)/s,(m02-m20)/s];
  } else {
    const s=2*Math.sqrt(1+m22-m00-m11);
    q=[(m02+m20)/s,(m12+m21)/s,s/4,(m10-m01)/s];
  }
  return normalizeQuaternion(q, "independent anatomical frame");
}
/** Independently reconstruct the anatomical frame from immutable shaft/twist cues. */
function independentAnatomicalFrame(shaft, secondary) {
  const y=unitVector(shaft,"source/target shaft");
  const cue=unitVector(secondary,"source/target secondary cue");
  const projection=dot(y,cue);
  const projected=subtract(cue,scale(y,projection));
  if (length(projected)<1e-4)
    throw new Error("Independent fidelity: collinear shaft and twist cues");
  const z=unitVector(projected,"projected secondary cue");
  const x=unitVector(cross(y,z),"anatomical lateral");
  return quaternionFromBasis(x,y,cross(x,y));
}
function buildIndependentTargetRestPose(targetBind, targetNodes, sourceFrames, mappings) {
  const mappedByTarget=new Map(mappings.map(mapping=>[mapping.targetId,mapping.sourceId]));
  const result=new Map();
  const pending=new Set(targetNodes.keys());
  while (pending.size) {
    let progressed=false;
    for (const id of [...pending]) {
      const node=targetNodes.get(id);
      const joint=targetBind.get(id);
      if (!node || !joint)
        throw new Error("Independent fidelity: missing target rest hierarchy joint " + id);
      const parentId=node.parentId ?? null;
      const parent=parentId ? targetBind.get(parentId) : null;
      if (parentId && !parent)
        throw new Error("Independent fidelity: missing target rest parent " + parentId);
      if (parentId && !result.has(parentId)) continue;
      let position=joint.position.slice();
      let rotation=joint.rotation.slice();
      if (parent) {
        const parentPose=result.get(parentId);
        const parentInverse=inverseQuaternion(parent.rotation);
        const localPosition=rotateVectorByQuaternion(
          subtract(joint.position,parent.position),parentInverse);
        const localRotation=multiplyQuaternion(parentInverse,joint.rotation);
        position=add(parentPose.position,
          rotateVectorByQuaternion(localPosition,parentPose.rotation));
        rotation=multiplyQuaternion(parentPose.rotation,localRotation);
      }
      const sourceId=mappedByTarget.get(id);
      if (sourceId) {
        const sourceFrame=sourceFrames.get(sourceId);
        if (!sourceFrame)
          throw new Error("Independent fidelity: missing source anatomical frame " + sourceId);
        const sourceFrameWorld=independentAnatomicalFrame(
          sourceFrame.shaftWorld,sourceFrame.secondaryWorld);
        const targetFrameWorld=independentAnatomicalFrame(
          joint.shaftWorld,joint.secondaryWorld);
        rotation=multiplyQuaternion(multiplyQuaternion(
          sourceFrameWorld,inverseQuaternion(targetFrameWorld)),joint.rotation);
      }
      result.set(id,{position,rotation:normalizeQuaternion(rotation,"independent target rest rotation")});
      pending.delete(id);
      progressed=true;
    }
    if (!progressed)
      throw new Error("Independent fidelity: target hierarchy is cyclic or disconnected");
  }
  return result;
}
function mapById(values, idOf, label) {
  const map = new Map();
  for (const value of values) {
    const id = idOf(value);
    if (!id || map.has(id)) throw new Error("Independent fidelity: duplicate/missing " + label + " " + id);
    map.set(id, value);
  }
  return map;
}
function torsoHeight(rest, pelvisId, neckId, label, positionField = "position") {
  const pelvis = rest.get(pelvisId), neck = rest.get(neckId);
  if (!pelvis || !neck) throw new Error("Independent fidelity: missing " + label + " torso landmarks");
  const height = distance(pelvis[positionField], neck[positionField]);
  if (!Number.isFinite(height) || height < 0.2)
    throw new Error("Independent fidelity: invalid " + label + " torso height");
  return height;
}

/**
 * Evaluate one synchronized source/target pose without using profile data.
 * All positions are world metres and all rotations are world XYZW quaternions.
 */
export function measureKevinIndependentFidelity({
  timeSeconds,
  sourceCurrent,
  targetCurrent,
  sourceRest,
  targetRest,
  sourceRestFrames,
  mappings,
  targetHierarchy,
  sourcePelvisId = "B-hips",
  targetPelvisId = "pelvis",
  sourceNeckId = "B-neck",
  targetNeckId = "neck",
  sourceRootId = "B-root",
}) {
  if (!Number.isFinite(timeSeconds) || !mappings.length)
    throw new Error("Independent fidelity: invalid sample metadata");
  const sourceNow = mapById(sourceCurrent, value => value.id, "source current joint");
  const targetNow = mapById(targetCurrent, value => value.id, "target current joint");
  const sourceBind = mapById(sourceRest, value => value.name, "source rest joint");
  const normalizedTargetRest = targetRest.map(value => ({
    ...value,
    position: value.position ?? value.worldPosition,
    rotation: value.rotation ?? value.worldRotation,
  }));
  for (const value of normalizedTargetRest) {
    finiteVector(value.position, 3, "target rest position");
    normalizeQuaternion(value.rotation, "target rest rotation");
    finiteVector(value.shaftWorld, 3, "target rest shaft");
    finiteVector(value.secondaryWorld, 3, "target rest secondary cue");
  }
  const targetBind = mapById(normalizedTargetRest, value => value.targetJointId, "target rest joint");
  const targetNodes = mapById(targetHierarchy, value => value.id, "target hierarchy joint");
  const sourceFrames = mapById(sourceRestFrames, value => value.sourceId, "source anatomical frame");
  for (const mapping of mappings) {
    if (!sourceBind.has(mapping.sourceId) || !sourceFrames.has(mapping.sourceId) ||
        !targetBind.has(mapping.targetId) || !targetNodes.has(mapping.targetId))
      throw new Error("Independent fidelity: missing mapped joint " +
        mapping.sourceId + " -> " + mapping.targetId);
  }

  // Reconstruct the target's source-anatomical reference pose from measured
  // shaft/twist cues using this module's independent frame/FK implementation.
  // It does not consume the production profile, calibration matrices or output.
  const independentTargetRest = buildIndependentTargetRestPose(
    targetBind, targetNodes, sourceFrames, mappings,
  );
  const sourceHeight = torsoHeight(sourceBind, sourcePelvisId, sourceNeckId, "source");
  const targetHeight = torsoHeight(targetBind, targetPelvisId, targetNeckId, "target");
  const sourcePelvisNow = sourceNow.get(sourcePelvisId);
  const targetPelvisNow = targetNow.get(targetPelvisId);
  const sourcePelvisRest = sourceBind.get(sourcePelvisId);
  const targetPelvisRest = independentTargetRest.get(targetPelvisId);
  if (!sourcePelvisNow || !targetPelvisNow || !sourcePelvisRest || !targetPelvisRest)
    throw new Error("Independent fidelity: missing current/rest pelvis");
  const sourceRootNow = sourceNow.get(sourceRootId);
  const sourceRootRest = sourceBind.get(sourceRootId);
  if (!sourceRootNow || !sourceRootRest)
    throw new Error("Independent fidelity: missing authored source root " + sourceRootId);
  const sourceRootTranslationDelta = subtract(sourceRootNow.position, sourceRootRest.position);
  const sourcePelvisMotion = subtract(sourcePelvisNow.position, sourcePelvisRest.position);
  const targetPelvisMotion = subtract(targetPelvisNow.position, targetPelvisRest.position);

  const targetToSource = new Map(mappings.map(mapping => [mapping.targetId, mapping.sourceId]));
  const rows = [];
  for (const mapping of mappings) {
    const source = sourceNow.get(mapping.sourceId);
    const target = targetNow.get(mapping.targetId);
    const sourceRestJoint = sourceBind.get(mapping.sourceId);
    const targetRestJoint = independentTargetRest.get(mapping.targetId);
    if (!source || !target || !sourceRestJoint || !targetRestJoint)
      throw new Error("Independent fidelity: missing mapped pose " +
        mapping.sourceId + " -> " + mapping.targetId);

    const sourceMotion = subtract(
      subtract(source.position, sourceRestJoint.position), sourcePelvisMotion);
    const targetMotion = subtract(
      subtract(target.position, targetRestJoint.position), targetPelvisMotion);
    const sourceNormalizedMotion = scale(sourceMotion, 1 / sourceHeight);
    const targetNormalizedMotion = scale(targetMotion, 1 / targetHeight);
    const normalizedEndpointResidual = distance(sourceNormalizedMotion, targetNormalizedMotion);
    const sourceDelta = restDelta(source.rotation, sourceRestJoint.rotation);
    const targetDelta = restDelta(target.rotation, targetRestJoint.rotation);
    const angularResidualRadians = quaternionAngle(sourceDelta, targetDelta);

    // Compare each segment's animated length/direction change from its own
    // independently measured source or reconstructed target rest geometry.
    let parent = targetNodes.get(mapping.targetId)?.parentId ?? null;
    while (parent && !targetToSource.has(parent))
      parent = targetNodes.get(parent)?.parentId ?? null;
    let segmentLengthRatioResidual = null;
    let segmentDirectionMotionMagnitudeResidualRadians = null;
    if (parent) {
      const sourceParentId = targetToSource.get(parent);
      const sourceParentNow = sourceNow.get(sourceParentId);
      const sourceParentRest = sourceBind.get(sourceParentId);
      const targetParentNow = targetNow.get(parent);
      const targetParentRest = independentTargetRest.get(parent);
      if (sourceParentNow && sourceParentRest && targetParentNow && targetParentRest) {
        const sourceRestLength = distance(sourceRestJoint.position, sourceParentRest.position);
        const targetRestLength = distance(targetRestJoint.position, targetParentRest.position);
        const sourceCurrentLength = distance(source.position, sourceParentNow.position);
        const targetCurrentLength = distance(target.position, targetParentNow.position);
        if (sourceRestLength > EPSILON && targetRestLength > EPSILON) {
          segmentLengthRatioResidual = Math.abs(
            sourceCurrentLength / sourceRestLength - targetCurrentLength / targetRestLength,
          );
          const sourceRestDirection = subtract(sourceRestJoint.position, sourceParentRest.position);
          const targetRestDirection = subtract(targetRestJoint.position, targetParentRest.position);
          const sourceDirection = subtract(source.position, sourceParentNow.position);
          const targetDirection = subtract(target.position, targetParentNow.position);
          const directionAngle = (a, b) => {
            const aLength = length(a), bLength = length(b);
            if (aLength < EPSILON || bLength < EPSILON) return null;
            const cosine = Math.max(-1, Math.min(1,
              (a[0] * b[0] + a[1] * b[1] + a[2] * b[2]) /
              (aLength * bLength)));
            return Math.acos(cosine);
          };
          const sourceDirectionMotion = directionAngle(sourceRestDirection, sourceDirection);
          const targetDirectionMotion = directionAngle(targetRestDirection, targetDirection);
          if (sourceDirectionMotion !== null && targetDirectionMotion !== null)
            segmentDirectionMotionMagnitudeResidualRadians =
              Math.abs(sourceDirectionMotion - targetDirectionMotion);
        }
      }
    }
    rows.push({
      sourceId: mapping.sourceId,
      targetId: mapping.targetId,
      normalizedEndpointResidual,
      endpointResidualMetersAtTargetScale: normalizedEndpointResidual * targetHeight,
      angularResidualDegrees: angularResidualRadians * 180 / Math.PI,
      segmentLengthRatioResidual,
      segmentDirectionMotionMagnitudeResidualDegrees:
        segmentDirectionMotionMagnitudeResidualRadians === null
          ? null : segmentDirectionMotionMagnitudeResidualRadians * 180 / Math.PI,
    });
  }
  return {
    timeSeconds,
    sourceTorsoHeightMeters: sourceHeight,
    targetTorsoHeightMeters: targetHeight,
    sourceRootTranslationDeltaMeters: sourceRootTranslationDelta,
    sourceRootTrajectoryDistanceMeters: length(sourceRootTranslationDelta),
    sourcePelvisWorldTranslationMeters: length(sourcePelvisMotion),
    targetSkeletonPelvisWorldTranslationMeters: length(targetPelvisMotion),
    joints: rows,
  };
}

/** Summarize all per-sample measurements without averaging away bad joints. */
export function summarizeKevinIndependentFidelity(samples) {
  if (!samples.length) throw new Error("Independent fidelity: no samples");
  const fields = [
    "normalizedEndpointResidual",
    "endpointResidualMetersAtTargetScale",
    "angularResidualDegrees",
    "segmentLengthRatioResidual",
    "segmentDirectionMotionMagnitudeResidualDegrees",
  ];
  const summarize = values => {
    const sorted = [...values].filter(Number.isFinite).sort((a, b) => a - b);
    if (!sorted.length) return { count: 0, mean: null, p95: null, maximum: null };
    const sum = sorted.reduce((total, value) => total + value, 0);
    return {
      count: sorted.length,
      mean: sum / sorted.length,
      p95: sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.95) - 1)],
      maximum: sorted[sorted.length - 1],
    };
  };
  const all = Object.fromEntries(fields.map(field => [
    field, summarize(samples.flatMap(sample => sample.joints.map(joint => joint[field]))),
  ]));
  const byJoint = {};
  for (const sample of samples) {
    for (const joint of sample.joints) {
      const key = joint.sourceId + " -> " + joint.targetId;
      const bucket = byJoint[key] ?? { sourceId: joint.sourceId, targetId: joint.targetId,
        values: Object.fromEntries(fields.map(field => [field, []])) };
      for (const field of fields) bucket.values[field].push(joint[field]);
      byJoint[key] = bucket;
    }
  }
  const joints = Object.fromEntries(Object.entries(byJoint).map(([key, bucket]) => [
    key, Object.fromEntries([
      ["sourceId", bucket.sourceId], ["targetId", bucket.targetId],
      ...fields.map(field => [field, summarize(bucket.values[field])]),
    ]),
  ]));
  return {
    sampleCount: samples.length,
    jointSampleCount: samples.reduce((sum, sample) => sum + sample.joints.length, 0),
    sourceRootTrajectoryMeters: summarize(samples.map(sample => sample.sourceRootTrajectoryDistanceMeters)),
    sourcePelvisWorldTranslationMeters: summarize(samples.map(sample => sample.sourcePelvisWorldTranslationMeters)),
    targetSkeletonPelvisWorldTranslationMeters: summarize(samples.map(sample => sample.targetSkeletonPelvisWorldTranslationMeters)),
    overall: all,
    byJoint: joints,
    worstSamples: Object.fromEntries(fields.map(field => [field,
      samples.flatMap(sample => sample.joints.map(joint => ({
        sourceId: joint.sourceId, targetId: joint.targetId,
        timeSeconds: sample.timeSeconds, value: joint[field],
      }))).filter(item => Number.isFinite(item.value))
        .sort((a, b) => b.value - a.value).slice(0, 20),
    ])),
  };
}
