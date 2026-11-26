const SOURCE_ONLY_REASONS = Object.freeze({
  "B-root": "actor-root semantics; evaluated separately from deform joints",
  "B-spineProxy": "source animation control/helper",
  "B-jaw": "no independent C1 jaw deform-joint mapping in this adapter",
  "B-handProp.L": "left prop attachment helper, not a deform joint",
  "B-handProp.R": "right prop attachment helper, not a deform joint",
  "B-thumb03.L": "third source thumb phalanx has no independent C1 joint; C6.4 blends half its motion into the C1 distal thumb",
  "B-thumb03.R": "third source thumb phalanx has no independent C1 joint; C6.4 blends half its motion into the C1 distal thumb",
});

function vecLength(v) {
  return Math.hypot(v[0], v[1], v[2]);
}
function distance3(a, b) {
  return Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
}
function subtract3(a, b) {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}
function normalize3(v) {
  const length = vecLength(v);
  return length > 1e-12 ? v.map(x => x / length) : null;
}
function dot3(a, b) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}
function multiplyQuat(a, b) {
  return [
    a[3] * b[0] + a[0] * b[3] + a[1] * b[2] - a[2] * b[1],
    a[3] * b[1] - a[0] * b[2] + a[1] * b[3] + a[2] * b[0],
    a[3] * b[2] + a[0] * b[1] - a[1] * b[0] + a[2] * b[3],
    a[3] * b[3] - a[0] * b[0] - a[1] * b[1] - a[2] * b[2],
  ];
}
function normalizeQuat(q) {
  const length = Math.hypot(q[0], q[1], q[2], q[3]);
  if (!(length > 1e-12) || !Number.isFinite(length)) return null;
  return q.map(x => x / length);
}
function inverseQuat(q) {
  return [-q[0], -q[1], -q[2], q[3]];
}
function classifyKevinRegion(sourceId) {
  if (/^(B-root|B-hips)$/.test(sourceId)) return "root-pelvis";
  if (/^(B-spine|B-spineProxy|B-chest|B-neck|B-head|B-jaw)$/.test(sourceId))
    return "spine-head";
  if (/^(B-shoulder|B-upperArm|B-forearm|B-hand|B-handProp|B-(thumb|indexFinger|middleFinger|ringFinger|pinky))/.test(sourceId))
    return "arms-hands";
  if (/^(B-thigh|B-shin|B-foot|B-toe)/.test(sourceId)) return "legs-feet";
  return "other";
}
function quaternionAngleDegrees(a, b) {
  const qa = normalizeQuat(a), qb = normalizeQuat(b);
  if (!qa || !qb) return null;
  const dot = Math.min(1, Math.abs(
    qa[0] * qb[0] + qa[1] * qb[1] + qa[2] * qb[2] + qa[3] * qb[3],
  ));
  return 2 * Math.acos(dot) * 180 / Math.PI;
}

/** Aggregate FBXLoader-evaluated key tracks without retaining licensed curve values. */
export function inspectKevinAnimationTracks(clip) {
  const tracks = (clip?.tracks ?? []).map(track => {
    const match = /^(.*)\.(position|quaternion|rotation|scale)$/.exec(track.name ?? "");
    const nodeName = match?.[1] ?? null;
    const channel = match?.[2] ?? "unknown";
    const times = Array.from(track.times ?? []);
    const values = Array.from(track.values ?? []);
    const valueSize = typeof track.getValueSize === "function"
      ? track.getValueSize() : 0;
    const componentMin = Array(valueSize).fill(Infinity);
    const componentMax = Array(valueSize).fill(-Infinity);
    let finiteValues = true;
    for (let i = 0; i < values.length; i++) {
      const value = values[i];
      if (!Number.isFinite(value)) finiteValues = false;
      const component = valueSize ? i % valueSize : 0;
      componentMin[component] = Math.min(componentMin[component], value);
      componentMax[component] = Math.max(componentMax[component], value);
    }
    const duplicateTimes = [];
    const duplicateKeySamples = [];
    const nonMonotonicTimes = [];
    const nonMonotonicKeySamples = [];
    for (let i = 1; i < times.length; i++) {
      if (times[i] === times[i - 1]) {
        duplicateTimes.push(times[i]);
        const previous = values.slice((i - 1) * valueSize, i * valueSize);
        const current = values.slice(i * valueSize, (i + 1) * valueSize);
        let valueDelta = 0;
        if (channel === "quaternion" && valueSize === 4) {
          const a = previous, b = current;
          const dot = Math.min(1, Math.abs(a.reduce((sum, v, j) => sum + v * b[j], 0)));
          valueDelta = 2 * Math.acos(dot);
        } else {
          valueDelta = Math.max(0, ...previous.map((v, j) => Math.abs(v - current[j])));
        }
        duplicateKeySamples.push({ index: i, timeSeconds: times[i],
          previousValue: previous, currentValue: current, valueDelta });
      }
      if (times[i] < times[i - 1]) {
        nonMonotonicTimes.push(i);
        nonMonotonicKeySamples.push({ index: i, previousTimeSeconds: times[i - 1],
          timeSeconds: times[i], previousValue: values.slice((i - 1) * valueSize, i * valueSize),
          currentValue: values.slice(i * valueSize, (i + 1) * valueSize) });
      }
    }
    let maximumAdjacentQuaternionDegrees = null;
    let firstToLastQuaternionDegrees = null;
    if ((channel === "quaternion" || channel === "rotation") &&
        valueSize === 4 && times.length > 0 && values.length === times.length * 4) {
      maximumAdjacentQuaternionDegrees = 0;
      for (let i = 1; i < times.length; i++) {
        const a = values.slice((i - 1) * 4, i * 4);
        const b = values.slice(i * 4, (i + 1) * 4);
        maximumAdjacentQuaternionDegrees = Math.max(
          maximumAdjacentQuaternionDegrees, quaternionAngleDegrees(a, b) ?? 0,
        );
      }
      firstToLastQuaternionDegrees = quaternionAngleDegrees(
        values.slice(0, 4), values.slice(-4),
      );
    }
    let maximumVectorDeltaFromFirst = null;
    if (valueSize === 3 && times.length > 0 && values.length === times.length * 3) {
      maximumVectorDeltaFromFirst = 0;
      const first = values.slice(0, 3);
      for (let i = 1; i < times.length; i++) {
        maximumVectorDeltaFromFirst = Math.max(
          maximumVectorDeltaFromFirst,
          distance3(first, values.slice(i * 3, i * 3 + 3)),
        );
      }
    }
    const interpolationValue = typeof track.getInterpolation === "function"
      ? track.getInterpolation() : null;
    const interpolationName = typeof interpolationValue === "function"
      ? interpolationValue.name.toLowerCase() : "";
    const interpolationCode = typeof interpolationValue === "number"
      ? interpolationValue : null;
    const interpolation = interpolationName.includes("discrete") || interpolationCode === 2300
      ? "discrete"
      : interpolationName.includes("smooth") || interpolationCode === 2302
        ? "smooth"
        : interpolationName.includes("linear") || interpolationCode === 2301
          ? "linear" : "unknown";
    return {
      trackName: track.name ?? "",
      nodeName,
      channel,
      valueType: track.ValueTypeName ?? track.constructor?.name ?? "unknown",
      valueSize,
      interpolation,
      interpolationCode,
      keyCount: times.length,
      startTimeSeconds: times.length ? times[0] : null,
      endTimeSeconds: times.length ? times[times.length - 1] : null,
      duplicateTimeCount: duplicateTimes.length,
      duplicateKeySamples,
      nonMonotonicTimeCount: nonMonotonicTimes.length,
      nonMonotonicKeySamples,
      finiteValues,
      componentMin: componentMin.map(v => Number.isFinite(v) ? v : null),
      componentMax: componentMax.map(v => Number.isFinite(v) ? v : null),
      maximumVectorDeltaFromFirstTrackUnits: maximumVectorDeltaFromFirst,
      maximumAdjacentQuaternionDegrees,
      firstToLastQuaternionDegrees,
    };
  });
  const channelCounts = {};
  const animatedNodes = new Set();
  for (const track of tracks) {
    channelCounts[track.channel] = (channelCounts[track.channel] ?? 0) + 1;
    if (track.nodeName) animatedNodes.add(track.nodeName);
  }
  return {
    clipName: clip?.name ?? "",
    durationSeconds: Number.isFinite(clip?.duration) ? clip.duration : null,
    trackCount: tracks.length,
    channelCounts,
    animatedNodeCount: animatedNodes.size,
    animatedNodes: [...animatedNodes].sort(),
    tracks,
  };
}

/** Compare the explicit semantic map and both bind hierarchies, without guessing offsets. */
export function buildKevinJointCorrespondenceReport({
  sourceBones, sourceFrameJoints = [], targetJoints, mappings, profile,
}) {
  const sourceByName = new Map(sourceBones.map(joint => [joint.name, joint]));
  const sourceFramesById = new Map(sourceFrameJoints.map(joint => [joint.id, joint]));
  const targetById = new Map(targetJoints.map(joint => [joint.id, joint]));
  const sourceToTarget = new Map(mappings.map(mapping => [mapping.sourceId, mapping.targetId]));
  const targetToSource = new Map(mappings.map(mapping => [mapping.targetId, mapping.sourceId]));
  const calibrationByTarget = new Map(
    (profile?.calibrations ?? []).map(calibration => [calibration.targetId, calibration]),
  );
  const joints = mappings.map(mapping => {
    const source = sourceByName.get(mapping.sourceId);
    const target = targetById.get(mapping.targetId);
    if (!source || !target) throw new Error(
      "Kevin correspondence references missing joint " + mapping.sourceId + " -> " + mapping.targetId,
    );
    const sourceParent = source.parent ? sourceByName.get(source.parent) : null;
    const sourceParentTargetId = source.parent ? sourceToTarget.get(source.parent) ?? null : null;
    const sourceBoneLength = sourceParent
      ? distance3(source.position, sourceParent.position) : null;
    let targetCursor = target;
    let targetParentHelperPath = [];
    let targetBoneLength = 0;
    let nearestMappedTargetAncestorId = null;
    // Only traverse target-only helpers when the source has a mapped parent.
    // Otherwise a target root is not a helper substitute for an unmapped source root.
    if (sourceParentTargetId) while (targetCursor.parentId) {
      const parent = targetById.get(targetCursor.parentId);
      if (!parent) break;
      targetBoneLength += distance3(targetCursor.restWorldPosition, parent.restWorldPosition);
      if (targetToSource.has(parent.id)) {
        nearestMappedTargetAncestorId = parent.id;
        break;
      }
      targetParentHelperPath.push(parent.id);
      targetCursor = parent;
    }
    const targetDirectParent = target.parentId ? targetById.get(target.parentId) : null;
    const targetDirectBoneLength = targetDirectParent
      ? distance3(target.restWorldPosition, targetDirectParent.restWorldPosition) : null;
    const targetParentMappedSourceId = nearestMappedTargetAncestorId
      ? targetToSource.get(nearestMappedTargetAncestorId) : null;
    let parentCorrespondence = "matched";
    if (source.parent === null && target.parentId === null) parentCorrespondence = "matched-root";
    else if (!sourceParentTargetId) parentCorrespondence = "source-parent-unmapped";
    else if (sourceParentTargetId !== nearestMappedTargetAncestorId)
      parentCorrespondence = "parent-mismatch";
    else if (targetParentHelperPath.length)
      parentCorrespondence = "matched-through-target-helper";
    const calibration = calibrationByTarget.get(mapping.targetId);
    const sourceFrame = sourceFramesById.get(mapping.sourceId);
    return {
      sourceId: mapping.sourceId,
      targetId: mapping.targetId,
      sourceParentId: source.parent,
      targetParentId: target.parentId,
      sourceParentMappedTargetId: sourceParentTargetId,
      targetParentMappedSourceId,
      targetParentMappedTargetId: nearestMappedTargetAncestorId,
      targetParentHelperPath,
      parentCorrespondence,
      sourceRestWorldPosition: source.position,
      targetRestWorldPosition: target.restWorldPosition,
      sourceRestWorldRotation: source.rotation,
      targetRestWorldRotation: target.restWorldRotation,
      sourceShaftWorld: sourceFrame?.shaftWorld ?? null,
      sourceSecondaryWorld: sourceFrame?.secondaryWorld ?? null,
      targetShaftWorld: target.shaftWorld,
      targetSecondaryWorld: target.secondaryWorld,
      sourceBoneLengthMeters: sourceBoneLength,
      targetBoneLengthMeters: nearestMappedTargetAncestorId ? targetBoneLength : null,
      targetDirectBoneLengthMeters: targetDirectBoneLength,
      targetToSourceBoneLengthRatio: sourceBoneLength > 1e-9 && nearestMappedTargetAncestorId
        ? targetBoneLength / sourceBoneLength : null,
      targetDirectToSourceBoneLengthRatio: sourceBoneLength > 1e-9 && targetDirectBoneLength !== null
        ? targetDirectBoneLength / sourceBoneLength : null,
      sourceAnatomicalFrameWorld: calibration?.sourceAnatomicalFrameWorld ?? null,
      targetAnatomicalFrameWorld: calibration?.targetAnatomicalFrameWorld ?? null,
      sourceAnatomicalTransferFrame: calibration ? {
        sourceFrameWorld: calibration.sourceAnatomicalFrameWorld,
        inverseTargetFrameWorld: inverseQuat(calibration.targetAnatomicalFrameWorld),
      } : null,
      restRelativeFrameConversionQuaternion: calibration?.frameConversion ?? null,
      mappingConfidence: parentCorrespondence === "matched" ||
        parentCorrespondence === "matched-root" ||
        parentCorrespondence === "matched-through-target-helper"
        ? "explicit-semantic-map-and-effective-parent-match"
        : "explicit-semantic-map; hierarchy-difference-requires-review",
    };
  });
  const mapped = new Set(mappings.map(mapping => mapping.sourceId));
  const sourceOnly = sourceBones.filter(joint => !mapped.has(joint.name)).map(joint => ({
    sourceId: joint.name,
    sourceParentId: joint.parent,
    reason: SOURCE_ONLY_REASONS[joint.name] ?? "unmapped source node; classify from source semantics",
  }));
  const targetHelperUsers = new Map();
  for (const joint of joints) for (const helperId of joint.targetParentHelperPath) {
    const users = targetHelperUsers.get(helperId) ?? [];
    users.push(joint.sourceId);
    targetHelperUsers.set(helperId, users);
  }
  return {
    sourceJointCount: sourceBones.length,
    mappedJointCount: joints.length,
    unmappedSourceJointCount: sourceOnly.length,
    parentMismatchCount: joints.filter(joint =>
      joint.parentCorrespondence === "parent-mismatch").length,
    sourceParentUnmappedCount: joints.filter(joint =>
      joint.parentCorrespondence === "source-parent-unmapped").length,
    targetParentHelperMappingCount: joints.filter(joint =>
      joint.targetParentHelperPath.length > 0).length,
    targetOnlyParentHelpers: [...targetHelperUsers].map(([id, usedBySourceJoints]) => ({
      id, usedBySourceJoints,
    })),
    joints,
    sourceOnly,
  };
}

/** Measure source-vs-target residuals at a synchronized timestamp after the production FK pose is applied. */
export function measureKevinRetargetSample({
  timeSeconds, sourceCurrent, targetCurrent, sourceRest, targetRest,
  mappings, profile,
}) {
  const sourceByName = new Map(sourceCurrent.map(joint => [joint.id, joint]));
  const targetById = new Map(targetCurrent.map(joint => [joint.id, joint]));
  const sourceRestByName = new Map(sourceRest.map(joint => [joint.name, joint]));
  const targetRestById = new Map(targetRest.map(joint => [joint.id, joint]));
  const targetToSource = new Map(mappings.map(mapping => [mapping.targetId, mapping.sourceId]));
  const calibrationByTarget = new Map(
    (profile?.calibrations ?? []).map(calibration => [calibration.targetId, calibration]),
  );
  const sourcePelvis = sourceByName.get("B-hips");
  const pelvisMapping = mappings.find(mapping => mapping.sourceId === "B-hips");
  const targetPelvis = pelvisMapping ? targetById.get(pelvisMapping.targetId) : null;
  if (!sourcePelvis || !targetPelvis) throw new Error("Kevin sample is missing mapped pelvis");
  const joints = mappings.map(mapping => {
    const source = sourceByName.get(mapping.sourceId);
    const target = targetById.get(mapping.targetId);
    const sourceBind = sourceRestByName.get(mapping.sourceId);
    const targetBind = targetRestById.get(mapping.targetId);
    const calibration = calibrationByTarget.get(mapping.targetId);
    if (!source || !target || !sourceBind || !targetBind || !calibration)
      throw new Error("Kevin sample is missing mapped pose data " + mapping.sourceId);
    const sourceDelta = multiplyQuat(
      source.rotation, inverseQuat(sourceBind.rotation),
    );
    // Match retargetWorldPose(..., "source-anatomical") exactly:
    // Qtarget = QsourceMotion * Fsource * inverse(Ftarget) * QtargetRest.
    const expectedTargetWorld = normalizeQuat(multiplyQuat(
      multiplyQuat(
        multiplyQuat(sourceDelta, calibration.sourceAnatomicalFrameWorld),
        inverseQuat(calibration.targetAnatomicalFrameWorld),
      ),
      targetBind.restWorldRotation,
    ));
    const angularResidualDegrees = expectedTargetWorld
      ? quaternionAngleDegrees(expectedTargetWorld, target.rotation) : null;
    const sourceRelativeToPelvis = subtract3(source.position, sourcePelvis.position);
    const targetRelativeToPelvis = subtract3(target.position, targetPelvis.position);
    const endpointResidualMeters = distance3(
      sourceRelativeToPelvis, targetRelativeToPelvis,
    );
    const sourceParent = sourceBind.parent ? sourceByName.get(sourceBind.parent) : null;
    let targetParentBind = sourceParent && targetBind.parentId
      ? targetRestById.get(targetBind.parentId) : null;
    const targetParentHelperPath = [];
    while (targetParentBind && !targetToSource.has(targetParentBind.id)) {
      targetParentHelperPath.push(targetParentBind.id);
      targetParentBind = targetParentBind.parentId
        ? targetRestById.get(targetParentBind.parentId) : null;
    }
    const targetParent = targetParentBind
      ? targetById.get(targetParentBind.id) : null;
    let boneDirectionResidualDegrees = null;
    if (sourceParent && targetParent) {
      // Compare equivalent mapped segments. The target may insert non-deforming
      // palm/foot helpers between a mapped wrist/ankle and its child.
      const sourceDirection = normalize3(subtract3(source.position, sourceParent.position));
      const targetDirection = normalize3(subtract3(target.position, targetParent.position));
      if (sourceDirection && targetDirection) {
        const cosine = Math.max(-1, Math.min(1, dot3(sourceDirection, targetDirection)));
        boneDirectionResidualDegrees = Math.acos(cosine) * 180 / Math.PI;
      }
    }
    return {
      sourceId: mapping.sourceId,
      targetId: mapping.targetId,
      region: classifyKevinRegion(mapping.sourceId),
      angularResidualDegrees,
      endpointResidualMeters,
      boneDirectionResidualDegrees,
    };
  });
  return { timeSeconds, joints };
}


function rotateVectorByQuaternion(vector, quaternion) {
  const q = normalizeQuat(quaternion);
  if (!q) return null;
  const pure = [vector[0], vector[1], vector[2], 0];
  const rotated = multiplyQuat(multiplyQuat(q, pure), inverseQuat(q));
  return rotated.slice(0, 3);
}
function add3(a, b) { return [a[0]+b[0], a[1]+b[1], a[2]+b[2]]; }
function scale3(v, s) { return [v[0]*s, v[1]*s, v[2]*s]; }

/**
 * Independently decomposes static rest-pose/morphology offsets from animated
 * motion. It compares motion expressed in each rig's independently calibrated
 * anatomical frame; it never predicts a target pose with the production
 * retargetWorldPose equation.
 */
function buildRetargetedTargetRestPose(targetRest, mappings, profile) {
  const byId = new Map(targetRest.map(joint => [joint.id, joint]));
  const targetToSource = new Map(mappings.map(mapping => [mapping.targetId, mapping.sourceId]));
  const calibrations = new Map((profile?.calibrations ?? [])
    .map(entry => [entry.targetId, entry]));
  const result = new Map();
  const pending = new Set(byId.keys());
  while (pending.size) {
    let progressed = false;
    for (const id of [...pending]) {
      const joint = byId.get(id);
      const parent = joint.parentId ? byId.get(joint.parentId) : null;
      if (joint.parentId && !parent) throw new Error("Target rest pose has missing parent " + joint.parentId);
      if (parent && !result.has(parent.id)) continue;
      let position = joint.restWorldPosition;
      let rotation = joint.restWorldRotation;
      if (parent) {
        const parentRetargeted = result.get(parent.id);
        const parentRestInverse = inverseQuat(parent.restWorldRotation);
        const localPosition = rotateVectorByQuaternion(
          subtract3(joint.restWorldPosition, parent.restWorldPosition), parentRestInverse);
        const localRotation = multiplyQuat(parentRestInverse, joint.restWorldRotation);
        position = add3(parentRetargeted.position,
          rotateVectorByQuaternion(localPosition, parentRetargeted.rotation));
        rotation = multiplyQuat(parentRetargeted.rotation, localRotation);
      }
      const frame = calibrations.get(id);
      if (frame) {
        rotation = multiplyQuat(
          multiplyQuat(frame.sourceAnatomicalFrameWorld,
            inverseQuat(frame.targetAnatomicalFrameWorld)),
          joint.restWorldRotation);
      } else if (targetToSource.has(id)) {
        throw new Error("Target rest pose is missing retarget calibration " + id);
      }
      result.set(id, {
        position: position.slice(),
        rotation: normalizeQuat(rotation),
      });
      pending.delete(id);
      progressed = true;
    }
    if (!progressed) throw new Error("Target rest pose hierarchy is cyclic or disconnected");
  }
  return result;
}

/**
 * Independent motion decomposition. The target reference is its retargeted
 * source-rest pose, not the unretargeted graph bind pose; this prevents static
 * anatomical-axis corrections from being misreported as animated error.
 */
export function measureKevinRestMotionDecomposition({
  timeSeconds, sourceCurrent, targetCurrent, sourceRest, targetRest,
  mappings, profile,
}) {
  const sourceNow = new Map(sourceCurrent.map(joint => [joint.id, joint]));
  const targetNow = new Map(targetCurrent.map(joint => [joint.id, joint]));
  const sourceBind = new Map(sourceRest.map(joint => [joint.name, joint]));
  const targetBind = new Map(targetRest.map(joint => [joint.id, joint]));
  const targetToSource = new Map(mappings.map(mapping => [mapping.targetId, mapping.sourceId]));
  const targetRetargetedRest = buildRetargetedTargetRestPose(targetRest, mappings, profile);
  const pelvisMapping = mappings.find(mapping => mapping.sourceId === "B-hips");
  if (!pelvisMapping) throw new Error("Kevin decomposition requires mapped B-hips");
  const sourcePelvisBind = sourceBind.get("B-hips");
  const sourcePelvisNow = sourceNow.get("B-hips");
  const targetPelvisNow = targetNow.get(pelvisMapping.targetId);
  const targetPelvisRetargetedRest = targetRetargetedRest.get(pelvisMapping.targetId);
  if (!sourcePelvisBind || !sourcePelvisNow || !targetPelvisNow || !targetPelvisRetargetedRest)
    throw new Error("Kevin decomposition is missing pelvis pose data");

  const sourcePelvisDelta = subtract3(sourcePelvisNow.position, sourcePelvisBind.position);
  const targetPelvisDelta = subtract3(targetPelvisNow.position, targetPelvisRetargetedRest.position);
  const pelvisRootTranslationMotionResidualMeters = distance3(sourcePelvisDelta, targetPelvisDelta);

  const joints = mappings.map(mapping => {
    const s = sourceNow.get(mapping.sourceId), t = targetNow.get(mapping.targetId);
    const sr = sourceBind.get(mapping.sourceId), tr = targetBind.get(mapping.targetId);
    const targetRestPose = targetRetargetedRest.get(mapping.targetId);
    if (!s || !t || !sr || !tr || !targetRestPose)
      throw new Error("Kevin decomposition is missing mapped pose " + mapping.sourceId);

    const sourceRestRelative = subtract3(sr.position, sourcePelvisBind.position);
    const targetRestRelative = subtract3(
      targetRestPose.position, targetPelvisRetargetedRest.position);
    const restPositionResidualMeters = distance3(sourceRestRelative, targetRestRelative);

    const sourceCurrentRelative = subtract3(s.position, sourcePelvisNow.position);
    const targetCurrentRelative = subtract3(t.position, targetPelvisNow.position);
    const sourceMotionWorldPosition = subtract3(sourceCurrentRelative, sourceRestRelative);
    const targetMotionWorldPosition = subtract3(targetCurrentRelative, targetRestRelative);
    const animatedPositionMotionResidualMeters = distance3(
      sourceMotionWorldPosition, targetMotionWorldPosition);

    const sourceMotionWorld = multiplyQuat(s.rotation, inverseQuat(sr.rotation));
    const targetMotionWorld = multiplyQuat(t.rotation, inverseQuat(targetRestPose.rotation));
    const animatedAngularMotionResidualDegrees = quaternionAngleDegrees(
      sourceMotionWorld, targetMotionWorld);
    const restWorldRotationResidualDegrees = quaternionAngleDegrees(
      sr.rotation, targetRestPose.rotation);
    const retargetRestAlignmentCorrectionDegrees = quaternionAngleDegrees(
      tr.restWorldRotation, targetRestPose.rotation);

    const sourceParent = sr.parent ? sourceBind.get(sr.parent) : null;
    let targetParent = tr.parentId ? targetBind.get(tr.parentId) : null;
    while (targetParent && !targetToSource.has(targetParent.id))
      targetParent = targetParent.parentId ? targetBind.get(targetParent.parentId) : null;
    const targetParentRestPose = targetParent
      ? targetRetargetedRest.get(targetParent.id) : null;
    const sourceSegmentLengthMeters = sourceParent
      ? distance3(sr.position, sourceParent.position) : null;
    const targetSegmentLengthMeters = targetParentRestPose
      ? distance3(targetRestPose.position, targetParentRestPose.position) : null;
    const segmentLengthRatio = sourceSegmentLengthMeters > 1e-9 && targetSegmentLengthMeters !== null
      ? targetSegmentLengthMeters / sourceSegmentLengthMeters : null;
    const sourceNormalizedMotion = sourceSegmentLengthMeters > 1e-9
      ? scale3(sourceMotionWorldPosition, 1 / sourceSegmentLengthMeters) : null;
    const targetNormalizedMotion = targetSegmentLengthMeters > 1e-9
      ? scale3(targetMotionWorldPosition, 1 / targetSegmentLengthMeters) : null;
    const normalizedAnimatedPositionMotionResidual = sourceNormalizedMotion && targetNormalizedMotion
      ? distance3(sourceNormalizedMotion, targetNormalizedMotion) : null;

    return {
      sourceId: mapping.sourceId,
      targetId: mapping.targetId,
      region: classifyKevinRegion(mapping.sourceId),
      sourceRestWorldPosition: sr.position,
      targetGraphRestWorldPosition: tr.restWorldPosition,
      targetRetargetedRestWorldPosition: targetRestPose.position,
      sourceRestWorldRotation: sr.rotation,
      targetGraphRestWorldRotation: tr.restWorldRotation,
      targetRetargetedRestWorldRotation: targetRestPose.rotation,
      restPositionResidualMeters,
      restWorldRotationResidualDegrees,
      retargetRestAlignmentCorrectionDegrees,
      sourceMotionDeltaWorld: sourceMotionWorld,
      targetMotionDeltaWorld: targetMotionWorld,
      animatedAngularMotionResidualDegrees,
      sourcePelvisRelativeMotionMeters: sourceMotionWorldPosition,
      targetPelvisRelativeMotionMeters: targetMotionWorldPosition,
      animatedPositionMotionResidualMeters,
      normalizedAnimatedPositionMotionResidual,
      sourceSegmentLengthMeters,
      targetSegmentLengthMeters,
      segmentLengthRatio,
      sourceCurrentWorldPosition: s.position,
      targetCurrentWorldPosition: t.position,
      sourceCurrentWorldRotation: s.rotation,
      targetCurrentWorldRotation: t.rotation,
      parentCorrespondence: sourceParent && targetParent &&
        targetToSource.get(targetParent.id) === sr.parent
          ? "matched" : sourceParent ? "requires-review" : "root-or-unmapped-parent",
    };
  });
  return {
    timeSeconds,
    pelvisRootTranslationMotionResidualMeters,
    joints,
  };
}

/** Preserve worst local failures; never average a bad joint away. */
function summarizeResidualValues(values) {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
  if (!sorted.length) return {
    count: 0, minimum: null, mean: null, median: null, p95: null, maximum: null,
  };
  const quantile = p => {
    const position = (sorted.length - 1) * p;
    const lower = Math.floor(position);
    const upper = Math.ceil(position);
    const fraction = position - lower;
    return sorted[lower] * (1 - fraction) + sorted[upper] * fraction;
  };
  return {
    count: sorted.length,
    minimum: sorted[0],
    mean: sorted.reduce((sum, value) => sum + value, 0) / sorted.length,
    median: quantile(0.5),
    p95: quantile(0.95),
    maximum: sorted[sorted.length - 1],
  };
}


/** Capture source prop-helper transforms in the deforming hand's local frame. */
export function measureKevinHandPropSample({ timeSeconds, sourceBones }) {
  const bones = new Map(sourceBones.map(bone => [bone.id, bone]));
  const hands = [
    { side: "L", handId: "B-hand.L", propId: "B-handProp.L" },
    { side: "R", handId: "B-hand.R", propId: "B-handProp.R" },
  ];
  const helpers = [];
  for (const { side, handId, propId } of hands) {
    const hand = bones.get(handId);
    const prop = bones.get(propId);
    if (!hand || !prop) {
      helpers.push({ side, available: false, missing: [!hand ? handId : null, !prop ? propId : null].filter(Boolean) });
      continue;
    }
    const inverseHandRotation = inverseQuat(hand.rotation);
    const relativePositionMeters = rotateVectorByQuaternion(
      subtract3(prop.position, hand.position), inverseHandRotation);
    const relativeRotation = normalizeQuat(multiplyQuat(
      inverseHandRotation, prop.rotation));
    if (!relativePositionMeters || !relativeRotation)
      throw new Error("Invalid source hand-prop transform for side " + side);
    helpers.push({
      side,
      available: true,
      handId,
      propId,
      sourceParentId: prop.parentId ?? null,
      handWorldPosition: hand.position,
      handWorldRotation: hand.rotation,
      propWorldPosition: prop.position,
      propWorldRotation: prop.rotation,
      handLocalPositionMeters: relativePositionMeters,
      handLocalRotation: relativeRotation,
    });
  }
  return { timeSeconds, helpers };
}


/**
 * Compare source B-handProp frames against the real target primary-grip socket.
 * Kevin .R is Trilok semantic left and .L is semantic right (mirrored naming).
 * Both frames are expressed in their mapped wrist's local coordinates.
 */
export function measureKevinGripFrameCorrespondence({ sourceSample, targetFrames }) {
  const targetBySide = new Map(targetFrames.map(frame => [frame.targetSide, frame]));
  const results = sourceSample.helpers.map(source => {
    const targetSide = source.side === "R" ? "left" : "right";
    const target = targetBySide.get(targetSide);
    if (!source.available || !target) return {
      sourceSide: source.side, targetSide, available: false,
      reason: !source.available ? "source-prop-helper-unavailable" : "target-primary-grip-socket-unavailable",
    };
    const wristInverse = inverseQuat(target.wristWorldRotation);
    const socketWorldPosition = add3(target.palmWorldPosition,
      rotateVectorByQuaternion(target.socketLocalPosition, target.palmWorldRotation));
    const socketWorldRotation = normalizeQuat(multiplyQuat(
      target.palmWorldRotation, target.socketLocalRotation));
    const targetLocalPosition = rotateVectorByQuaternion(
      subtract3(socketWorldPosition, target.wristWorldPosition), wristInverse);
    const targetLocalRotation = normalizeQuat(multiplyQuat(wristInverse, socketWorldRotation));
    // The two wrist rigs do not share a local anatomical basis. Convert the
    // source hand-local prop transform through the *current* world wrist
    // frames before comparing; raw local XYZ/quaternions are not comparable.
    const sourceToTargetLocalRotation = normalizeQuat(multiplyQuat(
      wristInverse, source.handWorldRotation));
    const sourceLocalPositionInTargetFrame = rotateVectorByQuaternion(
      source.handLocalPositionMeters, sourceToTargetLocalRotation);
    // handLocalRotation is the prop's orientation in the source hand frame.
    // Express that orientation in target-wrist coordinates by left-multiplying
    // the source-hand-to-target-wrist frame conversion; conjugation would
    // transform a rotation operator, not the prop's orientation.
    const sourceLocalRotationInTargetFrame = normalizeQuat(multiplyQuat(
      sourceToTargetLocalRotation, source.handLocalRotation));
    if (!targetLocalPosition || !targetLocalRotation ||
      !sourceLocalPositionInTargetFrame || !sourceLocalRotationInTargetFrame)
      throw new Error("Invalid source/target primary-grip frame for " + targetSide);
    return {
      sourceSide: source.side, targetSide, available: true,
      sourceHandId: source.handId, sourcePropId: source.propId,
      targetWristId: target.wristId, targetPalmId: target.palmId,
      targetSocketId: target.socketId,
      sourceParentId: source.sourceParentId,
      sourceLocalPositionMeters: source.handLocalPositionMeters,
      sourceLocalPositionInTargetFrameMeters: sourceLocalPositionInTargetFrame,
      targetLocalPositionMeters: targetLocalPosition,
      positionResidualMeters: distance3(sourceLocalPositionInTargetFrame, targetLocalPosition),
      sourceLocalRotation: source.handLocalRotation,
      sourceLocalRotationInTargetFrame: sourceLocalRotationInTargetFrame,
      targetLocalRotation,
      orientationResidualDegrees: quaternionAngleDegrees(
        sourceLocalRotationInTargetFrame, targetLocalRotation),
    };
  });
  return { timeSeconds: sourceSample.timeSeconds, hands: results };
}

/** Preserve each hand's full residual distribution and worst clip/time. */
export function summarizeKevinGripFrameCorrespondence(samples) {
  return Object.fromEntries(["left", "right"].map(targetSide => {
    const values = samples.flatMap(sample => sample.hands.filter(
      hand => hand.targetSide === targetSide && hand.available));
    if (!values.length) return [targetSide, { available: false, sampleCount: 0 }];
    const distribution = field => summarizeResidualValues(values.map(value => value[field]));
    const worst = field => values.reduce((best, value) =>
      !best || value[field] > best[field] ? value : best, null);
    return [targetSide, {
      available: true,
      sampleCount: values.length,
      positionResidualMeters: distribution("positionResidualMeters"),
      orientationResidualDegrees: distribution("orientationResidualDegrees"),
      worstPosition: worst("positionResidualMeters"),
      worstOrientation: worst("orientationResidualDegrees"),
    }];
  }));
}

/** Compact prop-helper trajectories while preserving axis ranges and orientation drift. */
export function summarizeKevinHandPropSamples(samples) {
  const sides = ["L", "R"];
  return Object.fromEntries(sides.map(side => {
    const values = samples.flatMap(sample => sample.helpers.filter(
      helper => helper.side === side && helper.available));
    if (!values.length) return [side, { sampleCount: 0, available: false }];
    const first = values[0].handLocalRotation;
    const axes = ["x", "y", "z"];
    const position = Object.fromEntries(axes.map((axis, index) => {
      const series = values.map(value => value.handLocalPositionMeters[index]);
      return [axis, { minimum: Math.min(...series), maximum: Math.max(...series) }];
    }));
    const orientationDriftDegrees = values.map(value =>
      quaternionAngleDegrees(first, value.handLocalRotation));
    return [side, {
      sampleCount: values.length,
      available: true,
      sourceParentId: values[0].sourceParentId,
      handLocalPositionMeters: position,
      handLocalOrientationDriftDegrees: {
        maximum: Math.max(...orientationDriftDegrees),
        mean: orientationDriftDegrees.reduce((sum, value) => sum + value, 0) / orientationDriftDegrees.length,
      },
      firstHandLocalPositionMeters: values[0].handLocalPositionMeters,
      lastHandLocalPositionMeters: values.at(-1).handLocalPositionMeters,
    }];
  }));
}

const KEVIN_MOTION_DECOMPOSITION_METRICS = [
  "restPositionResidualMeters",
  "restWorldRotationResidualDegrees",
  "retargetRestAlignmentCorrectionDegrees",
  "animatedAngularMotionResidualDegrees",
  "animatedPositionMotionResidualMeters",
  "normalizedAnimatedPositionMotionResidual",
  "sourceSegmentLengthMeters",
  "targetSegmentLengthMeters",
  "segmentLengthRatio",
];

/**
 * Compact the independent rest/motion audit without discarding distributions
 * or worst cases. Raw per-sample transforms are intentionally not serialized.
 */
export function summarizeKevinRestMotionDecomposition(samples) {
  const makeValues = () => Object.fromEntries(
    KEVIN_MOTION_DECOMPOSITION_METRICS.map(field => [field, []]),
  );
  const makeBucket = () => ({
    sampleCount: 0,
    values: makeValues(),
    worst: Object.fromEntries(
      KEVIN_MOTION_DECOMPOSITION_METRICS.map(field => [field, null]),
    ),
  });
  const overall = makeBucket();
  const regions = new Map();
  const joints = new Map();
  const parentCorrespondenceCounts = {};
  const pelvisRootTranslationValues = [];
  let jointSampleCount = 0;
  const collect = (bucket, joint, timeSeconds) => {
    bucket.sampleCount++;
    for (const field of KEVIN_MOTION_DECOMPOSITION_METRICS) {
      const value = joint[field];
      if (!Number.isFinite(value)) continue;
      bucket.values[field].push(value);
      const previous = bucket.worst[field];
      if (!previous || Math.abs(value - (field === "segmentLengthRatio" ? 1 : 0))
          > Math.abs(previous.value - (field === "segmentLengthRatio" ? 1 : 0))) {
        bucket.worst[field] = {
          value,
          sourceId: joint.sourceId,
          targetId: joint.targetId,
          region: joint.region,
          timeSeconds,
        };
      }
    }
  };
  for (const sample of samples) {
    if (Number.isFinite(sample.pelvisRootTranslationMotionResidualMeters)) {
      pelvisRootTranslationValues.push(sample.pelvisRootTranslationMotionResidualMeters);
    }
    for (const joint of sample.joints ?? []) {
      jointSampleCount++;
      collect(overall, joint, sample.timeSeconds);
      const region = regions.get(joint.region) ?? makeBucket();
      collect(region, joint, sample.timeSeconds);
      regions.set(joint.region, region);
      const key = joint.sourceId + " -> " + joint.targetId;
      const perJoint = joints.get(key) ?? {
        sourceId: joint.sourceId,
        targetId: joint.targetId,
        region: joint.region,
        ...makeBucket(),
      };
      collect(perJoint, joint, sample.timeSeconds);
      joints.set(key, perJoint);
      const correspondence = joint.parentCorrespondence ?? "unknown";
      parentCorrespondenceCounts[correspondence] =
        (parentCorrespondenceCounts[correspondence] ?? 0) + 1;
    }
  }
  const distributions = values => Object.fromEntries(
    KEVIN_MOTION_DECOMPOSITION_METRICS.map(field => [
      field, summarizeResidualValues(values[field]),
    ]),
  );
  const summarizeBucket = bucket => ({
    jointSampleCount: bucket.sampleCount,
    ...distributions(bucket.values),
    worst: bucket.worst,
  });
  const worstSamples = Object.fromEntries(
    KEVIN_MOTION_DECOMPOSITION_METRICS.map(field => [
      field,
      [...joints.values()]
        .map(bucket => bucket.worst[field])
        .filter(Boolean)
        .sort((a, b) => Math.abs(b.value - (field === "segmentLengthRatio" ? 1 : 0))
          - Math.abs(a.value - (field === "segmentLengthRatio" ? 1 : 0)))
        .slice(0, 10),
    ]),
  );
  return {
    sampleCount: samples.length,
    jointSampleCount,
    pelvisRootTranslationMotionResidualMeters:
      summarizeResidualValues(pelvisRootTranslationValues),
    parentCorrespondenceCounts,
    overall: distributions(overall.values),
    byRegion: Object.fromEntries([...regions].map(([name, bucket]) => [
      name, summarizeBucket(bucket),
    ])),
    byJoint: Object.fromEntries([...joints].map(([key, bucket]) => [
      key, summarizeBucket(bucket),
    ])),
    worstSamples,
  };
}

/** Preserve worst local failures and full distributions; never average a bad joint away. */
export function summarizeKevinRetargetSamples(samples) {
  const regions = new Map();
  const joints = new Map();
  const allValues = {
    angularResidualDegrees: [],
    endpointResidualMeters: [],
    boneDirectionResidualDegrees: [],
  };
  let jointsWithMissingBoneDirection = 0;
  const collect = (bucket, joint, timeSeconds) => {
    bucket.sampleCount++;
    for (const [field, value] of [
      ["angularResidualDegrees", joint.angularResidualDegrees],
      ["endpointResidualMeters", joint.endpointResidualMeters],
      ["boneDirectionResidualDegrees", joint.boneDirectionResidualDegrees],
    ]) {
      if (Number.isFinite(value)) {
        bucket.values[field].push(value);
        if (value >= bucket.worst[field].value) {
          bucket.worst[field] = {
            value, sourceId: joint.sourceId, targetId: joint.targetId, timeSeconds,
          };
        }
      }
    }
  };
  for (const sample of samples) {
    for (const joint of sample.joints) {
      const region = regions.get(joint.region) ?? {
        sampleCount: 0,
        values: {
          angularResidualDegrees: [],
          endpointResidualMeters: [],
          boneDirectionResidualDegrees: [],
        },
        worst: {
          angularResidualDegrees: { value: 0, sourceId: null, targetId: null, timeSeconds: null },
          endpointResidualMeters: { value: 0, sourceId: null, targetId: null, timeSeconds: null },
          boneDirectionResidualDegrees: { value: 0, sourceId: null, targetId: null, timeSeconds: null },
        },
      };
      const jointKey = joint.sourceId + " -> " + joint.targetId;
      const perJoint = joints.get(jointKey) ?? {
        sourceId: joint.sourceId,
        targetId: joint.targetId,
        region: joint.region,
        sampleCount: 0,
        values: {
          angularResidualDegrees: [],
          endpointResidualMeters: [],
          boneDirectionResidualDegrees: [],
        },
        worst: {
          angularResidualDegrees: { value: 0, timeSeconds: null },
          endpointResidualMeters: { value: 0, timeSeconds: null },
          boneDirectionResidualDegrees: { value: 0, timeSeconds: null },
        },
      };
      collect(region, joint, sample.timeSeconds);
      collect(perJoint, joint, sample.timeSeconds);
      if (!Number.isFinite(joint.boneDirectionResidualDegrees)) {
        jointsWithMissingBoneDirection++;
      }
      for (const field of Object.keys(allValues)) {
        const value = joint[field];
        if (Number.isFinite(value)) allValues[field].push(value);
      }
      regions.set(joint.region, region);
      joints.set(jointKey, perJoint);
    }
  }
  const distributions = values => ({
    angularResidualDegrees: summarizeResidualValues(values.angularResidualDegrees),
    endpointResidualMeters: summarizeResidualValues(values.endpointResidualMeters),
    boneDirectionResidualDegrees: summarizeResidualValues(values.boneDirectionResidualDegrees),
  });
  const byRegion = Object.fromEntries([...regions].map(([name, bucket]) => [name, {
    jointSampleCount: bucket.sampleCount,
    ...distributions(bucket.values),
    worstAngularJoint: bucket.worst.angularResidualDegrees.sourceId !== null
      ? { sourceId: bucket.worst.angularResidualDegrees.sourceId,
          targetId: bucket.worst.angularResidualDegrees.targetId,
          timeSeconds: bucket.worst.angularResidualDegrees.timeSeconds } : null,
    worstEndpointJoint: bucket.worst.endpointResidualMeters.sourceId !== null
      ? { sourceId: bucket.worst.endpointResidualMeters.sourceId,
          targetId: bucket.worst.endpointResidualMeters.targetId,
          timeSeconds: bucket.worst.endpointResidualMeters.timeSeconds } : null,
    worstBoneDirectionJoint: bucket.worst.boneDirectionResidualDegrees.sourceId !== null
      ? { sourceId: bucket.worst.boneDirectionResidualDegrees.sourceId,
          targetId: bucket.worst.boneDirectionResidualDegrees.targetId,
          timeSeconds: bucket.worst.boneDirectionResidualDegrees.timeSeconds } : null,
  }]));
  const byJoint = Object.fromEntries([...joints].map(([key, bucket]) => [key, {
    sourceId: bucket.sourceId,
    targetId: bucket.targetId,
    region: bucket.region,
    sampleCount: bucket.sampleCount,
    ...distributions(bucket.values),
    worst: {
      angularResidualDegrees: bucket.worst.angularResidualDegrees.sourceId !== null
        ? bucket.worst.angularResidualDegrees : null,
      endpointResidualMeters: bucket.worst.endpointResidualMeters.sourceId !== null
        ? bucket.worst.endpointResidualMeters : null,
      boneDirectionResidualDegrees: bucket.worst.boneDirectionResidualDegrees.sourceId !== null
        ? bucket.worst.boneDirectionResidualDegrees : null,
    },
  }]));
  return {
    sampleCount: samples.length,
    maximumAngularResidualDegrees: allValues.angularResidualDegrees.length
      ? Math.max(...allValues.angularResidualDegrees) : 0,
    maximumEndpointResidualMeters: allValues.endpointResidualMeters.length
      ? Math.max(...allValues.endpointResidualMeters) : 0,
    maximumBoneDirectionResidualDegrees: allValues.boneDirectionResidualDegrees.length
      ? Math.max(...allValues.boneDirectionResidualDegrees) : 0,
    jointsWithMissingBoneDirection,
    overall: distributions(allValues),
    byRegion,
    byJoint,
  };
}
