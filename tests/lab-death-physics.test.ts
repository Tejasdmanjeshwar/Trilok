import {describe,expect,it} from "vitest";
import * as THREE from "three";
import {RigidProp,contactPoints,PROP_PHYSICS} from "../apps/web/src/actors/LabPropPhysics";
import {LabRagdoll,RAGDOLL_CONFIG,type RagdollRest} from "../apps/web/src/actors/LabRagdoll";

import {segmentDistance} from "../apps/web/src/studio/StudioWeaponClearance";
import {human,pose} from "./studio-held-4c-harness";

/** C6.6 6d stage D: a dropped weapon and the ragdoll. */
describe("6d stage D: a dropped weapon",()=>{
  const sword=()=>({box:new THREE.Box3(new THREE.Vector3(-.03,-.15,-.01),new THREE.Vector3(.03,.85,.01)),massKg:1.2});
  it("falls, lands, and comes to rest on the floor",()=>{
    const frame=new THREE.Matrix4().compose(new THREE.Vector3(0,1.1,0),
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,0,1),.4),new THREE.Vector3(1,1,1));
    const p=new RigidProp(sword(),frame,new THREE.Vector3(.5,0,0),new THREE.Vector3(0,0,2));
    let t=0;
    while(!p.asleep&&t<6){p.step(1/60,0);t+=1/60;}
    expect(p.asleep).toBe(true);
    expect(p.landedAt).toBeGreaterThan(1);
    // Lying on the floor: its lowest corner on it, its long side flat.
    const world=p.matrix();
    const lows=contactPoints(sword().box).map(q=>q.clone().add(p.centre).applyMatrix4(world).y);
    expect(Math.min(...lows)).toBeGreaterThan(-.01);
    expect(Math.min(...lows)).toBeLessThan(.01);
    const along=new THREE.Vector3(0,1,0).applyQuaternion(p.quaternion);
    expect(Math.abs(along.y)).toBeLessThan(.2);
    // It slid a little, not across the arena.
    expect(Math.abs(p.position.x)).toBeLessThan(1.5);
  });
  it("a loosening grip drops it by the hand, not flung by the arm's swing (owner, 18 Dec)",()=>{
    // A dying arm: the hand (grip at the prop's origin, blade up) swings at
    // 4 m/s and comes down to the ground in 0.3 s, then lies still.
    const handAt=(t:number)=>{const k=Math.min(1,t/.3);return new THREE.Vector3(1.2*(1-(1-k)**2),1.0-.95*k*k,0);};
    const q=new THREE.Quaternion();
    const frame=(t:number)=>new THREE.Matrix4().compose(handAt(t),q,new THREE.Vector3(1,1,1));
    const swing=new THREE.Vector3(4,0,0);
    const run=(grip:boolean)=>{
      const p=new RigidProp(sword(),frame(0),swing,new THREE.Vector3());
      let t=0,released:THREE.Vector3|null=grip?null:handAt(0),releaseSpeed=grip?0:swing.length();
      const loose=.6,dt=1/60;
      while(!p.asleep&&t<6){
        t+=dt;
        if(!released){
          const k=Math.min(1,t/loose);
          if(handAt(t).y<.08||p.landedAt!==null||k>=1){p.release();released=handAt(t);releaseSpeed=Math.hypot(p.velocity.x,p.velocity.z);}
          else p.hold(frame(t),new THREE.Vector3(),1-k*k*(3-2*k),dt);
        }
        p.step(dt,0);
      }
      return {asleep:p.asleep,fromHand:Math.hypot(p.position.x-handAt(9).x,p.position.z),releaseSpeed};
    };
    const loose=run(true),flung=run(false);
    expect(loose.asleep).toBe(true);
    // Let go as the hand comes down, slower sideways than the swing (what is
    // left is the blade pivoting about the slack grip as the hand stops;
    // measured 2.4 m/s against the swing's 4), and it lies by the hand
    // (measured 0.77 m; the instant release at the swing's speed, 1.82 m).
    expect(loose.releaseSpeed).toBeLessThan(3);
    expect(loose.fromHand).toBeLessThan(1);
    // The old instant release at the swing's speed carried it far further.
    expect(flung.fromHand).toBeGreaterThan(loose.fromHand+.5);
  });
  it("a curved bow left on its edge falls flat rather than balancing",()=>{
    // A 1.46 m bow in its own YZ plane, its belly curving 0.25 m out (z).
    const points:THREE.Vector3[]=[];
    for(let i=0;i<=20;i++){const y=-.73+1.46*i/20,z=.25*(1-(y/.73)**2);for(const x of [-.02,.02])points.push(new THREE.Vector3(x,y,z));}
    const box=new THREE.Box3().setFromPoints(points);
    // Lying with its plane upright (local X across the floor), on its belly's curve, tipped 3 deg.
    const q=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,0,1),Math.PI/2)
      .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1,0,0),Math.PI/2+.05));
    const frame=new THREE.Matrix4().compose(new THREE.Vector3(0,.4,0),q,new THREE.Vector3(1,1,1));
    const p=new RigidProp({box,massKg:.9,points},frame,new THREE.Vector3(),new THREE.Vector3());
    let t=0;
    while(!p.asleep&&t<8){p.step(1/60,0);t+=1/60;}
    expect(p.asleep).toBe(true);
    // Flat: its thin side (local X) points up or down, its centre low.
    expect(Math.abs(new THREE.Vector3(1,0,0).applyQuaternion(p.quaternion).y)).toBeGreaterThan(.9);
    expect(p.position.y).toBeLessThan(.06);
  });
  it("a sword dropped onto its guard's edge tips over flat, never propped on it",()=>{
    // A blade along Y (0.05 wide, 0.01 thick) and a 0.18 m cross-guard along X.
    const points:THREE.Vector3[]=[];
    for(let i=0;i<=12;i++){const y=-.2+1*i/12;for(const x of [-.025,.025])for(const z of [-.005,.005])points.push(new THREE.Vector3(x,y,z));}
    for(const x of [-.09,.09])for(const z of [-.02,.02])for(const y of [-.01,.01])points.push(new THREE.Vector3(x,y,z));
    const box=new THREE.Box3().setFromPoints(points);
    for(const tilt of [.02,.3]){
      // Its guard upright (local X straight up), the blade along the floor, tipped a little.
      const q=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1,0,0),tilt)
        .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,0,1),Math.PI/2))
        .premultiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,0,1),-Math.PI/2));
      const frame=new THREE.Matrix4().compose(new THREE.Vector3(0,.15,0),q,new THREE.Vector3(1,1,1));
      const p=new RigidProp({box,massKg:1.2,points},frame,new THREE.Vector3(),new THREE.Vector3());
      let t=0;
      while(!p.asleep&&t<8){p.step(1/60,0);t+=1/60;}
      expect(p.asleep).toBe(true);
      expect(p.position.y).toBeLessThan(.04);
    }
  });
  it("a hand's hitch is not a throw",()=>{
    const p=new RigidProp(sword(),new THREE.Matrix4(),new THREE.Vector3(40,0,0),new THREE.Vector3(0,90,0));
    expect(p.velocity.length()).toBeLessThanOrEqual(PROP_PHYSICS.maxSpeed+1e-9);
    expect(p.angular.length()).toBeLessThanOrEqual(PROP_PHYSICS.maxAngular+1e-9);
  });
});

/** A small humanoid skeleton with the roles the ragdoll uses. */
function body(){
  const roots=new THREE.Object3D();
  const bones=new Map<string,THREE.Bone>();
  const add=(role:string,parent:THREE.Object3D,at:[number,number,number])=>{
    const b=new THREE.Bone();b.position.set(...at);parent.add(b);bones.set(role,b);return b;
  };
  const pelvis=add("pelvis",roots,[0,.95,0]);
  const spine=add("spine_lower",pelvis,[0,.14,0]);
  const chest=add("chest",spine,[0,.3,0]);
  const neck=add("neck",chest,[0,.26,0]);
  add("head",neck,[0,.17,0]);
  for(const [s,x] of [["left",1],["right",-1]] as const){
    const sh=add("shoulder_"+s,chest,[x*.2,.16,0]);
    const el=add("elbow_"+s,sh,[x*.04,-.28,0]);
    const wr=add("wrist_"+s,el,[0,-.26,0]);
    add("palm_"+s,wr,[0,-.06,0]);
    const hip=add("hip_"+s,pelvis,[x*.1,-.06,0]);
    const kn=add("knee_"+s,hip,[0,-.42,.02]);
    const an=add("ankle_"+s,kn,[0,-.4,-.02]);
    add("toe_"+s,an,[0,-.06,.14]);
  }
  roots.updateMatrixWorld(true);
  return {roots,bones};
}
/** The test body's rest pose (standing, unturned), for the joint limits. */
function restOf(){
  const {bones}=body();
  const x=new THREE.Vector3(1,0,0),R=(axis:THREE.Vector3,min:number,max:number)=>({axis,min,max});
  return (r:string):RagdollRest|undefined=>{
    const b=bones.get(r),out=r.endsWith("left")?1:-1;
    const of:Record<string,ReturnType<typeof R>>=r.startsWith("knee")?{flexion:R(x,-.07,2.55)}:
      r.startsWith("elbow")?{flexion:R(x.clone().negate(),-.07,2.45)}:
      r.startsWith("hip")?{flexion:R(x.clone().negate(),-.55,2.15),abduction:R(new THREE.Vector3(0,0,out),-.2,.85),rotation:R(new THREE.Vector3(0,1,0),-.65,.65)}:
      r.startsWith("shoulder")?{rotation:R(new THREE.Vector3(0,-1,0),-1.35,1.35)}:{};
    return b&&{at:b.getWorldPosition(new THREE.Vector3()),turn:b.getWorldQuaternion(new THREE.Quaternion()),range:m=>of[m]};
  };
}
it("a pose laid on the bones carries the skin helpers with it (the ragdoll's forearms tore)",()=>{
  pose.applyAnimationSamples([]);
  const {graph,bones,skeleton}=human.spike,elbow=bones.get(graph.joints.find(j=>j.role==="elbow_left")!.id)!;
  const helpers=skeleton.bones.filter(b=>b.parent===elbow.parent&&b!==elbow&&![...bones.values()].includes(b));
  expect(helpers.length).toBeGreaterThan(0);
  const before=helpers.map(h=>h.quaternion.clone());
  elbow.quaternion.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(-1,0,0),1.2));
  const want=elbow.quaternion.clone();
  pose.syncSkin();
  expect(elbow.quaternion.angleTo(want)).toBeLessThan(1e-3);
  expect(Math.max(...helpers.map((h,i)=>h.quaternion.angleTo(before[i]!)))).toBeGreaterThan(.8);
  pose.applyAnimationSamples([]);
});
describe("6d stage D: the ragdoll",()=>{
  it("keeps its bones' lengths, settles on the floor and rests",()=>{
    const {roots,bones}=body();
    // Start mid-fall: the body tipped back 70 deg, its pelvis low.
    roots.rotation.x=-1.2;roots.position.y=-.55;roots.updateMatrixWorld(true);
    const rd=new LabRagdoll(r=>bones.get(r),null,1/60,restOf());
    const length=(a:string,b:string)=>rd.at(a)!.distanceTo(rd.at(b)!);
    const before=length("hip_left","knee_left"),arm=length("shoulder_right","elbow_right");
    let t=0;
    while(!rd.asleep&&t<5){rd.step(1/60,0);t+=1/60;}
    expect(rd.asleep).toBe(true);
    expect(length("hip_left","knee_left")).toBeCloseTo(before,2);
    expect(length("shoulder_right","elbow_right")).toBeCloseTo(arm,2);
    // Every particle on or above the floor; the torso down on it.
    for(const r of ["pelvis","chest","head","knee_left","palm_right"])expect(rd.at(r)!.y).toBeGreaterThan(-.005);
    expect(rd.at("chest")!.y).toBeLessThan(.2);
  });
  it("holds the chest's twist inside a body's range however it is flung",()=>{
    const {roots,bones}=body();
    // Falling back from a natural pose, flung: the chest spinning about the
    // spine at 9 rad/s (with no guard it lands with its chest turned right
    // round).
    roots.rotation.x=-1.1;roots.position.y=-.2;roots.updateMatrixWorld(true);
    const at=(r:string)=>bones.get(r)!.getWorldPosition(new THREE.Vector3());
    const spine=at("spine_lower"),axis=at("chest").sub(spine).normalize();
    const previous=new Map<string,THREE.Vector3>();
    for(const r of bones.keys()){
      const p=at(r);
      if(["chest","neck","head"].includes(r)||/^(shoulder|elbow|wrist|palm)_/.test(r))p.sub(spine).applyAxisAngle(axis,-.15).add(spine);
      previous.set(r,p);
    }
    const rd=new LabRagdoll(r=>bones.get(r),previous,1/60,restOf());
    let t=0;
    while(!rd.asleep&&t<8){rd.step(1/60,0);t+=1/60;}
    expect(rd.asleep).toBe(true);
    const P=(r:string)=>rd.at(r)!;
    const frame=(up:THREE.Vector3,side:THREE.Vector3)=>{
      const y=up.normalize(),x=side.addScaledVector(y,-side.dot(y)).normalize();
      return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x,y,x.clone().cross(y)));
    };
    const pelvisQ=frame(P("spine_lower").sub(P("hip_left").add(P("hip_right")).multiplyScalar(.5)),P("hip_left").sub(P("hip_right")));
    const chestQ=frame(P("neck").sub(P("chest")),P("shoulder_left").sub(P("shoulder_right")));
    // At the start both blocks stood square (no bend, no twist between them).
    const rel=pelvisQ.clone().invert().multiply(chestQ);
    const y=new THREE.Vector3(0,1,0),fwd=new THREE.Vector3(0,0,1);
    const L=RAGDOLL_CONFIG.limits,tol=3;
    const twist=Math.abs(2*Math.atan2(new THREE.Vector3(rel.x,rel.y,rel.z).dot(y),rel.w))*180/Math.PI;
    expect(Math.min(twist,360-twist)).toBeLessThan(L.spineTwist+tol);
  });
  it("goes limp little by little: an arm held up sinks to the ground, no joint jumps",()=>{
    const {roots,bones}=body();
    // Handed over lying on its back, a knee drawn up, an arm raised.
    bones.get("hip_left")!.rotation.x=-.9;bones.get("knee_left")!.rotation.x=1.4;
    bones.get("shoulder_right")!.rotation.x=-1.3;
    roots.rotation.x=-Math.PI/2;roots.position.set(0,.16,0);roots.updateMatrixWorld(true);
    const rd=new LabRagdoll(r=>bones.get(r),null,1/60,restOf());
    const up=rd.at("palm_right")!.y;
    let was=rd.at("palm_right")!,fastest=0,early=0,t=0;
    while(!rd.asleep&&t<12){
      rd.step(1/60,0);t+=1/60;
      const at=rd.at("palm_right")!;fastest=Math.max(fastest,at.distanceTo(was)*60);was=at;
      if(t<.1)early=at.y;
    }
    expect(rd.asleep).toBe(true);
    expect(up).toBeGreaterThan(.4);expect(early).toBeGreaterThan(up*.8);
    expect(was.y).toBeLessThan(.12);
    expect(fastest).toBeLessThan(4);
    for(const r of ["pelvis","chest","head","knee_left","palm_right"])expect(rd.at(r)!.y).toBeGreaterThan(-.005);
  });
  it("lies as its fall had it: the same pose thrown two ways comes to rest two ways",()=>{
    const rest=(vx:number,vz:number)=>{
      const {roots,bones}=body();
      roots.rotation.x=-1.1;roots.position.y=-.35;roots.updateMatrixWorld(true);
      // Its upper body carried on, its legs not.
      const previous=new Map([...bones].map(([r,b])=>{const p=b.getWorldPosition(new THREE.Vector3());
        return [r,/hip|knee|ankle|toe|pelvis/.test(r)?p:p.add(new THREE.Vector3(-vx/60,0,-vz/60))] as const;}));
      const rd=new LabRagdoll(r=>bones.get(r),previous,1/60,restOf());
      for(let t=0;!rd.asleep&&t<12;t+=1/60)rd.step(1/60,0);
      expect(rd.asleep).toBe(true);
      return ["head","palm_left","palm_right","knee_left","knee_right"].map(r=>rd.at(r)!.sub(rd.at("pelvis")!));
    };
    const a=rest(2.5,0),b=rest(-2.5,.5);
    expect(Math.max(...a.map((p,i)=>p.distanceTo(b[i]!)))).toBeGreaterThan(.2);
  });
  it("rests as deep as the skin about each joint is",()=>{
    const {rd}=lying(0);
    for(let t=0;!rd.asleep&&t<12;t+=1/60)rd.step(1/60,0,r=>r==="chest"?.18:r==="pelvis"?.09:undefined);
    expect(rd.at("chest")!.y).toBeCloseTo(.18,1);
    expect(rd.at("pelvis")!.y).toBeCloseTo(.09,1);
  });
  it("carries the clip's motion at the start, and drives the bones after it",()=>{
    const {roots,bones}=body();
    roots.updateMatrixWorld(true);
    // The previous frame 2 cm higher: falling at 1.2 m/s.
    const previous=new Map<string,THREE.Vector3>();
    for(const [r,b] of bones)previous.set(r,b.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0,.02,0)));
    const rd=new LabRagdoll(r=>bones.get(r),previous,1/60,restOf());
    const chestAt=rd.at("chest")!.y;
    // (Drawn between two steps as far as the frame's time is: here, at the last.)
    rd.step(RAGDOLL_CONFIG.step*4.9999,-5);
    expect(chestAt-rd.at("chest")!.y).toBeGreaterThan(1.2*RAGDOLL_CONFIG.step*4*.8);
    rd.apply();
    roots.updateMatrixWorld(true);
    // The skeleton follows the particles: the pelvis bone where its particle is.
    expect(bones.get("pelvis")!.getWorldPosition(new THREE.Vector3()).distanceTo(rd.at("pelvis")!)).toBeLessThan(1e-4);
    // A limb bone points at its child particle.
    const knee=bones.get("knee_left")!.getWorldPosition(new THREE.Vector3());
    expect(knee.distanceTo(rd.at("knee_left")!)).toBeLessThan(.02);
  });
  /** The clip's last frame, lying along a slope (rise `k` per metre of z). */
  const lying=(k:number)=>{
    const {roots,bones}=body();
    roots.rotation.x=-Math.PI/2-Math.atan(k);roots.position.set(0,.12*Math.hypot(1,k),0);roots.updateMatrixWorld(true);
    const last=new Map<string,THREE.Vector3>();
    for(const [r,b] of bones)last.set(r,b.getWorldPosition(new THREE.Vector3()));
    return {bones,last,rd:new LabRagdoll(r=>bones.get(r),null,1/60,restOf())};
  };
  it("settles with every joint in its range and limb off limb, however it was flung",()=>{
    let seed=7;const roll=()=>(seed=(seed*16807)%2147483647)/2147483647;
    for(let n=0;n<4;n++){
      const {roots,bones}=body();
      roots.rotation.set(-1.2+2.4*roll(),6*roll(),0);roots.position.y=-.3;roots.updateMatrixWorld(true);
      // Every joint thrown its own way, at up to 5 m/s.
      const previous=new Map([...bones].map(([r,b])=>[r,b.getWorldPosition(new THREE.Vector3())
        .add(new THREE.Vector3(roll()-.5,roll()-.5,roll()-.5).multiplyScalar(1/6))] as const));
      const rd=new LabRagdoll(r=>bones.get(r),previous,1/60,restOf(),roll);
      let sideways=0,across=0,straight=0;
      for(let t=0;t<4;t+=1/60){
        rd.step(1/60,0);
        if(t<1.5)continue;
        rd.apply();roots.updateMatrixWorld(true);
        for(const s of ["left","right"])for(const [u,j,e,sign] of [["hip_","knee_","ankle_",-1],["shoulder_","elbow_","wrist_",1]] as const){
          // The lower bone in the upper one's frame: the hinge is its X.
          const at=(r:string)=>bones.get(r+s)!.getWorldPosition(new THREE.Vector3()),d=at(e).sub(at(j)).normalize().applyQuaternion(bones.get(u+s)!.getWorldQuaternion(new THREE.Quaternion()).invert());
          sideways=Math.max(sideways,Math.abs(d.x));
          if(Math.abs(d.x)<.5)straight=Math.max(straight,-d.z*sign);
        }
        const [a,b,c,d]=["knee_left","ankle_left","knee_right","ankle_right"].map(r=>rd.at(r)!) as [THREE.Vector3,THREE.Vector3,THREE.Vector3,THREE.Vector3];
        across=Math.max(across,.11-segmentDistance(a,b,c,d));
      }
      expect(sideways).toBeLessThan(.2);
      expect(straight).toBeLessThan(.25);
      expect(across).toBeLessThan(.03);
    }
  });
  it("lies down without a shake: no bone drawn snaps round or trembles, at any frame rate",()=>{
    let seed=11;const roll=()=>(seed=(seed*16807)%2147483647)/2147483647;
    const turn=(a:THREE.Quaternion,b:THREE.Quaternion)=>{const d=b.clone().multiply(a.clone().invert()),k=(d.w<0?-2:2)*180/Math.PI;return new THREE.Vector3(d.x,d.y,d.z).multiplyScalar(k);};
    for(const fps of [60,144])for(let n=0;n<4;n++){
      const {roots,bones}=body();
      for(const [r,b] of bones)if(/knee|elbow/.test(r))b.rotation.x=(r.startsWith("knee")?1:-1)*(.1+roll());
      roots.rotation.set(-1.2+2.4*roll(),6*roll(),0);roots.position.y=-.3;roots.updateMatrixWorld(true);
      const v=new THREE.Vector3(roll()-.5,-.4,roll()-.5).multiplyScalar(-4/60);
      const previous=new Map([...bones].map(([r,b])=>[r,b.getWorldPosition(new THREE.Vector3()).add(v)] as const));
      const rd=new LabRagdoll(r=>bones.get(r),previous,1/60,restOf(),roll),names=[...bones.keys()];
      let q1:THREE.Quaternion[]=[],w1:THREE.Vector3[]=[],snap=0,trembles=0;
      for(let t=0;!rd.asleep&&t<9;t+=1/fps){
        rd.step(1/fps*(.8+.4*roll()),0);rd.apply();roots.updateMatrixWorld(true);
        const q=names.map(r=>bones.get(r)!.getWorldQuaternion(new THREE.Quaternion())),w=q1.length?q.map((x,i)=>turn(q1[i]!,x)):[];
        if(w1.length)w.forEach((x,i)=>{
          snap=Math.max(snap,x.length()-w1[i]!.length());
          if(rd.lain>.8&&x.dot(w1[i]!)<0&&Math.min(x.length(),w1[i]!.length())>.25)trembles++;
        });
        q1=q;w1=w;
      }
      expect(rd.asleep).toBe(true);
      expect(snap).toBeLessThan(9);
      expect(trembles).toBeLessThan(6);
    }
  },20_000);
  it("is never thrown by its own joints once it is down (one death in three was)",()=>{
    let seed=77;const roll=()=>(seed=(seed*16807)%2147483647)/2147483647;
    for(let n=0;n<20;n++){
      const {roots,bones}=body(),out=(r:string)=>r.endsWith("left")?1:-1;
      // Any crumpled pose: thighs drawn up, spread and turned, arms anywhere.
      for(const [r,b] of bones){
        if(/knee|elbow/.test(r))b.rotation.x=(r.startsWith("knee")?1:-1)*(.1+1.7*roll());
        if(/hip/.test(r))b.rotation.set(.3-1.9*roll(),.8*(roll()-.5),out(r)*.7*roll());
        if(/shoulder/.test(r))b.rotation.set(.5-2.2*roll(),0,out(r)*roll());
      }
      roots.rotation.set(-1.4+2.8*roll(),6*roll(),0,"YXZ");roots.position.y=-.35;roots.updateMatrixWorld(true);
      const v=new THREE.Vector3(roll()-.5,-.2,roll()-.5).multiplyScalar(-5/60),names=[...bones.keys()];
      const previous=new Map([...bones].map(([r,b])=>[r,b.getWorldPosition(new THREE.Vector3()).add(v)] as const));
      const rd=new LabRagdoll(r=>bones.get(r),previous,1/60,restOf(),roll);
      let p0=names.map(r=>rd.at(r)!),s0=names.map(()=>0),kick=0;
      for(let t=0;!rd.asleep&&t<5;t+=1/60){
        rd.step(1/60,0);
        const p=names.map(r=>rd.at(r)!),s=p.map((x,i)=>x.distanceTo(p0[i]!)*60);
        if(rd.lain>.15)s.forEach((x,i)=>{kick=Math.max(kick,x-s0[i]!);});
        p0=p;s0=s;
      }
      expect(kick,`death ${n}`).toBeLessThan(2);
    }
  },20_000);
  it("rests on a slope and on a mound's round top, without a slide",()=>{
    for(const [k,bow] of [[-.35,0],[-.2,.18],[.3,.1]] as const){
      const {rd,last}=lying(k),ground=(x:number,z:number)=>k*z-bow*(x*x+z*z);
      let t=0;
      while(!rd.asleep&&t<12){rd.step(1/60,ground);t+=1/60;}
      expect(rd.asleep).toBe(true);
      for(const r of ["pelvis","chest","head","knee_left","palm_right"]){
        const p=rd.at(r)!,h=p.y-ground(p.x,p.z);
        expect(h).toBeGreaterThan(-.005);expect(h).toBeLessThan(.3);
      }
      expect(rd.at("pelvis")!.sub(last.get("pelvis")!).setY(0).length()).toBeLessThan(.1);
    }
  });
  it("comes to rest: no joint is stopped while it still moves, nor moved at once",()=>{
    const {bones,last}=lying(0);
    // Handed over still moving, or thrown up.
    for(const throwBy of [.02,-.2]){
      const previous=new Map([...last].map(([r,p])=>[r,p.clone().add(new THREE.Vector3(0,throwBy,0))] as const));
      const rd=new LabRagdoll(r=>bones.get(r),previous,1/60,restOf());
      let was=rd.at("head")!,speed=0,jump=0;
      for(let i=0;i<720&&!rd.asleep;i++){rd.step(1/60,0);const at=rd.at("head")!;speed=at.distanceTo(was)*60;jump=Math.max(jump,speed);was=at;}
      expect(rd.asleep).toBe(true);
      expect(speed).toBeLessThan(.05);
      expect(jump).toBeLessThan(RAGDOLL_CONFIG.maxStartSpeed*1.1);
    }
  });
});
describe("a fall from a height",()=>{
  it("comes down as fast as gravity takes it, whatever its joints do, and stops at a wall",()=>{
    const {roots,bones}=body();
    roots.position.y=3;roots.rotation.x=-.6;roots.updateMatrixWorld(true);
    // Thrown at a wall 0.6 m on (the ground there 5 m up).
    const from=bones.get("pelvis")!.getWorldPosition(new THREE.Vector3()),wall=from.x+.9;
    const previous=new Map([...bones].map(([r,b])=>[r,b.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(-3/60,0,0))] as const));
    const rd=new LabRagdoll(r=>bones.get(r),previous,1/60,restOf());
    let t=0;
    while(rd.landedAt===null&&t<3){rd.step(1/60,(x:number)=>x>wall?5:0);t+=1/60;}
    const drop=from.y-rd.at("pelvis")!.y,ideal=Math.sqrt(2*drop/9.81);
    expect(t).toBeGreaterThan(ideal*.9);expect(t).toBeLessThan(ideal*1.2);
    // (Its feet are down before its hips have come all the way.)
    expect(rd.landedMps).toBeGreaterThan(Math.sqrt(2*9.81*drop)*.75);
    for(const r of ["pelvis","chest","head","knee_left","palm_right"])expect(rd.at(r)!.x,r).toBeLessThan(wall+.05);
    while(!rd.asleep&&t<14){rd.step(1/60,(x:number)=>x>wall?5:0);t+=1/60;}
    expect(rd.at("chest")!.y).toBeLessThan(.6);
  });
  it("never hangs from the edge by a foot, a hand or its chest, however it goes over",()=>{
    const deck=(x:number)=>x<0?3:0,hung:string[]=[];
    // Facing off the edge, back to it and along it; from its toes on the edge
    // to its hips just past it; barely moving to a run.
    for(const yaw of [0,.5,1,1.5])for(const over of [-.05,.1,.25])for(const mps of [.2,1.3])for(const lean of [-.9,-.3,.4,1]){
      const {roots,bones}=body();
      roots.rotation.set(lean,yaw*Math.PI,0,"YXZ");roots.position.y=3;roots.updateMatrixWorld(true);
      const hips=bones.get("pelvis")!.getWorldPosition(new THREE.Vector3());
      roots.position.x+=over-hips.x;roots.updateMatrixWorld(true);
      // (Its lowest joint on the deck, whatever way it leans.)
      const low=Math.min(...[...bones.values()].map(b=>b.getWorldPosition(new THREE.Vector3()).y));
      roots.position.y+=3.05-low;roots.updateMatrixWorld(true);
      const previous=new Map([...bones].map(([r,b])=>[r,b.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(-mps/60,0,0))] as const));
      const rd=new LabRagdoll(r=>bones.get(r),previous,1/60,restOf());
      let t=0;
      while(!(rd.landedAt!==null&&rd.lain>1)&&t<3.2){rd.step(1/60,deck);t+=1/60;}
      const y=(r:string)=>rd.at(r)!.y,all=[...bones.keys()].filter(r=>rd.at(r)).map(y);
      // All of it down, or (gone back) all of it lying on the deck.
      if(Math.max(...all)>2.6&&y("pelvis")<2.8)hung.push(`yaw ${yaw} over ${over} at ${mps} lean ${lean}: hips ${y("pelvis").toFixed(2)}, ankles ${y("ankle_left").toFixed(2)} ${y("ankle_right").toFixed(2)}, head ${y("head").toFixed(2)}, palms ${y("palm_left").toFixed(2)} ${y("palm_right").toFixed(2)}`);
    }
    expect(hung).toEqual([]);
  },30_000);
});

describe("a loose weapon at the edge of a cliff",()=>{
  // 3 m of ground up to x = 0, then the drop.
  const cliff=(x:number)=>x<0?3:0;
  const bow=(x:number,y:number)=>new RigidProp({box:new THREE.Box3(new THREE.Vector3(-.03,-.75,-.12),new THREE.Vector3(.03,.75,.12)),massKg:.9},
    // Long side level, across the edge.
    new THREE.Matrix4().makeRotationZ(Math.PI/2).setPosition(x,y,0),new THREE.Vector3(.4,-1,0),new THREE.Vector3());
  it("comes down beside it, never lifted onto it, when its end is in the face",()=>{
    const p=bow(.5,2.2);let top=p.position.y;
    for(let i=0;i<180;i++){p.step(1/60,cliff);top=Math.max(top,p.position.y);}
    expect(top).toBeLessThan(2.21);
    expect(p.position.y).toBeLessThan(.4);
    expect(p.position.x).toBeGreaterThan(0);
    expect(p.asleep||p.velocity.length()<.3).toBe(true);
  });
  it("still lies on the ground above when that is what holds it",()=>{
    const p=bow(-1.2,3.3);
    for(let i=0;i<180;i++)p.step(1/60,cliff);
    expect(p.position.y).toBeGreaterThan(3);
  });
});
