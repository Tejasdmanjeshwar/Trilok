import {batchQuiver} from "../apps/web/src/actors/BatchQuiver";
import {describe,expect,it} from "vitest";
import * as THREE from "three";
import {make} from "./helpers/studio-two-hand-fixtures";
import {StudioPosePreview} from "../apps/web/src/studio/StudioPosePreview";
import {StudioBowPreview} from "../apps/web/src/studio/StudioArchery";
import {StudioArcheryGear} from "../apps/web/src/studio/StudioArcheryGear";

/**
 * The bow hangs on the back from one strap loop (nail catch) and the quiver
 * sits behind the right shoulder; both are fitted to this body and ride on
 * the chest.
 */
const BODIES=[["default",{}],["tall",{"macro/height":1,"macro/weight":1,"macro/muscle":1}]] as const;

describe.each(BODIES)("archery gear on the back (%s body)",(name,body)=>{
  it("hangs the bow flat on the back, clear of the body and quiver, and rides on the chest",()=>{
    const {human,model}=make(body as Record<string,number>);
    try{
      const pose=new StudioPosePreview(model);
      pose.setGrip("bow-left");
      const bow=new StudioBowPreview(model,pose.bowPoseResult!);
      const t0=performance.now();
      const gear=new StudioArcheryGear(model,bow.descriptor);
      const ms=performance.now()-t0;
      console.log("gear fit ms",name,ms.toFixed(0));
      const L=gear.layout,d=bow.descriptor;
      const local=(m:THREE.Matrix4,x:number,y:number,z:number)=>new THREE.Vector3(x,y,z).applyMatrix4(m);
      const upper=local(L.bow,0,d.limbLengthMeters,0),lower=local(L.bow,0,-d.limbLengthMeters,0);
      const grip=local(L.bow,0,0,0),brace=local(L.bow,0,0,-d.stringRestMeters);
      // Top of the head: the highest skin point, in the gear's torso frame.
      const toT=gear.object.matrix.clone().invert();
      const mesh=human.mesh;mesh.updateWorldMatrix(true,false);
      let headTop=-Infinity;const v=new THREE.Vector3();
      for(let i=0;i<mesh.geometry.getAttribute("position").count;i++)
        headTop=Math.max(headTop,mesh.getVertexPosition(i,v).applyMatrix4(mesh.matrixWorld).applyMatrix4(toT).y);
      const quiverTop=local(L.quiver,0,0,0),quiverFoot=local(L.quiver,0,-L.quiverLength,0);
      console.log("gear",name,JSON.stringify({
        bowClearanceMm:+(L.bowClearance*1000).toFixed(1),quiverClearanceMm:+(L.quiverClearance*1000).toFixed(1),
        grip:grip.toArray().map(v=>+v.toFixed(3)),upperTip:upper.toArray().map(v=>+v.toFixed(3)),
        lowerTip:lower.toArray().map(v=>+v.toFixed(3)),brace:brace.toArray().map(v=>+v.toFixed(3)),
        quiverTop:quiverTop.toArray().map(v=>+v.toFixed(3)),quiverFoot:quiverFoot.toArray().map(v=>+v.toFixed(3)),
        headTop:+headTop.toFixed(3),loop:L.loop.toArray().map(v=>+v.toFixed(3))}));
      // Clear of the skin, the head and arms, and the quiver.
      expect(L.bowClearance).toBeGreaterThan(.003);
      expect(L.quiverClearance).toBeGreaterThan(.003);
      // On the back: stave and string behind the chest joint, nothing across the chest.
      for(const p of [upper,lower,grip,brace])expect(p.z).toBeLessThan(0);
      // Grip behind the left shoulder blade, upper limb toward the left
      // shoulder, lower limb toward the right hip; the string falls lower-left.
      expect(grip.x).toBeGreaterThan(-.05);
      expect(upper.x).toBeGreaterThan(grip.x);expect(upper.y).toBeGreaterThan(grip.y);
      expect(lower.x).toBeLessThan(grip.x);expect(lower.y).toBeLessThan(grip.y);
      expect(brace.x).toBeGreaterThan(grip.x);expect(brace.y).toBeLessThan(grip.y);
      // The top limb doesn't rise past the head.
      expect(upper.y).toBeLessThan(headTop);
      // Quiver behind the right shoulder, arrows' nocks above the shoulder line.
      expect(quiverTop.x).toBeLessThan(0);expect(quiverTop.z).toBeLessThan(0);
      expect(quiverFoot.y).toBeLessThan(quiverTop.y);
      // Rides on the chest: turn the chest, the hung bow turns with it.
      const before=gear.bowBackWorld();
      const chest=human.spike.bones.get(human.spike.graph.joints.find(j=>j.role==="chest")!.id)!;
      const chestBefore=chest.matrixWorld.clone();
      chest.rotateY(.4);chest.updateMatrixWorld(true);gear.update();
      const after=gear.bowBackWorld();
      const rel=(w:THREE.Matrix4,c:THREE.Matrix4)=>c.clone().invert().multiply(w);
      const a=rel(before,chestBefore).elements,b=rel(after,chest.matrixWorld).elements;
      a.forEach((v,i)=>expect(b[i]).toBeCloseTo(v,6));
      gear.dispose();
    }finally{human.dispose();}
  },120000);
});

describe("archery gear for a right-hand bow",()=>{
  it("mirrors: bow over the right shoulder, quiver behind the left",()=>{
    const {human,model}=make();
    try{
      const pose=new StudioPosePreview(model);
      pose.setGrip("bow-right");
      const bow=new StudioBowPreview(model,pose.bowPoseResult!);
      const gear=new StudioArcheryGear(model,bow.descriptor);
      const L=gear.layout,d=bow.descriptor;
      const at=(m:THREE.Matrix4,y:number)=>new THREE.Vector3(0,y,0).applyMatrix4(m);
      const grip=at(L.bow,0),upper=at(L.bow,d.limbLengthMeters),lower=at(L.bow,-d.limbLengthMeters);
      expect(upper.x).toBeLessThan(grip.x);expect(lower.x).toBeGreaterThan(grip.x);
      expect(new THREE.Vector3().setFromMatrixPosition(L.quiver).x).toBeGreaterThan(0);
      expect(L.bowClearance).toBeGreaterThan(.003);
      expect(L.quiverClearance).toBeGreaterThan(.003);
      const quiver=gear.object.getObjectByName("Quiver")!;
      const nock=gear.arrowNockWorld();
      const measure=()=>{
        let meshes=0,indices=0;
        const bounds=new THREE.Box3();
        quiver.updateWorldMatrix(true,true);
        quiver.traverseVisible(part=>{
          if(!(part instanceof THREE.Mesh))return;
          meshes++;
          indices+=part.geometry.index?.count??part.geometry.attributes.position.count;
          bounds.expandByObject(part,true);
        });
        return {meshes,indices,bounds};
      };
      const before=measure();
      batchQuiver(gear.object);
      const after=measure();
      expect(before.meshes-after.meshes).toBe(24);
      expect(after.indices).toBe(before.indices);
      expect(after.bounds.min.distanceTo(before.bounds.min)).toBeLessThan(1e-6);
      expect(after.bounds.max.distanceTo(before.bounds.max)).toBeLessThan(1e-6);
      expect(gear.arrowNockWorld().distanceTo(nock)).toBeLessThan(1e-8);
      gear.setArrowTaken(true);
      expect(measure().meshes).toBe(after.meshes-6);
      gear.setArrowTaken(false);
      expect(measure().indices).toBe(before.indices);
      gear.dispose();
    }finally{human.dispose();}
  },120000);
});
