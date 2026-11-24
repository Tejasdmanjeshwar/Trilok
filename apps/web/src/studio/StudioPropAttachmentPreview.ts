import * as THREE from "three";
import {
  createHeldPropAttachmentSampler,
  type HeldPropAttachmentSamplerV1,
  type PropAttachmentProfileV1,
} from "@trilok/character-core";
import type {StudioHumanModel} from "./StudioHumanModel";

export interface StudioPropAttachmentPreviewOptions {
  readonly expectedTargetRigSha256?: string;
  readonly disposePropObject?: boolean;
}

/** Presentation-only adapter: preserves the prop asset's own local transform beneath the source wrist frame. */
export class StudioPropAttachmentPreview {
  readonly object: THREE.Group;
  readonly parentJointId: string;
  readonly targetCanonicalSide: "left" | "right";
  readonly physicalSide: "left" | "right";
  private readonly sampler: HeldPropAttachmentSamplerV1;
  private readonly parent: THREE.Bone;
  private readonly propObject: THREE.Object3D;
  private readonly disposePropResources: boolean;
  private disposed = false;

  constructor(
    model: StudioHumanModel,
    profile: PropAttachmentProfileV1,
    actionId: string,
    propObject: THREE.Object3D,
    options: StudioPropAttachmentPreviewOptions = {},
  ) {
    this.sampler = createHeldPropAttachmentSampler(
      profile, model.human.spike.graph, actionId,
      options.expectedTargetRigSha256 ?? profile.targetRigSha256,
    );
    const initial = this.sampler.sample(0);
    if (!initial) throw new Error("Throwing prop is released at preview start");
    const parent = model.human.spike.bones.get(initial.parentJointId);
    if (!parent) throw new Error("Missing prop attachment wrist " + initial.parentJointId);
    this.parent = parent;
    this.parentJointId = initial.parentJointId;
    this.targetCanonicalSide = initial.targetCanonicalSide;
    this.physicalSide = initial.physicalSide;
    this.propObject = propObject;
    this.disposePropResources = options.disposePropObject ?? false;
    this.object = new THREE.Group();
    this.object.name = "StudioPropAttachmentPreview:" + actionId;
    this.object.add(propObject);
    this.parent.add(this.object);
    this.apply(initial);
  }

  private apply(sample: NonNullable<ReturnType<HeldPropAttachmentSamplerV1["sample"]>>): void {
    this.object.position.set(...sample.positionMeters);
    this.object.quaternion.set(...sample.rotation);
    this.object.updateMatrix();
  }

  setTime(seconds: number): boolean {
    if (this.disposed) throw new Error("Prop attachment preview is disposed");
    const sample = this.sampler.sample(seconds);
    if (!sample) {
      this.object.visible = false;
      return false;
    }
    this.object.visible = true;
    this.apply(sample);
    return true;
  }

  update(): void {
    if (this.disposed) return;
    this.parent.updateWorldMatrix(true, false);
    this.object.updateMatrixWorld(true);
  }

  dispose(): void {
    if (this.disposed) return;
    this.object.removeFromParent();
    if (this.disposePropResources) {
      const geometries = new Set<THREE.BufferGeometry>();
      const materials = new Set<THREE.Material>();
      this.propObject.traverse(child => {
        const drawable = child as THREE.Object3D & {
          geometry?: THREE.BufferGeometry;
          material?: THREE.Material | THREE.Material[];
        };
        if (drawable.geometry) geometries.add(drawable.geometry);
        if (Array.isArray(drawable.material))
          drawable.material.forEach(material => materials.add(material));
        else if (drawable.material) materials.add(drawable.material);
      });
      geometries.forEach(geometry => geometry.dispose());
      materials.forEach(material => material.dispose());
    }
    this.disposed = true;
  }
}

/** Diagnostic proxy only; not a production weapon asset. */
export function createThrowingSpearDiagnosticProxy(): THREE.Group {
  const prop = new THREE.Group();
  prop.name = "source-javelin-diagnostic-proxy";
  const wood = new THREE.MeshStandardMaterial({color: 0x806342, roughness: 0.82});
  const metal = new THREE.MeshStandardMaterial({color: 0x9ca7b2, metalness: 0.58, roughness: 0.38});
  const grip = new THREE.MeshStandardMaterial({color: 0xd6a64d, roughness: 0.7});
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 1.65, 10), wood);
  shaft.position.y = 0.305;
  prop.add(shaft);
  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.018, 0.12, 10), metal);
  tip.position.y = 1.13;
  prop.add(tip);
  const butt = new THREE.Mesh(new THREE.ConeGeometry(0.012, 0.04, 8), metal);
  butt.rotation.z = Math.PI;
  butt.position.y = -0.52;
  prop.add(butt);
  prop.add(new THREE.Mesh(new THREE.SphereGeometry(0.016, 12, 8), grip));
  prop.add(new THREE.AxesHelper(0.11));
  // Matches the source javelin FBX model root's local +90-degree X transform.
  prop.rotation.x = Math.PI / 2;
  return prop;
}
