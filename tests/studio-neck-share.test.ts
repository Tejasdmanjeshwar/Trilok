import {describe,expect,it} from "vitest";
import * as THREE from "three";
import {createAnatomyPreset} from "../packages/character-core/src/presets";
import {shareNeckBend} from "../apps/web/src/studio/StudioSpineShare";
import type {SampledJointV1} from "../packages/character-core/src/index";

describe("neck share for full-body clips",()=>{
  it("halves the head's nod onto the neck and keeps the head's orientation exactly",()=>{
    const graph=createAnatomyPreset();
    const neck=graph.joints.find(j=>j.role==="neck")!;
    const head=graph.joints.find(j=>j.role==="head"&&j.parentId===neck.id)!;
    // Arbitrary non-identity rests, like the calibrated MakeHuman frames.
    const rest=new Map([[neck.id,new THREE.Quaternion().setFromEuler(new THREE.Euler(.2,-.1,.05))],
      [head.id,new THREE.Quaternion().setFromEuler(new THREE.Euler(-.15,.3,.1))]]);
    const nod=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1,0,0),56*Math.PI/180);
    const lean=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(.3,-1,0).normalize(),.5);
    const samples:readonly SampledJointV1[]=[{jointId:neck.id,rotation:lean.toArray() as [number,number,number,number]},
      {jointId:head.id,rotation:nod.toArray() as [number,number,number,number]}];
    const out=shareNeckBend(graph,id=>rest.get(id),samples,.5);
    const q=(id:string,s:readonly SampledJointV1[])=>new THREE.Quaternion(...s.find(j=>j.jointId===id)!.rotation!);
    // Head world (relative to the neck's parent) = rN·dN · rH·dH.
    const world=(s:readonly SampledJointV1[])=>rest.get(neck.id)!.clone().multiply(q(neck.id,s))
      .multiply(rest.get(head.id)!).multiply(q(head.id,s));
    expect(world(out).angleTo(world(samples))).toBeLessThan(1e-9);
    const angle=(x:THREE.Quaternion)=>2*Math.acos(Math.min(1,Math.abs(x.w)))*180/Math.PI;
    expect(angle(q(head.id,out))).toBeCloseTo(28,1);
    expect(shareNeckBend(graph,id=>rest.get(id),samples,0)).toBe(samples);
  });
});
