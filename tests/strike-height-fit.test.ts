import {describe,expect,it} from "vitest";
import * as THREE from "three";
import {ProceduralPose,PROCEDURAL_POSE_CONFIG} from "../apps/web/src/actors/ProceduralPose";

/** C6.6 height fit: a strike tilts the upper body toward the target's
 * torso: + up (the top tips back, the arms rise), bounded. */
describe("strike height fit",()=>{
  const run=(pitch:number)=>{
    const p=new ProceduralPose();
    const forward=new THREE.Vector3(0,0,1),right=new THREE.Vector3(-1,0,0);
    let out=p.update({dt:1/60,forward,right,velocity:new THREE.Vector3(),look:null,allow:1,torso:0,strikePitch:pitch});
    for(let i=0;i<120;i++)out=p.update({dt:1/60,forward,right,velocity:new THREE.Vector3(),look:null,allow:1,torso:0,strikePitch:pitch});
    const top=new THREE.Vector3(0,1,0).applyQuaternion(out.spine.clone().multiply(out.chest));
    return Math.atan2(-top.z,top.y)*180/Math.PI; // + tipped back
  };
  it("tips the top back for a taller target and forward for a shorter one",()=>{
    expect(run(.2)).toBeCloseTo(.2*180/Math.PI,0);
    expect(run(-.2)).toBeCloseTo(-.2*180/Math.PI,0);
  });
  it("never beyond its limit",()=>{
    expect(run(1)).toBeLessThanOrEqual(PROCEDURAL_POSE_CONFIG.strike.maxDeg+.5);
  });
});
