import {describe,expect,it} from "vitest";
import * as THREE from "three";
import {createSkinningSpike} from "../apps/web/src/characters/geometry/SkinningSpike";
import {AnatomicalFK,KNEE_TWIST,kneeTwistLimit} from "../apps/web/src/characters/geometry/AnatomicalFK";
import {FLAT_FOOT,REVERSE_FOOT_CONFIG,carryingPivot,contactsAt,footContacts,plantFoot,poseFoot,rollFoot,movePlantedFoot} from "../apps/web/src/characters/geometry/ReverseFoot";
import {RigCheckPose,RIG_CHECK_CONFIG} from "../apps/web/src/studio/StudioRigCheck";

/** C6.6 7b.0: the reverse foot (owner, 18 Dec): roll and toe planting. */
function fixture(){
  const rig=createSkinningSpike();
  const fk=new AnatomicalFK(rig.graph,rig.bones);
  const pose=new RigCheckPose(rig.graph,fk,rig.bones);
  pose.reset();pose.plantFoot("foot_left");pose.plantFoot("foot_right");pose.solveAll();
  const bone=(role:string)=>rig.bones.get(pose.joint(role)!)!;
  return {rig,pose,bone};
}
const pos=(m:THREE.Matrix4)=>new THREE.Vector3().setFromMatrixPosition(m);
const rot=(m:THREE.Matrix4)=>new THREE.Quaternion().setFromRotationMatrix(m);
const deg=(q1:THREE.Quaternion,q2:THREE.Quaternion)=>q1.angleTo(q2)*180/Math.PI;
const worldQ=(b:THREE.Object3D)=>b.getWorldQuaternion(new THREE.Quaternion());
const worldP=(b:THREE.Object3D)=>b.getWorldPosition(new THREE.Vector3());

describe("7b.0 reverse foot: the geometry",()=>{
  const {rig,bone}=fixture();
  const foot=plantFoot(bone("ankle_left"),bone("toe_left"),0);
  const ballR=REVERSE_FOOT_CONFIG.ballRadians;
  const heelOf=(m:THREE.Matrix4)=>foot.heel.clone().applyMatrix4(m.clone().multiply(foot.ankle.clone().invert()));
  it("onto the ball: the heel lifts, the ball and the toes stay put",()=>{
    const r=rollFoot(foot,.3,ballR);
    expect(r.pivot).toBe("ball");
    expect(heelOf(r.ankle).y-foot.heel.y).toBeGreaterThan(.02);
    expect(r.toe.equals(foot.toe)).toBe(true);
    expect(pos(r.toe).distanceTo(foot.ball)).toBeLessThan(1e-9);
  });
  it("onto the heel: the heel stays, the toes lift",()=>{
    const r=rollFoot(foot,-.3,ballR);
    expect(r.pivot).toBe("heel");
    expect(heelOf(r.ankle).distanceTo(foot.heel)).toBeLessThan(1e-9);
    expect(pos(r.toe).y-foot.ball.y).toBeGreaterThan(.02);
  });
  it("past the ball: up onto the toe tips; the tips stay, the ball rises",()=>{
    const r=rollFoot(foot,ballR+.3,ballR);
    expect(r.pivot).toBe("tip");
    const tipOf=foot.tip.clone().applyMatrix4(r.toe.clone().multiply(foot.toe.clone().invert()));
    expect(tipOf.distanceTo(foot.tip)).toBeLessThan(1e-9);
    expect(pos(r.toe).y-foot.ball.y).toBeGreaterThan(.005);
  });
  it("a moved foot keeps its orientation and pivots",()=>{
    const d=new THREE.Vector3(.1,.05,-.2),m=movePlantedFoot(foot,d);
    expect(deg(rot(m.ankle),rot(foot.ankle))).toBeLessThan(1e-6);
    expect(m.heel.clone().sub(foot.heel).distanceTo(d)).toBeLessThan(1e-9);
  });
  it("bank: onto the outer edge lifts the inner edge (and back), about the edge",()=>{
    const out=poseFoot(foot,{...FLAT_FOOT,bank:.3},ballR),inn=poseFoot(foot,{...FLAT_FOOT,bank:-.2},ballR);
    const moved=(m:THREE.Matrix4,p:THREE.Vector3)=>p.clone().applyMatrix4(m.clone().multiply(foot.ankle.clone().invert()));
    expect(moved(out.ankle,foot.outer).distanceTo(foot.outer)).toBeLessThan(1e-9);
    expect(moved(out.ankle,foot.inner).y-foot.inner.y).toBeGreaterThan(.02);
    expect(moved(inn.ankle,foot.inner).distanceTo(foot.inner)).toBeLessThan(1e-9);
    expect(moved(inn.ankle,foot.outer).y-foot.outer.y).toBeGreaterThan(.01);
    // The inner edge faces the body's midline (the left foot's is at lower x).
    expect(Math.abs(foot.inner.x)).toBeLessThan(Math.abs(foot.outer.x));
    // A positive swivel turns the toes out (the left foot's toward +x).
    const sw=poseFoot(foot,{...FLAT_FOOT,swivel:.3,swivelPivot:"heel"},ballR);
    expect(foot.tip.clone().applyMatrix4(sw.ankle.clone().multiply(foot.ankle.clone().invert())).x).toBeGreaterThan(foot.tip.x+.02);
  });
  it("swivel: the foot turns flat about the chosen pivot, which stays put",()=>{
    for(const pivot of ["heel","ball","tip"] as const){
      const r=poseFoot(foot,{...FLAT_FOOT,swivel:.4,swivelPivot:pivot},ballR);
      const p=pivot==="heel"?foot.heel:pivot==="tip"?foot.tip:foot.ball.clone().setY(foot.groundY);
      expect(p.clone().applyMatrix4(r.ankle.clone().multiply(foot.ankle.clone().invert())).distanceTo(p),pivot).toBeLessThan(1e-9);
      expect(pos(r.ankle).y).toBeCloseTo(pos(foot.ankle).y,9);
    }
  });
  it("toes on their own: lifted, the foot still",()=>{
    const r=poseFoot(foot,{...FLAT_FOOT,toes:.3},ballR);
    expect(r.ankle.equals(foot.ankle)).toBe(true);
    const tipAt=foot.tip.clone().applyMatrix4(r.toe.clone().multiply(foot.toe.clone().invert()));
    expect(tipAt.y-foot.tip.y).toBeGreaterThan(.005);
  });
  it("the floor: a planted foot is not moved below the ground",()=>{
    const m=movePlantedFoot(foot,new THREE.Vector3(.05,-.2,0));
    expect(m.heel.y).toBeCloseTo(foot.groundY,9);
    expect(m.heel.x-foot.heel.x).toBeCloseTo(.05,9);
  });
  rig.dispose;
});

describe("7b.0 reverse foot moved by a clip (the Lab's foot lock)",()=>{
  it("the contacts ride with the bones, and the lowest on the ground carries the foot",()=>{
    const {rig,bone}=fixture();
    const ankle=bone("ankle_left"),toe=bone("toe_left");
    const foot=plantFoot(ankle,toe,0),c=footContacts(foot);
    const all={heel:true,ball:true,tip:true};
    // At rest the contacts are where the planted foot has them.
    const rest=contactsAt(c,ankle,toe);
    expect(rest.heel.distanceTo(foot.heel)).toBeLessThan(1e-9);
    expect(rest.tip.distanceTo(foot.tip)).toBeLessThan(1e-9);
    // Flat: whichever holds keeps holding (no flicker).
    expect(carryingPivot(rest,c,all,"ball")).toBe("ball");
    expect(carryingPivot(rest,c,all,"heel")).toBe("heel");
    // Rolled the way the reverse foot rolls: its pivot is the one chosen.
    const moved=(m:THREE.Matrix4)=>{
      const at=(p:THREE.Vector3)=>p.clone().applyMatrix4(m.clone().multiply(foot.ankle.clone().invert()));
      return {heel:at(foot.heel),ball:foot.ball.clone(),tip:foot.tip.clone().applyMatrix4(m.clone().multiply(foot.ankle.clone().invert()))};
    };
    const onHeel=rollFoot(foot,-.3,.6);
    expect(carryingPivot({heel:moved(onHeel.ankle).heel,ball:pos(onHeel.toe),tip:moved(onHeel.ankle).tip},c,all,"ball")).toBe("heel");
    const onBall=rollFoot(foot,.3,.6);
    expect(carryingPivot({heel:moved(onBall.ankle).heel,ball:pos(onBall.toe),tip:foot.tip.clone()},c,all,"heel")).toBe("ball");
    // A clip's standing foot tipped 1 degree toes-down is still flat: it
    // stays on the contact holding it, never on its tips.
    const tipped=rollFoot(foot,.017,.6);
    expect(carryingPivot({heel:moved(tipped.ankle).heel,ball:pos(tipped.toe),tip:moved(tipped.ankle).tip},c,all,"heel")).toBe("heel");
    // Toe-off: the ball has left the ground, the tips have not.
    expect(carryingPivot({heel:moved(onBall.ankle).heel,ball:pos(onBall.toe),tip:foot.tip.clone()},c,{heel:false,ball:false,tip:true},"ball")).toBe("tip");
    // Only contacts on the ground count.
    expect(carryingPivot(rest,c,{heel:false,ball:false,tip:true},"heel")).toBe("tip");
    expect(carryingPivot(rest,c,{heel:false,ball:false,tip:false},"heel")).toBe(null);
    rig.dispose();
  });
});
describe("7b.0 reverse foot in Pose by hand",()=>{
  it("hips lowered: the soles stay as planted (the shin tilts, not the foot)",()=>{
    const {rig,pose,bone}=fixture();
    const q0=worldQ(bone("ankle_left")),toe0=worldQ(bone("toe_left"));
    pose.setBody({offset:new THREE.Vector3(0,-.08,0)});
    const off=deg(worldQ(bone("ankle_left")),q0),toeOff=deg(worldQ(bone("toe_left")),toe0);
    // Deeper, the shin needs more than the ankle bends (30 degrees): the
    // ankle stops at its limit and the foot tips by the rest, as a body's
    // does (it would rise onto the ball or lean).
    pose.setBody({offset:new THREE.Vector3(0,-.15,0)});
    const deep=pose.solveAll().limbs.get("foot_left")!,deepOff=deg(worldQ(bone("ankle_left")),q0);
    console.log(`REVERSE_FOOT hips -15 cm: sole ${deepOff.toFixed(1)} deg, at a limit: ${deep.pinned.join(", ")}`);
    expect(deep.pinned.some(p=>/ankle_left flexion/.test(p))).toBe(true);
    // Without the sole held (its position only), the same move pitches the foot.
    pose.setFootPlanted("foot_left",false);pose.reset();pose.hold("foot_left");pose.plantFoot("foot_right");pose.solveAll();
    const free0=worldQ(bone("ankle_left"));
    pose.setBody({offset:new THREE.Vector3(0,-.08,0)});
    const freeOff=deg(worldQ(bone("ankle_left")),free0);
    console.log(`REVERSE_FOOT hips -8 cm: planted sole ${off.toFixed(1)} deg, toes ${toeOff.toFixed(1)} deg; position-only foot ${freeOff.toFixed(1)} deg`);
    expect(off).toBeLessThan(2);
    expect(toeOff).toBeLessThan(2);
    expect(freeOff).toBeGreaterThan(off);
    rig.dispose();
  });
  it("roll onto the ball: the heel lifts, the toes stay planted, the knee bends",()=>{
    const {rig,pose,bone}=fixture();
    pose.setBody({offset:new THREE.Vector3(0,-.05,0)});
    const toe0=worldQ(bone("toe_left")),ball0=worldP(bone("toe_left")),ankle0=worldP(bone("ankle_left"));
    pose.setFootRoll("foot_left",.4);
    const r=pose.solveAll().limbs.get("foot_left")!;
    const f=pose.footOf("foot_left");
    console.log(`REVERSE_FOOT roll 23 deg: ankle up ${((worldP(bone("ankle_left")).y-ankle0.y)*1000).toFixed(0)} mm, ball moved ${(worldP(bone("toe_left")).distanceTo(ball0)*1000).toFixed(1)} mm, toes turned ${deg(worldQ(bone("toe_left")),toe0).toFixed(1)} deg, reach ${(r.reachMeters*1000).toFixed(1)} mm`);
    expect(f.pivot).toBe("ball");
    expect(r.reached).toBe(true);
    expect(worldP(bone("ankle_left")).y-ankle0.y).toBeGreaterThan(.02);
    expect(worldP(bone("toe_left")).distanceTo(ball0)).toBeLessThan(.005);
    expect(deg(worldQ(bone("toe_left")),toe0)).toBeLessThan(2);
    rig.dispose();
  });
  it("roll past the toes' bend: up onto the tips; back onto the heel: toes up",()=>{
    const {rig,pose,bone}=fixture();
    pose.setBody({offset:new THREE.Vector3(0,-.08,0)});
    const ball0=worldP(bone("toe_left"));
    pose.setFootRoll("foot_left",pose.footOf("foot_left").ballRadians+.3);
    expect(pose.footOf("foot_left").pivot).toBe("tip");
    expect(worldP(bone("toe_left")).y-ball0.y).toBeGreaterThan(.005);
    pose.setFootRoll("foot_left",-.3);
    expect(pose.footOf("foot_left").pivot).toBe("heel");
    expect(worldP(bone("toe_left")).y-ball0.y).toBeGreaterThan(.01);
    // Clamped to the roll's range.
    pose.setFootRoll("foot_left",-5);
    expect(pose.footOf("foot_left").roll).toBe(REVERSE_FOOT_CONFIG.roll.min);
    rig.dispose();
  });
  it("calf raise: hips asked up, the feet roll onto the ball, and the hips rise with them",()=>{
    const {rig,pose}=fixture();
    pose.setBody({offset:new THREE.Vector3(0,.08,0)});
    const held=pose.body.offset.y;
    pose.setFootRoll("foot_left",.5);pose.setFootRoll("foot_right",.5);
    console.log(`REVERSE_FOOT calf raise: hips ${(held*100).toFixed(1)} cm, then ${(pose.body.offset.y*100).toFixed(1)} cm on the balls`);
    expect(pose.body.offset.y).toBeGreaterThan(held+.03);
    const r=pose.solveAll();
    for(const l of ["foot_left","foot_right"] as const)expect(r.limbs.get(l)!.reached).toBe(true);
    rig.dispose();
  });
  it("turning the ankle by hand frees that sole; its position stays held",()=>{
    const {rig,pose}=fixture();
    const r=pose.set(pose.joint("ankle_left")!,"flexion",.2);
    expect(r.released).toEqual(["foot_left sole"]);
    expect(pose.footOf("foot_left").planted).toBe(false);
    expect(pose.held.has("foot_left")).toBe(true);
    expect(pose.footOf("foot_right").planted).toBe(true);
    rig.dispose();
  });
  it("bank, swivel and toes in the pose: each reaches, inside every limit",()=>{
    const {rig,pose,bone}=fixture();
    pose.setBody({offset:new THREE.Vector3(0,-.06,0)});
    const toe0=worldP(bone("toe_left"));
    pose.setFoot("foot_left",{bank:.2});
    let r=pose.solveAll().limbs.get("foot_left")!;
    const inv=pose.freedoms(pose.joint("ankle_left")!).find(f=>f.motion==="abduction")!;
    console.log(`REVERSE_FOOT bank 11 deg: reach ${(r.reachMeters*1000).toFixed(1)} mm, ankle inversion ${(inv.radians*57.3).toFixed(1)} deg`);
    expect(r.reached).toBe(true);
    expect(inv.radians).toBeGreaterThan(.05);
    pose.setFoot("foot_left",{bank:0,swivel:.25,swivelPivot:"ball"});
    r=pose.solveAll().limbs.get("foot_left")!;
    console.log(`REVERSE_FOOT swivel 14 deg on the ball: reach ${(r.reachMeters*1000).toFixed(1)} mm, ball moved ${(worldP(bone("toe_left")).distanceTo(toe0)*1000).toFixed(1)} mm`);
    expect(r.reached).toBe(true);
    expect(worldP(bone("toe_left")).distanceTo(toe0)).toBeLessThan(.005);
    pose.setFoot("foot_left",{swivel:0,toes:.3});
    const toes=pose.freedoms(pose.joint("toe_left")!).find(f=>f.motion==="flexion")!;
    expect(Math.abs(toes.radians)).toBeGreaterThan(.2);
    // Clamped to their ranges.
    pose.setFoot("foot_left",{bank:9,swivel:-9,toes:9});
    expect(pose.footOf("foot_left")).toMatchObject({bank:REVERSE_FOOT_CONFIG.bank.max,swivel:REVERSE_FOOT_CONFIG.swivel.min,toes:REVERSE_FOOT_CONFIG.toes.max});
    rig.dispose();
  });
  it("deep squat (owner's log, 18 Dec: hips 35 cm down): the heels lift on their own, the toes stay on the ground",()=>{
    const squat=(auto:boolean)=>{
      const was=RIG_CHECK_CONFIG.foot.autoHeelLift;
      (RIG_CHECK_CONFIG.foot as {autoHeelLift:boolean}).autoHeelLift=auto;
      try{
        const {rig,pose,bone}=fixture();
        const ball0=worldP(bone("toe_left")),toe0=worldQ(bone("toe_left"));
        for(let i=1;i<=7;i++)pose.setBody({offset:new THREE.Vector3(.064*i/7,-.35*i/7,-.054*i/7)});
        const r=pose.solveAll().limbs.get("foot_left")!;
        const out={dy:worldP(bone("toe_left")).y-ball0.y,moved:worldP(bone("toe_left")).distanceTo(ball0),
          toes:deg(worldQ(bone("toe_left")),toe0),lift:pose.footOf("foot_left").heelLift,reached:r.reached,hips:pose.body.offset.y};
        rig.dispose();return out;
      }finally{(RIG_CHECK_CONFIG.foot as {autoHeelLift:boolean}).autoHeelLift=was;}
    };
    const off=squat(false),on=squat(true);
    console.log(`REVERSE_FOOT deep squat, hips ${(on.hips*100).toFixed(1)} cm: without the heel lift the ball goes ${(off.dy*1000).toFixed(1)} mm into the floor; with it the heel lifts ${(on.lift*180/Math.PI).toFixed(1)} deg, ball moved ${(on.moved*1000).toFixed(1)} mm, toes turned ${on.toes.toFixed(1)} deg`);
    expect(off.dy).toBeLessThan(-.02);
    expect(on.lift).toBeGreaterThan(.1);
    expect(on.dy).toBeGreaterThan(-.002);
    expect(on.moved).toBeLessThan(.003);
    expect(on.toes).toBeLessThan(2);
    expect(on.reached).toBe(true);
  });
  it("the heel lift comes back down as the hips rise, and Flat or Release clears it",()=>{
    const {rig,pose}=fixture();
    pose.setBody({offset:new THREE.Vector3(0,-.3,0)});
    expect(pose.footOf("foot_left").heelLift).toBeGreaterThan(.1);
    pose.setBody({offset:new THREE.Vector3(0,-.05,0)});
    expect(pose.footOf("foot_left").heelLift).toBeLessThan(.01);
    pose.setBody({offset:new THREE.Vector3(0,-.3,0)});
    pose.setFootPlanted("foot_left",false);
    expect(pose.footOf("foot_left").heelLift).toBe(0);
    rig.dispose();
  });
  it("the shin's twist: bounded by the knee's bend, + turns the foot out on both sides",()=>{
    expect(Math.abs(kneeTwistLimit(0).min)+kneeTwistLimit(0).max).toBe(0);
    const full=kneeTwistLimit(Math.PI/2);
    expect(full.max).toBeCloseTo(KNEE_TWIST.external);
    expect(full.min).toBeCloseTo(-KNEE_TWIST.internal);
    const rig=createSkinningSpike(),fk=new AnatomicalFK(rig.graph,rig.bones);
    const pose=new RigCheckPose(rig.graph,fk,rig.bones);
    for(const [side,out] of [["left",1],["right",-1]] as const){
      const knee=pose.joint("knee_"+side)!,toe=rig.bones.get(pose.joint("toe_"+side)!)!;
      fk.apply([{jointId:knee,motion:"flexion",radians:1.6}]);
      const x0=worldP(toe).x;
      fk.apply([{jointId:knee,motion:"flexion",radians:1.6},{jointId:knee,motion:"rotation",radians:.3}]);
      expect((worldP(toe).x-x0)*out).toBeGreaterThan(.03);
      // Straight, the knee does not twist.
      fk.apply([{jointId:knee,motion:"rotation",radians:.3}]);
      const y=worldP(toe).clone();fk.apply([]);
      expect(worldP(toe).distanceTo(y)).toBeLessThan(1e-6);
    }
    rig.dispose();
  });
  it("timing: hips move with both feet planted",()=>{
    const {rig,pose}=fixture();
    const t0=performance.now();
    for(let i=1;i<=10;i++)pose.setBody({offset:new THREE.Vector3(0,-.01*i,0)});
    console.log(`REVERSE_FOOT_TIMING hips step, two planted feet: ${((performance.now()-t0)/10).toFixed(1)} ms`);
    expect(RIG_CHECK_CONFIG.foot.orientWeight).toBeGreaterThan(0);
    rig.dispose();
  });
});
