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
  it("looks over the ground between them, and stays out of a body",()=>{
    const out=clearView(chest,new THREE.Vector3(7,1.6,0),scene);
    expect(out.distanceTo(chest)).toBeCloseTo(new THREE.Vector3(7,1.6,0).distanceTo(chest),6);
    for(let i=0;i<=60;i++){const q=chest.clone().lerp(out,i/60);expect(q.y).toBeGreaterThan(scene.ground(q.x,q.z)+VIEW_CLEARANCE.overGround-.03);}
    const p=new THREE.Vector3(.1,1.5,0);
    clearBody(new THREE.Vector3(),1.8,p);
    expect(Math.hypot(p.x,p.z)).toBeCloseTo(VIEW_CLEARANCE.fromBody,6);
  });
  it("follows a fall over an edge without a jump (it cut in 5 m in one frame)",()=>{
    // A body going off a 3 m edge at a run, the camera 5.4 m behind it.
    const cliff:ViewScene={ground:x=>x<0?3:0,columns:[]},dt=1/60;
    let last:THREE.Vector3|null=null,most=0;
    for(let t=0;t<.78;t+=dt){
      const body=new THREE.Vector3(.1+4*t,Math.max(0,3-4.9*t*t)+1.45,0);
      const eye=clearView(body,body.clone().add(new THREE.Vector3(-5.3,.9,0)),cliff);
      if(last)most=Math.max(most,eye.distanceTo(last));
      last=eye;
    }
    expect(most).toBeLessThan(.45);
  });
});
