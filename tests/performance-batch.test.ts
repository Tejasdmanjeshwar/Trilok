import {describe,it,expect,vi} from "vitest";
import * as THREE from "three";
import {DrawPose} from "../apps/web/src/core/DrawPose";
import {DrawClock,configureLabClock,labFrame,labNow,labSlowMotion,setLabTick,SIM_STEP_MS} from "../apps/web/src/core/LabClock";
import {AdaptiveDisplay} from "../apps/web/src/core/RenderPerformance";
import {createArena} from "../apps/web/src/world/arena";
import {PerformanceHistory} from "../apps/web/src/core/PerformanceHistory";

describe("Phase C, Slice 5b presentation independence",()=>{
  it("bounds a 570 ms stall without advancing a movement path past its next sampled step",()=>{
    const wall=vi.spyOn(performance,"now").mockReturnValue(1000);
    try {
      configureLabClock("");
      let previous=labNow(), peak=0, ticks=0;
      wall.mockReturnValue(1570);
      expect(labNow()).toBe(1250);
      const now=labFrame(1570);
      while(previous+SIM_STEP_MS<=now+1e-6) {
        setLabTick(previous+SIM_STEP_MS);
        const x=(labNow()-1000)*.007, before=(previous-1000)*.007;
        peak=Math.max(peak,(x-before)*1000/SIM_STEP_MS);
        previous=labNow();
        ticks++;
      }
      expect(ticks).toBe(15);
      expect(peak).toBeCloseTo(7,6);
      setLabTick(null);
      expect(labFrame(1580)).toBe(1260);
    } finally { wall.mockRestore(); configureLabClock(""); }
  });
  it("allows 60 wall-clock draws for 15 combat ticks in quarter-speed cinematics",()=>{
    configureLabClock("?lab-step=60");
    const clock=new DrawClock(),start=labNow();
    labSlowMotion(.25,520,50);
    let draws=0, ticks=0;
    for(let i=0;i<120;i++){
      if(!clock.ready(i*1000/120)) continue;
      draws++;
      const elapsed=labFrame(i*1000/120)-start;
      while((ticks+1)*SIM_STEP_MS<=elapsed+1e-6) ticks++;
    }
    expect([draws,ticks]).toEqual([60,15]);
    configureLabClock("");
  });
  it("interpolates bone, camera and matrix-driven weapon and restores world transforms",()=>{
    const actor=new THREE.Group(),joint=new THREE.Bone(),weapon=new THREE.Group();
    const camera=new THREE.PerspectiveCamera();
    actor.add(joint);joint.add(weapon);
    weapon.matrixAutoUpdate=false;
    const p=new DrawPose([actor,camera]);
    p.capture();
    actor.position.x=.2;
    joint.rotation.y=Math.PI/2;
    weapon.matrix.makeTranslation(0,0,.4);
    camera.position.y=.6;
    camera.fov=40;camera.updateProjectionMatrix();
    const projection=camera.projectionMatrix.clone();
    actor.updateMatrixWorld(true);
    const held=weapon.matrixWorld.clone(), q=joint.quaternion.clone();
    p.apply(.5);
    actor.updateMatrixWorld(true);
    camera.updateMatrixWorld(true);
    expect(actor.matrixWorld.elements[12]).toBeCloseTo(.1);
    expect(weapon.matrixWorld.elements[12]).toBeCloseTo(.1+.2/Math.sqrt(2));
    expect(camera.matrixWorld.elements[13]).toBeCloseTo(.3);
    expect(camera.fov).toBe(45);
    expect(joint.quaternion.equals(q)).toBe(true);
    p.restore();
    expect(weapon.matrixWorld.equals(held)).toBe(true);
    expect(weapon.matrixAutoUpdate).toBe(false);
    expect(joint.matrixAutoUpdate).toBe(true);
    expect(camera.matrixWorld.elements[13]).toBeCloseTo(.6);
    expect(camera.projectionMatrix.equals(projection)).toBe(true);
    p.clear();
    expect(p.active).toBe(false);
  });
  it("adapts alternating cadence, avoids ineffective reductions and restores after headroom",()=>{
    const d=new AdaptiveDisplay();
    for(let i=0;i<120;i++) d.observe(i%2?30:20,60);
    expect(d.scale).toBe(.9);
    for(let i=0;i<240;i++) d.observe(i%2?30:20,60);
    expect(d.scale).toBe(.9);
    for(let i=0;i<480;i++) d.observe(1000/60,60);
    expect(d.scale).toBe(1);
    for(let i=0;i<160;i++) d.observe(25,60,20);
    expect(d.scale).toBe(1);
  });
  it("batches the shrine without changing plinth height or removing dynamic shadow receivers",()=>{
    const a=createArena(119,"high");
    const meshes:THREE.Mesh[]=[];
    a.root.traverse(o=>{if(o instanceof THREE.Mesh)meshes.push(o);});
    expect(meshes.filter(m=>m.castShadow)).toHaveLength(4);
    expect(meshes.some(m=>m.receiveShadow)).toBe(true);
    expect(meshes.every(m=>!m.matrixAutoUpdate && m.matrixWorld.elements.every(Number.isFinite))).toBe(true);
    expect(a.groundHeight(0,0)).toBeCloseTo(.04);
    expect(meshes.length).toBeLessThan(25);
    a.dispose();
  });
  it("clears old partial windows on reset and reports shadow work separately",()=>{
    const h=new PerformanceHistory(()=>1);
    h.finish(6511,17,1,"victory","high",20,10,false,null);
    h.reset();
    h.shadows(4,200);
    h.finish(1,0,1,"choice","high",5,20,false,null);
    expect(h.text()).not.toContain("6511");
    expect(h.text()).toContain("avgShadowCalls=4.00 avgShadowTriangles=200.00");
  });
});
