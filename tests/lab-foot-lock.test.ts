import {describe,expect,it} from "vitest";
import * as THREE from "three";
import {LabFootLock,solveLeg,STANDING_FOOT_LOCK,TRAVEL_FOOT_STEP,travelStepSeconds} from "../apps/web/src/actors/LabFootLock";

/** C6.6 rework R1: planted feet held by a two-bone leg solve. */
function leg(){
  const root=new THREE.Bone();root.position.set(0,1,0);
  const hip=new THREE.Bone();root.add(hip);
  const knee=new THREE.Bone();knee.position.set(0,-.45,.02);hip.add(knee);
  const ankle=new THREE.Bone();ankle.position.set(0,-.45,-.02);knee.add(ankle);
  const foot=new THREE.Bone();foot.position.set(0,-.05,.05);ankle.add(foot);
  const toe=new THREE.Bone();toe.position.set(0,0,.1);foot.add(toe);
  root.updateMatrixWorld(true);
  return {root,hip,knee,ankle,foot,toe};
}
describe("C6.6 R1 foot lock",()=>{
  it("solves the leg so the ankle reaches a target in reach",()=>{
    const l=leg();
    const target=l.ankle.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(.05,.04,-.08));
    solveLeg(l,target);
    expect(l.ankle.getWorldPosition(new THREE.Vector3()).distanceTo(target)).toBeLessThan(1e-4);
    // The knee still bends forward (+Z), not backward.
    expect(l.knee.getWorldPosition(new THREE.Vector3()).z).toBeGreaterThan(target.z-.01);
  });
  it("holds a planted foot while the body moves, and lets it go when lifted",()=>{
    const l=leg();
    const bones:Record<string,THREE.Bone>={hip_left:l.hip,knee_left:l.knee,ankle_left:l.ankle,foot_left:l.foot,toe_left:l.toe};
    const r=leg();
    Object.assign(bones,{hip_right:r.hip,knee_right:r.knee,ankle_right:r.ankle,foot_right:r.foot,toe_right:r.toe});
    const lock=new LabFootLock(role=>bones[role]);
    const dt=1/60;
    // Settle, then the body slides 0.6 m/s forward with the foot planted.
    for(let i=0;i<30;i++){l.root.position.set(0,1,0);r.root.position.set(.3,1,0);
      l.root.updateMatrixWorld(true);r.root.updateMatrixWorld(true);lock.apply(dt,true);}
    const anchored=l.toe.getWorldPosition(new THREE.Vector3());
    for(let i=1;i<=9;i++){
      // The pose is re-applied each frame (the clip), then the lock.
      l.hip.quaternion.identity();l.knee.quaternion.identity();
      l.root.position.set(0,1,.6*i*dt);l.root.updateMatrixWorld(true);
      lock.apply(dt,true);
    }
    const held=l.toe.getWorldPosition(new THREE.Vector3());
    // Without the lock the toe would have moved 9 frames x 1 cm.
    expect(Math.hypot(held.x-anchored.x,held.z-anchored.z)).toBeLessThan(.02);
    expect(lock.last.left).toBeGreaterThan(.05);
    // Lifted: the lock lets go (eases out) and stops correcting.
    for(let i=0;i<12;i++){
      l.hip.quaternion.identity();l.knee.quaternion.identity();
      l.root.position.y=1+.01*(i+1);l.root.updateMatrixWorld(true);lock.apply(dt,true);
    }
    expect(lock.last.left).toBe(0);
  });
  it("F batch: a foot that lands while the body travels is held from its first frame (no ease-in slide)",()=>{
    const l=leg(),r=leg();
    const bones:Record<string,THREE.Bone>={hip_left:l.hip,knee_left:l.knee,ankle_left:l.ankle,foot_left:l.foot,toe_left:l.toe,
      hip_right:r.hip,knee_right:r.knee,ankle_right:r.ankle,foot_right:r.foot,toe_right:r.toe};
    const lock=new LabFootLock(role=>bones[role]);
    const dt=1/60;
    // The left foot comes down from 6 cm while the body moves at 1 m/s; the
    // right foot stays planted. Then the left stays down as the body goes on.
    let z=0,landedAt:THREE.Vector3|null=null,worst=0;
    for(let i=0;i<40;i++){
      z+=dt;
      for(const b of [l.hip,l.knee,r.hip,r.knee])b.quaternion.identity();
      l.root.position.set(0,1+Math.max(0,.06-i*.006),z);r.root.position.set(.3,1,z);
      l.root.updateMatrixWorld(true);r.root.updateMatrixWorld(true);
      lock.apply(dt,true);
      if(lock.pivots.left){
        const ball=l.toe.getWorldPosition(new THREE.Vector3());
        if(!landedAt)landedAt=ball;
        else worst=Math.max(worst,Math.hypot(ball.x-landedAt.x,ball.z-landedAt.z));
      }
    }
    expect(landedAt).not.toBeNull();
    // Held where it landed: before, the 80 ms ease-in let it travel about
    // 0.8 + 0.6 + 0.4 + 0.2 of a frame's 1.7 cm over its first frames.
    expect(worst).toBeLessThan(.004);
  });
  it("F batch: with the clip's stance given, a foot is held while its clip has it down, however the hips bob, and let go when it lifts",()=>{
    const l=leg(),r=leg();
    const bones:Record<string,THREE.Bone>={hip_left:l.hip,knee_left:l.knee,ankle_left:l.ankle,foot_left:l.foot,toe_left:l.toe,
      hip_right:r.hip,knee_right:r.knee,ankle_right:r.ankle,foot_right:r.foot,toe_right:r.toe};
    const lock=new LabFootLock(role=>bones[role]);
    const dt=1/60;
    let start:THREE.Vector3|null=null,worst=0;
    for(let i=0;i<12;i++){
      for(const b of [l.hip,l.knee,r.hip,r.knee])b.quaternion.identity();
      // The body moves on at 0.5 m/s and bobs 4 cm (the height guess would
      // have dropped the plant on the way down).
      const y=1+.04*Math.sin(i*.5);
      l.root.position.set(0,y,.5*i*dt);r.root.position.set(.3,y,.5*i*dt);
      l.root.updateMatrixWorld(true);r.root.updateMatrixWorld(true);
      lock.apply(dt,true,false,{left:1,right:0});
      const ball=l.toe.getWorldPosition(new THREE.Vector3());
      if(!start)start=ball;else worst=Math.max(worst,Math.hypot(ball.x-start.x,ball.z-start.z));
    }
    expect(lock.pivots.left).not.toBeNull();
    expect(worst).toBeLessThan(.004);
    // The clip lifts it: no longer held.
    for(const b of [l.hip,l.knee])b.quaternion.identity();
    lock.apply(dt,true,false,{left:0,right:1});
    expect(lock.pivots.left).toBeNull();
  });
  it("F batch: travelling, a held foot the body carries past its reach while the clip has it down steps there (lifted), never glides on the ground",()=>{
    const l=leg(),r=leg();
    const bones:Record<string,THREE.Bone>={hip_left:l.hip,knee_left:l.knee,ankle_left:l.ankle,foot_left:l.foot,toe_left:l.toe,
      hip_right:r.hip,knee_right:r.knee,ankle_right:r.ankle,foot_right:r.foot,toe_right:r.toe};
    const lock=new LabFootLock(role=>bones[role]);
    const dt=1/60;
    let ground:number|null=null,last:THREE.Vector3|null=null,glide=0,lifted=0;
    // 1.5 m/s with the clip's foot frozen in stance (a start the walk
    // cannot match): the body carries the foot well past its reach.
    for(let i=0;i<24;i++){
      for(const b of [l.hip,l.knee,r.hip,r.knee])b.quaternion.identity();
      l.root.position.set(0,1,1.5*i*dt);r.root.position.set(.3,1,1.5*i*dt);
      l.root.updateMatrixWorld(true);r.root.updateMatrixWorld(true);
      lock.apply(dt,true,false,{left:1,right:0});
      const ball=lock.soleContacts()["left:heel"]!;
      ground??=ball.y;
      lifted=Math.max(lifted,ball.y-ground);
      // Horizontal speed while on the ground (within 1 cm of it).
      if(last&&ball.y-ground<.01&&last.y-ground<.01)glide=Math.max(glide,Math.hypot(ball.x-last.x,ball.z-last.z)/dt);
      last=ball;
    }
    expect(lock.travelSteps).toBeGreaterThanOrEqual(1);
    expect(lifted).toBeGreaterThan(TRAVEL_FOOT_STEP.lift*.6);
    // Letting go instead eased it ~14 cm over the ground in 80 ms (~1.75 m/s).
    expect(glide).toBeLessThan(.5);
  });
  it("movement rework: stride warping scales each foot's place along the travel about the hips",()=>{
    const l=leg(),r=leg();
    // The left foot 20 cm ahead, the right 20 cm behind (mid-stride).
    l.root.position.set(.1,1,0);r.root.position.set(-.1,1,0);
    l.hip.quaternion.setFromAxisAngle(new THREE.Vector3(1,0,0),-.22);
    r.hip.quaternion.setFromAxisAngle(new THREE.Vector3(1,0,0),.22);
    l.root.updateMatrixWorld(true);r.root.updateMatrixWorld(true);
    const bones:Record<string,THREE.Bone>={hip_left:l.hip,knee_left:l.knee,ankle_left:l.ankle,foot_left:l.foot,toe_left:l.toe,
      hip_right:r.hip,knee_right:r.knee,ankle_right:r.ankle,foot_right:r.foot,toe_right:r.toe};
    const lock=new LabFootLock(role=>bones[role]);
    const z=(b:THREE.Bone)=>b.getWorldPosition(new THREE.Vector3()).z;
    const before=[z(l.ankle),z(r.ankle)];
    // (Within 5 mm: the knee's solve near a straight leg.)
    lock.warpStride(new THREE.Vector3(0,0,1),1.2);
    expect(z(l.ankle)).toBeCloseTo(before[0]!*1.2,2);
    expect(z(r.ankle)).toBeCloseTo(before[1]!*1.2,2);
    // At half weight, half the change (1.2 back toward 1: 1.1/1.2).
    const now=[z(l.ankle),z(r.ankle)];
    lock.warpStride(new THREE.Vector3(0,0,1),1/1.2*2-1,.5);
    expect(z(l.ankle)).toBeCloseTo(now[0]!*(1+(1/1.2*2-2)*.5),2);
  });
  it("6d stage C: standing, a planted foot is held, and steps when pulled too far",()=>{
    const l=leg(),r=leg();
    const bones:Record<string,THREE.Bone>={hip_left:l.hip,knee_left:l.knee,ankle_left:l.ankle,foot_left:l.foot,toe_left:l.toe,
      hip_right:r.hip,knee_right:r.knee,ankle_right:r.ankle,foot_right:r.foot,toe_right:r.toe};
    const lock=new LabFootLock(role=>bones[role]);
    const dt=1/60;
    const frame=(lz:number)=>{
      for(const b of [l.hip,l.knee,r.hip,r.knee])b.quaternion.identity();
      l.root.position.set(0,1,lz);r.root.position.set(.3,1,0);
      l.root.updateMatrixWorld(true);r.root.updateMatrixWorld(true);
      lock.apply(dt,false,true);
    };
    for(let i=0;i<30;i++)frame(0);
    const anchored=l.foot.getWorldPosition(new THREE.Vector3());
    // A small drift of the pose under a standing foot (a blend, a turn) is held.
    for(let i=1;i<=6;i++)frame(.01*i);
    const held=l.foot.getWorldPosition(new THREE.Vector3());
    expect(Math.hypot(held.x-anchored.x,held.z-anchored.z)).toBeLessThan(.01);
    // Pulled past the reach: a short lifted step to where the pose has it.
    let lifted=0;
    for(let i=7;i<=7+Math.ceil(STANDING_FOOT_LOCK.seconds/dt)+12;i++){
      frame(Math.min(.15,.01*i));
      lifted=Math.max(lifted,l.foot.getWorldPosition(new THREE.Vector3()).y-anchored.y);
    }
    expect(lock.standingSteps).toBe(1);
    expect(lifted).toBeGreaterThan(STANDING_FOOT_LOCK.lift*.6);
    // Down again where the pose has it, and held there.
    expect(Math.abs(l.foot.getWorldPosition(new THREE.Vector3()).z-(anchored.z+.15))).toBeLessThan(.01);
    // Not standing and not travelling: clips keep their own feet.
    for(const b of [l.hip,l.knee])b.quaternion.identity();
    l.root.position.set(0,1,.3);l.root.updateMatrixWorld(true);
    lock.apply(dt,false,false);
    expect(lock.last.left).toBeLessThan(.06);
  });
  /** Two legs on the ground; `frame` poses them, then runs the lock. */
  function pair(){
    const l=leg(),r=leg();
    const bones:Record<string,THREE.Bone>={hip_left:l.hip,knee_left:l.knee,ankle_left:l.ankle,foot_left:l.foot,toe_left:l.toe,
      hip_right:r.hip,knee_right:r.knee,ankle_right:r.ankle,foot_right:r.foot,toe_right:r.toe};
    const lock=new LabFootLock(role=>bones[role]);
    const frame=(lz:number,rz:number,run:()=>void)=>{
      for(const b of [l.hip,l.knee,r.hip,r.knee])b.quaternion.identity();
      l.root.position.set(0,1,lz);r.root.position.set(.3,1,rz);
      l.root.updateMatrixWorld(true);r.root.updateMatrixWorld(true);
      run();lock.markSoles();
    };
    return {l,r,lock,frame,at:(x:{toe:THREE.Bone})=>x.toe.getWorldPosition(new THREE.Vector3())};
  }
  it("24 Dec: from a walk to a stand no foot is let go; the feet step to the stance one at a time",()=>{
    const {l,r,lock,frame,at}=pair(),dt=1/60;
    for(let i=0;i<20;i++)frame(0,0,()=>lock.apply(dt,true,false,{left:1,right:1}));
    let was={l:at(l),r:at(r)},ground=was.l.y;
    // The idle's stance has both feet 16 cm from where the walk left them.
    for(let i=0;i<60;i++){
      frame(.16,-.16,()=>lock.apply(dt,false,true));
      const now={l:at(l),r:at(r)};
      expect(lock.held.left||lock.held.right).toBe(true);
      for(const k of ["l","r"] as const)
        if(Math.max(now[k].y,was[k].y)<ground+.004)expect(Math.hypot(now[k].x-was[k].x,now[k].z-was[k].z)).toBeLessThan(.01);
      was=now;
    }
    expect(lock.standingSteps).toBe(2);
    expect(at(l).z).toBeCloseTo(.16+.15,1);
  });
  it("24 Dec: a sole under the floor is put back on it, one above is left",()=>{
    const {l,r,lock,frame,at}=pair();
    frame(0,0,()=>{l.root.position.y=.95;l.root.updateMatrixWorld(true);});
    const right=at(r).y,want=at(r).y;
    expect(at(l).y).toBeCloseTo(want-.05,3);
    lock.keepAbove({left:want,right:want-.01});
    expect(at(l).y).toBeCloseTo(want,2);
    expect(at(r).y).toBe(right);
  });
  it("24 Dec: a body put somewhere else is not held to where it stood",()=>{
    const {l,lock,frame,at}=pair(),dt=1/60;
    for(let i=0;i<20;i++)frame(0,0,()=>lock.apply(dt,false,true));
    const z=at(l).z;
    frame(8,8,()=>lock.apply(dt,false,true));
    expect(at(l).z-z).toBeCloseTo(8,2);
    expect(lock.standingSteps).toBe(0);
  });
  it("24 Dec: the foot carrying the body waits while the other is in the air",()=>{
    const {lock,frame}=pair(),dt=1/60;
    for(let i=0;i<20;i++)frame(0,0,()=>lock.apply(dt,true,false,{left:1,right:1}));
    for(let i=0;i<20;i++)frame(.28,0,()=>lock.apply(dt,true,false,{left:1,right:0}));
    expect(lock.travelSteps).toBe(0);
    expect(lock.held.left).toBe(true);
    // The other foot is down again (held from its first frame): now it steps.
    for(let i=0;i<2;i++)frame(.28,0,()=>lock.apply(dt,true,false,{left:1,right:1}));
    expect(lock.travelSteps).toBe(1);
  });
  it("25 Dec: a foot on the floor does not skim it; one in the air, or a body falling, is let be",()=>{
    const skim=(floor:number,share=1)=>{
      const {l,lock,frame,at}=pair(),dt=1/60,low=()=>({left:floor,right:floor});
      frame(0,0,()=>{});lock.markSoles();
      const from=at(l).z;
      frame(.06,0,()=>{lock.gripFloor(low(),dt,share);});
      return at(l).z-from;
    };
    const {l,at}=pair(),ground=at(l).y;
    expect(skim(ground)).toBeLessThan(.02);
    expect(skim(ground-.6)).toBeGreaterThan(.05);
    expect(skim(ground,0)).toBeCloseTo(.06,3);
  });
  it("25 Dec: the faster the hips go, the quicker a foot catches up",()=>{
    expect(travelStepSeconds(3)).toBeLessThan(travelStepSeconds(1));
    expect(travelStepSeconds(0)).toBe(TRAVEL_FOOT_STEP.seconds);
  });
  it("the shared reverse foot: heel from touchdown, then the ball as the clip lifts the heel; the carrying contact stays put",()=>{
    const l=leg(),r=leg();
    const bones:Record<string,THREE.Bone>={hip_left:l.hip,knee_left:l.knee,ankle_left:l.ankle,foot_left:l.foot,toe_left:l.toe,
      hip_right:r.hip,knee_right:r.knee,ankle_right:r.ankle,foot_right:r.foot,toe_right:r.toe};
    const lock=new LabFootLock(role=>bones[role]);
    const dt=1/60,ball=()=>l.toe.getWorldPosition(new THREE.Vector3());
    // The clip: the body travels forward; from frame 10 the ankle pitches,
    // heel up (the foot rolls toward its ball), as in a walk's stance.
    const frame=(i:number)=>{
      for(const b of [l.hip,l.knee,r.hip,r.knee])b.quaternion.identity();
      l.ankle.quaternion.setFromAxisAngle(new THREE.Vector3(1,0,0),Math.max(0,i-10)*.03);
      l.root.position.set(0,1,.3*i*dt);r.root.position.set(.3,1,0);
      l.root.updateMatrixWorld(true);r.root.updateMatrixWorld(true);
      lock.apply(dt,true);
    };
    for(let i=-30;i<0;i++){l.root.position.set(0,1,0);r.root.position.set(.3,1,0);
      l.ankle.quaternion.identity();l.root.updateMatrixWorld(true);r.root.updateMatrixWorld(true);lock.apply(dt,true);}
    expect(lock.pivots.left).toBe("heel");
    const seen:string[]=[];let ballAt:THREE.Vector3|null=null,drift=0;
    for(let i=0;i<=24;i++){
      frame(i);
      const p=lock.pivots.left??"free";if(seen[seen.length-1]!==p)seen.push(p);
      if(p==="ball"){ballAt??=ball();drift=Math.max(drift,Math.hypot(ball().x-ballAt.x,ball().z-ballAt.z));}
    }
    console.log(`LAB_REVERSE_FOOT pivots ${seen.join(" -> ")}; the ball held within ${(drift*1000).toFixed(1)} mm`);
    expect(seen.slice(0,2)).toEqual(["heel","ball"]);
    expect(drift).toBeLessThan(.01);
  });
});

describe("loaded sole alignment",()=>{
  it("rests a toe-down stance while preserving free legs, toe-off and authored kicks",()=>{
    const l=leg(),r=leg();
    const bones:Record<string,THREE.Bone>={};
    for(const k of ["hip","knee","ankle","foot","toe"] as const){
      bones[k+"_left"]=l[k];bones[k+"_right"]=r[k];
    }
    const lock=new LabFootLock(k=>bones[k]);
    const pose=(angle:number,support:{left:number;right:number}|null)=>{
      l.ankle.rotation.x=r.ankle.rotation.x=angle;
      lock.settleSoles(1/60,support);
      return lock.soleContacts();
    };
    const stance={left:1,right:0};
    for(let i=0;i<6;i++)pose(.4,stance);
    const at=pose(.4,stance);
    expect(Math.abs(at["left:heel"]!.y-at["left:tip"]!.y)).toBeLessThan(.005);
    expect(at["right:heel"]!.y-at["right:tip"]!.y).toBeGreaterThan(.08);
    const corrected=lock.anklePose();
    l.ankle.rotation.x=.4;
    lock.restoreAnkles(corrected);
    expect(l.ankle.rotation.x).toBeCloseTo(.012);
    const off=pose(.92,stance);
    expect(off["left:heel"]!.y-off["left:tip"]!.y).toBeGreaterThan(.1);
    pose(.7,null);
    expect(l.ankle.rotation.x).toBeCloseTo(.7);
    pose(-.2,stance);
    expect(l.ankle.rotation.x).toBeCloseTo(-.2);
  });
});
