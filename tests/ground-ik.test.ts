import {describe,expect,it} from "vitest";
import * as THREE from "three";
import {soleTarget,footErrors,groundNormal,pelvisError,slopeTurn} from "../apps/web/src/actors/GroundIK";
import {LabFootLock,placeLimb,reachDown} from "../apps/web/src/actors/LabFootLock";
import {LabGrounding} from "../apps/web/src/actors/LabGrounding";
import {groundShallowFlight} from "../apps/web/src/actors/SkinnedWarrior";

/** Ground IK batch (owner: feet levitating in some states; uneven ground). */
function leg(x:number,bend=.02){
  const root=new THREE.Bone();root.position.set(x,1,0);
  const hip=new THREE.Bone();root.add(hip);
  const knee=new THREE.Bone();knee.position.set(0,-.45,bend);hip.add(knee);
  const ankle=new THREE.Bone();ankle.position.set(0,-.45,-bend);knee.add(ankle);
  const foot=new THREE.Bone();foot.position.set(0,-.05,.05);ankle.add(foot);
  const toe=new THREE.Bone();toe.position.set(0,0,.1);foot.add(toe);
  root.updateMatrixWorld(true);
  return {root,hip,knee,ankle,foot,toe};
}
function rig(bend=.02){
  const l=leg(0,bend),r=leg(.3,bend);
  const bones:Record<string,THREE.Bone>={hip_left:l.hip,knee_left:l.knee,ankle_left:l.ankle,foot_left:l.foot,toe_left:l.toe,
    hip_right:r.hip,knee_right:r.knee,ankle_right:r.ankle,foot_right:r.foot,toe_right:r.toe};
  return {l,r,lock:new LabFootLock(role=>bones[role])};
}
const lowOf=(c:Record<string,THREE.Vector3>,side:string)=>Math.min(c[side+":heel"]!.y,c[side+":ball"]!.y,c[side+":tip"]!.y);
describe("Ground IK",()=>{
  it.each(["walk","clip"] as const)("preserves a catch-up step through final %s grounding",kind=>{
    const {l,r,lock}=rig(.12),dt=1/60;
    const floor=lowOf(lock.soleContacts(),"left");
    let clearance=0,slide=0,last:THREE.Vector3|undefined;
    for(let i=0;i<24;i++){
      for(const joint of [l.hip,l.knee,l.ankle,r.hip,r.knee,r.ankle])joint.quaternion.identity();
      for(const leg of [l,r]){
        leg.root.position.z=1.5*i*dt;
        leg.root.updateMatrixWorld(true);
      }
      lock.apply(dt,true,false,{left:1,right:0});
      const sole=lowOf(lock.soleContacts(),"left");
      const height=soleTarget(kind,floor,sole,0,0,lock.held.left,lock.stepping.left);
      lock.placeFeet({left:height,right:null},1);
      const contacts=lock.soleContacts();
      const heel=contacts["left:heel"]!;
      if(lock.stepping.left)expect(lowOf(contacts,"left")).toBeGreaterThanOrEqual(sole-.001);
      clearance=Math.max(clearance,heel.y-floor);
      if(last&&Math.max(last.y,heel.y)<floor+.01)
        slide=Math.max(slide,Math.hypot(heel.x-last.x,heel.z-last.z)/dt);
      last=heel;
    }
    expect(lock.travelSteps).toBeGreaterThan(0);
    expect(clearance).toBeGreaterThan(.024);
    expect(slide).toBeLessThan(.5);
  });
  it("moves a foot onto its target height and nothing else: the foot keeps its turn, no sideways slide",()=>{
    for(const d of [.01,.03,.08]){
      const {lock}=rig(),c0=lock.soleContacts();
      lock.placeFeet({left:lowOf(c0,"left")+d,right:null},1);
      const c1=lock.soleContacts();
      expect(lowOf(c1,"left")-lowOf(c0,"left")).toBeCloseTo(d,4);
      for(const k of ["left:heel","left:tip"])expect(Math.hypot(c1[k]!.x-c0[k]!.x,c1[k]!.z-c0[k]!.z)).toBeLessThan(1e-4);
      // The other foot (null) is left alone.
      expect(c1["right:tip"]!.distanceTo(c0["right:tip"]!)).toBeLessThan(1e-6);
    }
  });
  it("never stretches a leg past its reach: a foot asked too low goes only as far as the leg reaches, straight down",()=>{
    const {l,lock}=rig(.06),c0=lock.soleContacts();
    const room=reachDown(l);
    expect(room).toBeLessThan(0);
    lock.placeFeet({left:lowOf(c0,"left")-.2,right:null},1);
    const c1=lock.soleContacts();
    // Owner (19 Dec, legs flapping): soft IK (LEG_SOLVE) eases the reach in
    // short of a straight leg (the knee whipped there): the foot goes at
    // most as far as the leg reaches, never past it. (Was: exactly to the
    // reach.)
    const went=lowOf(c1,"left")-lowOf(c0,"left");
    expect(went).toBeGreaterThanOrEqual(room-5e-4);
    expect(went).toBeLessThanOrEqual(1e-4);
    expect(Math.hypot(c1["left:tip"]!.x-c0["left:tip"]!.x,c1["left:tip"]!.z-c0["left:tip"]!.z)).toBeLessThan(1e-4);
  });
  it("turns a planted foot to the slope, within its limits, and not at all on flat ground",()=>{
    const flat={height:()=>0},slope={height:(_x:number,z:number)=>.2*z};
    expect(groundNormal(flat,0,0).y).toBeCloseTo(1,6);
    const ahead=new THREE.Vector3(0,0,1);
    const q0=slopeTurn(groundNormal(flat,0,0),ahead);
    expect(q0.angleTo(new THREE.Quaternion())).toBeLessThan(1e-6);
    // Ground rising ahead: the toe goes up by the slope's angle (11.3 deg).
    const q=slopeTurn(groundNormal(slope,0,0),ahead);
    const toe=new THREE.Vector3(0,0,1).applyQuaternion(q);
    expect(THREE.MathUtils.radToDeg(Math.atan2(toe.y,toe.z))).toBeCloseTo(11.31,1);
    // A cliff-like slope is clamped to the pitch limit (30 deg).
    const steep=slopeTurn(groundNormal({height:(_x:number,z:number)=>3*z},0,0),ahead);
    const t2=new THREE.Vector3(0,0,1).applyQuaternion(steep);
    expect(THREE.MathUtils.radToDeg(Math.atan2(t2.y,t2.z))).toBeCloseTo(30,1);
  });
  it("lowers the pelvis for the foot that hangs most (standing), or the planted foot alone (walking)",()=>{
    const err=footErrors({left:.05,right:.01},{left:0,right:0});
    expect(pelvisError(err,null)).toBeCloseTo(.05,6);
    expect(pelvisError(err,"right")).toBeCloseTo(.01,6);
    // A foot lifted by the clip itself does not count as hanging.
    expect(pelvisError(footErrors({left:.05,right:.01},{left:.05,right:0}),null)).toBeCloseTo(.01,6);
  });
  it("lets a clip that goes to the ground (a roll) take the body down past the usual limit",()=>{
    const g=new LabGrounding(()=>0,0);
    let y=0;for(let i=0;i<120;i++)y=g.solveError(1/60,y,y+.7);
    expect(y).toBeCloseTo(-.4,2);
    const r=new LabGrounding(()=>0,0);
    y=0;for(let i=0;i<120;i++)y=r.solveError(1/60,y,y+.7,0,1);
    expect(y).toBeCloseTo(-.7,2);
  });
  it("puts a whole-body lift that never reaches a real hop back on the ground, and keeps a real hop",()=>{
    const make=(b:number[])=>({left:Float32Array.from(b,v=>v+.01),right:Float32Array.from(b),body:Float32Array.from(b)});
    const drift=make([0,.02,.03,.03,.01,0]);
    groundShallowFlight(drift,.06);
    expect(Array.from(drift.body)).toEqual([0,0,0,0,0,0]);
    expect(drift.left[2]).toBeCloseTo(.01,5);
    const hop=make([0,.05,.2,.1,0]);
    groundShallowFlight(hop,.06);
    expect(hop.body[2]).toBeCloseTo(.2,5);
    // Thrown up, then lying 8 cm over the floor longer than any flight lasts.
    const fall=make([0,.2,.3,.1,.08,.08,.09,.08,.08,.08]);
    groundShallowFlight(fall,.06,5);
    expect(fall.body[2]).toBeCloseTo(.22,5);
    expect(Math.max(...fall.body.slice(4))).toBe(0);
  });
  it("a swinging foot keeps the clearance its step asks for, a planted one stays down",()=>{
    expect(soleTarget("clip",1,1.01,.02,0,false,false,.05)).toBeCloseTo(1.05);
    expect(soleTarget("walk",1,1,0,0,false,true,.04)).toBeCloseTo(1.04);
    expect(soleTarget("clip",1,1.01,.02,0,false,false)).toBeCloseTo(1.02);
  });
  it("a leaned-on hand is put on the ground under it, keeping its turn",()=>{
    const hip=new THREE.Bone(),knee=new THREE.Bone(),ankle=new THREE.Bone();
    hip.position.y=.5;knee.position.set(0,-.28,.08);ankle.position.set(0,-.27,-.05);
    hip.add(knee);knee.add(ankle);hip.updateMatrixWorld(true);
    const low=()=>ankle.getWorldPosition(new THREE.Vector3()).y-.02,turn=ankle.getWorldQuaternion(new THREE.Quaternion());
    placeLimb({hip,knee,ankle},low,.1,.3);
    expect(low()).toBeCloseTo(.1,2);
    expect(ankle.getWorldQuaternion(new THREE.Quaternion()).angleTo(turn)).toBeLessThan(1e-3);
    // Never moved further than it is allowed to be.
    placeLimb({hip,knee,ankle},low,.4,.1);
    expect(low()).toBeCloseTo(.2,2);
  });
});
