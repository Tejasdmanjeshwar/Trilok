import {describe,expect,it} from "vitest";
import * as THREE from "three";
import {bodyLimits,bodyMassKg,BODY_PHYSICS} from "../apps/web/src/movement/FighterBody";
import {CombatMovementController,RUN_RAMP} from "../apps/web/src/movement/CombatMovementController";
import {locomotionLimits} from "../apps/web/src/movement/LocomotionPhysics";

const balanced={weight:.5,muscle:.5};

describe("physics stage 1: the body's limits",()=>{
  it("follow its build: a heavy body is massive and slow to start, an athletic one quick",()=>{
    const tank=bodyLimits({weight:.95,muscle:.4}),athlete=bodyLimits({weight:.35,muscle:.85});
    expect(bodyMassKg({weight:.95,muscle:.4})).toBeGreaterThan(bodyMassKg(balanced)+20);
    expect(tank.accel).toBeLessThan(bodyLimits(balanced).accel);
    expect(athlete.accel).toBeGreaterThan(bodyLimits(balanced).accel);
    expect(athlete.turnRadPerSecond).toBeGreaterThan(tank.turnRadPerSecond);
    // Heavier and stronger stands a shove better.
    expect(tank.absorbMps).toBeGreaterThan(bodyLimits({weight:.3,muscle:.4}).absorbMps);
  });
  it("fall with tiredness, never below the floor",()=>{
    const fresh=bodyLimits(balanced,1),spent=bodyLimits(balanced,.75),worst=bodyLimits({weight:1,muscle:0},0);
    expect(spent.accel).toBeLessThan(fresh.accel);
    expect(spent.stepMps).toBeLessThan(fresh.stepMps);
    expect(worst.accel).toBeGreaterThanOrEqual(BODY_PHYSICS.accel*BODY_PHYSICS.floorShare-1e-9);
  });
});

function rig(){
  const m=new CombatMovementController();m.physicsBody=true;
  const a=new THREE.Object3D();m.register(a);m.setLimits(a,bodyLimits(balanced));
  return {m,a};
}
function run(m:CombatMovementController,from:number,to:number,step=16){for(let t=from;t<=to;t+=step)m.update(t);}

describe("physics stage 1: movement within the body's limits",()=>{
  it("follows a plan it can make and arrives on time",()=>{
    const {m,a}=rig();
    m.update(0);
    // Movement rework (owner, 18 Dec): a step is walked within the gait
    // (LOCOMOTION_PHYSICS, ~3 m/s^2), so a plan it can make is a walk's:
    // 1.2 m in 1.6 s (was 0.9 s, a sprinter's 8 m/s^2 start).
    m.stepTo(a,new THREE.Vector3(1.2,0,0),0,1600);
    run(m,16,1600);
    expect(a.position.x).toBeGreaterThan(1.15);
    const limits=m.limitsOf(a);
    expect(m.peakAccel.get(a)!.made).toBeLessThanOrEqual(Math.max(limits.accel,limits.brake)+1e-6);
  });
  it("reports how far along its path a move is (a roll chains out of a dodge as it lands)",()=>{
    const {m,a}=rig();
    m.update(0);
    expect(m.travelShare(a,0)).toBeNull();
    m.carry(a,new THREE.Vector3(1,0,0),0,1000,1,t=>t);
    expect(m.travelShare(a,500)).toBeCloseTo(.5,5);
    expect(m.travelShare(a,2000)).toBe(1);
  });
  it("gives a plan beyond it the time it needs, says so, and arrives within its limits",()=>{
    const {m,a}=rig();
    const stretched:[number,number][]=[];m.onStretch=(_,__,asked,given)=>stretched.push([asked,given]);
    const short:number[]=[];m.onShortfall=(_,__,meters)=>short.push(meters);
    m.update(0);
    const given=m.stepTo(a,new THREE.Vector3(2,0,0),0,200);
    expect(stretched).toEqual([[200,given]]);
    expect(given).toBeGreaterThan(600);
    run(m,16,Math.ceil(given)+32);
    const limits=m.limitsOf(a);
    expect(m.peakAccel.get(a)!.made).toBeLessThanOrEqual(Math.max(limits.accel,limits.brake)+1e-6);
    expect(a.position.x).toBeGreaterThan(1.95);
    expect(short).toEqual([]);
  });
  it("never sprints to catch up a plan it lags (speed capped at the plan's own)",()=>{
    const {m,a}=rig();
    m.update(0);
    // Running the other way first: the new plan starts with the body
    // carried off it, so it lags the plan's early part.
    m.stepTo(a,new THREE.Vector3(0,0,-4),0,1400);
    run(m,16,700);
    expect(m.velocityOf(a).length()).toBeGreaterThan(2);
    const given=m.stepTo(a,a.position.clone().add(new THREE.Vector3(3,0,0)),700,1500);
    let top=0;
    for(let t=716;t<=700+given+200;t+=16){m.update(t);top=Math.max(top,Math.abs(m.velocityOf(a).x));}
    // The plan's trapezoid peaks at 1/(1-ramp) of its mean; capped 10% over
    // that. (The cap is on the plan's sampled peak: within 0.1% of the
    // analytic one.) Movement rework: a stretched step takes the longer
    // ramp (up to RUN_RAMP.max), as the gait's acceleration is lower.
    expect(top).toBeLessThanOrEqual(3/(given/1000)/(1-RUN_RAMP.max)*1.1*1.001);
    expect(top).toBeGreaterThan(3/(given/1000));
  });
  it("carries its momentum into a new direction instead of turning on the spot",()=>{
    const {m,a}=rig();
    m.update(0);
    m.stepTo(a,new THREE.Vector3(4,0,0),0,1400);
    run(m,16,700);
    const v=m.velocityOf(a);
    expect(v.x).toBeGreaterThan(2);
    const x=a.position.x;
    m.stepTo(a,a.position.clone().add(new THREE.Vector3(0,0,1.5)),700,900);
    run(m,716,764);
    // Still sliding on in +x a few frames later: the body cannot stop dead.
    expect(a.position.x-x).toBeGreaterThan(.05);
    expect(m.velocityOf(a).z).toBeGreaterThan(0);
  });
  it("brakes to rest from a halt over the distance its braking allows",()=>{
    const {m,a}=rig();
    m.update(0);
    m.stepTo(a,new THREE.Vector3(6,0,0),0,1500);
    run(m,16,750);
    const speed=m.velocityOf(a).length(),x=a.position.x;
    m.halt(a,750);
    run(m,766,1600);
    // Movement rework: a walk or run stops within the gait's braking at the
    // speed it had (LOCOMOTION_PHYSICS), not the athletic hard stop.
    const brake=locomotionLimits(speed,m.limitsOf(a)).brake;
    expect(m.velocityOf(a).length()).toBeLessThan(.01);
    expect(a.position.x-x).toBeGreaterThan(speed*speed/(2*brake)*.6);
    expect(a.position.x-x).toBeLessThan(speed*speed/(2*brake)*1.3+.05);
  });
  it("places travel a clip carries exactly, on the clip's curve",()=>{
    const {m,a}=rig();
    m.update(0);
    m.carry(a,new THREE.Vector3(-1,0,0),0,1000,1.1,t=>t*t);
    m.update(500);
    expect(a.position.x).toBeCloseTo(-1.1*.25,5);
    m.update(1000);
    expect(a.position.x).toBeCloseTo(-1.1,5);
  });
});
