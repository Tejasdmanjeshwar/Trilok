import {describe,expect,it} from "vitest";
import * as THREE from "three";
import type {AnatomicalGraphV1,SampledJointV1} from "../packages/character-core/src/index";
import type {JointFrame} from "../apps/web/src/characters/geometry/AnatomicalFK";
import {compensateUpperBodyForBasePelvis} from
  "../apps/web/src/studio/StudioUpperBodyPelvisCompensation";

const q=(x:number,y:number,z:number)=>new THREE.Quaternion().setFromEuler(new THREE.Euler(x,y,z));
const arr=(v:THREE.Quaternion)=>[v.x,v.y,v.z,v.w] as const;
const graph={joints:[{id:"pelvis",parentId:null,role:"pelvis"},
  {id:"spine",parentId:"pelvis",role:"spine_lower"},
  {id:"chest",parentId:"spine",role:"chest"}]} as unknown as AnatomicalGraphV1;
const rootRest=q(.1,-.2,.05),spineRest=q(-.3,.15,.2);
const frames=new Map([["pelvis",{rest:rootRest}],["spine",{rest:spineRest}]]) as unknown as
  ReadonlyMap<string,JointFrame>;
const spineWorld=(root:readonly number[],spine:readonly number[])=>rootRest.clone()
  .multiply(new THREE.Quaternion(...root)).multiply(spineRest).multiply(new THREE.Quaternion(...spine));

describe("Kevin upper body over locomotion",()=>{
  it("keeps the gait pelvis and gives the lower spine Kevin's character-space orientation",()=>{
    const gaitPelvis=q(.05,.2,-.04),kevinPelvis=q(.12,-1.1,.08),kevinSpine=q(.2,-.3,.1);
    const samples:SampledJointV1[]=[{jointId:"pelvis",rotation:arr(gaitPelvis),translation:[0,.02,0]},
      {jointId:"spine",rotation:arr(kevinSpine)},{jointId:"chest",rotation:arr(q(.1,0,0))}];
    const out=compensateUpperBodyForBasePelvis(graph,frames,samples,
      {jointId:"pelvis",rotation:arr(kevinPelvis),translation:[0,-.07,0]},1);
    // The gait pelvis (legs, sway, travel direction) is untouched.
    expect(out.find(s=>s.jointId==="pelvis")).toBe(samples[0]);
    expect(out.find(s=>s.jointId==="chest")).toBe(samples[2]);
    const actual=spineWorld(arr(gaitPelvis),out.find(s=>s.jointId==="spine")!.rotation!);
    const expected=spineWorld(arr(kevinPelvis),arr(kevinSpine));
    expect(actual.angleTo(expected)).toBeLessThan(1e-9);
  });
  it("fades with the upper-body layer weight and leaves non-authored poses alone",()=>{
    const samples:SampledJointV1[]=[{jointId:"pelvis",rotation:arr(q(0,.3,0))},
      {jointId:"spine",rotation:arr(q(.1,0,0))}];
    const kevin={jointId:"pelvis",rotation:arr(q(0,-.9,0))};
    expect(compensateUpperBodyForBasePelvis(graph,frames,samples,kevin,0)).toBe(samples);
    expect(compensateUpperBodyForBasePelvis(graph,frames,samples,undefined,1)).toBe(samples);
    const half=compensateUpperBodyForBasePelvis(graph,frames,samples,kevin,.5)
      .find(s=>s.jointId==="spine")!.rotation!;
    const full=compensateUpperBodyForBasePelvis(graph,frames,samples,kevin,1)
      .find(s=>s.jointId==="spine")!.rotation!;
    const base=new THREE.Quaternion(...samples[1]!.rotation!);
    const halfAngle=new THREE.Quaternion(...half).angleTo(base);
    expect(halfAngle).toBeGreaterThan(0);
    expect(halfAngle).toBeLessThan(new THREE.Quaternion(...full).angleTo(base));
  });
});
