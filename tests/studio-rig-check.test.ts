import {describe,expect,it} from "vitest";
import * as THREE from "three";
import {createSkinningSpike} from "../apps/web/src/characters/geometry/SkinningSpike";
import {AnatomicalFK,KNEE_TWIST} from "../apps/web/src/characters/geometry/AnatomicalFK";
import {RigCheckPose,RIG_LIMBS,RIG_AIMS,RIG_CHECK_CONFIG,type RigLimb} from "../apps/web/src/studio/StudioRigCheck";
import {deformationColors,posedPositions,skinHealth,skeletonIndex,weightColors} from "../apps/web/src/studio/StudioSkinCheck";

/** C6.6 7b.0: the rig check poses through the shared FK and solver. */
function fixture(){
  const rig=createSkinningSpike();
  const fk=new AnatomicalFK(rig.graph,rig.bones);
  const pose=new RigCheckPose(rig.graph,fk,rig.bones);
  return {rig,fk,pose};
}
describe("7b.0 rig check",()=>{
  it("FK: a freedom stops at its calibrated limit",()=>{
    const {rig,fk,pose}=fixture();
    const elbow=pose.joint("elbow_right")!;
    const max=fk.frames.get(elbow)!.freedoms.get("flexion")!.max;
    expect(pose.set(elbow,"flexion",5).value).toBe(max);
    expect(pose.freedoms(elbow).find(f=>f.motion==="flexion")).toMatchObject({radians:max,pinned:true});
    // Only this joint moved; a reset returns it to rest.
    const wrist=rig.bones.get(pose.joint("wrist_right")!)!;
    const bent=wrist.getWorldPosition(new THREE.Vector3());
    pose.reset(elbow);
    expect(wrist.getWorldPosition(new THREE.Vector3()).distanceTo(bent)).toBeGreaterThan(.05);
    rig.dispose();
  });
  for(const limb of ["hand_left","hand_right","foot_left","foot_right"] as RigLimb[]){
    it("IK: "+limb+" reaches a reachable target, inside every limit",()=>{
      const {rig,fk,pose}=fixture();
      // A target the limb can reach: where a legal pose puts it.
      const free=pose.limbFreedoms(limb);
      free.forEach((f,i)=>pose.set(f.jointId,f.motion,f.min+(f.max-f.min)*(.3+.1*(i%3))));
      const target=pose.effector(limb).getWorldPosition(new THREE.Vector3());
      pose.reset();
      const r=pose.solve(limb,target);
      expect(r.reached,`${limb} ${r.reachMeters.toFixed(4)} m off`).toBe(true);
      for(const f of free){
        const v=pose.freedoms(f.jointId).find(x=>x.motion===f.motion)!.radians;
        expect(v).toBeGreaterThanOrEqual(f.min-1e-9);expect(v).toBeLessThanOrEqual(f.max+1e-9);
      }
      void fk;rig.dispose();
    });
  }
  it("IK: an out-of-reach target leaves the arm reaching toward it and says how far",()=>{
    const {rig,pose}=fixture();
    const shoulder=rig.bones.get(pose.joint("shoulder_right")!)!.getWorldPosition(new THREE.Vector3());
    const target=shoulder.clone().add(new THREE.Vector3(-2,0,0));
    let r=pose.solve("hand_right",target);
    for(let i=0;i<6&&!r.reached;i++)r=pose.solve("hand_right",target);
    expect(r.reached).toBe(false);
    expect(r.reachMeters).toBeGreaterThan(1);
    // The arm points at it, the elbow open (this test rig rests at a 19.8
    // deg bend with 4 deg more opening allowed: within 0.1 rad of that limit;
    // measured 0.066 rad, about 3 mm of reach).
    const at=(role:string)=>rig.bones.get(pose.joint(role)!)!.getWorldPosition(new THREE.Vector3());
    const elbow=pose.freedoms(pose.joint("elbow_right")!).find(f=>f.motion==="flexion")!;
    expect(elbow.radians-elbow.min).toBeLessThan(.1);
    expect(THREE.MathUtils.radToDeg(at("wrist_right").sub(at("shoulder_right")).angleTo(target.clone().sub(at("shoulder_right"))))).toBeLessThan(3);
    rig.dispose();
  });
  it("a wrist or ankle and its limb's target are one selection",()=>{
    const {pose}=fixture();
    for(const limb of RIG_LIMBS){
      const id=pose.effectorJoint(limb)!;
      expect(pose.roleOf(id)).toBe((limb.startsWith("hand")?"wrist_":"ankle_")+limb.split("_")[1]);
      expect(pose.limbOf(id)).toBe(limb);
      expect(pose.freedoms(id).length).toBeGreaterThan(0);
    }
    expect(pose.limbOf(pose.joint("elbow_left")!)).toBeUndefined();
  });
  it("weights: a bone's heat map and the skin's health",()=>{
    const {rig,pose}=fixture();
    const elbow=rig.bones.get(pose.joint("elbow_right")!)!;
    const w=weightColors(rig.mesh.geometry,skeletonIndex(rig.mesh,elbow));
    expect(w.influenced).toBeGreaterThan(0);
    expect(w.maxWeight).toBeGreaterThan(.5);
    expect(w.colors.length).toBe(rig.mesh.geometry.getAttribute("position").count*3);
    const h=skinHealth(rig.mesh.geometry);
    expect([h.unweighted,h.badSum]).toEqual([0,0]);
    rig.dispose();
  });
  it("deformation: none at rest, and a bent elbow stretches and compresses its skin",()=>{
    const {rig,pose}=fixture();
    rig.character.root.updateWorldMatrix(true,true);
    const rest=posedPositions(rig.mesh);
    expect(deformationColors(rig.mesh.geometry,rest,posedPositions(rig.mesh)).over10).toBe(0);
    pose.set(pose.joint("elbow_right")!,"flexion",2);
    rig.mesh.skeleton.update();
    const d=deformationColors(rig.mesh.geometry,rest,posedPositions(rig.mesh));
    expect(d.maxStretch).toBeGreaterThan(1.01);
    expect(d.maxCompress).toBeLessThan(.99);
    void RIG_CHECK_CONFIG;rig.dispose();
  });
});

describe("7b.0 full-body controls (owner, 18 Dec)",()=>{
  const at=(rig:ReturnType<typeof createSkinningSpike>,pose:RigCheckPose,role:string)=>
    rig.bones.get(pose.joint(role)!)!.getWorldPosition(new THREE.Vector3());
  const value=(pose:RigCheckPose,role:string,motion:string)=>
    pose.freedoms(pose.joint(role)!).find(f=>f.motion===motion)?.radians??0;
  it("hips: lowered with the feet held, the knees bend and the feet stay put",()=>{
    const {rig,pose}=fixture();
    const feet=(["foot_left","foot_right"] as RigLimb[]).map(l=>{pose.hold(l);return pose.effector(l).getWorldPosition(new THREE.Vector3());});
    const t0=performance.now();
    pose.setBody({offset:new THREE.Vector3(0,-.15,0)});
    const ms=performance.now()-t0;
    const r=pose.solveAll();
    for(const [i,l] of (["foot_left","foot_right"] as RigLimb[]).entries()){
      expect(r.limbs.get(l)!.reached,l).toBe(true);
      expect(pose.effector(l).getWorldPosition(new THREE.Vector3()).distanceTo(feet[i]!)).toBeLessThan(.005);
    }
    expect(value(pose,"knee_left","flexion")).toBeGreaterThan(.4);
    expect(value(pose,"knee_right","flexion")).toBeGreaterThan(.4);
    // The pelvis moved down by the offset; the offset is bounded.
    expect(pose.body.offset.y).toBeCloseTo(-.15,6);
    pose.setBody({offset:new THREE.Vector3(0,-2,0)});
    expect(pose.body.offset.y).toBeCloseTo(-RIG_CHECK_CONFIG.body.offsetMeters,6);
    console.log("RIG_TIMING hips move, two feet held: "+ms.toFixed(1)+" ms");
    rig.dispose();
  });
  // Owner's log, 18 Dec: hips raised 35 cm by the move gizmo (41 steps),
  // then dragged 237 steps more; both feet ended 346 mm off the floor and the
  // hips twisted the legs in (hip rotation -37 and +35 degrees).
  it("owner's log: hips raised with both feet held stop where the legs are straight; feet planted, no twist",()=>{
    const {rig,pose}=fixture();
    const legs=["foot_left","foot_right"] as RigLimb[];
    const feet=legs.map(l=>{pose.hold(l);return pose.effector(l).getWorldPosition(new THREE.Vector3());});
    for(let i=1;i<=41;i++)pose.setBody({offset:new THREE.Vector3(0,.35*i/41,0)});
    for(let i=1;i<=237;i++)pose.setBody({offset:new THREE.Vector3(-.011*i/237,.35-.165*Math.sin(Math.PI*i/237),0)});
    const r=pose.solveAll();
    for(const [i,l] of legs.entries()){
      expect(r.limbs.get(l)!.reachMeters,l).toBeLessThan(RIG_CHECK_CONFIG.ik.reachedMeters);
      expect(pose.effector(l).getWorldPosition(new THREE.Vector3()).distanceTo(feet[i]!)).toBeLessThan(.005);
    }
    const rise=pose.body.offset.y,twist=["hip_left","hip_right"].map(h=>value(pose,h,"rotation")*180/Math.PI);
    console.log(`RIG_LOG_REPLAY hips stop ${(rise*100).toFixed(1)} cm up; hip rotation ${twist.map(t=>t.toFixed(1)).join(", ")} deg; feet ${r.limbs.get("foot_left")!.reachMeters*1000} mm`);
    expect(rise).toBeLessThan(.05);
    // And it says so: the hips were held back by the planted legs.
    expect(pose.heldBackMeters).toBeGreaterThan(.1);
    for(const t of twist)expect(Math.abs(t)).toBeLessThan(5);
    rig.dispose();
  });
  // The same drag with the feet out of reach (the hips' limit set aside): the
  // exact pass must not let the straight legs' twist wander step by step.
  it("feet out of reach through a long drag: the straight legs reach toward them without twisting",()=>{
    const {rig,pose}=fixture();
    const legs=["foot_left","foot_right"] as RigLimb[];
    const floor=legs.map(l=>pose.effector(l).getWorldPosition(new THREE.Vector3()));
    // The log's path, as the feet's targets seen from the hips.
    const step=(dx:number,dy:number)=>legs.forEach((l,k)=>pose.hold(l,floor[k]!.clone().add(new THREE.Vector3(-dx,-dy,0))));
    for(let i=1;i<=41;i++){step(0,.35*i/41);pose.solveAll();}
    // #3 held the hips at the 35 cm bound for all 237 steps: the targets
    // barely moved, so any creep came from re-solving alone.
    for(let i=1;i<=237;i++){step(-.011*i/237,.35);pose.solveAll();}
    const r=pose.solveAll(),twist=["hip_left","hip_right"].map(h=>value(pose,h,"rotation")*180/Math.PI);
    console.log(`RIG_UNREACHABLE feet ${legs.map(l=>(r.limbs.get(l)!.reachMeters*1000).toFixed(0)).join(", ")} mm short; hip rotation ${twist.map(t=>t.toFixed(1)).join(", ")} deg`);
    for(const l of legs)expect(r.limbs.get(l)!.reached).toBe(false);
    for(const t of twist)expect(Math.abs(t)).toBeLessThan(5);
    rig.dispose();
  });
  it("hips: tilts stay within the pelvic range",()=>{
    const {rig,pose}=fixture();
    pose.setBody({forward:1,side:-1});
    expect(pose.body.forward).toBe(RIG_CHECK_CONFIG.body.forwardTilt.max);
    expect(pose.body.side).toBe(RIG_CHECK_CONFIG.body.sideTilt.min);
    // Forward tilt tips the head forward (+Z); the feet held stay put.
    rig.dispose();
    const f=fixture();
    const head0=at(f.rig,f.pose,"head");
    f.pose.hold("foot_left");f.pose.hold("foot_right");
    const feet=at(f.rig,f.pose,"ankle_left");
    f.pose.setBody({forward:.2});
    expect(at(f.rig,f.pose,"head").z).toBeGreaterThan(head0.z+.1);
    expect(at(f.rig,f.pose,"ankle_left").distanceTo(feet)).toBeLessThan(.005);
    f.rig.dispose();
  });
  it("direction targets: a knee target to the side turns the knee out; the foot still reaches",()=>{
    const {rig,pose}=fixture();
    pose.hold("foot_left");pose.hold("foot_right");
    pose.setBody({offset:new THREE.Vector3(0,-.12,0)});
    const plain=at(rig,pose,"knee_left");
    const foot=at(rig,pose,"ankle_left");
    pose.setPole("foot_left",plain.clone().add(new THREE.Vector3(.6,0,.2)));
    const r=pose.solveAll().limbs.get("foot_left")!;
    expect(r.reached,r.reachMeters.toFixed(4)).toBe(true);
    expect(at(rig,pose,"ankle_left").distanceTo(foot)).toBeLessThan(.005);
    const out=at(rig,pose,"knee_left");
    console.log("RIG_POLE knee moved out "+((out.x-plain.x)*1000).toFixed(1)+" mm");
    expect(out.x-plain.x).toBeGreaterThan(.02);
    rig.dispose();
  });
  it("direction targets: an elbow target turns the elbow without losing the hand",()=>{
    const {rig,pose}=fixture();
    const sh=at(rig,pose,"shoulder_right");
    const target=sh.clone().add(new THREE.Vector3(-.25,-.15,.35));
    pose.solve("hand_right",target);
    const plain=at(rig,pose,"elbow_right");
    pose.setPole("hand_right",plain.clone().add(new THREE.Vector3(0,-.6,-.2)));
    const r=pose.solveAll().limbs.get("hand_right")!;
    expect(r.reached,r.reachMeters.toFixed(4)).toBe(true);
    const moved=at(rig,pose,"elbow_right").distanceTo(plain);
    console.log("RIG_POLE elbow moved "+(moved*1000).toFixed(1)+" mm");
    expect(moved).toBeGreaterThan(.02);
    rig.dispose();
  });
  it("look-at and chest aim: face the target, the turn shared by both joints, within limits",()=>{
    const {rig,pose}=fixture();
    const head=at(rig,pose,"head");
    const side=pose.aimAt("head",head.clone().add(new THREE.Vector3(.5,.1,1)));
    console.log("RIG_AIM head off "+side.offDegrees.toFixed(2)+" deg");
    expect(side.offDegrees).toBeLessThan(2);
    const neck=value(pose,"neck","rotation"),hd=value(pose,"head","rotation");
    expect(Math.sign(neck)).toBe(Math.sign(hd));
    expect(Math.abs(neck)).toBeGreaterThan(.05);
    // Behind the head: the neck turns as far as it goes and says how far off.
    const behind=pose.aimAt("head",head.clone().add(new THREE.Vector3(0,0,-1)));
    expect(behind.offDegrees).toBeGreaterThan(60);
    expect(behind.pinned.length).toBeGreaterThan(0);
    pose.release("head");
    const chest=at(rig,pose,"chest");
    const c=pose.aimAt("chest",chest.clone().add(new THREE.Vector3(-.4,0,1)));
    console.log("RIG_AIM chest off "+c.offDegrees.toFixed(2)+" deg");
    expect(c.offDegrees).toBeLessThan(2);
    const a=value(pose,"spine_lower","rotation"),b=value(pose,"chest","rotation");
    expect(Math.sign(a)).toBe(Math.sign(b));
    expect(Math.min(Math.abs(a),Math.abs(b))/Math.max(Math.abs(a),Math.abs(b))).toBeGreaterThan(.5);
    void RIG_AIMS;rig.dispose();
  });
  it("automatic shoulder follow: the clavicle rises with the arm past 30 degrees",()=>{
    const {rig,pose}=fixture();
    const sh=pose.joint("shoulder_left")!;
    pose.set(sh,"abduction",THREE.MathUtils.degToRad(20));
    expect(value(pose,"clavicle_left","abduction")).toBe(0);
    pose.set(sh,"abduction",THREE.MathUtils.degToRad(70));
    expect(value(pose,"clavicle_left","abduction")).toBeCloseTo(THREE.MathUtils.degToRad(20),5);
    pose.autoClavicle=false;pose.reset();
    pose.set(sh,"abduction",THREE.MathUtils.degToRad(70));
    expect(value(pose,"clavicle_left","abduction")).toBe(0);
    rig.dispose();
  });
  it("a slider on a held chain releases that goal; on the held wrist it does not",()=>{
    const {rig,pose}=fixture();
    pose.hold("foot_left");pose.hold("hand_left");
    expect(pose.set(pose.joint("knee_left")!,"flexion",.5).released).toEqual(["foot_left"]);
    expect(pose.set(pose.joint("wrist_left")!,"flexion",.3).released).toEqual([]);
    expect(pose.held.has("hand_left")).toBe(true);
    rig.dispose();
  });
  it("rotate gizmo: a joint turns to an orientation through its own limits",()=>{
    const {rig,pose}=fixture();
    const elbow=pose.joint("elbow_right")!,bone=rig.bones.get(elbow)!;
    pose.set(elbow,"flexion",1.1);pose.set(elbow,"rotation",.4);
    const goal=bone.getWorldQuaternion(new THREE.Quaternion());
    pose.reset(elbow);
    const r=pose.rotateTo(elbow,goal);
    expect(r.offDegrees).toBeLessThan(1);
    expect(value(pose,"elbow_right","flexion")).toBeCloseTo(1.1,2);
    // Beyond the limit, it stops at the limit.
    const far=goal.clone().multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1,0,0),2.5));
    pose.rotateTo(elbow,far);
    for(const f of pose.freedoms(elbow)){expect(f.radians).toBeGreaterThanOrEqual(f.min-1e-9);expect(f.radians).toBeLessThanOrEqual(f.max+1e-9);}
    // The hips' gizmo turns into pelvis yaw and tilt.
    const root=rig.bones.get(pose.rootJoint)!;
    const tilted=root.getWorldQuaternion(new THREE.Quaternion()).premultiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(.15,.2,0)));
    const h=pose.rotateTo(pose.rootJoint,tilted);
    expect(h.offDegrees).toBeLessThan(1.5);
    expect(pose.body.forward).toBeGreaterThan(.1);
    rig.dispose();
  });
  it("timing: one full-body pass with every goal held",()=>{
    const {rig,pose}=fixture();
    for(const l of RIG_LIMBS)pose.hold(l);
    pose.setAim("head",at(rig,pose,"head").add(new THREE.Vector3(.3,0,1)));
    pose.setAim("chest",at(rig,pose,"chest").add(new THREE.Vector3(-.2,0,1)));
    pose.solveAll();
    const t0=performance.now();
    pose.setBody({offset:new THREE.Vector3(.05,-.1,.03)});
    const ms=performance.now()-t0;
    console.log("RIG_TIMING full pass, 4 limbs and 2 aims: "+ms.toFixed(1)+" ms");
    expect(ms).toBeLessThan(2000);
    rig.dispose();
  });
});

describe("7b.0 audit (owner, 18 Dec: optimised, SOLID and DRY)",()=>{
  const at=(rig:ReturnType<typeof createSkinningSpike>,pose:RigCheckPose,role:string)=>
    rig.bones.get(pose.joint(role)!)!.getWorldPosition(new THREE.Vector3());
  it("the knee's twist: its range opens with its bend, in the view and when set by hand",()=>{
    const {rig,pose}=fixture();
    const knee=pose.joint("knee_left")!;
    const twist=()=>pose.freedoms(knee).find(f=>f.motion==="rotation")!;
    expect(twist().max-twist().min).toBeCloseTo(0);
    expect(pose.set(knee,"rotation",.3).value).toBeCloseTo(0);
    pose.set(knee,"flexion",Math.PI/2);
    expect(twist().max).toBeCloseTo(KNEE_TWIST.external);
    expect(pose.set(knee,"rotation",.3).value).toBeCloseTo(.3);
    expect(pose.set(knee,"rotation",5).value).toBeCloseTo(KNEE_TWIST.external);
    expect(twist().limit).toBe("max");
    rig.dispose();
  });
  it("a re-solve with nothing moved leaves the pose exactly as it was, at almost no cost",()=>{
    const {rig,fk,pose}=fixture();
    for(const l of ["foot_left","foot_right"] as const)pose.plantFoot(l);
    pose.solve("hand_left",at(rig,pose,"wrist_left").add(new THREE.Vector3(.05,.1,.08)));
    pose.setAim("head",at(rig,pose,"head").add(new THREE.Vector3(.3,0,1)));
    pose.setBody({offset:new THREE.Vector3(0,-.1,0)});
    const before=JSON.stringify(pose.targets());
    let applies=0;const apply=fk.apply.bind(fk);
    (fk as {apply:typeof fk.apply}).apply=t=>{applies++;apply(t);};
    pose.solveAll();
    console.log(`RIG_SETTLED re-solve with nothing moved: ${applies} FK applications`);
    expect(JSON.stringify(pose.targets())).toBe(before);
    expect(applies).toBeLessThan(12);
    // Moving the hand re-solves the hand only; the feet's inputs are unchanged.
    const feet=JSON.stringify(pose.targets().filter(t=>/hip|knee|ankle|toe/.test(pose.roleOf(t.jointId))));
    pose.solve("hand_left",at(rig,pose,"wrist_left").add(new THREE.Vector3(.02,0,0)));
    expect(JSON.stringify(pose.targets().filter(t=>/hip|knee|ankle|toe/.test(pose.roleOf(t.jointId))))).toBe(feet);
    rig.dispose();
  });
});
