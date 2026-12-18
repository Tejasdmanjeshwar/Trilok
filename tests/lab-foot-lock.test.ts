import {describe,expect,it} from "vitest";
import * as THREE from "three";
import {LabFootLock,solveLeg,STANDING_FOOT_LOCK} from "../apps/web/src/actors/LabFootLock";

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
