import {describe,expect,it} from "vitest";
import * as THREE from "three";
import {BODY_COLLISION,CARRIED_RUN_SHARES,CombatMovementController,carriedRunMs,RUN_RAMP,runRamp,travel,travelProfile} from "../apps/web/src/movement/CombatMovementController";

/** C6.6 Phase 4: a run handed into a strike moves continuously. */
const speedAt=(f:(t:number)=>number,t:number)=>(f(Math.min(1,t+1e-4))-f(Math.max(0,t-1e-4)))/(Math.min(1,t+1e-4)-Math.max(0,t-1e-4));
describe("C6.6 Phase 4: travel profiles with moving ends",()=>{
  it("is the old trapezoid from and to rest",()=>{
    for(const t of [0,.1,.3,.5,.8,1])expect(travelProfile(t,0,0)).toBeCloseTo(travel(t),6);
  });
  it("arrives on time and never goes back",()=>{
    for(const [s0,s1,a,b] of [[0,0,.25,.25],[1.5,0,.3,.7],[0,1,.25,0],[2.4,0,.3,.7],[.8,0,.3,.7]] as const){
      expect(travelProfile(0,s0,s1,a,b)).toBeCloseTo(0,6);
      expect(travelProfile(1,s0,s1,a,b)).toBeCloseTo(1,4);
      let last=0;for(let t=0;t<=1;t+=.01){const p=travelProfile(t,s0,s1,a,b);expect(p).toBeGreaterThanOrEqual(last-1e-9);last=p;}
    }
  });
  it("starts at the speed it was given and ends at rest (a carried run)",()=>{
    const f=(t:number)=>travelProfile(t,1.5,0,.3,.7);
    expect(speedAt(f,0)).toBeCloseTo(1.5,1);
    expect(speedAt(f,1)).toBeLessThan(.05);
  });
  it("ends at its cruise speed when asked to keep moving (a run into a strike)",()=>{
    const f=(t:number)=>travelProfile(t,0,1,.25,0);
    expect(speedAt(f,0)).toBeLessThan(.05);
    expect(speedAt(f,.99)).toBeGreaterThan(1);
  });
});

/** Audit: a re-planned approach (strike tracking) keeps the pace it has
 * instead of starting again from rest (the log showed a stutter). */
describe("C6.6 audit: re-planned approach keeps its pace",()=>{
  const setup=()=>{
    const m=new CombatMovementController();m.physicalTravel=true;
    const a=new THREE.Object3D(),b=new THREE.Object3D();b.position.set(0,0,8);
    m.register(a);m.register(b);
    return {m,a,b};
  };
  it("carries the speed into a re-plan the same way",()=>{
    const {m,a,b}=setup();
    m.approach(a,b,1,0,2000);
    const pace=m.speedOf(a,1000);
    expect(pace).toBeGreaterThan(3);
    b.position.z=8.3;
    m.approach(a,b,1,1000,900);
    expect(m.speedOf(a,1010)).toBeGreaterThan(pace*.8);
  });
  it("starts from rest when the new goal lies the other way",()=>{
    const {m,a,b}=setup();
    m.approach(a,b,1,0,2000);
    b.position.set(0,0,-3);
    m.approach(a,b,1,1000,900);
    expect(m.speedOf(a,1010)).toBeLessThan(1);
  });
});

/** Audit: no move ends outside the arena (the owner's log had the hero
 * 9.93 m from the centre of a 9.5 m arena). */
describe("C6.6 audit: moves end inside the arena",()=>{
  it("clamps a step and a push to the bounds",()=>{
    const m=new CombatMovementController();
    m.bounds={center:new THREE.Vector3(),radius:9.5};
    const a=new THREE.Object3D();a.position.set(9,0,0);m.register(a);
    m.stepTo(a,new THREE.Vector3(11,0,0),0,500);
    expect(m.destination(a)!.length()).toBeCloseTo(9.5,6);
    m.push(a,new THREE.Vector3(0,0,12),600,0,300);
    expect(m.destination(a)!.length()).toBeCloseTo(9.5,6);
  });
});

/** C6.6 crowd control: bodies never pass into each other. */
describe("C6.6 crowd control: body separation",()=>{
  const pair=()=>{
    const m=new CombatMovementController();m.physicalTravel=true;
    const a=new THREE.Object3D(),b=new THREE.Object3D();b.position.set(0,0,3);
    m.register(a);m.register(b);m.setBodyRadius(a,.3);m.setBodyRadius(b,.2);
    return {m,a,b,gap:.3+.2+BODY_COLLISION.marginMeters};
  };
  const flat=(a:THREE.Object3D,b:THREE.Object3D)=>Math.hypot(a.position.x-b.position.x,a.position.z-b.position.z);
  it("a run into a standing body stops at the gap; the standing one stays put",()=>{
    const {m,a,b,gap}=pair();
    m.stepTo(a,new THREE.Vector3(0,0,3.1),0,800);
    let closest=9;
    for(let t=0;t<=900;t+=16){m.update(t);closest=Math.min(closest,flat(a,b));}
    expect(closest).toBeGreaterThanOrEqual(gap-1e-6);
    expect(b.position.z).toBeCloseTo(3,2);
  });
  it("a dodge whose path crosses the other body goes round it, never through",()=>{
    const {m,a,b,gap}=pair();
    // Straight through b (slightly off its centre line) to the far side.
    m.stepTo(a,new THREE.Vector3(.05,0,6),0,1000);
    let closest=9;
    for(let t=0;t<=1100;t+=16){m.update(t);closest=Math.min(closest,flat(a,b));}
    expect(closest).toBeGreaterThanOrEqual(gap-1e-6);
    expect(a.position.z).toBeGreaterThan(3);
  });
});

/** C6.6: ground others add during a move (a clip's lunge, a follow step)
 * is kept, not erased by the move's path (blows fell short by the lunge). */
describe("C6.6: a move keeps ground added to it",()=>{
  it("keeps a lunge made while an approach still runs",()=>{
    const m=new CombatMovementController();m.physicalTravel=true;
    const a=new THREE.Object3D(),b=new THREE.Object3D();b.position.set(0,0,8);
    m.register(a);m.register(b);
    m.approach(a,b,2,0,1000);
    m.update(500);
    a.position.z+=.35;
    m.update(1000);
    expect(a.position.z).toBeCloseTo(6.35,4);
  });
});

/** 6c: a carried run across a long gap takes the time it needs to stay
 * under the closing limit (a 3.55 m run from 4.2 m/s in 735 ms cruised
 * at ~8 m/s, over the attacking limit of 7). */
describe("6c: a carried run's time keeps its cruise under the limit",()=>{
  it("lengthens a run that would cruise too fast, and its peak is the limit",()=>{
    const ms=carriedRunMs(3.55,4.2,735,6.3);
    expect(ms).toBeGreaterThan(735);
    const f=(t:number)=>travelProfile(t,4.2*ms/1000/3.55,0,CARRIED_RUN_SHARES.ease,CARRIED_RUN_SHARES.slow);
    let peak=0;for(let t=0;t<=1;t+=.005)peak=Math.max(peak,speedAt(f,t)*3.55/(ms/1000));
    expect(peak).toBeLessThanOrEqual(6.3+.05);
  });
  it("keeps a short run's planned time",()=>{
    expect(carriedRunMs(1,4.2,450,6.3)).toBe(450);
  });
});

describe("owner (16 Dec): a body-limited run speeds up for longer",()=>{
  it("a 4.4 m run at 9.4 m/s^2 ramps 42% each end (no top-speed cap), within its peak",()=>{
    expect(runRamp(4.38,9.4,6.2)).toBeCloseTo(RUN_RAMP.max,6);
    // Its time at that acceleration: 1.38 s (on 25% ramps it was 1.58 s).
    const t=(r:number)=>Math.sqrt(4.38/(r*(1-r)*9.4));
    expect(t(runRamp(4.38,9.4,6.2))).toBeLessThan(t(.25)*.9);
  });
  it("a long run capped by its top speed cruises (a shorter ramp, never under the old one)",()=>{
    const r=runRamp(20,9,7);
    expect(r).toBeLessThan(RUN_RAMP.max);expect(r).toBeGreaterThanOrEqual(RUN_RAMP.min);
  });
  // Movement rework (owner, 18 Dec): a run speeds up within the gait
  // (LOCOMOTION_PHYSICS, 4.5 m/s^2 at a run, not the athletic 9.4), so the
  // 4.4 m run takes about 1.95 s (was 1.3-1.5 s); still on the longer ramp.
  it("the controller gives a stretched step the longer ramp: 4.4 m in about 2 s at the gait's acceleration",()=>{
    const c=new CombatMovementController();c.physicsBody=true;
    const a=new THREE.Object3D();c.register(a);
    c.setLimits(a,{...c.limitsOf(a),accel:9.4,brake:11,topMps:6.2});
    const ms=c.stepTo(a,new THREE.Vector3(4.38,0,0),0,875);
    expect(ms).toBeGreaterThan(1800);expect(ms).toBeLessThan(2100);
  });
});
