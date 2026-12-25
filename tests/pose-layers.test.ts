import {describe,expect,it} from "vitest";
import * as THREE from "three";
import {additive,breakOff,BROKEN_OFF,type BrokenOff,turnChain,featheredMask,inertialDecay,Inertializer,easeHeldOff,HELD_OFF,type HeldOff,maskedBlend,worldToDelta,type JointSample,type Q} from "../apps/web/src/actors/PoseLayers";
import {PosePopProbe,activeLayers,quatAngle,type Quat} from "../apps/web/src/actors/PoseProbe";
import {ProceduralPose} from "../apps/web/src/actors/ProceduralPose";

const about=(axis:[number,number,number],deg:number):Q=>{
  const q=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(...axis).normalize(),deg*Math.PI/180);
  return [q.x,q.y,q.z,q.w];
};
const angleDeg=(a:Q,b:Q)=>quatAngle(a,b)*180/Math.PI;
const get=(p:readonly JointSample[],id:string)=>p.find(j=>j.jointId===id)!.rotation!;

describe("C6.6 Phase 1: pose layers",()=>{
  it("masks an action on the upper body over the legs, feathered at the waist",()=>{
    const legs=[{jointId:"hip",rotation:about([1,0,0],30)},{jointId:"spine",rotation:about([1,0,0],0)},{jointId:"arm",rotation:about([1,0,0],0)}];
    const action=[{jointId:"hip",rotation:about([1,0,0],-40)},{jointId:"spine",rotation:about([0,1,0],20)},{jointId:"arm",rotation:about([0,0,1],90)}];
    const mask=featheredMask(["spine","arm"],id=>id==="spine"?"spine_lower":"shoulder_left",{spine_lower:.5});
    const out=maskedBlend(legs,action,mask,1);
    expect(angleDeg(get(out,"hip"),about([1,0,0],30))).toBeLessThan(1e-3);
    expect(angleDeg(get(out,"arm"),about([0,0,1],90))).toBeLessThan(1e-3);
    expect(angleDeg(get(out,"spine"),about([0,1,0],10))).toBeLessThan(1e-3);
  });
  it("lets the legs settle longer than the rest when a swing changes hands",()=>{
    const pose=(d:number):JointSample[]=>[{jointId:"hip",rotation:about([1,0,0],d)},{jointId:"arm",rotation:about([1,0,0],d)}];
    const i=new Inertializer();i.setFastJoints(["hip"],.18);
    for(let k=0;k<4;k++)i.step(pose(0),1/60);
    i.transition(.22,.34);
    let out=pose(0),last=0,most=0;
    for(let k=1;k<=16;k++){
      out=i.step(pose(60),1/60);
      const a=angleDeg(get(out,"hip"),about([1,0,0],0));most=Math.max(most,a-last);last=a;
    }
    // At 0.27 s the arm is there and the leg is still on its way, never in a jump.
    expect(angleDeg(get(out,"arm"),about([1,0,0],60))).toBeLessThan(1e-3);
    expect(angleDeg(get(out,"hip"),about([1,0,0],60))).toBeGreaterThan(.1);
    expect(most).toBeLessThan(7);
  });
  it("adds a reaction's change from its own start on top of any pose",()=>{
    const base=[{jointId:"chest",rotation:about([0,1,0],45)}];
    const ref=[{jointId:"chest",rotation:about([1,0,0],10)}];
    const clip=[{jointId:"chest",rotation:about([1,0,0],30)}];
    // Full weight: base * (ref^-1 * clip) = base turned 20 deg about x (in its frame).
    const full=additive(base,clip,ref,1);
    expect(angleDeg(get(full,"chest"),get(base,"chest"))).toBeCloseTo(20,3);
    const half=additive(base,clip,ref,.5);
    expect(angleDeg(get(half,"chest"),get(base,"chest"))).toBeCloseTo(10,3);
    // The clip at its reference pose adds nothing.
    expect(angleDeg(get(additive(base,ref,ref,1),"chest"),get(base,"chest"))).toBeLessThan(1e-3);
    // Outside the mask, nothing.
    expect(angleDeg(get(additive(base,clip,ref,1,new Map()),"chest"),get(base,"chest"))).toBe(0);
  });
  it("decays an inertial offset from its value and velocity to rest, without overshoot",()=>{
    const x0=1,blend=.2;
    expect(inertialDecay(x0,0,blend,0)).toBeCloseTo(1,6);
    expect(inertialDecay(x0,0,blend,blend)).toBe(0);
    let prev=x0;
    for(let t=.01;t<=blend;t+=.01){const x=inertialDecay(x0,0,blend,t);expect(x).toBeLessThanOrEqual(prev+1e-9);expect(x).toBeGreaterThanOrEqual(-1e-9);prev=x;}
    // The starting velocity is kept: the slope at 0 is v0.
    const v0=-2,h=1e-4;
    expect((inertialDecay(x0,v0,blend,h)-x0)/h).toBeCloseTo(v0,1);
  });
  it("starts a transition from the pose shown, never jumping to the new motion",()=>{
    const inertia=new Inertializer();
    const a=[{jointId:"arm",rotation:about([0,0,1],0)}];
    const b=[{jointId:"arm",rotation:about([0,0,1],90)}];
    const dt=1/60;
    inertia.step(a,dt);inertia.step(a,dt);
    inertia.transition(.2);
    const first=inertia.step(b,dt);
    // The first frame still shows (nearly) the old pose; the new motion
    // arrives over the blend, every step small.
    expect(angleDeg(get(first,"arm"),get(a,"arm"))).toBeLessThan(8);
    expect(angleDeg(get(first,"arm"),get(a,"arm"))).toBeGreaterThan(0);
    let last=get(first,"arm"),maxStep=0;
    for(let i=0;i<20;i++){const p=inertia.step(b,dt);maxStep=Math.max(maxStep,angleDeg(get(p,"arm"),last));last=get(p,"arm");}
    expect(angleDeg(last,get(b,"arm"))).toBeLessThan(1e-3);
    // 90 deg over 0.2 s: the quintic's fastest frame (about 1.9x the mean
    // speed), no snap.
    expect(maxStep).toBeLessThan(17);
  });
  it("keeps a moving joint's momentum into the transition",()=>{
    const inertia=new Inertializer();
    const dt=1/60;
    // The arm swings at 3 rad/s about z...
    for(let i=0;i<5;i++)inertia.step([{jointId:"arm",rotation:about([0,0,1],i*3*dt*180/Math.PI)}],dt);
    const shown=about([0,0,1],4*3*dt*180/Math.PI);
    // ...then the target jumps back to rest: the first frame keeps moving on.
    inertia.transition(.25);
    const next=inertia.step([{jointId:"arm",rotation:about([0,0,1],0)}],dt);
    const z=(q:Q)=>2*Math.atan2(q[2],q[3]);
    expect(z(get(next,"arm"))).toBeGreaterThan(z(shown));
  });
  it("converts a world rotation into the joint's rest delta",()=>{
    // A joint whose frame is turned 90 deg about y: a world tilt about x is
    // a tilt about its own -z... checked by composing back.
    const frame=new THREE.Quaternion(...about([0,1,0],90));
    const delta=about([1,0,0],15);
    const world=new THREE.Quaternion(...about([1,0,0],10));
    const d2=worldToDelta(delta,frame,world);
    const before=frame.clone().multiply(new THREE.Quaternion(...delta));
    const after=frame.clone().multiply(new THREE.Quaternion(...d2));
    const expected=world.clone().multiply(before);
    expect(angleDeg([after.x,after.y,after.z,after.w],[expected.x,expected.y,expected.z,expected.w])).toBeLessThan(1e-3);
  });
});

describe("C6.6 Phase 1: pose probe",()=>{
  const q=(deg:number):Quat=>about([0,0,1],deg);
  it("counts a one-frame spike as a pop, a fast continuous swing not",()=>{
    const probe=new PosePopProbe({minSpeed:12,ratio:3});
    const dt=1/60;
    // A continuous 10 rad/s swing.
    for(let i=0;i<30;i++)probe.sample(new Map([["arm",q(i*10*dt*180/Math.PI)]]),dt,"attack",i);
    expect(probe.report().pops).toBe(0);
    // A snap: one frame jumps 60 deg (63 rad/s) and stops.
    const p2=new PosePopProbe({minSpeed:12,ratio:3});
    const seq=[0,0,0,60,60,60,60];
    seq.forEach((d,i)=>p2.sample(new Map([["arm",q(d)]]),dt,"parry",i));
    const r=p2.report();
    expect(r.pops).toBe(1);
    expect(r.byLabel).toEqual({parry:1});
  });
  it("counts the layers shaping a frame",()=>{
    expect(activeLayers({locomotion:.6,action:1,reaction:0,procedural:.02})).toBe(2);
    expect(activeLayers({locomotion:0,action:0,reaction:0,procedural:0})).toBe(0);
  });
});

describe("C6.6 Phase 1: procedural pose",()=>{
  const forward=new THREE.Vector3(0,0,1),right=new THREE.Vector3(-1,0,0);
  const base={forward,right,look:null,allow:1};
  const tipOf=(q:THREE.Quaternion)=>new THREE.Vector3(0,1,0).applyQuaternion(q);
  it("leans into acceleration, within its limit, and settles back",()=>{
    const p=new ProceduralPose();
    const dt=1/60;
    let v=0,out=p.update({...base,dt,velocity:new THREE.Vector3()});
    for(let i=0;i<30;i++){v+=6*dt;out=p.update({...base,dt,velocity:new THREE.Vector3(0,0,v)});}
    // Accelerating forward: the top of the spine and chest tips forward (+z).
    const top=tipOf(out.spine.clone().multiply(out.chest));
    expect(top.z).toBeGreaterThan(.05);
    expect(out.parts.leanDeg).toBeLessThanOrEqual(p.config.lean.maxDeg+1e-6);
    for(let i=0;i<120;i++)out=p.update({...base,dt,velocity:new THREE.Vector3(0,0,v)});
    expect(out.parts.leanDeg).toBeLessThan(.3);
  });
  it("turns the head toward the opponent, limited and smoothed",()=>{
    const p=new ProceduralPose();
    const dt=1/60;
    let out=p.update({...base,dt,velocity:new THREE.Vector3(),look:{yaw:1.2,pitch:0}});
    // First frame: only part of the way (no snap).
    expect(out.parts.lookDeg).toBeLessThan(20);
    for(let i=0;i<60;i++)out=p.update({...base,dt,velocity:new THREE.Vector3(),look:{yaw:1.2,pitch:0}});
    expect(out.parts.lookDeg).toBeCloseTo(p.config.look.maxYawDeg,0);
    const facing=new THREE.Vector3(0,0,1).applyQuaternion(out.head.clone().multiply(out.neck).multiply(out.chest));
    expect(facing.x).toBeGreaterThan(.3);
  });
  it("throws the torso away from a blow and brings it back",()=>{
    const p=new ProceduralPose();
    const dt=1/60;
    p.update({...base,dt,velocity:new THREE.Vector3()});
    p.kick(new THREE.Vector3(0,0,-1),10);
    let peak=0,peakBack=0;
    for(let i=0;i<20;i++){const o=p.update({...base,dt,velocity:new THREE.Vector3()});peak=Math.max(peak,o.parts.kickDeg);
      peakBack=Math.min(peakBack,tipOf(o.spine.clone().multiply(o.chest)).z);}
    expect(peak).toBeGreaterThan(6);expect(peak).toBeLessThanOrEqual(p.config.kick.maxDeg);
    expect(peakBack).toBeLessThan(-.05);
    let o=p.update({...base,dt,velocity:new THREE.Vector3()});
    for(let i=0;i<120;i++)o=p.update({...base,dt,velocity:new THREE.Vector3()});
    expect(o.parts.kickDeg).toBeLessThan(.5);
  });
});

describe("C6.6 Phase 1: solver correction limiter",()=>{
  it("passes a steady correction, eases a snap",async()=>{
    const {CorrectionLimiter}=await import("../apps/web/src/actors/PoseLayers");
    const lim=new CorrectionLimiter();
    const dt=1/60,rate=14;
    const layered=[{jointId:"elbow",rotation:about([1,0,0],0)}];
    // A solve that holds 30 deg: first frames ease in at the rate limit...
    let out=lim.step(layered,[{jointId:"elbow",rotation:about([1,0,0],30)}],dt,rate);
    expect(angleDeg(get(out,"elbow"),about([1,0,0],0))).toBeCloseTo(rate*dt*180/Math.PI,3);
    for(let i=0;i<10;i++)out=lim.step(layered,[{jointId:"elbow",rotation:about([1,0,0],30)}],dt,rate);
    expect(angleDeg(get(out,"elbow"),about([1,0,0],30))).toBeLessThan(1e-3);
    // ...and the solve giving up eases out, not in one frame.
    out=lim.step(layered,undefined,dt,rate);
    expect(angleDeg(get(out,"elbow"),about([1,0,0],30))).toBeCloseTo(rate*dt*180/Math.PI,3);
    expect(lim.active).toBe(true);
  });
});

describe("C6.6 Phase 1: legs settle faster",()=>{
  it("blends the legs within their own time, the rest over the transition's",()=>{
    const inertia=new Inertializer();
    inertia.setFastJoints(["knee"],.09);
    const dt=1/60;
    const a=[{jointId:"knee",rotation:about([1,0,0],0)},{jointId:"arm",rotation:about([1,0,0],0)}];
    const b=[{jointId:"knee",rotation:about([1,0,0],40)},{jointId:"arm",rotation:about([1,0,0],40)}];
    inertia.step(a,dt);inertia.step(a,dt);
    inertia.transition(.3);
    let out=inertia.step(b,dt);
    for(let i=0;i<6;i++)out=inertia.step(b,dt);
    // 7 frames (0.117 s): the knee is there, the arm is not yet.
    expect(angleDeg(get(out,"knee"),get(b,"knee"))).toBeLessThan(1e-3);
    expect(angleDeg(get(out,"arm"),get(b,"arm"))).toBeGreaterThan(5);
    expect(inertia.legsBlending).toBe(false);
    expect(inertia.blending).toBe(true);
  });
});

describe("C6.6 Phase 1: source clip jerks",()=>{
  it("spreads an isolated one-sample jump, leaves smooth motion alone",async()=>{
    const {despikeRotations}=await import("../apps/web/src/actors/PoseLayers");
    const times=[0,1,2,3,4,5,6].map(i=>i/30);
    // Smooth: 3 deg a sample, then a 40 deg jump that stays.
    const degs=[0,3,6,46,49,52,55];
    const r=despikeRotations(times,degs.map(d=>about([1,0,0],d)));
    expect(r.repaired).toBe(1);
    const z=(q:Q)=>2*Math.atan2(q[0],q[3])*180/Math.PI;
    const after=r.values.map(z);
    const steps=after.slice(1).map((d,i)=>d-after[i]!);
    expect(Math.max(...steps)).toBeLessThan(20);
    expect(after[0]).toBeCloseTo(0,5);expect(after[6]).toBeCloseTo(55,5);
    const smooth=despikeRotations(times,[0,5,10,15,20,25,30].map(d=>about([1,0,0],d)));
    expect(smooth.repaired).toBe(0);
  });
  it("repairs Dodge Back's elbow and hip jerks",async()=>{
    const {despikeRotations}=await import("../apps/web/src/actors/PoseLayers");
    const {readFileSync}=await import("node:fs");
    const clip=JSON.parse(readFileSync("assets/animations/library/mixamo-packs/dodge/dodge-back.clip.json","utf8"));
    let repaired=0;
    for(const t of clip.tracks)if(t.channel==="rotation")repaired+=despikeRotations(t.timesSeconds,t.values).repaired;
    expect(repaired).toBeGreaterThan(0);
    expect(repaired).toBeLessThan(40);
  });
});

describe("C6.6 Phase 1: a strike's torso",()=>{
  it("keeps the torso still during a strike, the head still tracks",()=>{
    const p=new ProceduralPose();
    const dt=1/60,fwd=new THREE.Vector3(0,0,1),right=new THREE.Vector3(-1,0,0);
    let v=0,o=p.update({dt,forward:fwd,right,velocity:new THREE.Vector3(),look:{yaw:.6,pitch:0},allow:1,torso:0});
    for(let i=0;i<40;i++){v+=6*dt;o=p.update({dt,forward:fwd,right,velocity:new THREE.Vector3(0,0,v),look:{yaw:.6,pitch:0},allow:1,torso:0});}
    expect(o.spine.angleTo(new THREE.Quaternion())*180/Math.PI).toBeLessThan(.2);
    expect(o.chest.angleTo(new THREE.Quaternion())*180/Math.PI).toBeLessThan(.2);
    expect(o.head.angleTo(new THREE.Quaternion())*180/Math.PI).toBeGreaterThan(5);
  });
});

describe("physics stage 2: the aim solve's spine turn",()=>{
  it("shares the turn along the chain, the hips and legs left as they were",()=>{
    const hips=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1,0,0),.3);
    const t=(q:THREE.Quaternion):Q=>[q.x,q.y,q.z,q.w];
    const pose:JointSample[]=[{jointId:"hips",rotation:t(hips)},{jointId:"s1",rotation:[0,0,0,1]},{jointId:"s2",rotation:[0,0,0,1]},{jointId:"leg",rotation:[0,0,0,1]}];
    const out=turnChain(pose,"hips",["s1","s2"],.4);
    const by=new Map(out.map(s=>[s.jointId,s.rotation!]));
    expect(by.get("hips")).toEqual(t(hips));
    expect(by.get("leg")).toEqual([0,0,0,1]);
    // The chest's frame (hips * s1 * s2) is the hips' turned 0.4 rad about the hips' parent up.
    const chest=hips.clone().multiply(new THREE.Quaternion(...by.get("s1")!)).multiply(new THREE.Quaternion(...by.get("s2")!));
    const want=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),.4).multiply(hips);
    expect(chest.angleTo(want)).toBeLessThan(1e-6);
    // Any turn, not only about the vertical (an aim up a slope).
    const up=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1,0,0),-.3).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),.4));
    const tilted=new Map(turnChain(pose,"hips",["s1","s2"],up).map(s=>[s.jointId,s.rotation!]));
    expect(hips.clone().multiply(new THREE.Quaternion(...tilted.get("s1")!)).multiply(new THREE.Quaternion(...tilted.get("s2")!)).angleTo(up.multiply(hips))).toBeLessThan(1e-6);
  });
});
describe("a swing broken by a blow",()=>{
  const X=(id:string,rad:number)=>({jointId:id,rotation:[Math.sin(rad/2),0,0,Math.cos(rad/2)] as const});
  const angle=(p:readonly {jointId:string;rotation?:readonly number[]}[],id:string)=>{const q=p.find(j=>j.jointId===id)!.rotation!;return 2*Math.atan2(q[0]!,q[3]!);};
  // A kneeling cut: the knee bent 2 rad, the arm swinging at 10 rad/s; the
  // reaction stands, its chest thrown back over 0.1 s.
  const swing=(t:number)=>[X("knee",2),X("arm",10*t),X("chest",0)];
  const reaction=(t:number)=>[X("knee",.1),X("arm",-.5),X("chest",-.4*Math.min(1,t/.1))];
  it("carries on from the pose it had, runs out, and only then stands in the reaction",()=>{
    const b:BrokenOff={seconds:.1,rate:1,age:0},dt=1/60,seen:{knee:number;arm:number;chest:number}[]=[{knee:2,arm:1,chest:0}];
    let t=0,done=0;
    while(!done&&t<2){
      t+=dt;
      const p=breakOff(b,dt,swing,reaction(t),new Set(["knee"]),new Map([["chest",1],["arm",1]]));
      if(!p){done=t;seen.push({knee:.1,arm:-.5,chest:-.4});}
      else seen.push({knee:angle(p,"knee"),arm:angle(p,"arm"),chest:angle(p,"chest")});
    }
    const rate=(k:"knee"|"arm")=>Math.max(...seen.slice(1).map((s,i)=>Math.abs(s[k]-seen[i]![k])/dt));
    // The arm goes on forward first, slower and slower; nothing snaps.
    expect(seen[1]!.arm).toBeGreaterThan(1.05);
    expect(rate("arm")).toBeLessThan(10.5);
    expect(rate("knee")).toBeLessThan(BROKEN_OFF.radPerSecond*1.6);
    // The blow shows on the torso at once, not when the stand is reached.
    expect(seen[7]!.chest).toBeLessThan(-.3);
    expect(done).toBeGreaterThan(.3);expect(done).toBeLessThan(.7);
  });
});
describe("an arm held off its swing by what its blade met",()=>{
  const dt=1/60,about=(a:number)=>new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),a);
  it("is stopped at once, and comes back by degrees when let go",()=>{
    const h:HeldOff={pose:null,off:new THREE.Quaternion()},turned=.3,drawn:THREE.Quaternion[]=[];
    // Swinging .3 rad a frame, stopped at 1 rad, then clear of the body.
    for(let i=0;i<40;i++){
      const pose=about(turned*i),held=i>3&&i<8,joint=held?about(.9):pose.clone();
      h.pose=held?pose:null;
      easeHeldOff(joint,h,dt,turned);
      drawn.push(joint);
      if(held)expect(joint.angleTo(about(.9))).toBeLessThan(1e-6);
    }
    for(let i=1;i<drawn.length;i++)expect(drawn[i]!.angleTo(drawn[i-1]!)).toBeLessThan(2*turned+HELD_OFF.rate*dt+1e-6);
    expect(drawn.at(-1)!.angleTo(about(turned*39))).toBeLessThan(.01);
  });
  it("is done once it is back on its pose",()=>{
    const h:HeldOff={pose:null,off:about(.4)};let frames=0;
    while(!easeHeldOff(about(0),h,dt,0)&&frames<200)frames++;
    expect(frames).toBeGreaterThan(5);expect(frames).toBeLessThan(40);
  });
});
