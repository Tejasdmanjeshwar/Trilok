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
  sourceReference,
  targetReference,
  sourceRest,
  targetRest,
  mappings,
  targetHierarchy,
  sourcePelvisId = "B-hips",
  targetPelvisId = "pelvis",
  sourceNeckId = "B-neck",
  targetNeckId = "neck",
}) {
  if (!Number.isFinite(timeSeconds) || !mappings.length)
    throw new Error("Independent fidelity: invalid sample metadata");
  const sourceNow = mapById(sourceCurrent, value => value.id, "source current joint");
  const targetNow = mapById(targetCurrent, value => value.id, "target current joint");
  const sourceStart = mapById(sourceReference, value => value.id, "source reference joint");
  const targetStart = mapById(targetReference, value => value.id, "target reference joint");
  const sourceBind = mapById(sourceRest, value => value.name, "source rest joint");
  const normalizedTargetRest = targetRest.map(value => ({
    ...value,
    position: value.position ?? value.worldPosition,
    rotation: value.rotation ?? value.worldRotation,
  }));
  for (const value of normalizedTargetRest) {
    finiteVector(value.position, 3, "target rest position");
    normalizeQuaternion(value.rotation, "target rest rotation");
  }
  const targetBind = mapById(normalizedTargetRest, value => value.targetJointId, "target rest joint");
  const targetNodes = mapById(targetHierarchy, value => value.id, "target hierarchy joint");
  const sourceHeight = torsoHeight(sourceBind, sourcePelvisId, sourceNeckId, "source");
  const targetHeight = torsoHeight(targetBind, targetPelvisId, targetNeckId, "target", "worldPosition");
  const sourcePelvisNow = sourceNow.get(sourcePelvisId);
  const targetPelvisNow = targetNow.get(targetPelvisId);
  const sourcePelvisStart = sourceStart.get(sourcePelvisId);
  const targetPelvisStart = targetStart.get(targetPelvisId);
  if (!sourcePelvisNow || !targetPelvisNow || !sourcePelvisStart || !targetPelvisStart)
    throw new Error("Independent fidelity: missing current/reference pelvis");
  const sourcePelvisMotion = subtract(sourcePelvisNow.position, sourcePelvisStart.position);
  const targetPelvisMotion = subtract(targetPelvisNow.position, targetPelvisStart.position);
  const pelvisTranslationResidualMeters = distance(sourcePelvisMotion, targetPelvisMotion);
  const pelvisTranslationResidualNormalized = distance(
    scale(sourcePelvisMotion, 1 / sourceHeight),
    scale(targetPelvisMotion, 1 / targetHeight),
  );

  const sourceToTarget = new Map(mappings.map(mapping => [mapping.sourceId, mapping.targetId]));
  const targetToSource = new Map(mappings.map(mapping => [mapping.targetId, mapping.sourceId]));
  const rows = [];
  for (const mapping of mappings) {
    const source = sourceNow.get(mapping.sourceId);
    const target = targetNow.get(mapping.targetId);
    const sourceStartJoint = sourceStart.get(mapping.sourceId);
    const targetStartJoint = targetStart.get(mapping.targetId);
    if (!source || !target || !sourceStartJoint || !targetStartJoint)
      throw new Error("Independent fidelity: missing mapped joint " +
        mapping.sourceId + " -> " + mapping.targetId);

    // Compare authored trajectory changes from the first synchronized sample,
    // not raw A-pose/T-pose rest orientations. The target's source-anatomical
    // reference pose intentionally differs from its MakeHuman graph rest pose.
    const sourceMotion = subtract(
      subtract(source.position, sourceStartJoint.position), sourcePelvisMotion);
    const targetMotion = subtract(
      subtract(target.position, targetStartJoint.position), targetPelvisMotion);
    const sourceNormalizedMotion = scale(sourceMotion, 1 / sourceHeight);
    const targetNormalizedMotion = scale(targetMotion, 1 / targetHeight);
    const normalizedEndpointResidual = distance(sourceNormalizedMotion, targetNormalizedMotion);
    const sourceDelta = restDelta(source.rotation, sourceStartJoint.rotation);
    const targetDelta = restDelta(target.rotation, targetStartJoint.rotation);
    const angularResidualRadians = quaternionAngle(sourceDelta, targetDelta);

    // Compare each segment's animated length relative to its own rest length.
    // Parent correspondence follows the target canonical hierarchy, then
    // resolves to the mapped source ancestor; unmapped helper bones are skipped.
    let parent = targetNodes.get(mapping.targetId)?.parentId ?? null;
    while (parent && !targetToSource.has(parent))
      parent = targetNodes.get(parent)?.parentId ?? null;
    let segmentLengthRatioResidual = null;
    let segmentDirectionMotionMagnitudeResidualRadians = null;
    if (parent) {
      const sourceParentId = targetToSource.get(parent);
      const sourceParentNow = sourceNow.get(sourceParentId);
      const sourceParentStart = sourceStart.get(sourceParentId);
      const targetParentNow = targetNow.get(parent);
      const targetParentStart = targetStart.get(parent);
      if (sourceParentNow && sourceParentStart && targetParentNow && targetParentStart) {
        const sourceStartLength = distance(sourceStartJoint.position, sourceParentStart.position);
        const targetStartLength = distance(targetStartJoint.position, targetParentStart.position);
        const sourceCurrentLength = distance(source.position, sourceParentNow.position);
        const targetCurrentLength = distance(target.position, targetParentNow.position);
        if (sourceStartLength > EPSILON && targetStartLength > EPSILON) {
          const sourceRatio = sourceCurrentLength / sourceStartLength;
          const targetRatio = targetCurrentLength / targetStartLength;
          segmentLengthRatioResidual = Math.abs(sourceRatio - targetRatio);
          const sourceStartDirection = subtract(sourceStartJoint.position, sourceParentStart.position);
          const targetStartDirection = subtract(targetStartJoint.position, targetParentStart.position);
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
          const sourceDirectionMotion = directionAngle(sourceStartDirection, sourceDirection);
          const targetDirectionMotion = directionAngle(targetStartDirection, targetDirection);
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
    pelvisTranslationResidualMeters,
    pelvisTranslationResidualNormalized,
    pelvisTranslationResidualMetersAtTargetScale: pelvisTranslationResidualMeters,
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
  const pelvis = summarize(samples.map(sample => sample.pelvisTranslationResidualMeters));
  return {
    sampleCount: samples.length,
    jointSampleCount: samples.reduce((sum, sample) => sum + sample.joints.length, 0),
    pelvisTranslationResidualMeters: pelvis,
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
