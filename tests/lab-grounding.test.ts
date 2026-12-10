import {describe,expect,it} from "vitest";
import * as THREE from "three";
import {LabGrounding} from "../apps/web/src/actors/LabGrounding";

/** C6.6 grounding: the lower sole rests on the floor. */
describe("C6.6 grounding",()=>{
  const rig=()=>{
    const body=new THREE.Group(),left=new THREE.Object3D(),right=new THREE.Object3D();
    left.position.set(.1,.08,0);right.position.set(-.1,.08,0);
    body.add(left,right);body.updateMatrixWorld(true);
    return {body,left,right,ground:new LabGrounding([left,right],0)};
  };
  const settle=(g:LabGrounding,body:THREE.Object3D,floor:number,free=false)=>{
    let y=body.position.y;
    for(let i=0;i<120;i++){body.updateMatrixWorld(true);y=g.solve(1/60,floor,y,free);if(!free)body.position.y=y;}
    body.updateMatrixWorld(true);
    return y;
  };
  it("lowers a floating body (a crouched guard) until the lower sole touches",()=>{
    const {body,left,right,ground}=rig();
    // The pose lifts both feet 15 cm (bent knees, hips at standing height).
    left.position.y=.23;right.position.y=.26;
    const y=settle(ground,body,0);
    expect(y).toBeCloseTo(-.15,3);
    expect(ground.gap).toBeCloseTo(0,3);
  });
  it("lifts a sinking body, rests on a raised floor, and leaves a jump alone",()=>{
    const {body,left,ground}=rig();
    left.position.y=.02;
    expect(settle(ground,body,0)).toBeCloseTo(.06,3);
    // On a raised floor (the fighter's root stands on it).
    const root=new THREE.Group();root.position.y=.15;root.add(body);body.position.y=0;
    root.updateMatrixWorld(true);
    let y=0;
    for(let i=0;i<120;i++){root.updateMatrixWorld(true);y=ground.solve(1/60,.15,y,false);body.position.y=y;}
    expect(y).toBeCloseTo(.06,3);
    root.remove(body);
    body.position.y=.3;
    expect(settle(ground,body,0,true)).toBe(.3);
  });
});
