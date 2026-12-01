import {readFileSync} from "node:fs";
import {describe,expect,it} from "vitest";
import {
  canonicalRigIdentity,createAnatomyPreset,createHeldPropAttachmentSampler,
  sampleHeldPropAttachment,validatePropAttachmentProfile,
  type PropAttachmentProfileV1,
} from "../packages/character-core/src/index";

const sha="a".repeat(64);
function fixture(){
  const graph=createAnatomyPreset({archetype:"human"});
  const right="root/humanoid[0]/arm[right,0]/wrist/joint";
  const left="root/humanoid[0]/arm[left,0]/wrist/joint";
  const profile:PropAttachmentProfileV1={
    schemaVersion:1,id:"kevin-throwing-test",
    rig:canonicalRigIdentity(graph),
    sourceRigSha256:sha,targetRigSha256:"b".repeat(64),
    sourceArchiveSha256:"c".repeat(64),
    sourcePack:"Human Throwing Animations FREE",
    license:"Unity Asset Store EULA",
    coordinates:"trilok-y-up-z-forward-meters",
    frames:[
      {id:"source-right",sourceBoneId:"B-handProp.R",targetCanonicalSide:"right",physicalSide:"right",
        parentJointId:right,positionMeters:[-.013,-.092,.075],
        rotation:[0.49489081090084974,0.5602321308868721,0.1013556048960603,0.6564678866205168]},
      {id:"source-left",sourceBoneId:"B-handProp.L",targetCanonicalSide:"left",physicalSide:"left",
        parentJointId:left,positionMeters:[.013,-.092,.075],
        rotation:[0.49488661970874476,-0.5602319835317707,-0.10135940968210291,0.6564705845125169]},
    ],
    actions:[{
      id:"throw-spear-right",sourceClipId:"kevin-throw-spear-right",
      sourceFile:"Animations/Male/Combat/Thrown/Weapon/Spear/HumanM@ThrowSpear01_R.fbx",
      sourceClipSha256:"d".repeat(64),frameId:"source-right",
      durationSeconds:2.4,releaseAtSeconds:1.1,
      releaseDetectionThresholdMeters:.01,sourcePropResetAtEnd:true,
    }],
  };
  return {graph,profile,right,left};
}

describe("source-backed prop attachment profiles",()=>{
  it("binds the source prop helper to the measured C1 wrist frame until release",()=>{
    const {graph,profile,right}=fixture();
    validatePropAttachmentProfile(profile,graph,"b".repeat(64));
    expect(sampleHeldPropAttachment(profile,graph,"throw-spear-right",0)).toMatchObject({
      parentJointId:right,sourceBoneId:"B-handProp.R",targetCanonicalSide:"right",physicalSide:"right",
      releaseAtSeconds:1.1,
    });
    expect(sampleHeldPropAttachment(profile,graph,"throw-spear-right",1.099)).not.toBeNull();
    expect(sampleHeldPropAttachment(profile,graph,"throw-spear-right",1.1)).toBeNull();
    expect(sampleHeldPropAttachment(profile,graph,"throw-spear-right",2.4)).toBeNull();
  });

  it("maps each source hand to the same anatomical canonical side",()=>{
    const {graph,profile,right,left}=fixture();
    expect(profile.frames.map(frame=>[frame.sourceBoneId,frame.targetCanonicalSide,frame.physicalSide,frame.parentJointId]))
      .toEqual([
        ["B-handProp.R","right","right",right],
        ["B-handProp.L","left","left",left],
      ]);
    validatePropAttachmentProfile(profile,graph);
  });

  it("validates the checked-in hash-pinned Kevin throwing profile",()=>{
    const graph=createAnatomyPreset({archetype:"human"});
    const committed=JSON.parse(readFileSync(new URL(
      "../assets/animations/library/props/prop-attachments.v1.json",
      import.meta.url,
    ),"utf8")) as PropAttachmentProfileV1;
    validatePropAttachmentProfile(committed,graph,
      "b39395b69f4e7fa33b63fb6788978d5a9890e000ac373c4f2c7ff92efd8f96b3");
    expect(committed.actions.map(action=>action.releaseAtSeconds)).toEqual([
      0.6333333333333333,0.7666666666666667,0.8666666666666667,1.1,
    ]);
    expect(committed.frames[0]).toMatchObject({
      sourceBoneId:"B-handProp.R",targetCanonicalSide:"right",physicalSide:"right",
    });
  });

  it("validates once when creating a sampler and returns null at release",()=>{
    const {graph,profile,right}=fixture();
    const sampler=createHeldPropAttachmentSampler(profile,graph,"throw-spear-right","b".repeat(64));
    expect(sampler.sample(0)?.parentJointId).toBe(right);
    expect(sampler.sample(1.099)).not.toBeNull();
    expect(sampler.sample(1.1)).toBeNull();
  });

  it("rejects stale target calibration and malformed transforms",()=>{
    const {graph,profile}=fixture();
    expect(()=>validatePropAttachmentProfile(profile,graph,"e".repeat(64)))
      .toThrow(/stale target rig calibration/);
    const bad={...profile,frames:profile.frames.map((frame,index)=>index===0
      ?{...frame,rotation:[0,0,0,2] as const}:frame)};
    expect(()=>validatePropAttachmentProfile(bad,graph)).toThrow(/frame rotation/);
  });

  it("rejects release times outside the source clip and unknown parent joints",()=>{
    const {graph,profile}=fixture();
    const badTime={...profile,actions:profile.actions.map(action=>({
      ...action,releaseAtSeconds:action.durationSeconds,
    }))};
    expect(()=>validatePropAttachmentProfile(badTime,graph)).toThrow(/release timing/);
    const badParent={...profile,frames:profile.frames.map((frame,index)=>index===0
      ?{...frame,parentJointId:"not-a-joint"}:frame)};
    expect(()=>validatePropAttachmentProfile(badParent,graph)).toThrow(/frame identity/);
  });

  it("does not invent or execute gameplay projectile events",()=>{
    const {graph,profile}=fixture();
    const before=sampleHeldPropAttachment(profile,graph,"throw-spear-right",.5);
    const after=sampleHeldPropAttachment(profile,graph,"throw-spear-right",1.2);
    expect(before).not.toBeNull();
    expect(after).toBeNull();
    expect(profile.actions[0]!.sourcePropResetAtEnd).toBe(true);
  });
});
