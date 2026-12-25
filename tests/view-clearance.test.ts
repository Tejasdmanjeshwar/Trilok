import * as THREE from "three";
import {describe,expect,it} from "vitest";
import {VIEW_CLEARANCE,clearBody,clearView,type ViewScene} from "../apps/web/src/camera/ViewClearance";

const scene:ViewScene={ground:x=>x>4&&x<5?3:0,columns:[{x:0,z:4,radius:.85,top:4}]};
const chest=new THREE.Vector3(0,1.3,0);
describe("owner (25 Dec): nothing comes between the camera and the fight",()=>{
  it("leaves a clear view alone",()=>{
    const p=new THREE.Vector3(-4,2,-2);
    expect(clearView(chest,p.clone(),scene)).toEqual(p);
  });
  it("stays on the fighter's side of a column, over it when high enough",()=>{
    const p=clearView(chest,new THREE.Vector3(0,2,6),scene);
    expect(p.z).toBeLessThanOrEqual(4-.85-VIEW_CLEARANCE.aroundColumn+1e-6);
    expect(p.z).toBeGreaterThan(2);
    const high=new THREE.Vector3(0,12,6);
    expect(clearView(chest,high.clone(),scene)).toEqual(high);
  });
  it("stays out of a mound and out of a body",()=>{
    expect(clearView(chest,new THREE.Vector3(7,1.6,0),scene).x).toBeLessThan(4.01);
    const p=new THREE.Vector3(.1,1.5,0);
    clearBody(new THREE.Vector3(),1.8,p);
    expect(Math.hypot(p.x,p.z)).toBeCloseTo(VIEW_CLEARANCE.fromBody,6);
  });
});
