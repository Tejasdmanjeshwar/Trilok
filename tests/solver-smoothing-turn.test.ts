import {describe,expect,it} from "vitest";
import * as THREE from "three";
import {SolverSmoother,SOLVER_SMOOTHING} from "../apps/web/src/actors/PoseLayers";
import {turnStep,turnTimeMs,DEFAULT_BODY_LIMITS} from "../apps/web/src/movement/FighterBody";
import {softReach,stepLift} from "../apps/web/src/actors/LabFootLock";

// Owner (19 Dec): "legs flapping, transitions snap; after a dodge it snaps
// to face the player". The leg solvers' jumps are inertialized, and a body
// turns with a build-up and a brake, never at full speed from a standstill.
const dt=1/60;
const aboutX=(rad:number)=>new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1,0,0),rad);

describe("Leg solver smoothing (post-IK inertialization)",()=>{
  it("passes a steadily moving answer through untouched (a held foot is not dragged)",()=>{
    const s=new SolverSmoother();
    for(let i=0;i<60;i++){
      const want=aboutX(i*.04),q=want.clone();
      s.step("knee",q,dt);
      expect(q.angleTo(want)).toBeLessThan(1e-6);
    }
    expect(s.captures).toBe(0);
  });
  it("turns a one-frame jump of the solve into a settle over its time",()=>{
    const s=new SolverSmoother();
    for(let i=0;i<5;i++)s.step("knee",aboutX(0),dt);
    // The foot lock lets go: the knee's answer jumps 0.5 rad in a frame.
    const shown:number[]=[];
    for(let i=0;i<20;i++){const q=aboutX(.5);s.step("knee",q,dt);shown.push(q.angleTo(aboutX(0)));}
    expect(s.captures).toBe(1);
    // First frame barely moved; no frame moves more than 0.12 rad; settled by the end.
    expect(shown[0]!).toBeLessThan(.08);
    // (Quintic over 0.12 s: 0.5 rad peaks near 8 rad/s, under the probe's snap of 14 rad/s.)
    for(let i=1;i<shown.length;i++)expect(Math.abs(shown[i]!-shown[i-1]!)).toBeLessThan(.16);
    const settleFrames=Math.ceil(SOLVER_SMOOTHING.seconds/dt);
    expect(shown[settleFrames+1]!).toBeCloseTo(.5,3);
  });
});

describe("Leg solves: held feet exact, soft reach, a step's lift",()=>{
  it("never smooths a leg whose foot is held (its answer is exact)",()=>{
    const s=new SolverSmoother();
    for(let i=0;i<5;i++)s.step("knee",aboutX(0),dt);
    const q=aboutX(.5);s.step("knee",q,dt,SOLVER_SMOOTHING,true);
    expect(q.angleTo(aboutX(.5))).toBeLessThan(1e-6);
    expect(s.captures).toBe(0);
  });
  it("eases the reach in short of a straight leg, continuously, never past its length",()=>{
    const L=.9;
    expect(softReach(.5,L)).toBe(.5);
    let prev=0;
    for(let d=.8;d<1.2;d+=.001){const r=softReach(d,L);expect(r).toBeLessThan(L);expect(r).toBeGreaterThanOrEqual(prev);
      // Slope never above 1 (no faster than the target moves).
      if(prev)expect(r-prev).toBeLessThanOrEqual(.001+1e-9);prev=r;}
  });
  it("lifts a step off the ground at a finite speed and sets it down softly",()=>{
    expect(stepLift(0)).toBe(0);expect(stepLift(1)).toBe(0);
    const n=200;let maxRate=0;
    for(let i=1;i<=n;i++)maxRate=Math.max(maxRate,Math.abs(stepLift(i/n)-stepLift((i-1)/n))*n);
    expect(maxRate).toBeLessThan(8);
    // Lands at rest: the last hundredth moves almost nothing.
    expect(stepLift(.99)).toBeLessThan(.01);
    // Over half its height within the first tenth (it does not skim the floor).
    expect(stepLift(.1)).toBeGreaterThan(.5);
  });
});

describe("Body turn (build-up and brake)",()=>{
  const {turnRadPerSecond:max,turnAccelRadPerSecond2:acc}=DEFAULT_BODY_LIMITS;
  it("turns 110 deg from a standstill over about half a second, stopping on the goal",()=>{
    let yaw=0,v=0,frames=0,maxStep=0,maxDv=0,prevV=0,lastV=0;
    const goal=THREE.MathUtils.degToRad(110);
    while(Math.abs(goal-yaw)>1e-6&&frames<200){
      const r=turnStep(yaw,goal,v,dt,max,acc);
      maxStep=Math.max(maxStep,Math.abs(r.yaw-yaw));maxDv=Math.max(maxDv,Math.abs(r.velocity-prevV));
      if(r.velocity!==0)lastV=Math.abs(r.velocity);yaw=r.yaw;v=prevV=r.velocity;frames++;
    }
    expect(yaw).toBeCloseTo(goal,5);
    expect(v).toBe(0);
    // It comes to rest: the last frame's speed was already small (no stop from speed).
    expect(lastV).toBeLessThan(.25);
    // Was 12 frames (0.2 s) at a constant 560 deg/s.
    expect(frames*dt).toBeGreaterThan(.4);
    expect(frames*dt).toBeLessThan(.7);
    // The shot planner waits for exactly this turn.
    expect(turnTimeMs(goal,max,acc)).toBeCloseTo(frames*dt*1000,6);
    // Its speed changes by at most one frame's acceleration (no jerk to full speed).
    expect(maxDv).toBeLessThanOrEqual(Math.max(acc*dt,lastV)+1e-9);
    expect(maxStep).toBeLessThan(max*dt+1e-9);
  });
  it("takes a small correction quickly and does not overshoot it",()=>{
    let yaw=0,v=0;
    const goal=THREE.MathUtils.degToRad(5);
    for(let i=0;i<30;i++){const r=turnStep(yaw,goal,v,dt,max,acc);expect(r.yaw).toBeLessThanOrEqual(goal+1e-9);yaw=r.yaw;v=r.velocity;}
    expect(yaw).toBeCloseTo(goal,5);
  });
});
