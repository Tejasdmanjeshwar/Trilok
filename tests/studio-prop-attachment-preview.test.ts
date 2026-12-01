import * as THREE from "three";
import {describe,expect,it,vi} from "vitest";
import {
  canonicalRigIdentity,createAnatomyPreset,
  type PropAttachmentProfileV1,
} from "../packages/character-core/src/index";
import type {StudioHumanModel} from "../apps/web/src/studio/StudioHumanModel";
import {primaryHand} from "../apps/web/src/studio/StudioTwoHandGrip";
import {
  StudioPropAttachmentPreview,createThrowingSpearDiagnosticProxy,
} from "../apps/web/src/studio/StudioPropAttachmentPreview";

function fixture() {
  const graph = createAnatomyPreset({archetype:"human"});
  const right = "root/humanoid[0]/arm[right,0]/wrist/joint";
  const left = "root/humanoid[0]/arm[left,0]/wrist/joint";
  const profile: PropAttachmentProfileV1 = {
    schemaVersion:1,id:"kevin-throwing-prop-attachments-v1",
    sourcePack:"Human Throwing Animations FREE",
    sourceArchiveSha256:"a".repeat(64),sourceRigSha256:"b".repeat(64),
    targetRigSha256:"c".repeat(64),coordinates:"trilok-y-up-z-forward-meters",
    rig:canonicalRigIdentity(graph),
    frames:[
      {id:"right-helper-to-right-canonical",sourceBoneId:"B-handProp.R",
        parentJointId:right,targetCanonicalSide:"right",physicalSide:"right",
        positionMeters:[-0.013,-0.092,0.075] as const,rotation:[0,0,0,1] as const},
      {id:"left-helper-to-left-canonical",sourceBoneId:"B-handProp.L",
        parentJointId:left,targetCanonicalSide:"left",physicalSide:"left",
        positionMeters:[0.013,-0.092,0.075] as const,rotation:[0,0,0,1] as const},
    ],
    actions:[{id:"kevin-throw-spear-right",sourceClipId:"HumanM@ThrowSpear01_R",
      sourceFile:"Animations/Male/Combat/Thrown/Weapon/Spear/HumanM@ThrowSpear01_R.fbx",
      sourceClipSha256:"d".repeat(64),frameId:"right-helper-to-right-canonical",
      durationSeconds:2.4,releaseAtSeconds:1.1,releaseDetectionThresholdMeters:0.01,
      sourcePropResetAtEnd:true}],
    license:"Unity Asset Store EULA",
  };
  const wrist = new THREE.Bone();
  const root = new THREE.Group(); root.add(wrist); root.updateMatrixWorld(true);
  const model = ({human:{spike:{graph,bones:new Map([[right,wrist]])}}}) as unknown as StudioHumanModel;
  return {graph,right,wrist,root,model,profile};
}

describe("StudioPropAttachmentPreview",()=>{
  it("focuses the canonical wrist used by the physical right-hand source throw",()=>{
    expect(primaryHand("throwing-right")).toBe("right");
  });
  it("attaches beneath the source wrist frame without overwriting prop-local transforms",()=>{
    const {model,wrist,profile}=fixture();
    const prop=new THREE.Group(); prop.rotation.x=Math.PI/2;
    const preview=new StudioPropAttachmentPreview(model,profile,
      "kevin-throw-spear-right",prop,{expectedTargetRigSha256:"c".repeat(64)});
    expect(preview.object.parent).toBe(wrist);
    expect(preview.object.position.toArray()).toEqual([-0.013,-0.092,0.075]);
    expect(preview.targetCanonicalSide).toBe("right");
    expect(preview.physicalSide).toBe("right");
    expect(prop.parent).toBe(preview.object);
    expect(prop.rotation.x).toBeCloseTo(Math.PI/2,12);
    preview.update(); preview.dispose();
    expect(preview.object.parent).toBeNull();
    expect(prop.rotation.x).toBeCloseTo(Math.PI/2,12);
  });

  it("hides at release, rewinds, and disposes owned resources exactly once",()=>{
    const {model,profile}=fixture();
    const prop=new THREE.Group();
    const geometry=new THREE.BoxGeometry();
    const material=new THREE.MeshBasicMaterial();
    prop.add(new THREE.Mesh(geometry,material));
    const geometryDispose=vi.spyOn(geometry,"dispose");
    const materialDispose=vi.spyOn(material,"dispose");
    const preview=new StudioPropAttachmentPreview(model,profile,
      "kevin-throw-spear-right",prop,{disposePropObject:true});
    expect(preview.setTime(1.099)).toBe(true);
    expect(preview.setTime(1.1)).toBe(false);
    expect(preview.object.visible).toBe(false);
    expect(preview.setTime(0.5)).toBe(true);
    expect(preview.object.visible).toBe(true);
    preview.dispose(); preview.dispose();
    expect(geometryDispose).toHaveBeenCalledTimes(1);
    expect(materialDispose).toHaveBeenCalledTimes(1);
  });

  it("creates a source-axis spear diagnostic proxy",()=>{
    const prop=createThrowingSpearDiagnosticProxy();
    expect(prop.rotation.x).toBeCloseTo(Math.PI/2,12);
    expect(prop.children.some(child=>child instanceof THREE.AxesHelper)).toBe(true);
    expect(prop.children.filter(child=>child instanceof THREE.Mesh)).toHaveLength(4);
  });
});
