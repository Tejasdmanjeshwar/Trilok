import {describe,expect,it} from "vitest";
import * as THREE from "three";
import {readFileSync} from "node:fs";
import {canonicalBodyMask,createAnatomyPreset,
  type SampledJointV1} from "../packages/character-core/src/index";
import {PROP_MESH_TO_HAND_PROP} from "../apps/web/src/studio/StudioPropMeshes";
import {composeWristAttachmentWorldMatrix,retargetAttachmentGeometryRotation,throwingGripScale,
  retargetAttachmentLocalRotation} from
  "../apps/web/src/studio/StudioThrowHoldPreview";
import {THROWING_SOURCE_ATTACHMENT,THROWING_PROP_REFERENCE,getThrowingContactHands,
  getThrowingHandAssignment,getThrowingPrimaryHand} from
  "../apps/web/src/studio/StudioThrowingHand";

const dir="assets/animations/library/combat";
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
    const source=THROWING_SOURCE_ATTACHMENT;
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
  it("reconstructs the same wrist-local source attachment matrix on every revisit",()=>{
    const wristWorld=new THREE.Matrix4().compose(
      new THREE.Vector3(.31,1.12,-.27),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(.3,-.8,.2)),
      new THREE.Vector3(1,1,1));
    const helperLocal=new THREE.Matrix4().compose(
      new THREE.Vector3(-.0036502,.1164569,.0252369),
      new THREE.Quaternion().setFromEuler(new THREE.Euler(-.2,.1,-1.48,"ZYX")),
      new THREE.Vector3(1,1,1));
    const first=composeWristAttachmentWorldMatrix(wristWorld,helperLocal);
    // Simulate visiting another preview pose and then returning to the same
    // authored timestamp: the exact wrist matrix is the only dynamic input.
    const unrelatedWrist=new THREE.Matrix4().makeRotationY(1.7);
    const intervening=composeWristAttachmentWorldMatrix(unrelatedWrist,helperLocal);
    expect(intervening.equals(first)).toBe(false);
    const revisited=composeWristAttachmentWorldMatrix(wristWorld,helperLocal);
    expect(revisited.elements).toEqual(first.elements);
    expect(composeWristAttachmentWorldMatrix(wristWorld,helperLocal).elements)
      .toEqual(first.elements);
  });
});

describe("C6.4 source-audited throwing hand assignments",()=>{
  it("binds every one of the five bundled clips to explicit source evidence",()=>{
    const throwing=manifest.families.find(f=>f.pack==="kevin-free-throwing-2")!;
    expect(throwing.archiveSha256).toBe(audit.archiveSha256);
    expect(audit.samplingFractions).toEqual([0,.25,.5,.75,1]);
    expect(audit.clips).toHaveLength(5);
    for(const entry of audit.clips){
      const source=throwing.entries.find(e=>e.id===entry.id);
      expect(source?.sourceSha256).toBe(entry.sourceSha256);
      expect(()=>getThrowingHandAssignment(entry.id)).not.toThrow();
      const assignment=getThrowingHandAssignment(entry.id);
      expect(assignment.kind).toBe(entry.assignment.kind);
      expect(assignment.holdingHands).toEqual(entry.assignment.holdingHands);
      expect(assignment.throwingHand).toBe(entry.assignment.throwingHand);
      // Source-side .R is not a C1 runtime side: the checked-in throwing
      // retarget profile maps B-hand.R to the C1 left wrist chain.
      expect(getThrowingContactHands(assignment)).toEqual(
        entry.assignment.kind === "neutral" ? [] : ["right"]);
      expect(entry.sourceToCanonicalAngularResidualMaxDeg).toBeLessThan(.001);
    }
  });

  it("uses source-derived baseball and javelin dimensions without morphology scaling",()=>{
    expect(THROWING_PROP_REFERENCE.ball.sourceAsset).toBe("Human_Baseball.fbx");
    expect(THROWING_PROP_REFERENCE.ball.diameterMeters).toBeCloseTo(.0907506,5);
    expect(THROWING_PROP_REFERENCE.spear.sourceAsset).toBe("Human_Javelin.fbx");
    expect(THROWING_PROP_REFERENCE.spear.longitudinalExtentMeters).toBeCloseTo(1.658609,5);
    expect(THROWING_PROP_REFERENCE.spear.runtimeLongitudinalAxis).toBe("kevin-flight-calibrated-mesh-to-handprop-then-source-to-target-basis");
  });
  it("maps Kevin's source shaft and palm-width axis through the retarget basis",()=>{
    const source=THROWING_SOURCE_ATTACHMENT;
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

    // Kevin prop mesh-local axes -> B-handProp, from Kevin's authored scene:
    // the javelin tip (+Y) points along -Y (it flies along -Y); the axe head
    // stays +Y, its blade-plane normal (+X) is the +Z spin axis and the edge
    // (+Z) leads along -X.
    const sourcePropLocal=new THREE.Quaternion(...PROP_MESH_TO_HAND_PROP.javelin);
    const mapped=(v:[number,number,number])=>new THREE.Vector3(...v).applyQuaternion(sourcePropLocal);
    expect(mapped([0,1,0]).distanceTo(new THREE.Vector3(0,-1,0))).toBeLessThan(1e-12);
    const axe=(v:[number,number,number])=>new THREE.Vector3(...v)
      .applyQuaternion(new THREE.Quaternion(...PROP_MESH_TO_HAND_PROP["throwing-axe"]));
    expect(axe([0,1,0]).distanceTo(new THREE.Vector3(0,1,0))).toBeLessThan(1e-12);
    expect(axe([1,0,0]).distanceTo(new THREE.Vector3(0,0,1))).toBeLessThan(1e-12);
    expect(axe([0,0,1]).distanceTo(new THREE.Vector3(-1,0,0))).toBeLessThan(1e-12);
    // The FBX model-node +90 X rotation would send the tip across the palm
    // plane, 90 degrees from Kevin's flight direction.
    const nodeRotation=new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.PI/2,0,0,"XYZ"));
    expect(new THREE.Vector3(0,1,0).applyQuaternion(nodeRotation)
      .angleTo(mapped([0,1,0]))).toBeCloseTo(Math.PI/2,10);

    const targetHelper=retargetAttachmentLocalRotation(sourceToTarget,helper);
    const targetGeometry=retargetAttachmentGeometryRotation(sourceToTarget,sourcePropLocal);
    // Production composes object=K*H*K^-1 with geometry=K*G, i.e. K*H*G.
    const actual=sourceAxis.clone().applyQuaternion(targetGeometry)
      .applyQuaternion(targetHelper).normalize();
    const expected=sourceShaft.clone().negate().applyQuaternion(sourceToTarget).normalize();
    expect(actual.distanceTo(expected)).toBeLessThan(1e-10);
    const targetPalmWidth=sourcePalmWidth.clone().applyQuaternion(sourceToTarget).normalize();
    const targetAxisError=Math.acos(Math.min(1,Math.abs(actual.dot(targetPalmWidth))));
    expect(targetAxisError).toBeLessThan(THREE.MathUtils.degToRad(5));
  });
  it("places the grip point at the same fraction of a smaller hand",()=>{
    const source=THROWING_SOURCE_ATTACHMENT;
    expect(source.sourceWristToMiddleKnuckleMeters).toBeCloseTo(.14641,5);
    const along=Math.hypot(...source.translationMeters);
    // Kevin's grip point is ~81% of his wrist-to-knuckle length (11.9/14.6 cm).
    expect(along/source.sourceWristToMiddleKnuckleMeters).toBeCloseTo(.814,2);
    const scale=throwingGripScale(.109,source.sourceWristToMiddleKnuckleMeters);
    expect(scale).toBeCloseTo(.7445,3);
    expect(along*scale/.109).toBeCloseTo(along/source.sourceWristToMiddleKnuckleMeters,10);
    expect(()=>throwingGripScale(.03,source.sourceWristToMiddleKnuckleMeters)).toThrow();
  });
  it("retains the original FBX helper transform and its exact source provenance",()=>{
    expect(THROWING_SOURCE_ATTACHMENT.sourceNode).toBe("B-handProp.R");
    expect(THROWING_SOURCE_ATTACHMENT.sourceParent).toBe("B-hand.R");
    expect(THROWING_SOURCE_ATTACHMENT.sourceArchiveSha256).toBe(audit.archiveSha256);
    expect(THROWING_SOURCE_ATTACHMENT.translationMeters).toHaveLength(3);
    expect(THROWING_SOURCE_ATTACHMENT.rotationEulerDegrees).toHaveLength(3);
    // Three.js FBXLoader maps missing FBX RotationOrder (enum 0) to ZYX.
    expect(THROWING_SOURCE_ATTACHMENT.rotationOrder).toBe("ZYX");
    const xyz=new THREE.Quaternion().setFromEuler(new THREE.Euler(
      ...THROWING_SOURCE_ATTACHMENT.rotationEulerDegrees.map(
        THREE.MathUtils.degToRad) as [number,number,number], "XYZ"));
    const zyx=new THREE.Quaternion().setFromEuler(new THREE.Euler(
      ...THROWING_SOURCE_ATTACHMENT.rotationEulerDegrees.map(
        THREE.MathUtils.degToRad) as [number,number,number], "ZYX"));
    expect(xyz.angleTo(zyx)).toBeGreaterThan(0.04);
    expect(xyz.angleTo(zyx)).toBeLessThan(0.06);
  });
  it("confirms the authored retarget profile maps source-right arm to C1 left",()=>{
    const target=(sourceId:string)=>retargetProfile.calibrations
      .find(c=>c.sourceId===sourceId)?.targetId;
    expect(target("B-shoulder.R")).toContain("clavicle[right,0]");
    expect(target("B-upperArm.R")).toContain("arm[right,0]/shoulder");
    expect(target("B-forearm.R")).toContain("arm[right,0]/elbow");
    expect(target("B-hand.R")).toContain("arm[right,0]/wrist");
    expect(target("B-shoulder.L")).toContain("clavicle[left,0]");
    expect(target("B-hand.L")).toContain("arm[left,0]/wrist");
  });
  it("maps four source-right holds to the retargeted C1 left hand and one neutral idle",()=>{
    const holds=["throwing-spear-hold","throwing-weapon-hold",
      "throwing-boomerang-hold","throwing-ball-hold"];
    for(const id of holds){
      const assignment=getThrowingHandAssignment(id);
      expect(assignment.kind).toBe("single");
      expect(assignment.holdingHands).toEqual(["right"]);
      expect(getThrowingPrimaryHand(assignment)).toBe("right");
      expect(getThrowingContactHands(assignment)).toEqual(["right"]);
    }
    const idle=getThrowingHandAssignment("throwing-combat-idle");
    expect(idle.kind).toBe("neutral");
    expect(getThrowingPrimaryHand(idle)).toBeUndefined();
    expect(getThrowingContactHands(idle)).toEqual([]);
    expect(()=>getThrowingHandAssignment("throwing-unregistered-hold"))
      .toThrow(/Missing C6.4 throwing hand metadata/);
  });
  it("represents bilateral contact explicitly without collapsing it to one hand",()=>{
    const bilateral={kind:"two-handed",holdingHands:["left","right"],
      primaryHand:"right",throwingHand:"right",
      runtimeHoldingHands:["left","right"],runtimePrimaryHand:"right",
      runtimeThrowingHand:"right"} as const;
    // Preserve source primary-hand ordering after side conversion.
    expect(getThrowingContactHands(bilateral)).toEqual(["left","right"]);
    expect(getThrowingPrimaryHand(bilateral)).toBe("right");
  });
  it("keeps every Kevin throwing hand joint inside the authoritative authored upper-body mask",()=>{
    const upper=canonicalBodyMask(graph,"upper-body");
    for(const role of ["wrist_right","wrist_left","palm_right","palm_left","neck","head"]){
      const id=graph.joints.find(j=>j.role===role)?.id;
      expect(id,role).toBeTruthy();
      expect(upper,role).toContain(id);
    }
    const animatedArmAndHand=graph.joints.filter(j=>
      /^(clavicle|shoulder|elbow|wrist|palm|finger)_/.test(j.role));
    expect(animatedArmAndHand.length).toBeGreaterThan(30);
    for(const joint of animatedArmAndHand)expect(upper).toContain(joint.id);
    const fingers=graph.joints.filter(j=>j.role.startsWith("finger_"));
    expect(fingers.length).toBeGreaterThan(20);
    for(const entry of audit.clips){
      const raw=JSON.parse(readFileSync(dir+"/"+entry.id+".clip.json","utf8")) as {
        durationSeconds:number;
        tracks:{jointId:string;channel:string;timesSeconds:number[];values:number[][]}[];
      };
      const neckId=graph.joints.find(j=>j.role==="neck")!.id;
      const headId=graph.joints.find(j=>j.role==="head")!.id;
      const neck=raw.tracks.filter(t=>t.jointId===neckId);
      const head=raw.tracks.filter(t=>t.jointId===headId);
      expect(neck).toHaveLength(1);
      expect(head).toHaveLength(1);
      const sampleTime=raw.durationSeconds*0.5;
      const source=raw.tracks.filter(t=>t.channel==="rotation").map(t=>({jointId:t.jointId,
        rotation:sampleQuaternion(t.timesSeconds,t.values,sampleTime)}));
      expect(angle(joint(source,neckId).rotation!))
        .toBeCloseTo(entry.canonicalNeckQuaternionAngleDeg[2]!,1);
      expect(angle(joint(source,headId).rotation!))
        .toBeCloseTo(entry.canonicalHeadQuaternionAngleDeg[2]!,1);
      const requiredSourceIds=[
        ...animatedArmAndHand.filter(j=>!j.role.startsWith("palm_")).map(j=>j.id),neckId,headId,
      ];
      for(const id of requiredSourceIds)
        expect(source.some(sample=>sample.jointId===id),id).toBe(true);
    }
  });
});
