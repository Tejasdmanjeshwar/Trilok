import {describe,expect,it} from "vitest";
import * as THREE from "three";
import {readFileSync} from "node:fs";
import {canonicalBodyMask,composeCanonicalPoseLayers,createAnatomyPreset,
  type SampledJointV1} from "../packages/character-core/src/index";
import {chooseBestThrowingGripFitCandidate,scoreThrowingGripContact,isThrowingGripContactAccepted} from
  "../apps/web/src/studio/StudioThrowingGripFit";
import {contactDistanceInObjectSpace,orientPropTipTowardActorForward,retargetAttachmentGeometryRotation,
  retargetAttachmentLocalRotation,transformContactRayDirection} from
  "../apps/web/src/studio/StudioThrowHoldPreview";
import {C64_THROWING_SOURCE_ATTACHMENT,C64_THROWING_PROP_REFERENCE,getC64ThrowingContactHands,
  getC64ThrowingHandAssignment,getC64ThrowingPrimaryHand} from
  "../apps/web/src/studio/StudioThrowingHand";

const dir="assets/animations/studio-v1/kevin/c64";
const audit=JSON.parse(readFileSync(
  "assets/animations/sources/kevin-throwing-audit-v1.json","utf8")) as {
    archiveSha256:string;
    samplingFractions:number[];
    clips:{id:string;sourceSha256:string;
      assignment:{kind:string;holdingHands:string[];throwingHand:string|null};
      sourceToCanonicalAngularResidualMaxDeg:number;
      canonicalNeckQuaternionAngleDeg:number[];
      canonicalHeadQuaternionAngleDeg:number[]}[];
  };
const manifest=JSON.parse(readFileSync(dir+"/manifest.json","utf8")) as {
  families:{pack:string;archiveSha256:string;entries:{id:string;sourceSha256:string}[]}[];
};
const retargetProfile=JSON.parse(readFileSync(
  dir+"/kevin-free-archer-2.profile.json","utf8")) as {
    calibrations:{sourceId:string;targetId:string}[];
  };
const graph=createAnatomyPreset({archetype:"human"});
const joint=(pose:readonly SampledJointV1[],id:string)=>
  pose.find(p=>p.jointId===id)!;
const angle=(q:readonly number[])=>2*Math.acos(Math.min(1,Math.abs(q[3]!)))*180/Math.PI;
type Quaternion=readonly [number,number,number,number];
function sampleQuaternion(times:number[],values:number[][],time:number):Quaternion{
  let hi=times.findIndex(t=>t>=time);
  if(hi<0)hi=times.length-1;
  if(hi===0)return values[0] as unknown as Quaternion;
  const lo=hi-1,a=Math.max(0,Math.min(1,(time-times[lo]!)/(times[hi]!-times[lo]!)));
  const qa=values[lo] as unknown as Quaternion;
  const qb0=values[hi] as unknown as Quaternion;
  let dot=qa.reduce((sum,v,i)=>sum+v*qb0[i]!,0);
  const qb=(dot<0?qb0.map(v=>-v):[...qb0]) as unknown as Quaternion;
  dot=Math.abs(dot);
  let out:number[];
  if(dot>0.9995)out=qa.map((v,i)=>v+(qb[i]!-v)*a);
  else{
    const theta=Math.acos(Math.min(1,dot)),sinTheta=Math.sin(theta);
    const wa=Math.sin((1-a)*theta)/sinTheta,wb=Math.sin(a*theta)/sinTheta;
    out=qa.map((v,i)=>v*wa+qb[i]!*wb);
  }
  const length=Math.hypot(...out);
  return out.map(v=>v/length) as unknown as Quaternion;
}

describe("C6.4 prop-space contact geometry",()=>{
  it("conjugates the source helper rotation into the target wrist-local basis",()=>{
    const source=C64_THROWING_SOURCE_ATTACHMENT;
    const sourceRest=new THREE.Quaternion(...source.sourceHandRestWorldQuaternion);
    const targetRest=new THREE.Quaternion(...source.targetHandRestWorldQuaternion);
    const frameConversion=new THREE.Quaternion(...source.frameConversion);
    const sourceToTarget=targetRest.clone().invert()
      .multiply(frameConversion).multiply(sourceRest).normalize();
    const helper=new THREE.Quaternion().setFromEuler(new THREE.Euler(
      THREE.MathUtils.degToRad(source.rotationEulerDegrees[0]),
      THREE.MathUtils.degToRad(source.rotationEulerDegrees[1]),
      THREE.MathUtils.degToRad(source.rotationEulerDegrees[2]),
      source.rotationOrder,
    ));
    const converted=retargetAttachmentLocalRotation(sourceToTarget,helper);
    const expanded=targetRest.clone().invert()
      .multiply(frameConversion).multiply(sourceRest)
      .multiply(helper)
      .multiply(sourceRest.clone().invert())
      .multiply(frameConversion.clone().invert())
      .multiply(targetRest).normalize();
    expect(converted.angleTo(expanded)).toBeLessThan(1e-10);
    expect(converted.angleTo(sourceToTarget.clone().multiply(helper)))
      .toBeGreaterThan(1e-3);
    expect(Math.abs(converted.length()-1)).toBeLessThan(1e-10);
  });
  it("reverses only the spear tip direction while preserving its shaft line and pivot",()=>{
    const geometry=new THREE.Quaternion().setFromEuler(
      new THREE.Euler(-.2,.35,.1));
    const attachment=new THREE.Quaternion().setFromEuler(
      new THREE.Euler(.3,-.4,.2));
    const actor=new THREE.Quaternion();
    const before=new THREE.Vector3(0,1,0).applyQuaternion(geometry)
      .applyQuaternion(attachment).normalize();
    const result=orientPropTipTowardActorForward(geometry,attachment,actor);
    const after=new THREE.Vector3(0,1,0).applyQuaternion(result)
      .applyQuaternion(attachment).normalize();
    expect(before.dot(new THREE.Vector3(0,0,1))).toBeLessThan(0);
    expect(after.dot(new THREE.Vector3(0,0,1))).toBeGreaterThan(0);
    expect(Math.abs(before.dot(after))).toBeCloseTo(1,10);
    expect(result.angleTo(geometry)).toBeCloseTo(Math.PI,10);
    const alreadyForward=orientPropTipTowardActorForward(result,attachment,actor);
    expect(alreadyForward.angleTo(result)).toBeLessThan(1e-10);
  });
  it("transforms ray directions through each prop mesh inverse basis",()=>{
    const direction=new THREE.Vector3(1,.371,.127).normalize();
    const meshToObject=new THREE.Matrix4().compose(
      new THREE.Vector3(.2,-.1,.3),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(.4,-.7,.2)),
      new THREE.Vector3(1.7,.65,1.2));
    const objectToMesh=meshToObject.clone().invert();
    const local=transformContactRayDirection(direction,objectToMesh);
    const recovered=local.clone().transformDirection(meshToObject);
    expect(recovered.distanceTo(direction)).toBeLessThan(1e-10);
  });
  it("measures closest-point gaps after restoring mesh scale and rotation",()=>{
    const meshToObject=new THREE.Matrix4().compose(
      new THREE.Vector3(.2,-.1,.3),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(.4,-.7,.2)),
      new THREE.Vector3(2,.5,1.5));
    const closestLocal=new THREE.Vector3(.1,.2,-.3);
    const closestObject=closestLocal.clone().applyMatrix4(meshToObject);
    const pointObject=closestObject.clone().add(new THREE.Vector3(.003,0,0));
    expect(contactDistanceInObjectSpace(pointObject,closestLocal,
      meshToObject)).toBeCloseTo(.003,10);
  });
});

describe("C6.4 source-audited throwing hand assignments",()=>{
  it("ranks three-digit thumb-opposed contact above a weaker two-digit pose",()=>{
    const weak={nearestByRegionMeters:{thumb:.001,index:.001,middle:.001,ring:.02,little:.02,palm:.002},
      maximumPenetrationMeters:0,supportedDigits:2,thumbContact:false};
    const valid={nearestByRegionMeters:{thumb:.002,index:.002,middle:.003,ring:.004,little:.02,palm:.002},
      maximumPenetrationMeters:.001,supportedDigits:3,thumbContact:true};
    expect(isThrowingGripContactAccepted(weak)).toBe(false);
    expect(isThrowingGripContactAccepted(valid)).toBe(true);
    expect(scoreThrowingGripContact(valid,.8)).toBeLessThan(scoreThrowingGripContact(weak,1));
  });
  it("preserves Kevin's authored finger pose when it is the best measured grip",()=>{
    const authored={nearestByRegionMeters:{thumb:.001,index:.001,middle:.001,ring:.001,little:.001},
      maximumPenetrationMeters:.002,supportedDigits:3,thumbContact:true};
    const c5={nearestByRegionMeters:{thumb:.001,index:.001,middle:.001,ring:.001,little:.001},
      maximumPenetrationMeters:.002,supportedDigits:3,thumbContact:true};
    const selected=chooseBestThrowingGripFitCandidate([
      {source:"authored",flexionFactor:1,attachmentOffsetMeters:0,contact:authored},
      {source:"c5",flexionFactor:.8,attachmentOffsetMeters:0,contact:c5},
    ]);
    expect(selected?.source).toBe("authored");
    expect(selected?.accepted).toBe(true);
  });
  it("selects a physically accepted C5 correction over a failing authored grasp",()=>{
    const authored={nearestByRegionMeters:{thumb:.001,index:.001,middle:.001,ring:.001,little:.001},
      maximumPenetrationMeters:.006,supportedDigits:2,thumbContact:true};
    const c5={nearestByRegionMeters:{thumb:.001,index:.001,middle:.001,ring:.001,little:.001},
      maximumPenetrationMeters:.002,supportedDigits:3,thumbContact:true};
    const selected=chooseBestThrowingGripFitCandidate([
      {source:"authored",flexionFactor:1,attachmentOffsetMeters:0,contact:authored},
      {source:"c5",flexionFactor:.8,attachmentOffsetMeters:0,contact:c5},
    ]);
    expect(selected?.source).toBe("c5");
    expect(selected?.accepted).toBe(true);
  });
  it("allows a neutral C5 finger pose but rejects out-of-range flexion",()=>{
    const contact={nearestByRegionMeters:{thumb:.001,index:.001,middle:.001,ring:.001,little:.001},
      maximumPenetrationMeters:.002,supportedDigits:3,thumbContact:true};
    expect(Number.isFinite(scoreThrowingGripContact(contact,0))).toBe(true);
    expect(Number.isFinite(scoreThrowingGripContact(contact,0,.02))).toBe(true);
    expect(scoreThrowingGripContact(contact,0,.026)).toBe(Number.POSITIVE_INFINITY);
    expect(scoreThrowingGripContact(contact,-.001)).toBe(Number.POSITIVE_INFINITY);
  });
  it("rejects >3mm penetration and non-finite contact measurements",()=>{
    expect(isThrowingGripContactAccepted({nearestByRegionMeters:{thumb:0,index:0,middle:0},
      maximumPenetrationMeters:.00301,supportedDigits:4,thumbContact:true})).toBe(false);
    expect(scoreThrowingGripContact({nearestByRegionMeters:{thumb:Number.NaN},
      maximumPenetrationMeters:0,supportedDigits:4,thumbContact:true},1))
      .toBe(Number.POSITIVE_INFINITY);
  });

  it("binds every one of the five bundled clips to explicit source evidence",()=>{
    const throwing=manifest.families.find(f=>f.pack==="kevin-free-throwing-2")!;
    expect(throwing.archiveSha256).toBe(audit.archiveSha256);
    expect(audit.samplingFractions).toEqual([0,.25,.5,.75,1]);
    expect(audit.clips).toHaveLength(5);
    for(const entry of audit.clips){
      const source=throwing.entries.find(e=>e.id===entry.id);
      expect(source?.sourceSha256).toBe(entry.sourceSha256);
      expect(()=>getC64ThrowingHandAssignment(entry.id)).not.toThrow();
      const assignment=getC64ThrowingHandAssignment(entry.id);
      expect(assignment.kind).toBe(entry.assignment.kind);
      expect(assignment.holdingHands).toEqual(entry.assignment.holdingHands);
      expect(assignment.throwingHand).toBe(entry.assignment.throwingHand);
      // Source-side .R is not a C1 runtime side: the checked-in throwing
      // retarget profile maps B-hand.R to the C1 left wrist chain.
      expect(getC64ThrowingContactHands(assignment)).toEqual(
        entry.assignment.kind === "neutral" ? [] : ["left"]);
      expect(entry.sourceToCanonicalAngularResidualMaxDeg).toBeLessThan(.001);
    }
  });

  it("uses source-derived baseball and javelin dimensions without morphology scaling",()=>{
    expect(C64_THROWING_PROP_REFERENCE.ball.sourceAsset).toBe("Human_Baseball.fbx");
    expect(C64_THROWING_PROP_REFERENCE.ball.diameterMeters).toBeCloseTo(.0907506,5);
    expect(C64_THROWING_PROP_REFERENCE.spear.sourceAsset).toBe("Human_Javelin.fbx");
    expect(C64_THROWING_PROP_REFERENCE.spear.longitudinalExtentMeters).toBeCloseTo(1.658609,5);
    expect(C64_THROWING_PROP_REFERENCE.spear.runtimeLongitudinalAxis).toBe("source-model-node-transform-then-source-to-target-basis");
  });
  it("maps Kevin's source shaft and palm-width axis through the retarget basis",()=>{
    const source=C64_THROWING_SOURCE_ATTACHMENT;
    const sourceRest=new THREE.Quaternion(...source.sourceHandRestWorldQuaternion);
    const targetRest=new THREE.Quaternion(...source.targetHandRestWorldQuaternion);
    const frameConversion=new THREE.Quaternion(...source.frameConversion);
    const sourceToTarget=targetRest.clone().invert()
      .multiply(frameConversion).multiply(sourceRest).normalize();
    const helper=new THREE.Quaternion().setFromEuler(new THREE.Euler(
      ...source.rotationEulerDegrees.map(THREE.MathUtils.degToRad) as
        [number,number,number],source.rotationOrder));
    const sourceAxis=new THREE.Vector3(0,1,0);
    const sourceShaft=sourceAxis.clone().applyQuaternion(helper).normalize();
    const sourcePalmWidth=new THREE.Vector3(...source.sourcePalmWidthAxisHandLocal).normalize();
    const sourceAxisError=Math.acos(Math.min(1,Math.abs(sourceShaft.dot(sourcePalmWidth))));
    expect(sourceAxisError).toBeLessThan(THREE.MathUtils.degToRad(5));

    const sceneConversion=new THREE.Quaternion().setFromEuler(
      new THREE.Euler(-Math.PI/2,0,0,"XYZ"));
    const sourceModelRotation=new THREE.Quaternion().setFromEuler(
      new THREE.Euler(Math.PI/2,0,0,"XYZ"));
    const sourcePropLocal=sceneConversion.clone().multiply(sourceModelRotation).normalize();
    expect(sourcePropLocal.angleTo(new THREE.Quaternion())).toBeLessThan(1e-10);

    const targetHelper=retargetAttachmentLocalRotation(sourceToTarget,helper);
    const targetGeometry=retargetAttachmentGeometryRotation(sourceToTarget,sourcePropLocal);
    const actual=sourceAxis.clone().applyQuaternion(targetGeometry)
      .applyQuaternion(targetHelper).normalize();
    const expected=sourceShaft.clone().applyQuaternion(sourceToTarget).normalize();
    expect(actual.distanceTo(expected)).toBeLessThan(1e-10);
    const targetPalmWidth=sourcePalmWidth.clone().applyQuaternion(sourceToTarget).normalize();
    const targetAxisError=Math.acos(Math.min(1,Math.abs(actual.dot(targetPalmWidth))));
    expect(targetAxisError).toBeLessThan(THREE.MathUtils.degToRad(5));

    // The previous identity geometry frame is 48.50 degrees off under the
    // source-correct ZYX helper convention. Keep this measured regression
    // distinct from the 4.1-degree source shaft-to-palm alignment check.
    const incorrect=sourceAxis.clone().applyQuaternion(targetHelper).normalize();
    const regressionAngle=Math.acos(Math.min(1,Math.abs(actual.dot(incorrect))));
    expect(THREE.MathUtils.radToDeg(regressionAngle)).toBeCloseTo(48.5,1);
  });
  it("retains the original FBX helper transform and its exact source provenance",()=>{
    expect(C64_THROWING_SOURCE_ATTACHMENT.sourceNode).toBe("B-handProp.R");
    expect(C64_THROWING_SOURCE_ATTACHMENT.sourceParent).toBe("B-hand.R");
    expect(C64_THROWING_SOURCE_ATTACHMENT.sourceArchiveSha256).toBe(audit.archiveSha256);
    expect(C64_THROWING_SOURCE_ATTACHMENT.translationMeters).toHaveLength(3);
    expect(C64_THROWING_SOURCE_ATTACHMENT.rotationEulerDegrees).toHaveLength(3);
    // Three.js FBXLoader maps missing FBX RotationOrder (enum 0) to ZYX.
    expect(C64_THROWING_SOURCE_ATTACHMENT.rotationOrder).toBe("ZYX");
    const xyz=new THREE.Quaternion().setFromEuler(new THREE.Euler(
      ...C64_THROWING_SOURCE_ATTACHMENT.rotationEulerDegrees.map(
        THREE.MathUtils.degToRad) as [number,number,number], "XYZ"));
    const zyx=new THREE.Quaternion().setFromEuler(new THREE.Euler(
      ...C64_THROWING_SOURCE_ATTACHMENT.rotationEulerDegrees.map(
        THREE.MathUtils.degToRad) as [number,number,number], "ZYX"));
    expect(xyz.angleTo(zyx)).toBeGreaterThan(0.04);
    expect(xyz.angleTo(zyx)).toBeLessThan(0.06);
  });
  it("confirms the authored retarget profile maps source-right arm to C1 left",()=>{
    const target=(sourceId:string)=>retargetProfile.calibrations
      .find(c=>c.sourceId===sourceId)?.targetId;
    expect(target("B-shoulder.R")).toContain("clavicle[left,0]");
    expect(target("B-upperArm.R")).toContain("arm[left,0]/shoulder");
    expect(target("B-forearm.R")).toContain("arm[left,0]/elbow");
    expect(target("B-hand.R")).toContain("arm[left,0]/wrist");
    expect(target("B-shoulder.L")).toContain("clavicle[right,0]");
    expect(target("B-hand.L")).toContain("arm[right,0]/wrist");
  });
  it("maps four source-right holds to the retargeted C1 left hand and one neutral idle",()=>{
    const holds=["throwing-spear-hold","throwing-weapon-hold",
      "throwing-boomerang-hold","throwing-ball-hold"];
    for(const id of holds){
      const assignment=getC64ThrowingHandAssignment(id);
      expect(assignment.kind).toBe("single");
      expect(assignment.holdingHands).toEqual(["right"]);
      expect(getC64ThrowingPrimaryHand(assignment)).toBe("left");
      expect(getC64ThrowingContactHands(assignment)).toEqual(["left"]);
    }
    const idle=getC64ThrowingHandAssignment("throwing-combat-idle");
    expect(idle.kind).toBe("neutral");
    expect(getC64ThrowingPrimaryHand(idle)).toBeUndefined();
    expect(getC64ThrowingContactHands(idle)).toEqual([]);
    expect(()=>getC64ThrowingHandAssignment("throwing-unregistered-hold"))
      .toThrow(/Missing C6.4 throwing hand metadata/);
  });
  it("represents bilateral contact explicitly without collapsing it to one hand",()=>{
    const bilateral={kind:"two-handed",holdingHands:["left","right"],
      primaryHand:"right",throwingHand:"right",
      runtimeHoldingHands:["right","left"],runtimePrimaryHand:"left",
      runtimeThrowingHand:"left"} as const;
    // Preserve source primary-hand ordering after side conversion.
    expect(getC64ThrowingContactHands(bilateral)).toEqual(["right","left"]);
    expect(getC64ThrowingPrimaryHand(bilateral)).toBe("left");
  });
  it("matches source-audited head/neck tracks and keeps them unchanged by finger-only contact layers",()=>{
    const neckId=graph.joints.find(j=>j.role==="neck")!.id;
    const headId=graph.joints.find(j=>j.role==="head")!.id;
    const upper=canonicalBodyMask(graph,"upper-body");
    expect(upper).toContain(neckId);
    expect(upper).toContain(headId);
    const runtimeGripFingerIds=graph.joints.filter(j=>
      j.role.startsWith("finger_")&&j.id.includes("arm[left,0]")).map(j=>j.id);
    expect(runtimeGripFingerIds.length).toBeGreaterThan(5);
    for(const entry of audit.clips){
      const raw=JSON.parse(readFileSync(dir+"/"+entry.id+".clip.json","utf8")) as {
        durationSeconds:number;
        tracks:{jointId:string;channel:string;timesSeconds:number[];values:number[][]}[];
      };
      const neck=raw.tracks.filter(t=>t.jointId===neckId);
      const head=raw.tracks.filter(t=>t.jointId===headId);
      expect(neck).toHaveLength(1);
      expect(head).toHaveLength(1);
      const sampleTime=raw.durationSeconds*0.5;
      const source=raw.tracks.filter(t=>t.channel==="rotation").map(t=>({jointId:t.jointId,
        rotation:sampleQuaternion(t.timesSeconds,t.values,sampleTime)}));
      const expectedNeck=entry.canonicalNeckQuaternionAngleDeg[2]!;
      const expectedHead=entry.canonicalHeadQuaternionAngleDeg[2]!;
      expect(angle(joint(source,neckId).rotation!)).toBeCloseTo(expectedNeck,1);
      expect(angle(joint(source,headId).rotation!)).toBeCloseTo(expectedHead,1);
      const overlay=runtimeGripFingerIds.map(id=>({jointId:id,
        rotation:[0,Math.sin(.2/2),0,Math.cos(.2/2)] as const}));
      const composed=composeCanonicalPoseLayers(graph,source,[{
        mode:"override",priority:30,weight:1,joints:runtimeGripFingerIds,pose:overlay,
      }]);
      expect(joint(composed,neckId)).toEqual(joint(source,neckId));
      expect(joint(composed,headId)).toEqual(joint(source,headId));
    }
  });
});
