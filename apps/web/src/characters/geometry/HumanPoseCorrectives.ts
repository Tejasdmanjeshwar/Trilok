import * as THREE from "three";
import type { AnatomicalHuman } from "./AnatomicalTemplate";
import type { JointTarget } from "./AnatomicalFK";

export type CorrectiveJointRole = "shoulder_right" | "shoulder_left" |
  "hip_right" | "hip_left";
const ROLES: readonly CorrectiveJointRole[] =
  ["shoulder_right", "shoulder_left", "hip_right", "hip_left"];
/** Opt-in C3.3 morph-target corrections are purely presentation. Source mesh,
 * skin weights, C1 IDs, rest pose and the combat authority remain untouched. */
export class HumanPoseCorrectives {
  readonly roles = ROLES;
  private readonly mesh: THREE.SkinnedMesh;
  private readonly animationStrengths=new Map<string,number>();
  private readonly shoulderPosition=new THREE.Vector3();
  private readonly elbowPosition=new THREE.Vector3();
  private readonly chestRotation=new THREE.Quaternion();
  private readonly roleJointIds = new Map<CorrectiveJointRole, string>();
  private readonly originalTargets: readonly (THREE.BufferAttribute | THREE.InterleavedBufferAttribute)[];
  private readonly originalRelative: boolean;
  private disposed = false;

  /** Optional C6.4 shoulder-top fill (issue #121 family). When enabled, two
   * extra morph targets (left, right) lift the superior shoulder surface as
   * the upper arm rises above the shoulder, countering the linear-blend
   * collapse between clavicle and deltoid. Off by default: the C3.3 four-
   * target contract is unchanged unless a caller opts in. */
  private readonly elevation: readonly {
    readonly side: "right" | "left"; readonly shoulderId: string;
    readonly elbowId: string; readonly chestId: string;
    /** Bind-pose world down, expressed in the chest's bind frame. */
    readonly downChest: THREE.Vector3;
  }[];
  private readonly spikeBones: ReadonlyMap<string, THREE.Bone>;
  /** C6.4 Studio default, from the raised-arm diagnosis (shoulder-cap
   * sinking measured on CPU-skinned Kevin holds). */
  static readonly STUDIO_ELEVATION_FILL_METERS = .06;
  constructor(human: AnatomicalHuman,
    options: { readonly elevationFill?: { readonly amplitudeMeters: number } } = {}) {
    const {mesh, spike, template} = human;
    const geom = mesh.geometry;
    if (geom !== template.geometry || geom.morphAttributes.position?.length)
      throw new Error("C3.3 requires an unmodified morphed CC0 geometry");
    const positions = geom.getAttribute("position");
    const skinIndices = geom.getAttribute("skinIndex");
    const skinWeights = geom.getAttribute("skinWeight");
    if (!positions || !skinIndices || !skinWeights ||
        skinIndices.itemSize !== 4 || skinWeights.itemSize !== 4)
      throw new Error("Invalid C3.3 surface ownership");
    // Joint centres come from the skeleton's BIND data (bindMatrix and bone
    // inverses), the same space as the source vertices. Reading live bone
    // world positions made the targets depend on whatever pose the skeleton
    // held when correctives were first created (Studio creates them lazily).
    const bindMatrix = (bone: THREE.Bone) => {
      const index = spike.skeleton.bones.indexOf(bone);
      const inverse = spike.skeleton.boneInverses[index];
      if (index < 0 || !inverse) throw new Error("Missing C3.3 bind data");
      return new THREE.Matrix4().copy(inverse).invert().premultiply(mesh.bindMatrix);
    };
    const bindPosition = (bone: THREE.Bone) =>
      new THREE.Vector3().setFromMatrixPosition(bindMatrix(bone));
    const centers = new Map<CorrectiveJointRole, THREE.Vector3>();
    const distal = new Map<CorrectiveJointRole, THREE.Vector3>();
    const indices = new Map<CorrectiveJointRole, number>();
    for (const role of ROLES) {
      const jointIndex = spike.graph.joints.findIndex(j => j.role === role);
      if (jointIndex < 0) throw new Error("Missing C3.3 joint " + role);
      const id = spike.graph.joints[jointIndex]!.id;
      const nextRole = role.startsWith("shoulder") ? "elbow" : "knee";
      const nextJoint = spike.graph.joints.find(j =>
        j.role === nextRole + role.slice(role.indexOf("_")));
      if (!nextJoint) throw new Error("Missing C3.3 distal joint " + role);
      centers.set(role, bindPosition(spike.bones.get(id)!));
      distal.set(role, bindPosition(spike.bones.get(nextJoint.id)!));
      indices.set(role, jointIndex);
      this.roleJointIds.set(role, id);
    }
    const targets: (THREE.BufferAttribute | THREE.InterleavedBufferAttribute)[] = [];
    for (const role of ROLES) {
      const center = centers.get(role)!;
      const axis = distal.get(role)!.clone().sub(center);
      const length = axis.length();
      // A fixed adult 15 cm cutoff rejects valid infant-generated limbs.
      // The same source skeleton permits any finite, noncollapsed two-link
      // segment; short limbs receive proportionately smaller correctives.
      if (!Number.isFinite(length) || length <= 1e-5)
        throw new Error("C3.3 collapsed limb " + role);
      axis.divideScalar(length);
      const data = new Float32Array(positions.count * 3);
      const isArm = role.startsWith("shoulder");
      const maxDistance = Math.min(length * .32, isArm ? .105 : .13);
      const jointIndex = indices.get(role)!;
      const side = role.endsWith("_right") ? "right" : "left";
      for (let i = 0; i < positions.count; i++) {
        const p = new THREE.Vector3().fromBufferAttribute(positions, i);
        const fromCenter = p.sub(center);
        const along = fromCenter.dot(axis);
        const radial = fromCenter.addScaledVector(axis, -along);
        const radialLength = radial.length();
        if (radialLength < 1e-5 || Math.abs(along) > maxDistance ||
            radialLength > (isArm ? .18 : .23)) continue;
        let ownership = 0;
        for (let k = 0; k < 4; k++) {
          const index = skinIndices.getComponent(i,k);
          const joint = spike.graph.joints[index];
          const matching = index === jointIndex ||
            (joint?.role === (isArm ? "clavicle_" : "pelvis") + side) ||
            (joint?.role === (isArm ? "elbow_" : "knee_") + side) ||
            (joint?.role === "pelvis" && !isArm) ||
            (isArm && index >= spike.graph.joints.length &&
              spike.skeleton.bones[index]?.name ===
              "C2_SKIN_SHOULDER_CONNECTOR_" + side.toUpperCase());
          if (matching) ownership += skinWeights.getComponent(i,k);
        }
        // Fixed bounded and smooth radial correction around the actual joint
        // while preserving UV-seam duplicates and uncorrected hand/foot geometry.
        const u = Math.abs(along) / maxDistance;
        const envelope = (1 - u*u)**2 * Math.min(1, ownership);
        const amplitude = (isArm ? .012 : .015) *
          Math.min(1,length/.15) * envelope;
        const offset = radial.multiplyScalar(amplitude / radialLength);
        data[i*3] = offset.x;
        data[i*3+1] = offset.y;
        data[i*3+2] = offset.z;
      }
      targets.push(new THREE.Float32BufferAttribute(data,3));
    }
    const elevation: {side:"right"|"left";shoulderId:string;elbowId:string;
      chestId:string;downChest:THREE.Vector3}[] = [];
    const fill = options.elevationFill;
    if (fill) {
      if (!Number.isFinite(fill.amplitudeMeters) || fill.amplitudeMeters < 0 ||
          fill.amplitudeMeters > .12)
        throw new Error("Invalid shoulder elevation fill amplitude");
      const chest = spike.graph.joints.find(j => j.role === "chest");
      if (!chest) throw new Error("Missing chest for shoulder elevation fill");
      const chestBone = spike.bones.get(chest.id)!;
      const chestRestInverse = new THREE.Quaternion().setFromRotationMatrix(
        new THREE.Matrix4().extractRotation(bindMatrix(chestBone))).invert();
      for (const side of ["right", "left"] as const) {
        const role: CorrectiveJointRole = side === "right" ? "shoulder_right" : "shoulder_left";
        const shoulderId = this.roleJointIds.get(role)!;
        const elbow = spike.graph.joints.find(j => j.role === "elbow_" + side)!;
        const center = centers.get(role)!;
        const armRest = distal.get(role)!.clone().sub(center).normalize();
        const jointIndex = indices.get(role)!;
        const clavicleIndex = spike.graph.joints.findIndex(j => j.role === "clavicle_" + side);
        const data = new Float32Array(positions.count * 3);
        const radius = .12;
        for (let i = 0; i < positions.count; i++) {
          const rel = new THREE.Vector3().fromBufferAttribute(positions, i).sub(center);
          const distance = rel.length();
          // Shoulder cap around and above the joint; not the armpit and not
          // the rigid upper-arm surface further down the limb.
          if (distance < 1e-5 || distance > radius || rel.y < -.01 ||
              rel.dot(armRest) > .06) continue;
          // Linear blend collapses vertices SHARED between the static
          // clavicle/torso and the rising arm towards the joint. Push those
          // outward radially, most where the split is closest to even.
          let arm = 0, total = 0;
          for (let k = 0; k < 4; k++) {
            const index = skinIndices.getComponent(i, k);
            const w = skinWeights.getComponent(i, k);
            total += w;
            if (index === jointIndex || (index >= spike.graph.joints.length &&
                spike.skeleton.bones[index]?.name ===
                  "C2_SKIN_SHOULDER_CONNECTOR_" + side.toUpperCase()))
              arm += w;
          }
          if (total <= 0 || clavicleIndex < 0) continue;
          const share = arm / total;
          const mixed = 4 * share * (1 - share);
          if (mixed <= 1e-3) continue;
          const u = distance / radius;
          const envelope = (1 - u * u) ** 2 * mixed *
            THREE.MathUtils.smoothstep(rel.y, -.01, .03);
          const offset = rel.multiplyScalar(fill.amplitudeMeters * envelope / distance);
          data[i * 3] = offset.x;
          data[i * 3 + 1] = offset.y;
          data[i * 3 + 2] = offset.z;
        }
        targets.push(new THREE.Float32BufferAttribute(data, 3));
        elevation.push({side, shoulderId, elbowId: elbow.id, chestId: chest.id,
          downChest: new THREE.Vector3(0, -1, 0).applyQuaternion(chestRestInverse)});
      }
    }
    this.elevation = elevation;
    this.mesh = mesh;
    this.spikeBones = spike.bones;
    this.originalTargets = geom.morphAttributes.position ?? [];
    this.originalRelative = geom.morphTargetsRelative;
    geom.morphTargetsRelative = true;
    geom.morphAttributes.position = targets;
    mesh.updateMorphTargets();
    this.apply([]);
  }
  /** Input is the exact validated FK command used to pose the same skeleton.
   * No separate RNG, camera, physics state or frame-time accumulation. */
  apply(targets: readonly JointTarget[]): void {
    if (this.disposed) throw new Error("Disposed C3.3 pose correctives");
    const influences = this.mesh.morphTargetInfluences;
    if (!influences || influences.length !== ROLES.length + this.elevation.length)
      throw new Error("Missing C3.3 morph influences");
    const strength = new Map<string, number>();
    for (const target of targets) {
      if (!Number.isFinite(target.radians)) throw new Error("Nonfinite C3.3 angle");
      if (target.motion !== "flexion" && target.motion !== "abduction") continue;
      const intensity = THREE.MathUtils.clamp(Math.abs(target.radians) / 1.45,0,1);
      strength.set(target.jointId,Math.max(strength.get(target.jointId)??0,intensity));
    }
    for (let i = 0; i < ROLES.length; i++)
      influences[i] = strength.get(this.roleJointIds.get(ROLES[i]!)!) ?? 0;
    this.applyElevation(influences, targets.length > 0);
  }
  /** React to sampled skeletal motion through the existing C3 morph targets.
   * This is driven by actual retargeted quaternion displacement, not guessed
   * procedural FK angles. Only shoulder/hip regions own these morph targets. */
  applyAnimationSamples(samples: readonly {
    readonly jointId: string;
    readonly rotation?: readonly [number, number, number, number];
  }[]): void {
    if (this.disposed) throw new Error("Disposed C3.3 pose correctives");
    const strengths=this.animationStrengths;
    strengths.clear();
    for (const sample of samples) {
      if (!sample.rotation) continue;
      const q = sample.rotation;
      if (!q.every(Number.isFinite)) throw new Error("Nonfinite animation quaternion");
      const angle = 2 * Math.acos(THREE.MathUtils.clamp(Math.abs(q[3]), 0, 1));
      strengths.set(sample.jointId, THREE.MathUtils.clamp(angle / 1.45, 0, 1));
    }
    const influences = this.mesh.morphTargetInfluences;
    if (!influences || influences.length !== ROLES.length + this.elevation.length)
      throw new Error("Missing C3.3 morph influences");
    for (let i = 0; i < ROLES.length; i++)
      influences[i] = strengths.get(this.roleJointIds.get(ROLES[i]!)!) ?? 0;
    this.applyElevation(influences, samples.length > 0);
  }
  /** Drive the shoulder-top fill from the CURRENT posed skeleton (call after
   * FK): upper-arm direction measured against bind-pose down in the chest
   * frame. 0 below ~95 degrees of elevation, full by ~160 (arm overhead). */
  private applyElevation(influences: number[], posed: boolean): void {
    for (let i = 0; i < this.elevation.length; i++) {
      const e = this.elevation[i]!;
      let value = 0;
      if (posed) {
        const shoulder = this.spikeBones.get(e.shoulderId)!.getWorldPosition(this.shoulderPosition);
        const elbow = this.spikeBones.get(e.elbowId)!.getWorldPosition(this.elbowPosition);
        const chest = this.spikeBones.get(e.chestId)!.getWorldQuaternion(this.chestRotation);
        const arm = elbow.sub(shoulder);
        if (arm.lengthSq() > 1e-10) {
          const degrees = THREE.MathUtils.radToDeg(
            arm.normalize().applyQuaternion(chest.invert()).angleTo(e.downChest));
          value = THREE.MathUtils.smoothstep(degrees, 95, 160);
        }
      }
      influences[ROLES.length + i] = value;
    }
  }
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.applyReset();
    this.mesh.geometry.morphAttributes.position = [...this.originalTargets];
    this.mesh.geometry.morphTargetsRelative = this.originalRelative;
    this.mesh.updateMorphTargets();
  }
  private applyReset(): void {
    for (let i=0; i<(this.mesh.morphTargetInfluences?.length??0); i++)
      this.mesh.morphTargetInfluences![i]=0;
  }
}
