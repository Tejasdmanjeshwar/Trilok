export type ThrowingHandSide = "right" | "left";

/** Source-side classification is kept separate from the C1 runtime side.
 * Kevin's FREE throwing rig faces -Z while Trilok's canonical character faces
 * +Z. The measured source-to-C1 profile therefore maps source .R to runtime
 * left and source .L to runtime right. Never pass a source suffix directly to
 * a C1 socket or finger-contact API. */
export type ThrowingHandAssignment =
  | Readonly<{ kind: "neutral"; holdingHands: readonly []; throwingHand: null;
      runtimeHoldingHands: readonly []; runtimeThrowingHand: null }>
  | Readonly<{ kind: "single"; holdingHands: readonly [ThrowingHandSide];
      throwingHand: ThrowingHandSide;
      runtimeHoldingHands: readonly [ThrowingHandSide];
      runtimeThrowingHand: ThrowingHandSide }>
  | Readonly<{ kind: "two-handed";
      holdingHands: readonly [ThrowingHandSide, ThrowingHandSide];
      primaryHand: ThrowingHandSide; throwingHand: ThrowingHandSide;
      runtimeHoldingHands: readonly [ThrowingHandSide, ThrowingHandSide];
      runtimePrimaryHand: ThrowingHandSide; runtimeThrowingHand: ThrowingHandSide }>;

/** Source FBX B-handProp.R local transform, expressed in source hand-local
 * coordinates. The runtime transform is computed with the same B-hand.R
 * retarget calibration used by the canonical clip baker. Units are meters.
 *
 * Source FBX GlobalSettings: Z-up, front axis -Y; after Z-up -> Y-up
 * conversion its character faces -Z. C1's character forward is +Z.
 * Source-to-target retarget profile evidence:
 *   B-hand.R -> arm[right,0]/wrist
 *   B-hand.L -> arm[left,0]/wrist
 * B-handProp.R has no per-node RotationOrder override. Three.js FBXLoader
 * maps FBX RotationOrder enum 0 to its intrinsic Euler order ZYX (the FBX
 * XYZ-extrinsic convention). Its helper Lcl Rotation channels MUST therefore
 * be evaluated as ZYX, not XYZ. Swapping the order changes this helper
 * orientation by ~2.88 degrees for the recorded source Euler values.
 * Source helper curves are effectively static across the five retained clips:
 * max observed translation deviation 1.25 micrometers and max Euler-channel
 * deviation 0.000083 degrees. The source helper is a child of B-hand.R.
 */
export const THROWING_SOURCE_ATTACHMENT = Object.freeze({
  sourceNode: "B-handProp.R",
  sourceParent: "B-hand.R",
  sourceHand: "right" as const,
  runtimeHand: "right" as const,
  translationMeters: Object.freeze([
    -0.00365021288394928, 0.11645689964294434, 0.02523689031600952,
  ] as const),
  rotationEulerDegrees: Object.freeze([
    -0.18190330266952515, -2.118419885635376, -85.09140014648438,
  ] as const),
  /** Source FBX index-to-pinky direction in B-hand.R local coordinates. */
  sourcePalmWidthAxisHandLocal: Object.freeze([
    -0.98771262, -0.15626210, -0.00243481,
  ] as const),
  rotationOrder: "ZYX" as const,
  /** Kevin B-hand.R to B-middleFinger01.R (wrist to middle knuckle), from
   * the Throwing pack hold FBXs. B-handProp sits at 78% of this length,
   * 3.3 cm toward the palm: inside the closed fist. */
  sourceWristToMiddleKnuckleMeters: 0.14641075,
  sourceHandRestWorldQuaternion: Object.freeze([
    0.5305140760669629, -0.46919185268552277,
    0.48693426895730874, 0.5111837616585204,
  ] as const),
  targetHandRestWorldQuaternion: Object.freeze([0, 0, 0, 1] as const),
  sourceAnatomicalFrameWorld: Object.freeze([
    0.5326222269466035, -0.4707391533925025,
    0.44839945829927086, 0.5419004877490621,
  ] as const),
  targetAnatomicalFrameWorld: Object.freeze([
    0.7374243556223247, 0.09298694489227081,
    0.49952614799962153, 0.44500828675347315,
  ] as const),
  frameConversion: Object.freeze([
    -0.11425249843591016, 0.32447444718251683,
    0.4678134190476082, 0.814133468594517,
  ] as const),
  sourceArchiveSha256: "0d04fca026bd870c0348566e8c3e17208ab0de1593e38c5bf337e2598857f1cf",
});

/** All actual C1 contact hands, in stable primary-then-secondary order. */
const assignments: Readonly<Record<string, ThrowingHandAssignment>> = Object.freeze({
  "throwing-combat-idle": Object.freeze({
    kind: "neutral", holdingHands: Object.freeze([] as const), throwingHand: null,
    runtimeHoldingHands: Object.freeze([] as const), runtimeThrowingHand: null,
  }),
  "throwing-spear-hold": Object.freeze({
    kind: "single", holdingHands: Object.freeze(["right"] as const), throwingHand: "right",
    runtimeHoldingHands: Object.freeze(["right"] as const), runtimeThrowingHand: "right",
  }),
  "throwing-weapon-hold": Object.freeze({
    kind: "single", holdingHands: Object.freeze(["right"] as const), throwingHand: "right",
    runtimeHoldingHands: Object.freeze(["right"] as const), runtimeThrowingHand: "right",
  }),
  "throwing-boomerang-hold": Object.freeze({
    kind: "single", holdingHands: Object.freeze(["right"] as const), throwingHand: "right",
    runtimeHoldingHands: Object.freeze(["right"] as const), runtimeThrowingHand: "right",
  }),
  "throwing-ball-hold": Object.freeze({
    kind: "single", holdingHands: Object.freeze(["right"] as const), throwingHand: "right",
    runtimeHoldingHands: Object.freeze(["right"] as const), runtimeThrowingHand: "right",
  }),
  // Baked mirrors: right-handed source, left runtime hand.
  "throwing-spear-hold-mirrored": Object.freeze({
    kind: "single", holdingHands: Object.freeze(["right"] as const), throwingHand: "right",
    runtimeHoldingHands: Object.freeze(["left"] as const), runtimeThrowingHand: "left",
  }),
  "throwing-weapon-hold-mirrored": Object.freeze({
    kind: "single", holdingHands: Object.freeze(["right"] as const), throwingHand: "right",
    runtimeHoldingHands: Object.freeze(["left"] as const), runtimeThrowingHand: "left",
  }),
  "throwing-boomerang-hold-mirrored": Object.freeze({
    kind: "single", holdingHands: Object.freeze(["right"] as const), throwingHand: "right",
    runtimeHoldingHands: Object.freeze(["left"] as const), runtimeThrowingHand: "left",
  }),
  "throwing-ball-hold-mirrored": Object.freeze({
    kind: "single", holdingHands: Object.freeze(["right"] as const), throwingHand: "right",
    runtimeHoldingHands: Object.freeze(["left"] as const), runtimeThrowingHand: "left",
  }),
});

function validSide(value: unknown): value is ThrowingHandSide {
  return value === "right" || value === "left";
}

/** Resolve and validate one exact bundled clip assignment. No default hand. */
export function getThrowingHandAssignment(clipId: string): ThrowingHandAssignment {
  const assignment = assignments[clipId];
  if (!assignment) throw new Error("Missing C6.4 throwing hand metadata: " + clipId);
  if (assignment.kind === "neutral") {
    if (assignment.holdingHands.length !== 0 || assignment.throwingHand !== null ||
        assignment.runtimeHoldingHands.length !== 0 || assignment.runtimeThrowingHand !== null)
      throw new Error("Invalid neutral throwing hand metadata: " + clipId);
  } else if (assignment.kind === "single") {
    if (assignment.holdingHands.length !== 1 ||
        !validSide(assignment.holdingHands[0]) || !validSide(assignment.throwingHand) ||
        assignment.runtimeHoldingHands.length !== 1 ||
        !validSide(assignment.runtimeHoldingHands[0]) ||
        !validSide(assignment.runtimeThrowingHand))
      throw new Error("Invalid single-hand throwing metadata: " + clipId);
  } else if (assignment.kind === "two-handed") {
    const [first, second] = assignment.holdingHands;
    const [runtimeFirst, runtimeSecond] = assignment.runtimeHoldingHands;
    if (assignment.holdingHands.length !== 2 || !validSide(first) || !validSide(second) ||
        first === second || !validSide(assignment.primaryHand) ||
        !assignment.holdingHands.includes(assignment.primaryHand) ||
        !validSide(assignment.throwingHand) ||
        assignment.runtimeHoldingHands.length !== 2 ||
        !validSide(runtimeFirst) || !validSide(runtimeSecond) ||
        runtimeFirst === runtimeSecond || !validSide(assignment.runtimePrimaryHand) ||
        !assignment.runtimeHoldingHands.includes(assignment.runtimePrimaryHand) ||
        !validSide(assignment.runtimeThrowingHand))
      throw new Error("Invalid two-hand throwing metadata: " + clipId);
  } else {
    throw new Error("Unknown C6.4 throwing hand mode: " + clipId);
  }
  return assignment;
}

/** Source anatomical hands from the original Kevin FBX naming convention. */
export function getThrowingSourceHands(
  assignment: ThrowingHandAssignment,
): readonly ThrowingHandSide[] {
  return assignment.holdingHands;
}

/** Actual C1 runtime contact hands; use these for sockets and finger overlays. */
export function getThrowingContactHands(
  assignment: ThrowingHandAssignment,
): readonly ThrowingHandSide[] {
  return assignment.runtimeHoldingHands;
}

/** Source hand owning the original prop helper, for audit/reporting only. */
export function getThrowingSourcePrimaryHand(
  assignment: ThrowingHandAssignment,
): ThrowingHandSide | undefined {
  if (assignment.kind === "neutral") return undefined;
  return assignment.kind === "single" ? assignment.holdingHands[0] : assignment.primaryHand;
}

/** C1 hand owning the rigid prop socket. Never return a source-side label. */
export function getThrowingPrimaryHand(
  assignment: ThrowingHandAssignment,
): ThrowingHandSide | undefined {
  if (assignment.kind === "neutral") return undefined;
  return assignment.kind === "single"
    ? assignment.runtimeHoldingHands[0] : assignment.runtimePrimaryHand;
}


/** Dimensions measured from the owner's SHA-verified private prop FBXs. */
export const THROWING_PROP_REFERENCE = Object.freeze({
  spear:Object.freeze({sourceAsset:"Human_Javelin.fbx",
    longitudinalAxis:"source-local-Y",runtimeLongitudinalAxis:"kevin-flight-calibrated-mesh-to-handprop-then-source-to-target-basis",
    longitudinalMinMeters:-.52246600,longitudinalMaxMeters:1.13614309,
    longitudinalExtentMeters:1.65860909,shaftDiameterMeters:.0274}),
  ball:Object.freeze({sourceAsset:"Human_Baseball.fbx",diameterMeters:.09075059}),
  axe:Object.freeze({sourceAsset:"Human_ThrowingAxe.fbx",longitudinalExtentMeters:.42625902}),
});
