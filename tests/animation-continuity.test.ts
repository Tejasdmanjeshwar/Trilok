import {describe,expect,it} from "vitest";
import * as THREE from "three";
import {inertialDecay,Inertializer,POSE_LAYER_CONFIG,type JointSample,type Q} from "../apps/web/src/actors/PoseLayers";
import {easeDirection,LOCOMOTION_DIRECTION} from "../apps/web/src/actors/LabLocomotion";
import {PosePopProbe} from "../apps/web/src/actors/PoseProbe";

// Owner (19 Dec): "legs shaky, animation flips and changes in a frame,
// transitions snap". These pin the three fixes measured in game.
const about=(axis:[number,number,number],deg:number):Q=>{
  const q=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(...axis).normalize(),deg*Math.PI/180);return [q.x,q.y,q.z,q.w];
};
const angle=(a:Q,b:Q)=>2*Math.acos(Math.min(1,Math.abs(a[0]*b[0]+a[1]*b[1]+a[2]*b[2]+a[3]*b[3])));
const get=(pose:readonly JointSample[],id:string)=>pose.find(j=>j.jointId===id)!.rotation!;

describe("Animation continuity (owner, 19 Dec)",()=>{
  it("eases the blend space's direction, holds it near a stop and lets a slow reversal go straight over",()=>{
    const dt=1/60;
    // The easing is off by default now (it dragged planted feet, measured);
    // it stays configurable, and this checks it as configured on.
    const on={...LOCOMOTION_DIRECTION,enabled:true};
    expect(easeDirection(0,Math.PI/2,1.2,dt,{...on,enabled:false})).toBe(Math.PI/2);
    // A 90 degree change at walking pace is eased, not taken in one frame.
    const eased=easeDirection(0,Math.PI/2,1.2,dt,on);
    expect(eased).toBeGreaterThan(0);
    expect(eased).toBeLessThan(.25);
    // Near a stop the velocity's direction is noise: held.
    expect(easeDirection(.3,-2,LOCOMOTION_DIRECTION.holdBelowMps*.5,dt,on)).toBe(.3);
    // Reversing slowly: straight to the new direction (no crab through a strafe).
    expect(easeDirection(0,Math.PI,LOCOMOTION_DIRECTION.jumpBelowMps*.5,dt,on)).toBeCloseTo(Math.PI,6);
    // The shortest way round across +-180 degrees.
    expect(Math.abs(easeDirection(3,-3,1.2,dt,on))).toBeGreaterThan(3);
  });
  it("bounds how fast a blend carries on toward its target (a restarted blend kept 30-60 rad/s and overshot)",()=>{
    const cap=POSE_LAYER_CONFIG.inertia.maxApproachSpeed,h=1e-5;
    const slope=(inertialDecay(1,-60,.1,h)-1)/h;
    expect(slope).toBeCloseTo(-cap,1);
    for(let t=0;t<=.1;t+=.005)expect(inertialDecay(1,-60,.1,t)).toBeGreaterThan(-.05);
  });
  it("blends a jump in the target pose that no transition announced, and leaves a steady fast swing alone",()=>{
    const dt=1/60,inertia=new Inertializer();
    const pose=(deg:number):JointSample[]=>[{jointId:"pelvis",rotation:about([0,1,0],deg)}];
    for(let i=0;i<5;i++)inertia.step(pose(0),dt);
    // The target turns 90 degrees in one frame (the stance turn arriving
    // the frame after a hit's transition): the drawn pose does not.
    const out=inertia.step(pose(90),dt);
    expect(angle(get(out,"pelvis"),about([0,1,0],0))).toBeLessThan(.2);
    expect(inertia.autoCaptures).toBe(1);
    // A steady 0.5 rad a frame swing is followed exactly (once under way:
    // starting it from rest in one frame is itself a jump).
    const steady=new Inertializer();
    let out2:JointSample[]=[];
    for(let i=0;i<3;i++)out2=steady.step(pose(i*28.6),dt);
    const before=steady.autoCaptures;
    for(let i=3;i<20;i++)out2=steady.step(pose(i*28.6),dt);
    expect(steady.autoCaptures).toBe(before);
    expect(angle(get(out2,"pelvis"),about([0,1,0],19*28.6))).toBeLessThan(1e-6);
  });
  it("measures shake (a joint reversing frame to frame) and snaps (its speed cut in a frame)",()=>{
    const probe=new PosePopProbe(),dt=1/60;
    // A knee flapping 12 degrees every frame (12.6 rad/s, reversing).
    for(let i=0;i<30;i++)probe.sample(new Map([["knee_left",about([1,0,0],i%2?12:0)]]),dt,"idle|-",i);
    const m=probe.motion();
    expect(m.groups.legs!.shake).toBeGreaterThan(20);
    expect(m.legShakeRuns["6"]).toBeUndefined(); // still running: counted when it ends
    probe.sample(new Map([["knee_left",about([1,0,0],12)]]),dt,"idle|-",31);
    probe.sample(new Map([["knee_left",about([1,0,0],12)]]),dt,"idle|-",32);
    expect(probe.motion().legShakeRuns["6"]).toBe(1);
    expect(probe.motion().groups.legs!.snaps).toBeGreaterThan(0);
  });
});
