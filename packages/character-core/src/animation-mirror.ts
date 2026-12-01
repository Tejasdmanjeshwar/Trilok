import type { AnimationClipV1, AnimationTrackV1 } from "./animation";
import type { AnatomicalGraphV1, Quat, Vec3 } from "./schema";

/**
 * Left/right mirror of a rest-delta clip across the character's sagittal
 * plane (model X = 0; the character faces +Z, its left is +X).
 *
 * Playback poses each joint as `local = rest * delta` (parent-relative), so a
 * per-track sign flip is only exact when the two sides' rest frames are exact
 * mirror images. Instead this reflects every joint's model-space orientation,
 * `W' = S W S` with S = diag(-1, 1, 1), onto the opposite-side joint and
 * solves that joint's delta against ITS OWN rest. Rest asymmetry of the target
 * body is absorbed by the deltas, so the mirrored copy is the reflected motion
 * on this body, not a byte-level swap.
 */
export type RestLocalRotations = ReadonlyMap<string, Quat>;

const SIDE = /\[(left|right),/;
/** Opposite-side joint id: `arm[left,0]/wrist` <-> `arm[right,0]/wrist`. */
export function mirroredJointId(id: string): string {
  return id.replace(SIDE, (_m, side: string) => "[" + (side === "left" ? "right" : "left") + ",");
}

type Q = [number, number, number, number];
const mul = (a: readonly number[], b: readonly number[]): Q => [
  a[3]! * b[0]! + a[0]! * b[3]! + a[1]! * b[2]! - a[2]! * b[1]!,
  a[3]! * b[1]! - a[0]! * b[2]! + a[1]! * b[3]! + a[2]! * b[0]!,
  a[3]! * b[2]! + a[0]! * b[1]! - a[1]! * b[0]! + a[2]! * b[3]!,
  a[3]! * b[3]! - a[0]! * b[0]! - a[1]! * b[1]! - a[2]! * b[2]!,
];
const inv = (q: readonly number[]): Q => [-q[0]!, -q[1]!, -q[2]!, q[3]!];
/** Reflection conjugation S R S of a rotation: the axis is an axial vector. */
const reflect = (q: readonly number[]): Q => [q[0]!, -q[1]!, -q[2]!, q[3]!];
const normalize = (q: Q): Q => {
  const n = Math.hypot(...q);
  return [q[0] / n, q[1] / n, q[2] / n, q[3] / n];
};
const IDENTITY: Q = [0, 0, 0, 1];

export function mirrorRestDeltaClip(clip: AnimationClipV1, graph: AnatomicalGraphV1,
  rest: RestLocalRotations, mirroredId: string): AnimationClipV1 {
  if (clip.retarget.mode !== "rest_delta")
    throw new Error("Only rest-delta clips can be mirrored");
  const joints = graph.joints;
  const ids = new Set(joints.map(j => j.id));
  for (const j of joints) {
    if (!rest.has(j.id)) throw new Error("Missing rest rotation " + j.id);
    if (!ids.has(mirroredJointId(j.id))) throw new Error("No mirror joint for " + j.id);
  }
  const rotations = clip.tracks.filter((t): t is Extract<AnimationTrackV1, { channel: "rotation" }> =>
    t.channel === "rotation");
  const times = rotations[0]?.timesSeconds ?? [];
  for (const t of rotations)
    if (t.timesSeconds.length !== times.length || t.timesSeconds.some((v, i) => v !== times[i]))
      throw new Error("Mirroring requires shared rotation key times (" + t.jointId + ")");
  const byJoint = new Map(rotations.map(t => [t.jointId, t]));
  const outputJoints = new Set(rotations.map(t => mirroredJointId(t.jointId)));
  const outValues = new Map<string, Q[]>([...outputJoints].map(id => [id, []]));

  for (let k = 0; k < times.length; k++) {
    // Source model-space orientations (graph order lists parents first).
    const world = new Map<string, Q>();
    for (const j of joints) {
      const parent = j.parentId === null ? IDENTITY : world.get(j.parentId)!;
      const delta = byJoint.get(j.id)?.values[k] ?? IDENTITY;
      world.set(j.id, mul(mul(parent, rest.get(j.id)!), delta));
    }
    // Target: reflected orientation of the opposite joint. Solve each output
    // delta against the ACTUAL posed parent, so untracked joints stay at rest
    // and every tracked joint still lands exactly on its reflected target.
    const posed = new Map<string, Q>();
    for (const j of joints) {
      const parent = j.parentId === null ? IDENTITY : posed.get(j.parentId)!;
      const restLocal = rest.get(j.id)!;
      if (!outputJoints.has(j.id)) { posed.set(j.id, mul(parent, restLocal)); continue; }
      const target = reflect(world.get(mirroredJointId(j.id))!);
      let delta = normalize(mul(inv(restLocal), mul(inv(parent), target)));
      const previous = outValues.get(j.id)!.at(-1);
      if (previous && previous[0] * delta[0] + previous[1] * delta[1] +
          previous[2] * delta[2] + previous[3] * delta[3] < 0)
        delta = [-delta[0], -delta[1], -delta[2], -delta[3]];
      outValues.get(j.id)!.push(delta);
      posed.set(j.id, mul(mul(parent, restLocal), delta));
    }
  }
  const tracks: AnimationTrackV1[] = clip.tracks.map(track => {
    if (track.channel === "translation") {
      if (mirroredJointId(track.jointId) !== track.jointId)
        throw new Error("Lateral translation tracks are not supported");
      return { ...track, values: track.values.map(v => [-v[0], v[1], v[2]] as Vec3) };
    }
    const id = mirroredJointId(track.jointId);
    return { jointId: id, channel: "rotation", timesSeconds: track.timesSeconds,
      values: outValues.get(id)! as Quat[] };
  });
  const trajectory = clip.rootTrajectory && {
    ...clip.rootTrajectory,
    positionsMeters: clip.rootTrajectory.positionsMeters.map(v => [-v[0], v[1], v[2]] as Vec3),
    rotations: clip.rootTrajectory.rotations.map(q => reflect(q) as Quat),
    ...(clip.rootTrajectory.restOffsetMeters ? { restOffsetMeters: [
      -clip.rootTrajectory.restOffsetMeters[0], clip.rootTrajectory.restOffsetMeters[1],
      clip.rootTrajectory.restOffsetMeters[2]] as Vec3 } : {}),
  };
  return {
    ...clip, id: mirroredId,
    layer: { ...clip.layer, jointMask: clip.layer.jointMask.map(mirroredJointId) },
    tracks,
    contacts: clip.contacts.map(c => ({ ...c, socketId: mirroredJointId(c.socketId) })),
    ...(trajectory ? { rootTrajectory: trajectory } : {}),
  };
}
