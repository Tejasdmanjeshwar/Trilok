import { describe, expect, it } from "vitest";
import {
  measureKevinIndependentFidelity,
  summarizeKevinIndependentFidelity,
} from "../scripts/lib/kevin-independent-fidelity.mjs";

const identity = [0, 0, 0, 1];
const sourceRest = [
  { name: "B-hips", position: [0, 0, 0], rotation: identity },
  { name: "B-neck", position: [0, 1, 0], rotation: identity },
];
const targetRest = [
  { targetJointId: "pelvis", worldPosition: [0, 0, 0], worldRotation: identity,
    shaftWorld: [0, 1, 0], secondaryWorld: [0, 0, 1] },
  { targetJointId: "neck", worldPosition: [0, 1, 0], worldRotation: identity,
    shaftWorld: [0, 1, 0], secondaryWorld: [0, 0, 1] },
];
const sourceRestFrames = [
  { sourceId: "B-hips", shaftWorld: [0, 1, 0], secondaryWorld: [0, 0, 1] },
  { sourceId: "B-neck", shaftWorld: [0, 1, 0], secondaryWorld: [0, 0, 1] },
];
const mappings = [
  { sourceId: "B-hips", targetId: "pelvis" },
  { sourceId: "B-neck", targetId: "neck" },
];
const hierarchy = [
  { id: "pelvis", parentId: null },
  { id: "neck", parentId: "pelvis" },
];
const pose = (neckPosition = [0, 1, 0], neckRotation = identity) => ({
  sourceCurrent: [
    { id: "B-hips", position: [0, 0, 0], rotation: identity },
    { id: "B-neck", position: [0, 1, 0], rotation: identity },
  ],
  targetCurrent: [
    { id: "pelvis", position: [0, 0, 0], rotation: identity },
    { id: "neck", position: neckPosition, rotation: neckRotation },
  ],
});

describe("independent Kevin source/target fidelity oracle", () => {
  it("reports zero residual for independently identical world-space motion", () => {
    const current = pose();
    const sample = measureKevinIndependentFidelity({
      timeSeconds: 0.5, ...current,
      sourceReference: current.sourceCurrent, targetReference: current.targetCurrent,
      sourceRest, targetRest, sourceRestFrames, mappings, targetHierarchy: hierarchy,
    });
    expect(sample.pelvisTranslationResidualMetersAtTargetScale).toBe(0);
    expect(sample.joints[1].normalizedEndpointResidual).toBe(0);
    expect(sample.joints[1].angularResidualDegrees).toBe(0);
    expect(sample.joints[1].segmentLengthRatioResidual).toBe(0);
    expect(sample.joints[1].segmentDirectionMotionMagnitudeResidualDegrees).toBe(0);
  });

  it("detects endpoint, orientation and segment distortion without a retarget profile", () => {
    const reference = pose();
    const current = pose([0.2, 1, 0], [0, 0, Math.SQRT1_2, Math.SQRT1_2]);
    const sample = measureKevinIndependentFidelity({
      timeSeconds: 0.75, ...current,
      sourceReference: reference.sourceCurrent, targetReference: reference.targetCurrent,
      sourceRest, targetRest, sourceRestFrames, mappings, targetHierarchy: hierarchy,
    });
    expect(sample.joints[1].normalizedEndpointResidual).toBeGreaterThan(0.1);
    expect(sample.joints[1].angularResidualDegrees).toBeCloseTo(90, 5);
    expect(sample.joints[1].segmentLengthRatioResidual).toBeGreaterThan(0);
    const summary = summarizeKevinIndependentFidelity([sample]);
    expect(summary.byJoint["B-neck -> neck"].angularResidualDegrees.maximum)
      .toBeCloseTo(90, 5);
    expect(summary.worstSamples.normalizedEndpointResidual[0].sourceId).toBe("B-neck");
  });

  it("rejects incomplete mappings and duplicate transform identities", () => {
    const current = pose();
    expect(() => measureKevinIndependentFidelity({
      timeSeconds: 0, ...current,
      sourceReference: current.sourceCurrent, targetReference: current.targetCurrent,
      sourceRest, targetRest, sourceRestFrames, mappings: [{ sourceId: "missing", targetId: "neck" }],
      targetHierarchy: hierarchy,
    })).toThrow(/missing source anatomical frame/);
    expect(() => measureKevinIndependentFidelity({
      timeSeconds: 0, ...current,
      sourceCurrent: [...current.sourceCurrent, current.sourceCurrent[0]],
      sourceReference: current.sourceCurrent, targetReference: current.targetCurrent,
      targetRest, sourceRest, sourceRestFrames, mappings, targetHierarchy: hierarchy,
    })).toThrow(/duplicate\/missing source current joint/);
  });
});
