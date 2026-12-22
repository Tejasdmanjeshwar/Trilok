import {describe,expect,it} from "vitest";
import * as THREE from "three";
import type {AnimationClipV1} from "../packages/character-core/src/animation";
import {batchRigidParts} from "../apps/web/src/actors/BatchQuiver";
import {clipPose} from "../apps/web/src/actors/ClipPose";
import {blendPacked} from "../apps/web/src/actors/PoseKernel";
import {RenderWarmup} from "../apps/web/src/core/RenderWarmup";
import {AdaptiveDisplay} from "../apps/web/src/core/RenderPerformance";
import {PerformanceHistory} from "../apps/web/src/core/PerformanceHistory";

describe("Phase C, Slice 5b Batch 4",()=>{
  it("waits for one covered draw and ignores stale compiler completion",async()=>{
    const w=new RenderWarmup();
    let done=()=>{};
    const compile=()=>new Promise<void>(resolve=>{done=resolve;});
    const fail=()=>{throw Error("unexpected rejection");};
    expect(w.prepare(0,compile,fail)).toBe(false);
    const stale=done;
    w.reset();
    expect(w.prepare(1,compile,fail)).toBe(false);
    stale();await Promise.resolve();
    expect(w.prepare(2,compile,fail)).toBe(false);
    done();await Promise.resolve();
    expect(w.prepare(3,compile,fail)).toBe(true);
    expect(w.ready).toBe(false);
    w.drawn();
    expect(w.ready).toBe(true);
    expect(w.prepare(4,compile,fail)).toBe(false);
  });
  it("falls back to a direct covered draw on rejection or timeout",async()=>{
    const w=new RenderWarmup();
    let failures=0;
    const prepare=(at:number)=>w.prepare(at,()=>Promise.reject(Error()),()=>{failures++;});
    expect(prepare(0)).toBe(false);
    await Promise.resolve();
    expect(failures).toBe(1);
    expect(prepare(1)).toBe(true);
    w.reset();
    expect(w.prepare(10,()=>new Promise(()=>{}),()=>{})).toBe(false);
    expect(prepare(5011)).toBe(true);
  });
  it("combines rigid studs in socket space without mixing shadow flags or visibility",()=>{
    const root=new THREE.Group(),mat=new THREE.MeshStandardMaterial();
    root.position.set(9,2,-4);root.rotation.y=.7;
    for(let i=0;i<5;i++){
      const m=new THREE.Mesh(new THREE.BoxGeometry(),mat);
      m.position.x=i;m.rotation.z=i*.3;m.castShadow=i<4;m.visible=i!==3;
      root.add(m);
    }
    const before=new THREE.Box3().setFromObject(root,true);
    batchRigidParts(root);
    expect(root.children.length).toBe(3);
    expect(root.children.filter(n=>n.castShadow&&n.visible)).toHaveLength(1);
    expect(root.children.filter(n=>!n.visible)).toHaveLength(1);
    const after=new THREE.Box3().setFromObject(root,true);
    expect(before.min.distanceTo(after.min)).toBeLessThan(1e-6);
    expect(before.max.distanceTo(after.max)).toBeLessThan(1e-6);
  });
  it("samples shared timelines and sparse keys independently with worker parity",()=>{
    for(const end of [1,2]){
      const clip={durationSeconds:2,tracks:[1,end].map((t,i)=>({
        jointId:String(i),channel:"rotation",timesSeconds:[0,t],values:[[0,0,0,1],[0,1,0,0]]
      }))} as unknown as AnimationClipV1;
      const sample=clipPose(clip,.5);
      expect(sample[0]!.rotation![1]).toBeCloseTo(Math.SQRT1_2,12);
      const data=new Float64Array([0,0,0,1,0,1,0,0]);
      blendPacked(data,1,.5/end);
      expect(sample[1]!.rotation).toEqual(Array.from(data.slice(0,4)));
      expect(clipPose(clip,3)[1]!.rotation).toEqual([0,1,0,0]);
    }
  });
  it("rolls back ineffective pixel cuts on busy callbacks without repeated probing",()=>{
    const d=new AdaptiveDisplay(),run=(count:number)=>{for(let i=0;i<count;i++)d.observe(25,60,7,19);};
    run(120);expect(d.scale).toBe(.9);
    run(120);expect(d.scale).toBe(1);
    run(400);expect(d.scale).toBe(1);
  });
  it("separates shadow draws and material changes per frame",()=>{
    const h=new PerformanceHistory(()=>1);
    for(let f=1;f<=2;f++){
      h.begin(0);h.mark("shadowPass");h.direct("depth",true);
      h.mark("mainSetup");h.direct("metal",true);
      h.mark("submit");h.direct("metal",true);h.direct("skin",false);
      h.mark(null);h.finish(f,16,1,"attack","high",3,100,false,null);
    }
    expect(h.text()).toContain("avgEquipmentCalls=2.00 avgEquipmentShadows=1.00 avgMaterialChanges=2.00");
  });
});
