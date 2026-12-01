import { CHARACTER_COORDINATES, type AnatomicalGraphV1, type Quat, type Vec3 } from "./schema";
import { canonicalRigIdentity, type CanonicalRigIdentityV1 } from "./animation";

/**
 * A source-authored prop attachment frame mapped onto the canonical target rig.
 * This is presentation data only. It never creates projectile gameplay events.
 */
export const PROP_ATTACHMENT_PROFILE_SCHEMA_VERSION = 1 as const;

export interface PropAttachmentFrameV1 {
  readonly id: string;
  readonly sourceBoneId: string;
  readonly targetCanonicalSide: "right" | "left";
  /** Physical side in the rendered +Z-forward character view; distinct from the current graph label. */
  readonly physicalSide: "left" | "right";
  /** Canonical C1 joint that owns the held prop transform (normally the wrist). */
  readonly parentJointId: string;
  /** Transform from the target wrist frame to the source prop origin. */
  readonly positionMeters: Vec3;
  readonly rotation: Quat;
}

export interface PropAttachmentActionV1 {
  readonly id: string;
  readonly sourceClipId: string;
  readonly sourceFile: string;
  readonly sourceClipSha256: string;
  readonly frameId: string;
  readonly durationSeconds: number;
  /** Presentation handoff cue measured from the source prop helper leaving the hand. */
  readonly releaseAtSeconds: number;
  readonly releaseDetectionThresholdMeters: number;
  /** Source FBX resets the helper to its bind transform on the final key. */
  readonly sourcePropResetAtEnd: boolean;
}

export interface PropAttachmentProfileV1 {
  readonly schemaVersion: typeof PROP_ATTACHMENT_PROFILE_SCHEMA_VERSION;
  readonly id: string;
  readonly rig: CanonicalRigIdentityV1;
  readonly sourceRigSha256: string;
  readonly targetRigSha256: string;
  readonly sourceArchiveSha256: string;
  readonly sourcePack: string;
  readonly license: string;
  readonly coordinates: typeof CHARACTER_COORDINATES;
  readonly frames: readonly PropAttachmentFrameV1[];
  readonly actions: readonly PropAttachmentActionV1[];
}

export interface HeldPropAttachmentSampleV1 {
  readonly parentJointId: string;
  readonly positionMeters: Vec3;
  readonly rotation: Quat;
  readonly sourceBoneId: string;
  readonly targetCanonicalSide: "right" | "left";
  readonly physicalSide: "left" | "right";
  readonly releaseAtSeconds: number;
}

const validId = (value: unknown): value is string =>
  typeof value === "string" && /^[a-zA-Z0-9][a-zA-Z0-9_.:-]{0,119}$/.test(value);
const sha256 = (value: unknown): value is string =>
  typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
const finiteTuple = (value: unknown, length: number): value is number[] =>
  Array.isArray(value) && value.length === length &&
  value.every(v => typeof v === "number" && Number.isFinite(v));
function requireValid(condition: unknown, detail: string): asserts condition {
  if (!condition) throw new Error("Invalid prop attachment profile: " + detail);
}

/** Validate provenance, rig identity, wrist ownership and the handoff boundary. */
export function validatePropAttachmentProfile(
  value: unknown,
  graph: AnatomicalGraphV1,
  expectedTargetRigSha256?: string,
): asserts value is PropAttachmentProfileV1 {
  requireValid(value !== null && typeof value === "object" && !Array.isArray(value),
    "object");
  const profile = value as PropAttachmentProfileV1;
  requireValid(profile.schemaVersion === PROP_ATTACHMENT_PROFILE_SCHEMA_VERSION &&
    validId(profile.id), "schema or id");
  const identity = canonicalRigIdentity(graph);
  requireValid(profile.rig !== null && typeof profile.rig === "object" &&
    profile.rig.schemaVersion === 1 &&
    profile.rig.coordinates === identity.coordinates &&
    profile.rig.topologyFamilyId === identity.topologyFamilyId &&
    profile.rig.headTopologyFamilyId === identity.headTopologyFamilyId &&
    profile.rig.rootJointId === identity.rootJointId &&
    profile.rig.bindPoseId === identity.bindPoseId, "canonical rig/bind mismatch");
  requireValid(sha256(profile.sourceRigSha256) &&
    sha256(profile.targetRigSha256) && sha256(profile.sourceArchiveSha256),
    "source/target provenance hash");
  requireValid(expectedTargetRigSha256 === undefined ||
    profile.targetRigSha256 === expectedTargetRigSha256, "stale target rig calibration");
  requireValid(typeof profile.sourcePack === "string" &&
    profile.sourcePack.length > 0 && profile.sourcePack.length <= 120 &&
    typeof profile.license === "string" &&
    profile.license.length > 0 && profile.license.length <= 120 &&
    profile.coordinates === CHARACTER_COORDINATES, "source metadata/coordinates");

  const joints = new Map(graph.joints.map(j => [j.id, j]));
  requireValid(Array.isArray(profile.frames) && profile.frames.length > 0 &&
    profile.frames.length <= 16, "frame count");
  const frames = new Map<string, PropAttachmentFrameV1>();
  for (const frame of profile.frames) {
    requireValid(frame !== null && typeof frame === "object" &&
      validId(frame.id) && !frames.has(frame.id) &&
      typeof frame.sourceBoneId === "string" &&
      /^B-handProp\.[LR]$/.test(frame.sourceBoneId) &&
      (frame.targetCanonicalSide === "right" || frame.targetCanonicalSide === "left") &&
      (frame.physicalSide === "right" || frame.physicalSide === "left") &&
      typeof frame.parentJointId === "string" &&
      joints.get(frame.parentJointId)?.exported === true,
      "frame identity/parent");
    requireValid(finiteTuple(frame.positionMeters, 3), "frame position");
    requireValid(finiteTuple(frame.rotation, 4) &&
      Math.abs(Math.hypot(...frame.rotation) - 1) <= 1e-5,
      "frame rotation");
    frames.set(frame.id, frame);
  }

  requireValid(Array.isArray(profile.actions) && profile.actions.length > 0 &&
    profile.actions.length <= 64, "action count");
  const actionIds = new Set<string>();
  for (const action of profile.actions) {
    requireValid(action !== null && typeof action === "object" &&
      validId(action.id) && !actionIds.has(action.id) &&
      typeof action.sourceClipId === "string" &&
      /^[a-zA-Z0-9][a-zA-Z0-9_.:@-]{0,119}$/.test(action.sourceClipId) &&
      frames.has(action.frameId) &&
      typeof action.sourceFile === "string" && action.sourceFile.length <= 512 &&
      !action.sourceFile.startsWith("/") &&
      !action.sourceFile.split("/").includes("..") &&
      action.sourceFile.endsWith(".fbx") &&
      sha256(action.sourceClipSha256), "action identity/provenance");
    requireValid(typeof action.durationSeconds === "number" &&
      Number.isFinite(action.durationSeconds) && action.durationSeconds > 0 &&
      action.durationSeconds <= 120 &&
      typeof action.releaseAtSeconds === "number" &&
      Number.isFinite(action.releaseAtSeconds) && action.releaseAtSeconds > 0 &&
      action.releaseAtSeconds < action.durationSeconds,
      "release timing");
    requireValid(typeof action.releaseDetectionThresholdMeters === "number" &&
      Number.isFinite(action.releaseDetectionThresholdMeters) &&
      action.releaseDetectionThresholdMeters > 0 &&
      action.releaseDetectionThresholdMeters <= 1 &&
      typeof action.sourcePropResetAtEnd === "boolean",
      "release policy");
    actionIds.add(action.id);
  }
}

/**
 * Resolve the prop's wrist-local transform only while it is held.
 * Returns null at/after the source handoff cue so the authoritative projectile
 * presentation can take over. This function never launches or simulates a projectile.
 */
export interface HeldPropAttachmentSamplerV1 {
  readonly action: PropAttachmentActionV1;
  sample(seconds: number): HeldPropAttachmentSampleV1 | null;
}

/** Validate once at load time and reuse this sampler from the render/update loop. */
export function createHeldPropAttachmentSampler(
  profile: PropAttachmentProfileV1,
  graph: AnatomicalGraphV1,
  actionId: string,
  expectedTargetRigSha256?: string,
): HeldPropAttachmentSamplerV1 {
  validatePropAttachmentProfile(profile, graph, expectedTargetRigSha256);
  const action = profile.actions.find(entry => entry.id === actionId);
  if (!action) throw new Error("Unknown prop attachment action " + actionId);
  const frame = profile.frames.find(entry => entry.id === action.frameId)!;
  return {
    action,
    sample(seconds: number): HeldPropAttachmentSampleV1 | null {
      if (!Number.isFinite(seconds) || seconds < 0)
        throw new Error("Invalid prop attachment sample time");
      if (seconds >= action.releaseAtSeconds) return null;
      return {
        parentJointId: frame.parentJointId,
        positionMeters: frame.positionMeters,
        rotation: frame.rotation,
        sourceBoneId: frame.sourceBoneId,
        targetCanonicalSide: frame.targetCanonicalSide,
        physicalSide: frame.physicalSide,
        releaseAtSeconds: action.releaseAtSeconds,
      };
    },
  };
}

/**
 * One-shot convenience helper. Runtime loops should use
 * createHeldPropAttachmentSampler so profile validation is not repeated per frame.
 */
export function sampleHeldPropAttachment(
  profile: PropAttachmentProfileV1,
  graph: AnatomicalGraphV1,
  actionId: string,
  seconds: number,
  expectedTargetRigSha256?: string,
): HeldPropAttachmentSampleV1 | null {
  return createHeldPropAttachmentSampler(
    profile, graph, actionId, expectedTargetRigSha256,
  ).sample(seconds);
}
