import * as THREE from "three";
import type { AnatomicalGraphV1 } from "@trilok/character-core";

/**
 * C2.3: rest-relative anatomical FK for a calibrated C1 skeleton.
 *
 * Axes are stored in each bone's REST-local coordinates (not Euler channels).
 * Calibration is performed after landmark retargeting and before any pose.
 * This layer never changes C1 semantic IDs, bind matrices or combat simulation.
 */
export type AnatomicalMotion = "flexion" | "abduction" | "rotation" | "opposition";
export interface JointTarget {
  readonly jointId: string;
  readonly motion: AnatomicalMotion;
  readonly radians: number;
}
/**
 * C6.6 7b.0 (owner, 18 Dec: "add the knee shin twist"): the tibia's axial
 * rotation at the knee. None with the knee straight (the joint locks); it
 * opens as the knee bends, to about 34 degrees external and 26 internal by
 * 90 degrees of flexion (Kapandji: 40 / 30). It lets the thigh turn out
 * while the shin and the planted foot stay: the knee can track over the
 * toes. Positive turns the shin (and the foot) out, on either leg.
 */
export const KNEE_TWIST = { external: .6, internal: .45, fullAtFlexion: Math.PI / 2 };
/** The shin twist allowed at a knee flexion (rad). */
export function kneeTwistLimit(flexion: number): { min: number; max: number } {
  const open = THREE.MathUtils.clamp(flexion / KNEE_TWIST.fullAtFlexion, 0, 1);
  return { min: -KNEE_TWIST.internal * open, max: KNEE_TWIST.external * open };
}
export interface JointFreedom {
  /** Unit rotation axis in the bone's rest-local basis. */
  readonly axis: THREE.Vector3;
  readonly min: number;
  readonly max: number;
}
export interface JointFrame {
  readonly jointId: string;
  readonly role: string;
  readonly rest: THREE.Quaternion;
  readonly freedoms: ReadonlyMap<AnatomicalMotion, JointFreedom>;
}
const order: readonly AnatomicalMotion[] =
  ["flexion", "abduction", "opposition", "rotation"];
const up = new THREE.Vector3(0, 1, 0);
const forward = new THREE.Vector3(0, 0, 1);
const pitch = new THREE.Vector3(-1, 0, 0);
const kneePitch = new THREE.Vector3(1, 0, 0);
const yaw = new THREE.Vector3(0, 1, 0);
const sideAxis = (side: "right" | "left") =>
  new THREE.Vector3(0, 0, side === "right" ? -1 : 1);

function safeUnit(value: THREE.Vector3, fallback: THREE.Vector3): THREE.Vector3 {
  return value.lengthSq() > 1e-10 ? value.normalize() : fallback.clone();
}
function sideOf(role: string): "right" | "left" | undefined {
  return role.endsWith("_right") ? "right" :
    role.endsWith("_left") ? "left" : undefined;
}
function fingerSide(id: string): "right" | "left" | undefined {
  const match = /arm\[(left|right),/.exec(id);
  return match?.[1] as "right" | "left" | undefined;
}
function fingerRole(role: string):
  { digit: string; index: number } | undefined {
  const match = /^finger_(thumb|index|middle|ring|little)_([0-2])$/.exec(role);
  return match ? { digit: match[1]!, index: Number(match[2]) } : undefined;
}
function fingerId(graph: AnatomicalGraphV1, side: "right" | "left",
  digit: string, index: number): string | undefined {
  return graph.joints.find(j => j.role === "finger_" + digit + "_" + index &&
    fingerSide(j.id) === side)?.id;
}

/** Largest presentation-only pelvis offset per axis, in metres. One limit for
 * the FK layer and the Studio visual-root pose: raised from 0.25 m so tall
 * bodies can ground deep stances (owner decision, 2026-11-28). A separate
 * 0.25 m cap here once rejected offsets the Studio allowed. */
export const MAX_PRESENTATION_PELVIS_OFFSET_METERS = .35;

export class AnatomicalFK {
  readonly frames: ReadonlyMap<string, JointFrame>;
  /** Immutable bind-pose orientation reference for coordinate-safe bilateral
   * axial-vector reflection. Calculated once before any pose is applied. */
  readonly restWorldQuaternions: ReadonlyMap<string, THREE.Quaternion>;
  /** Measured volar-facing normals of the two resting hands, in world space. */
  readonly palmarNormals: ReadonlyMap<"right" | "left", THREE.Vector3>;
  private readonly graph: AnatomicalGraphV1;
  private readonly bones: ReadonlyMap<string, THREE.Bone>;
  private readonly proximalForearmSkin: ReadonlyMap<string, THREE.Bone>;
  private readonly shoulderConnectorSkin: ReadonlyMap<string,
    { bone: THREE.Bone; rest: THREE.Quaternion; restPosition: THREE.Vector3; shoulderRestPosition: THREE.Vector3 }>;

  constructor(graph: AnatomicalGraphV1, bones: ReadonlyMap<string, THREE.Bone>,
    options: { readonly jawTipWorldRest?: THREE.Vector3;
      readonly forearmSkinBones?: ReadonlyMap<"right" | "left", THREE.Bone>;
      readonly shoulderSkinBones?: ReadonlyMap<"right" | "left", THREE.Bone>;
      /** Fraction of the shoulder's rest-relative rotation given to the
       * skin-only shoulder01 connector (default 0.5, issue #121 tuning). */
      readonly shoulderConnectorShare?: number } = {}) {
    this.graph = graph;
    this.setShoulderConnectorShare(options.shoulderConnectorShare ?? 0.5);
    this.bones = bones;
    const helpers = new Map<string, THREE.Bone>();
    for (const side of ["right", "left"] as const) {
      const helper = options.forearmSkinBones?.get(side);
      if (!helper) continue;
      const joint = graph.joints.find(j => j.role === "elbow_" + side);
      const elbow = joint ? bones.get(joint.id) : undefined;
      if (!elbow || helper.parent !== elbow.parent)
        throw new Error("Invalid skin-only forearm helper " + side);
      helpers.set(joint!.id, helper);
    }
    if (options.forearmSkinBones && helpers.size !== 2)
      throw new Error("Incomplete forearm skin helpers");
    this.proximalForearmSkin = helpers;
    const shoulderSkin = new Map<string,
      { bone: THREE.Bone; rest: THREE.Quaternion; restPosition: THREE.Vector3; shoulderRestPosition: THREE.Vector3 }>();
    for (const side of ["right", "left"] as const) {
      const helper = options.shoulderSkinBones?.get(side);
      if (!helper) continue;
      const joint = graph.joints.find(j => j.role === "shoulder_" + side);
      const shoulder = joint ? bones.get(joint.id) : undefined;
      if (!shoulder || helper.parent !== shoulder.parent)
        throw new Error("Invalid shoulder skin-only connector " + side);
      shoulderSkin.set(joint!.id, { bone: helper, rest: helper.quaternion.clone(),
        restPosition: helper.position.clone(), shoulderRestPosition: shoulder.position.clone() });
    }
    if (options.shoulderSkinBones && shoulderSkin.size !== 2)
      throw new Error("Incomplete shoulder skin connectors");
    this.shoulderConnectorSkin = shoulderSkin;
    const restPositions = new Map<string, THREE.Vector3>();
    const worldQuaternions = new Map<string, THREE.Quaternion>();
    for (const joint of graph.joints) {
      const bone = bones.get(joint.id);
      if (!bone) throw new Error("Missing FK bone " + joint.id);
      bone.updateWorldMatrix(true, false);
      restPositions.set(joint.id, bone.getWorldPosition(new THREE.Vector3()));
      worldQuaternions.set(joint.id, bone.getWorldQuaternion(new THREE.Quaternion()));
    }
    const at = (id: string | undefined): THREE.Vector3 | undefined =>
      id ? restPositions.get(id) : undefined;
    const byRole = (role: string): THREE.Vector3 | undefined =>
      at(graph.joints.find(j => j.role === role)?.id);
    const palmNormals = new Map<"right" | "left", THREE.Vector3>();
    for (const side of ["right", "left"] as const) {
      const wrist = byRole("wrist_" + side);
      const index = at(fingerId(graph, side, "index", 0));
      const middle = at(fingerId(graph, side, "middle", 0));
      const little = at(fingerId(graph, side, "little", 0));
      const thumbDistal = at(fingerId(graph, side, "thumb", 1));
      let palmar = forward.clone(); // C1 schematic fallback: no separated knuckles.
      if (wrist && index && middle && little && thumbDistal) {
        // CC0 MakeHuman rests with the palms tilted toward the body. Its
        // knuckle plane is almost perpendicular to world Z; choosing a sign
        // by dot(+Z) flips flexion unpredictably between mirrored hands.
        // The offset of the distal thumb landmark from the wrist/knuckle
        // plane identifies the *volar* half-space in the source anatomy.
        const lateral = index.clone().sub(little);
        const distal = middle.clone().sub(wrist);
        const normal = lateral.cross(distal);
        if (normal.lengthSq() > 1e-10) {
          normal.normalize();
          const volarOffset = thumbDistal.clone().sub(wrist).dot(normal);
          // A nearly coplanar thumb cannot disambiguate dorsal and palmar
          // surfaces. Fail rather than silently making an arbitrary choice.
          if (Math.abs(volarOffset) < 1e-5)
            throw new Error("Ambiguous palmar orientation for " + side + " hand");
          if (volarOffset < 0) normal.negate();
          palmar = normal;
        }
      }
      palmNormals.set(side, palmar);
    }
    this.palmarNormals = palmNormals;
    this.restWorldQuaternions = worldQuaternions;

    const frames = new Map<string, JointFrame>();
    for (const joint of graph.joints) {
      const bone = bones.get(joint.id)!;
      const role = joint.role;
      const side = sideOf(role);
      const inverseWorld = worldQuaternions.get(joint.id)!.clone().invert();
      const freedoms = new Map<AnatomicalMotion, JointFreedom>();
      const add = (motion: AnatomicalMotion, worldAxis: THREE.Vector3,
        min: number, max: number): void => {
        const local = worldAxis.clone().applyQuaternion(inverseWorld);
        if (!Number.isFinite(min) || !Number.isFinite(max) || min > max ||
            local.lengthSq() < 1e-10) throw new Error("Invalid FK frame " + joint.id);
        freedoms.set(motion, { axis: local.normalize(), min, max });
      };
      const digit = fingerRole(role);
      if (digit) {
        const handSide = fingerSide(joint.id);
        if (!handSide) throw new Error("Unscoped C1 finger " + joint.id);
        const current = at(joint.id)!;
        const childId = fingerId(graph, handSide, digit.digit, digit.index + 1);
        const child = at(childId);
        const parent = at(joint.parentId ?? undefined);
        // Last phalanx uses the preceding calibrated bone direction; never
        // falls back to an arbitrary X Euler rotation.
        const direction = safeUnit(
          (child ?? current).clone().sub(child ? current : (parent ?? current)),
          new THREE.Vector3(0, -1, 0));
        const palmar = palmNormals.get(handSide)!;
        const flexAxis = safeUnit(direction.clone().cross(palmar), pitch);
        add("flexion", flexAxis, digit.digit === "thumb" ? -0.06 : -0.10,
          digit.digit === "thumb" ? 1.10 : digit.index === 0 ? 1.42 : 1.65);
        if (digit.digit === "thumb" && digit.index === 0) {
          const opposingKnuckle = at(fingerId(graph, handSide, "ring", 0)) ??
            at(fingerId(graph, handSide, "middle", 0));
          const towardOtherDigits = opposingKnuckle ?
            opposingKnuckle.clone().sub(current) :
            new THREE.Vector3(handSide === "right" ? -1 : 1, 0, 0);
          // Opposition is the sweep toward the other digits across the palm,
          // not a rotation toward the adjacent index MCP. Project the target
          // into the thumb shaft's normal plane before forming its hinge.
          const across = towardOtherDigits.sub(direction.clone().multiplyScalar(
            towardOtherDigits.dot(direction)));
          add("opposition",
            safeUnit(direction.clone().cross(across), palmNormals.get(handSide)!),
            0, 1.25);
        }
        if (digit.index === 0 && digit.digit !== "thumb") {
          // Digital spread is rotation *within* the palm plane: its axis
          // must be the palm normal, not the finger flexion hinge.
          add("abduction", palmar, -.22, .22);
        }
      } else if (role.startsWith("clavicle_") && side) {
        add("abduction", sideAxis(side), -.12, .48);
        add("flexion", pitch, -.32, .36);
      } else if (role.startsWith("shoulder_") && side) {
        add("abduction", sideAxis(side), -.3, 2.55);
        add("flexion", pitch, -1.0, 2.05);
        const elbow = byRole("elbow_" + side);
        add("rotation", safeUnit((elbow ?? at(joint.id)!).clone().sub(at(joint.id)!),
          up), -1.35, 1.35);
      } else if (role.startsWith("elbow_") && side) {
        const shoulder = byRole("shoulder_" + side);
        const wrist = byRole("wrist_" + side);
        const elbow = at(joint.id)!;
        // The MakeHuman neutral/source bind stance is NOT a straight elbow.
        // The former hard -0.07 minimum left a 136-degree arm fully extended
        // in IK, even while the optimizer was pinned against that bound.
        // Measure the actual rest-bone interior and permit the missing legal
        // extension toward a small positive bend, never hyperextension.
        // Calibrate once per morphology at FK construction; this same shared
        // freedom is used by swords, shields, staves, archery and later poses.
        let minimumFlexion = -.07;
        if (shoulder && wrist) {
          const proximal = shoulder.clone().sub(elbow).normalize();
          const distal = wrist.clone().sub(elbow).normalize();
          const straight = proximal.clone().negate();
          const restBend = Math.acos(THREE.MathUtils.clamp(
            distal.dot(straight), -1, 1));
          const extensionAxis = distal.clone().cross(straight);
          // The source hinge is the calibrated world -X pitch. Reject
          // projection onto an incompatible plane rather than making an
          // arbitrary amount of new elbow freedom on unusual anatomy.
          if (extensionAxis.lengthSq() > 1e-10 &&
              extensionAxis.normalize().dot(pitch) < -.65) {
            const softBend = THREE.MathUtils.degToRad(8);
            minimumFlexion = -THREE.MathUtils.clamp(
              restBend-softBend, .07, .90);
          }
        }
        add("flexion", pitch, minimumFlexion, 2.45);
        // Pronation/supination originates at the proximal forearm, not at
        // the wrist. The measured elbow->wrist axis follows shoulder motion.
        add("rotation", safeUnit((wrist ?? at(joint.id)!).clone().sub(at(joint.id)!),
          new THREE.Vector3(0, -1, 0)), -1.40, 1.40);
      } else if (role.startsWith("wrist_") && side) {
        add("flexion", pitch, -.80, .80);
        add("abduction", sideAxis(side), -.38, .38);
      } else if (role.startsWith("hip_") && side) {
        add("flexion", pitch, -.55, 2.15);
        add("abduction", sideAxis(side), -.20, .85);
        add("rotation", yaw, -.65, .65);
      } else if (role.startsWith("knee_")) {
        add("flexion", kneePitch, -.07, 2.55);
        // The shin's own axis (knee -> ankle), signed so + turns it out:
        // up the shin on the left leg, down it on the right.
        const ankle = side ? byRole("ankle_" + side) : undefined;
        if (side && ankle) {
          const shin = ankle.clone().sub(at(joint.id)!);
          add("rotation", safeUnit(side === "left" ? shin.negate() : shin, yaw),
            -KNEE_TWIST.internal, KNEE_TWIST.external);
        }
      } else if (role.startsWith("ankle_") || role.startsWith("toe_")) {
        // C6.6 7b.0 (owner, 18 Dec: the standard foot IK): the ankle and toe
        // hinges follow the FOOT, not the body. A foot that toes out (9.8
        // degrees on the MakeHuman body) has its talocrural axis turned out
        // with it, so a bending ankle carries the knee over the toes; a hinge
        // square to the body sent the knee 10-23 degrees inside the foot's
        // line with the sole planted. Level, across the foot (ankle -> toe),
        // signed as the former body pitch so every existing pose keeps its
        // sense; a foot along +Z (the spike) is unchanged.
        const ankle = byRole("ankle_" + side) ?? at(joint.id)!;
        const toe = byRole("toe_" + side) ?? at(joint.id)!;
        const along = toe.clone().sub(ankle).projectOnPlane(up);
        const footLine = along.lengthSq() > 1e-8 ? along.normalize() : forward.clone();
        const hinge = safeUnit(up.clone().cross(footLine), pitch);
        if (hinge.dot(pitch) < 0) hinge.negate();
        if (role.startsWith("ankle_")) {
          add("flexion", hinge, -.62, .52);
          // Subtalar inversion (+) and eversion (-), about the foot's long
          // axis: about 26 degrees in and 15 out (AAOS: 35 / 15 for the
          // whole foot). Positive turns the sole toward the midline.
          if (side) add("abduction", footLine.clone().multiplyScalar(side === "left" ? -1 : 1), -.26, .45);
        } else add("flexion", hinge, -.45, .65);
      } else if (role === "spine_lower" || role === "chest") {
        add("rotation", yaw, -.55, .55);
        add("flexion", pitch, -.32, .42);
        add("abduction", new THREE.Vector3(0, 0, 1), -.28, .28);
      } else if (role === "neck" || role === "head") {
        add("rotation", yaw, -.75, .75);
        add("flexion", pitch, -.45, .55);
      } else if (role === "jaw") {
        const head = byRole("head");
        const neck = byRole("neck");
        const hinge = at(joint.id)!;
        // In the imported CC0 rig the mandibular tip lies anterior and below
        // the hinge; opening must lower that point away from the maxilla.
        // Derive the hinge in the measured sagittal plane rather than reusing
        // the generic head/spine pitch (-X), which *closes* the mouth.
        const cranialUp = head && neck ?
          safeUnit(head.clone().sub(neck), up) : up.clone();
        const towardChin = options.jawTipWorldRest ?
          options.jawTipWorldRest.clone().sub(hinge) :
          head ? hinge.clone().sub(head) : forward.clone();
        const anterior = towardChin.addScaledVector(cranialUp,
          -towardChin.dot(cranialUp));
        if (anterior.lengthSq() < 1e-10)
          throw new Error("Cannot calibrate sagittal jaw plane " + joint.id);
        const openingHinge = cranialUp.clone().cross(anterior.normalize());
        add("flexion", openingHinge, 0, .65);
      } else if (role === "pelvis") {
        add("rotation", yaw, -.55, .55);
      }
      frames.set(joint.id, {
        jointId: joint.id, role, rest: bone.quaternion.clone(), freedoms,
      });
    }
    this.frames = frames;
    this.restRootPosition.copy(bones.get(graph.joints[0]!.id)!.position);
  }

  /**
   * C6 rest-relative quaternion playback on the SAME calibrated C2/C5 bones.
   * The external retargeter produces local deltas; this method owns both the
   * semantic bones and their weighted skin-only siblings. Never animate vertices.
   * Source deltas must be checked and normalized before mutating any bone.
   */
  private readonly updates=new Map<string,number>();
  private readonly deltaRotation=new THREE.Quaternion();
  private readonly twistRotation=new THREE.Quaternion();
  private readonly rootOffset=new THREE.Vector3();
  applyRestDeltas(samples: readonly {
    readonly jointId: string;
    readonly rotation?: readonly [number, number, number, number];
    readonly translation?: readonly [number, number, number];
  }[], refreshWorld=true): void {
    const updates=this.updates;
    updates.clear();
    for (let i=0;i<samples.length;i++) {
      const sample=samples[i]!;
      if (updates.has(sample.jointId) || !this.frames.has(sample.jointId))
        throw new Error("Invalid animation joint " + sample.jointId);
      if (sample.rotation) {
        const q = sample.rotation;
        if (!q.every(Number.isFinite) || Math.abs(Math.hypot(...q) - 1) > 1e-5)
          throw new Error("Invalid animation quaternion " + sample.jointId);
      }
      if (sample.translation &&
          (sample.jointId !== this.graph.joints[0]!.id ||
           !sample.translation.every(Number.isFinite) ||
           sample.translation.some(v => Math.abs(v) > MAX_PRESENTATION_PELVIS_OFFSET_METERS)))
        throw new Error("Invalid presentation pelvis offset " + sample.jointId);
      updates.set(sample.jointId, i);
    }
    for (const joint of this.graph.joints) {
      const frame = this.frames.get(joint.id)!;
      const bone = this.bones.get(joint.id)!;
      const index=updates.get(joint.id);
      const sample=index===undefined?undefined:samples[index];
      const delta=this.deltaRotation;
      if(sample?.rotation) delta.set(...sample.rotation);
      else delta.identity();
      bone.quaternion.copy(frame.rest).multiply(delta);
      if (joint.parentId === null) {
        bone.position.copy(this.restRootPosition);
        if (sample?.translation)
          bone.position.add(this.rootOffset.set(...sample.translation));
      }
      const forearm = this.proximalForearmSkin.get(joint.id);
      if (forearm) {
        // Separate axial pronation from elbow swing in the calibrated local
        // forearm basis: lowerarm01 weights must NOT inherit the full twist.
        const axis = frame.freedoms.get("rotation")?.axis;
        if (!axis) throw new Error("Missing calibrated forearm twist axis");
        const projection = delta.x*axis.x + delta.y*axis.y + delta.z*axis.z;
        const twist = this.twistRotation.set(
          axis.x*projection, axis.y*projection, axis.z*projection, delta.w);
        if (twist.lengthSq() < 1e-10) throw new Error("Ambiguous forearm twist");
        twist.normalize().invert();
        const swing = delta.multiply(twist).normalize();
        forearm.quaternion.copy(frame.rest).multiply(swing);
      }
      this.syncShoulderConnector(joint.id, bone);
    }
    if(refreshWorld) this.bones.get(this.graph.joints[0]!.id)!.updateWorldMatrix(true, true);
  }

  private readonly restRootPosition: THREE.Vector3 = new THREE.Vector3();

  private shoulderConnectorShare = 0.5;
  /** Presentation-only skin tuning; never changes semantic joints. */
  setShoulderConnectorShare(share: number): void {
    if (!Number.isFinite(share) || share < 0 || share > 1)
      throw new Error("Invalid shoulder connector share");
    this.shoulderConnectorShare = share;
  }
  private syncShoulderConnector(id: string, shoulder: THREE.Bone): void {
    const skin = this.shoulderConnectorSkin.get(id);
    if (!skin) return;
    const frame = this.frames.get(id)!;
    const localDelta = frame.rest.clone().invert().multiply(shoulder.quaternion);
    const partial = new THREE.Quaternion().slerp(localDelta, this.shoulderConnectorShare);
    skin.bone.quaternion.copy(skin.rest).multiply(partial);
    const offset = skin.shoulderRestPosition.clone().sub(skin.restPosition);
    const rotated = offset.clone().applyQuaternion(partial);
    skin.bone.position.copy(skin.restPosition).add(offset.sub(rotated));
  }

  /** Prevalidate the whole command before changing any bones. Fixed DOF order
   * makes results independent of caller target order or Map insertion order. */
  /** Numerical arm trials only. The caller first applies the fixed pose,
   * then publishes the winning pose with apply() including skin helpers.
   * Reuse the same anatomical order, rest frames and calibrated bounds. */
  armTrial(channels:readonly Pick<JointTarget,"jointId"|"motion">[],palms:readonly THREE.Bone[]){
    const delta=new THREE.Quaternion();
    const joints=[...new Set(channels.map(c=>c.jointId))].map(id=>{
      const bone=this.bones.get(id)!,frame=this.frames.get(id)!;
      const axes=order.flatMap(m=>{
        const i=channels.findIndex(c=>c.jointId===id&&c.motion===m);
        return i<0?[]:[{i,f:frame.freedoms.get(m)!}];
      });
      return {bone,frame,axes};
    });
    return (values:readonly number[])=>{
      for(const {bone,frame,axes} of joints){
        bone.quaternion.copy(frame.rest);
        for(const {i,f} of axes){
          const angle=THREE.MathUtils.clamp(values[i]!,f.min,f.max);
          if(angle)bone.quaternion.multiply(delta.setFromAxisAngle(f.axis,angle));
        }
      }
      for(const p of palms)p.updateWorldMatrix(true,false);
    };
  }

  apply(targets: readonly JointTarget[]): void {
    const commands = new Map<string, Map<AnatomicalMotion, number>>();
    for (const target of targets) {
      const frame = this.frames.get(target.jointId);
      const freedom = frame?.freedoms.get(target.motion);
      if (!freedom || !Number.isFinite(target.radians))
        throw new Error("Unsupported anatomical FK target " +
          target.jointId + "/" + target.motion);
      let motions = commands.get(target.jointId);
      if (!motions) { motions = new Map(); commands.set(target.jointId, motions); }
      if (motions.has(target.motion))
        throw new Error("Duplicate anatomical FK target " + target.jointId + "/" + target.motion);
      motions.set(target.motion,
        THREE.MathUtils.clamp(target.radians, freedom.min, freedom.max));
    }
    // The knee's twist opens with its bend (a coupled limit).
    for (const [jointId, motions] of commands) {
      const twist = motions.get("rotation");
      if (twist === undefined || !this.frames.get(jointId)!.role.startsWith("knee_")) continue;
      const lim = kneeTwistLimit(motions.get("flexion") ?? 0);
      motions.set("rotation", THREE.MathUtils.clamp(twist, lim.min, lim.max));
    }
    for (const joint of this.graph.joints) {
      const frame = this.frames.get(joint.id)!;
      const bone = this.bones.get(joint.id)!;
      bone.quaternion.copy(frame.rest);
      if (joint.parentId === null) bone.position.copy(this.restRootPosition);
      const helper = this.proximalForearmSkin.get(joint.id);
      if (helper) helper.quaternion.copy(frame.rest);
      const shoulderSkin = this.shoulderConnectorSkin.get(joint.id);
      if (shoulderSkin) {
        shoulderSkin.bone.quaternion.copy(shoulderSkin.rest);
        shoulderSkin.bone.position.copy(shoulderSkin.restPosition);
      }
      const motions = commands.get(joint.id);
      if (!motions) continue;
      for (const motion of order) {
        const angle = motions.get(motion);
        if (angle === undefined || angle === 0) continue;
        const delta = new THREE.Quaternion().setFromAxisAngle(
          frame.freedoms.get(motion)!.axis, angle);
        bone.quaternion.multiply(delta);
        // The proximal forearm follows bend, but excludes pronation.
        // The semantic elbow + wrist remain fully rotated, preserving C2.3.
        // The pinned source lowerarm01 weights extend into 162/248 wrist
        // vertices on each side. Partial elbow flexion drags that same skin
        // away from the fully flexed lowerarm02/wrist chain. Share FULL
        // elbow bend (as before PR #26); omit only axial pronation here.
        if (helper && motion !== "rotation") helper.quaternion.multiply(delta);
      }
      this.syncShoulderConnector(joint.id, bone);
    }
    this.bones.get(this.graph.joints[0]!.id)!.updateWorldMatrix(true, true);
  }
}
