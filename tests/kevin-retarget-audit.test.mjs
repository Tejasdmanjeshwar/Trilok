import { describe, expect, it } from "vitest";
import {
  buildKevinJointCorrespondenceReport,
  inspectKevinAnimationTracks,
  measureKevinRetargetSample,
  measureKevinRestMotionDecomposition,
  measureKevinHandPropSample,
  summarizeKevinHandPropSamples,
  measureKevinGripFrameCorrespondence,
  summarizeKevinGripFrameCorrespondence,
  summarizeKevinRestMotionDecomposition,
  summarizeKevinRetargetSamples,
} from "../scripts/lib/kevin-retarget-audit.mjs";
import {
  createRetargetProfile,
  retargetWorldPose,
} from "../packages/character-core/src/retargeting.ts";

const identityHash = digit => digit.repeat(64);
function InterpolantFactoryMethodLinear() {}
const identity = [0, 0, 0, 1];
const joint = (id, parentId, restWorldPosition,
  shaftWorld = [0, 1, 0], secondaryWorld = [0, 0, 1]) => ({
  id, parentId, restWorldPosition, restWorldRotation: identity,
  shaftWorld, secondaryWorld,


});
const rig = (sha, joints) => ({
  schemaVersion: 1,
  identitySha256: identityHash(sha),
  coordinates: "trilok-y-up-z-forward-meters",
  joints,
});

describe("Kevin rest-motion decomposition", () => {
  it("separates rest-pose offsets from independently measured animated motion", () => {
    const sourceRest = [
      { name: "B-root", parent: null, position: [0, 0, 0], rotation: identity },
      { name: "B-hips", parent: "B-root", position: [0, 1, 0], rotation: identity },
      { name: "B-shoulder.L", parent: "B-hips", position: [-0.2, 1.5, 0], rotation: identity },
      { name: "B-forearm.L", parent: "B-shoulder.L", position: [-0.4, 1.2, 0], rotation: identity },
    ];
    const targetRest = [
      joint("root", null, [0, 0, 0]),
      joint("pelvis", "root", [0, 1, 0]),
      joint("shoulder_left", "pelvis", [-0.25, 1.5, 0]),
      joint("forearm_left", "shoulder_left", [-0.45, 1.2, 0]),
    ];
    const mappings = [
      { sourceId: "B-hips", targetId: "pelvis" },
      { sourceId: "B-shoulder.L", targetId: "shoulder_left" },
      { sourceId: "B-forearm.L", targetId: "forearm_left" },
    ];
    const sourceRig = rig("a", sourceRest.map(value =>
      joint(value.name, value.parent, value.position)));
    const targetRig = rig("b", targetRest);
    const profile = createRetargetProfile(sourceRig, targetRig, mappings);
    const sourceCurrent = [
      { id: "B-hips", position: [0, 1, 0], rotation: identity },
      { id: "B-shoulder.L", position: [-0.2, 1.5, 0], rotation: [0, 0, Math.sin(Math.PI/8), Math.cos(Math.PI/8)] },
      { id: "B-forearm.L", position: [-0.4, 1.2, 0], rotation: [0, 0, Math.sin(Math.PI/8), Math.cos(Math.PI/8)] },
    ];
    const targetCurrent = [
      { id: "pelvis", position: [0, 1, 0], rotation: identity },
      { id: "shoulder_left", position: [-0.25, 1.5, 0], rotation: [0, 0, Math.sin(Math.PI/8), Math.cos(Math.PI/8)] },
      { id: "forearm_left", position: [-0.45, 1.2, 0], rotation: [0, 0, Math.sin(Math.PI/8), Math.cos(Math.PI/8)] },
    ];
    const frames = sourceRig.joints;
    const clean = measureKevinRestMotionDecomposition({
      timeSeconds: 0.5, sourceCurrent, targetCurrent, sourceRest,
      targetRest, sourceFrameJoints: frames, mappings, profile,
    });
    const shoulder = clean.joints.find(value => value.sourceId === "B-shoulder.L");
    expect(shoulder.restPositionResidualMeters).toBeCloseTo(0.05, 8);
    expect(shoulder.animatedAngularMotionResidualDegrees).toBeLessThan(1e-5);
    expect(shoulder.animatedPositionMotionResidualMeters).toBeLessThan(1e-8);

    const defective = measureKevinRestMotionDecomposition({
      timeSeconds: 0.5, sourceCurrent, targetCurrent: targetCurrent.map(value =>
        value.id === "shoulder_left"
          ? { ...value, rotation: [0, 0, Math.sin(Math.PI/4), Math.cos(Math.PI/4)] }
          : value),
      sourceRest, targetRest, mappings, profile,
    });
    const defectiveShoulder = defective.joints.find(value => value.sourceId === "B-shoulder.L");
    expect(defectiveShoulder.restPositionResidualMeters).toBeCloseTo(0.05, 8);
    expect(defectiveShoulder.animatedAngularMotionResidualDegrees).toBeGreaterThan(44.9);

    const summary = summarizeKevinRestMotionDecomposition([clean, defective]);
    expect(summary.sampleCount).toBe(2);
    expect(summary.jointSampleCount).toBe(clean.joints.length + defective.joints.length);
    expect(summary.overall.animatedAngularMotionResidualDegrees.maximum).toBeGreaterThan(44.9);
    expect(summary.byJoint["B-shoulder.L -> shoulder_left"]
      .animatedAngularMotionResidualDegrees.maximum).toBeGreaterThan(44.9);
    expect(summary.worstSamples.animatedAngularMotionResidualDegrees[0].sourceId)
      .toBe("B-shoulder.L");
  });

  it("detects independent wrist/hand/finger and pelvis/foot motion defects", () => {
    const ids = ["B-wrist.R", "B-hand.R", "B-thumb01.R", "B-foot.R"];
    const sourceRest = [{ name: "B-hips", parent: null, position: [0, 1, 0], rotation: identity },
      ...ids.map((name, index) => ({ name, parent: "B-hips",
        position: [index * 0.1, 1.2, 0], rotation: identity }))];
    const targetIds = ["pelvis", "wrist_right", "hand_right", "thumb01_right", "foot_right"];
    const targetRest = targetIds.map((id, index) =>
      joint(id, index === 0 ? null : "pelvis", [index * 0.1, index === 0 ? 1 : 1.2, 0]));
    const mappings = [{ sourceId: "B-hips", targetId: "pelvis" },
      ...ids.map((sourceId, index) => ({ sourceId, targetId: targetIds[index + 1] }))];
    const sourceRig = rig("c", sourceRest.map(value =>
      joint(value.name, value.parent, value.position)));
    const targetRig = rig("d", targetRest);
    const profile = createRetargetProfile(sourceRig, targetRig, mappings);
    const sourceCurrent = sourceRest.map(value => ({ id: value.name,
      position: value.position, rotation: identity }));
    const targetCurrent = targetRest.map(value => ({ id: value.id,
      position: value.restWorldPosition, rotation: identity }));
    const frames = sourceRig.joints;
    for (const targetId of ["wrist_right", "hand_right", "thumb01_right", "foot_right"]) {
      const broken = measureKevinRestMotionDecomposition({
        timeSeconds: 0.25, sourceCurrent, targetCurrent: targetCurrent.map(value =>
          value.id === targetId ? { ...value, rotation: [0, 0, Math.sin(Math.PI/6), Math.cos(Math.PI/6)] } : value),
        sourceRest, targetRest, sourceFrameJoints: frames, mappings, profile,
      });
      const sourceId = mappings.find(value => value.targetId === targetId).sourceId;
      expect(broken.joints.find(value => value.sourceId === sourceId)
        .animatedAngularMotionResidualDegrees).toBeGreaterThan(29.9);
    }
    const pelvisBroken = measureKevinRestMotionDecomposition({
      timeSeconds: 0.25, sourceCurrent, targetCurrent: targetCurrent.map(value =>
        value.id === "pelvis" ? { ...value, position: [0.1, 1, 0] } : value),
      sourceRest, targetRest, sourceFrameJoints: frames, mappings, profile,
    });
    expect(pelvisBroken.pelvisRootTranslationMotionResidualMeters).toBeGreaterThan(0.09);
  });

});

describe("Kevin retarget audit instrumentation", () => {
  it("records source animation channel coverage, interpolation and temporal ranges", () => {
    const tracks = [
      {
        name: "B-hips.position",
        times: new Float32Array([0, 0.5, 1]),
        values: new Float32Array([0, 0, 0, 0, 12, 0, 0, 24, 0]),
        ValueTypeName: "vector",
        constructor: { name: "VectorKeyframeTrack" },
        getValueSize: () => 3,
        getInterpolation: () => InterpolantFactoryMethodLinear,
      },
      {
        name: "B-hand.R.quaternion",
        times: new Float32Array([0, 1]),
        values: new Float32Array([0, 0, 0, 1, 0, 0.7071068, 0, 0.7071068]),
        ValueTypeName: "quaternion",
        constructor: { name: "QuaternionKeyframeTrack" },
        getValueSize: () => 4,
        getInterpolation: () => 2301,
      },
    ];
    const report = inspectKevinAnimationTracks({
      name: "Kevin audit fixture",
      duration: 1,
      tracks,
    });
    expect(report.trackCount).toBe(2);
    expect(report.channelCounts).toEqual({ position: 1, quaternion: 1 });
    expect(report.animatedNodes).toEqual(["B-hand.R", "B-hips"]);
    expect(report.tracks[0]).toMatchObject({
      nodeName: "B-hips",
      channel: "position",
      interpolation: "linear",
      keyCount: 3,
      startTimeSeconds: 0,
      endTimeSeconds: 1,
      maximumVectorDeltaFromFirstTrackUnits: 24,
      finiteValues: true,
    });
    expect(report.tracks[1].maximumAdjacentQuaternionDegrees).toBeCloseTo(90, 3);
  });

  it("classifies parent correspondence and explicitly explains unmapped source helpers", () => {
    const source = [
      { name: "B-root", parent: null, position: [0, 0, 0], rotation: identity },
      { name: "B-hips", parent: "B-root", position: [0, 1, 0], rotation: identity },
      { name: "B-spine", parent: "B-hips", position: [0, 1.2, 0], rotation: identity },
    ];
    const target = [
      joint("root", null, [0, 0, 0]),
      joint("pelvis", "root", [0, 1, 0]),
      joint("spine", "pelvis", [0, 1.2, 0]),
    ];
    const mappings = [
      { sourceId: "B-hips", targetId: "pelvis" },
      { sourceId: "B-spine", targetId: "spine" },
    ];
    const sourceRig = rig("a", source.map(value =>
      joint(value.name, value.parent, value.position)));
    const targetRig = rig("b", target);
    const profile = createRetargetProfile(sourceRig, targetRig, mappings);
    const report = buildKevinJointCorrespondenceReport({
      sourceBones: source,
      sourceFrameJoints: sourceRig.joints,
      targetJoints: target,
      mappings,
      profile,
    });
    expect(report).toMatchObject({
      sourceJointCount: 3,
      mappedJointCount: 2,
      unmappedSourceJointCount: 1,
      parentMismatchCount: 0,
      sourceParentUnmappedCount: 1,
    });
    expect(report.joints[1]).toMatchObject({
      sourceId: "B-spine",
      targetId: "spine",
      parentCorrespondence: "matched",
      sourceShaftWorld: [0, 1, 0],
      targetShaftWorld: [0, 1, 0],
    });
    expect(report.joints[1].sourceBoneLengthMeters).toBeCloseTo(0.2, 12);
    expect(report.joints[1].targetBoneLengthMeters).toBeCloseTo(0.2, 12);
    expect(report.sourceOnly[0]).toMatchObject({
      sourceId: "B-root",
      reason: "actor-root semantics; evaluated separately from deform joints",
    });
  });

  it("matches mapped parent segments through target-only palm helpers", () => {
    const sourceBones = [
      { name: "B-root", parent: null, position: [0, 0, 0], rotation: identity },
      { name: "B-hand", parent: "B-root", position: [0, 0, 0], rotation: identity },
      { name: "B-finger", parent: "B-hand", position: [0, 0.1, 0], rotation: identity },
    ];
    const sourceRig = rig("a", sourceBones.map(value =>
      joint(value.name, value.parent, value.position)));
    const targetRig = rig("b", [
      joint("root", null, [0, 0, 0]),
      joint("wrist", "root", [0, 0, 0]),
      joint("palm", "wrist", [0, 0.04, 0]),
      joint("finger", "palm", [0, 0.1, 0]),
    ]);
    const mappings = [
      { sourceId: "B-hand", targetId: "wrist" },
      { sourceId: "B-finger", targetId: "finger" },
    ];
    const profile = createRetargetProfile(sourceRig, targetRig, mappings);
    const report = buildKevinJointCorrespondenceReport({
      sourceBones,
      sourceFrameJoints: sourceRig.joints,
      targetJoints: targetRig.joints,
      mappings,
      profile,
    });
    expect(report.parentMismatchCount).toBe(0);
    expect(report.targetParentHelperMappingCount).toBe(1);
    expect(report.joints[1]).toMatchObject({
      sourceId: "B-finger",
      targetId: "finger",
      parentCorrespondence: "matched-through-target-helper",
      targetParentMappedTargetId: "wrist",
      targetParentHelperPath: ["palm"],
      sourceBoneLengthMeters: 0.1,
      targetBoneLengthMeters: 0.1,
      targetToSourceBoneLengthRatio: 1,
    });
    expect(report.joints[1].targetDirectBoneLengthMeters).toBeCloseTo(0.06, 12);
    expect(report.targetOnlyParentHelpers).toEqual([
      { id: "palm", usedBySourceJoints: ["B-finger"] },
    ]);
  });

  it("measures source-anatomical angular and pelvis-relative endpoint residuals", () => {
    const sourceRest = rig("a", [
      joint("B-hips", null, [0, 1, 0]),
    ]);
    const targetRest = rig("b", [
      joint("pelvis", null, [0, 1, 0]),
    ]);
    const mappings = [{ sourceId: "B-hips", targetId: "pelvis" }];
    const profile = createRetargetProfile(sourceRest, targetRest, mappings);
    const sourceRotation = [0, 0, Math.sin(Math.PI / 8), Math.cos(Math.PI / 8)];
    const targetPose = retargetWorldPose(
      profile,
      targetRest,
      new Map([["B-hips", sourceRotation]]),
      sourceRest.identitySha256,
      "source-anatomical",
    );
    const sample = measureKevinRetargetSample({
      timeSeconds: 0.5,
      sourceCurrent: [{ id: "B-hips", position: [0, 1.1, 0], rotation: sourceRotation }],
      targetCurrent: [{ id: "pelvis", position: [0, 1.1, 0], rotation: targetPose[0].rotation }],
      sourceRest: [{ name: "B-hips", parent: null, position: [0, 1, 0], rotation: identity }],
      targetRest: [{ id: "pelvis", parentId: null, restWorldPosition: [0, 1, 0], restWorldRotation: identity }],
      mappings,
      profile,
    });
    expect(sample.joints[0].angularResidualDegrees).toBeLessThan(1e-5);
    expect(sample.joints[0].endpointResidualMeters).toBeLessThan(1e-9);
    expect(sample.joints[0].boneDirectionResidualDegrees).toBeNull();
    expect(sample.joints[0].region).toBe("root-pelvis");
    const summary = summarizeKevinRetargetSamples([sample]);
    expect(summary.sampleCount).toBe(1);
    expect(summary.byRegion["root-pelvis"].angularResidualDegrees.maximum)
      .toBeLessThan(1e-5);
    expect(summary.byRegion["root-pelvis"].worstAngularJoint).toMatchObject({
      sourceId: "B-hips",
      targetId: "pelvis",
      timeSeconds: 0.5,
    });
  });

  it("independently detects endpoint and anatomical-axis errors even when rotations match", () => {
    const sourceRest = rig("a", [
      joint("B-hips", null, [0, 1, 0]),
      joint("B-spine", "B-hips", [0, 2, 0]),
    ]);
    const targetRest = rig("b", [
      joint("pelvis", null, [0, 1, 0]),
      joint("spine", "pelvis", [0, 2, 0]),
    ]);
    const mappings = [
      { sourceId: "B-hips", targetId: "pelvis" },
      { sourceId: "B-spine", targetId: "spine" },
    ];
    const profile = createRetargetProfile(sourceRest, targetRest, mappings);
    const sample = measureKevinRetargetSample({
      timeSeconds: 0.25,
      sourceCurrent: [
        { id: "B-hips", position: [0, 1, 0], rotation: identity },
        { id: "B-spine", position: [0, 2, 0], rotation: identity },
      ],
      targetCurrent: [
        { id: "pelvis", position: [0, 1, 0], rotation: identity },
        { id: "spine", position: [1, 1, 0], rotation: identity },
      ],
      sourceRest: [
        { name: "B-hips", parent: null, position: [0, 1, 0], rotation: identity },
        { name: "B-spine", parent: "B-hips", position: [0, 2, 0], rotation: identity },
      ],
      targetRest: [
        { id: "pelvis", parentId: null, restWorldPosition: [0, 1, 0], restWorldRotation: identity },
        { id: "spine", parentId: "pelvis", restWorldPosition: [0, 2, 0], restWorldRotation: identity },
      ],
      mappings,
      profile,
    });
    const spine = sample.joints.find(value => value.sourceId === "B-spine");
    expect(spine.angularResidualDegrees).toBeLessThan(1e-5);
    expect(spine.endpointResidualMeters).toBeCloseTo(Math.SQRT2, 10);
    expect(spine.boneDirectionResidualDegrees).toBeCloseTo(90, 8);
  });

  it("reports per-joint and per-region maximum, mean, median and p95 residuals", () => {
    const angular = [1, 2, 3, 4, 100];
    const samples = angular.map((value, index) => ({
      timeSeconds: index / 4,
      joints: [{
        sourceId: "B-hand.R",
        targetId: "wrist_left",
        region: "arms-hands",
        angularResidualDegrees: value,
        endpointResidualMeters: value / 1000,
        boneDirectionResidualDegrees: value * 2,
      }],
    }));
    const summary = summarizeKevinRetargetSamples(samples);
    const region = summary.byRegion["arms-hands"];
    const joint = summary.byJoint["B-hand.R -> wrist_left"];
    expect(summary.overall.angularResidualDegrees).toMatchObject({
      count: 5, minimum: 1, mean: 22, median: 3, maximum: 100,
    });
    expect(summary.overall.angularResidualDegrees.p95).toBeCloseTo(80.8, 12);
    expect(region.angularResidualDegrees).toEqual(summary.overall.angularResidualDegrees);
    expect(joint.angularResidualDegrees).toEqual(summary.overall.angularResidualDegrees);
    expect(joint.sampleCount).toBe(5);
    expect(joint.worst.angularResidualDegrees).toMatchObject({
      value: 100, sourceId: "B-hand.R", targetId: "wrist_left", timeSeconds: 1,
    });
  });

  it("counts missing bone-direction evidence once per joint sample", () => {
    const sample = {
      timeSeconds: 0,
      joints: [{
        sourceId: "B-root", targetId: "root", region: "root-pelvis",
        angularResidualDegrees: 0, endpointResidualMeters: 0,
        boneDirectionResidualDegrees: null,
      }],
    };
    const summary = summarizeKevinRetargetSamples([sample]);
    expect(summary.jointsWithMissingBoneDirection).toBe(1);
    expect(summary.byRegion["root-pelvis"].boneDirectionResidualDegrees.count).toBe(0);
    expect(summary.byJoint["B-root -> root"].boneDirectionResidualDegrees.count).toBe(0);
  });

  it("measures source hand-prop attachment transforms in the deforming hand frame", () => {
    const sample = measureKevinHandPropSample({
      timeSeconds: 0.5,
      sourceBones: [
        { id: "B-hand.L", position: [1, 2, 3], rotation: identity },
        { id: "B-handProp.L", parentId: "B-hand.L", position: [1.1, 2.2, 3.3], rotation: identity },
        { id: "B-hand.R", position: [-1, 2, 3], rotation: [0, 0, Math.sin(Math.PI/4), Math.cos(Math.PI/4)] },
        { id: "B-handProp.R", parentId: "B-hand.R", position: [-1.2, 2.1, 3.3], rotation: [0, 0, Math.sin(Math.PI/4), Math.cos(Math.PI/4)] },
      ],
    });
    expect(sample.helpers[0].handLocalPositionMeters[0]).toBeCloseTo(0.1, 10);
    expect(sample.helpers[0].handLocalPositionMeters[1]).toBeCloseTo(0.2, 10);
    expect(sample.helpers[0].handLocalPositionMeters[2]).toBeCloseTo(0.3, 10);
    expect(sample.helpers[0].handLocalRotation).toEqual(identity);
    expect(sample.helpers[1].handLocalPositionMeters[0]).toBeCloseTo(0.1, 10);
    expect(sample.helpers[1].handLocalPositionMeters[1]).toBeCloseTo(0.2, 10);
    expect(sample.helpers[1].handLocalPositionMeters[2]).toBeCloseTo(0.3, 10);
    const summary = summarizeKevinHandPropSamples([sample]);
    expect(summary.L).toMatchObject({ available: true, sampleCount: 1,
      sourceParentId: "B-hand.L" });
    expect(summary.R).toMatchObject({ available: true, sampleCount: 1,
      sourceParentId: "B-hand.R" });
  });

  it("rejects missing source hand-prop attachment transforms as unavailable evidence", () => {
    const sample = measureKevinHandPropSample({
      timeSeconds: 0,
      sourceBones: [{ id: "B-hand.L", position: [0, 0, 0], rotation: identity }],
    });
    expect(sample.helpers[0].available).toBe(false);
    expect(summarizeKevinHandPropSamples([sample]).L.available).toBe(false);
  });


  it("compares mirrored source prop frames with target primary grip sockets in wrist-local space", () => {
    const sourceSample = measureKevinHandPropSample({
      timeSeconds: 0.25,
      sourceBones: [
        { id: "B-hand.L", position: [1, 2, 3], rotation: identity },
        { id: "B-handProp.L", parentId: "B-hand.L", position: [1, 2.1, 3.2], rotation: identity },
        { id: "B-hand.R", position: [-1, 2, 3], rotation: identity },
        { id: "B-handProp.R", parentId: "B-hand.R", position: [-1, 2.1, 3.2], rotation: identity },
      ],
    });
    const targetFrames = [
      { targetSide: "right", wristId: "wrist_right", palmId: "palm_right",
        socketId: "right/primary", wristWorldPosition: [1, 2, 3], wristWorldRotation: identity,
        palmWorldPosition: [1, 2, 3], palmWorldRotation: identity,
        socketLocalPosition: [0, 0.1, 0.2], socketLocalRotation: identity },
      { targetSide: "left", wristId: "wrist_left", palmId: "palm_left",
        socketId: "left/primary", wristWorldPosition: [-1, 2, 3], wristWorldRotation: identity,
        palmWorldPosition: [-1, 2, 3], palmWorldRotation: identity,
        socketLocalPosition: [0, 0.1, 0.2], socketLocalRotation: identity },
    ];
    const measured = measureKevinGripFrameCorrespondence({ sourceSample, targetFrames });
    expect(measured.hands.map(hand => hand.targetSide)).toEqual(["right", "left"]);
    expect(measured.hands[0].positionResidualMeters).toBeCloseTo(0, 10);
    expect(measured.hands[1].positionResidualMeters).toBeCloseTo(0, 10);
    expect(measured.hands[0].orientationResidualDegrees).toBeCloseTo(0, 10);
    const shifted = measureKevinGripFrameCorrespondence({
      sourceSample,
      targetFrames: targetFrames.map(frame => frame.targetSide === "right"
        ? { ...frame, socketLocalPosition: [0.03, 0.1, 0.2] } : frame),
    });
    expect(shifted.hands[0].positionResidualMeters).toBeCloseTo(0.03, 10);
    const summary = summarizeKevinGripFrameCorrespondence([measured, shifted]);
    expect(summary.right.positionResidualMeters.maximum).toBeCloseTo(0.03, 10);
    expect(summary.left.positionResidualMeters.maximum).toBeCloseTo(0, 10);
  });


  it("converts prop orientation into target wrist coordinates without conjugating it", () => {
    const half = Math.SQRT1_2;
    const quarterTurn = [0, 0, half, half];
    const halfTurn = [0, 0, 1, 0];
    const sourceSample = measureKevinHandPropSample({
      timeSeconds: 0.25,
      sourceBones: [
        { id: "B-hand.L", position: [0, 0, 0], rotation: quarterTurn },
        { id: "B-handProp.L", parentId: "B-hand.L", position: [0, 1, 0], rotation: halfTurn },
      ],
    });
    const targetFrames = [{
      targetSide: "right", wristId: "wrist_right", palmId: "palm_right",
      socketId: "right/primary", wristWorldPosition: [0, 0, 0], wristWorldRotation: identity,
      palmWorldPosition: [0, 0, 0], palmWorldRotation: identity,
      socketLocalPosition: [0, 0, 0], socketLocalRotation: halfTurn,
    }];
    const measured = measureKevinGripFrameCorrespondence({ sourceSample, targetFrames });
    expect(measured.hands[0].orientationResidualDegrees).toBeCloseTo(0, 8);
  });

});
