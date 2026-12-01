import {readFileSync} from "node:fs";
import {describe,expect,it} from "vitest";
import * as THREE from "three";
import {bindTemplateToSemanticRig,parseAnatomicalOBJ} from
  "../apps/web/src/characters/geometry/AnatomicalTemplate";
import {AnatomicalFK,type JointTarget} from "../apps/web/src/characters/geometry/AnatomicalFK";
import {STUDIO_SHOULDER_WEIGHT_SMOOTHING,smoothShoulderSourceWeights,
  type ShoulderWeightSmoothing,type SourceRig,type SourceWeights} from
  "../apps/web/src/characters/geometry/OfficialHumanRig";
import {studioShoulderSmoothing} from "../apps/web/src/studio/StudioHumanModel";

/**
 * C6.5 issue #121: shoulder-cap SOURCE weight smoothing. The pure-function
 * cases pin the invariants; the MakeHuman case measures raised-arm triangle
 * collapse with smoothing off and on (CPU skinning plus the source-fidelity
 * correction, exactly as rendered).
 */
const asset=(name:string)=>readFileSync(
  new URL("../apps/web/public/anatomy/"+name,import.meta.url),"utf8");

describe("smoothShoulderSourceWeights (pure)",()=>{
  // A strip 0-1-2-3-4 with patch {1,2,3}; group joints 10 and 11; joint 99 is
  // a non-group influence that must never change.
  const build=()=>new Map<number,Map<number,number>>([
    [0,new Map([[10,1]])],
    [1,new Map([[10,.9],[11,.1]])],
    [2,new Map([[10,.1],[11,.6],[99,.3]])],
    [3,new Map([[11,1]])],
    [4,new Map([[11,1]])],
  ]);
  const adjacency=new Map([[1,new Set([0,2])],[2,new Set([1,3])],[3,new Set([2,4])]]);
  const patch=new Set([1,2,3]);
  const options:ShoulderWeightSmoothing={iterations:4,strength:.5};

  it("keeps group mass, non-group weights, sums and the outside patch",()=>{
    const before=build(),after=build();
    smoothShoulderSourceWeights(after,adjacency,patch,[10,11],options);
    for(const [id,bucket] of after){
      const total=[...bucket.values()].reduce((a,b)=>a+b,0);
      expect(total).toBeCloseTo(1,12);
      const mass=(m:Map<number,number>)=>(m.get(10)??0)+(m.get(11)??0);
      expect(mass(bucket)).toBeCloseTo(mass(before.get(id)!),12);
      expect(bucket.get(99)).toBe(before.get(id)!.get(99));
      if(!patch.has(id))expect([...bucket]).toEqual([...before.get(id)!]);
    }
    // The hard 0.9/0.1 -> 0.14/0.86 step across the patch is now gradual.
    const share=(id:number)=>{
      const b=after.get(id)!;return (b.get(11)??0)/((b.get(10)??0)+(b.get(11)??0));
    };
    expect(share(1)).toBeGreaterThan(.1);
    expect(share(1)).toBeLessThan(share(2));
    expect(share(2)).toBeLessThan(share(3)+1e-12);
  });
  it("is deterministic and a no-op when disabled",()=>{
    const a=build(),b=build(),c=build();
    smoothShoulderSourceWeights(a,adjacency,patch,[10,11],options);
    smoothShoulderSourceWeights(b,adjacency,patch,[10,11],options);
    expect([...a].map(([k,v])=>[k,[...v]])).toEqual([...b].map(([k,v])=>[k,[...v]]));
    smoothShoulderSourceWeights(c,adjacency,patch,[10,11],{iterations:0,strength:.5});
    expect([...c].map(([k,v])=>[k,[...v]])).toEqual([...build()].map(([k,v])=>[k,[...v]]));
  });
  it("rejects invalid settings",()=>{
    for(const bad of [{iterations:-1,strength:.5},{iterations:1.5,strength:.5},
      {iterations:4,strength:1.5},{iterations:4,strength:Number.NaN}])
      expect(()=>smoothShoulderSourceWeights(build(),adjacency,patch,[10,11],bad)).toThrow();
  });
  it("is on in the Studio by default with an off switch",()=>{
    expect(studioShoulderSmoothing("")).toBe(STUDIO_SHOULDER_WEIGHT_SMOOTHING);
    expect(studioShoulderSmoothing("?dev&shoulder-smoothing=off")).toBeUndefined();
  });
});

type Side="right"|"left";
function shoulderBand(human:ReturnType<typeof bindTemplateToSemanticRig>,
  weights:SourceWeights,side:Side):number[][]{
  const suffix=side==="right"?".R":".L";
  const owners=new Set<number>();
  for(const name of ["shoulder01","clavicle","upperarm01"])
    for(const [id,w] of weights.weights[name+suffix]??[])if(w>.01)owners.add(id);
  const index=human.mesh.geometry.getIndex()!;
  const ids=human.template.sourceVertexIds;
  const band:number[][]=[];
  for(let i=0;i<index.count;i+=3){
    const tri=[index.getX(i),index.getX(i+1),index.getX(i+2)];
    if(tri.some(r=>owners.has(ids[r]!)))band.push(tri);
  }
  return band;
}
function collapse(human:ReturnType<typeof bindTemplateToSemanticRig>,band:number[][],
  rest:Map<number,number>){
  const p=(i:number)=>human.mesh.getVertexPosition(i,new THREE.Vector3());
  let min=Infinity,collapsed=0;const ratios:number[]=[];
  band.forEach((tri,k)=>{
    const [a,b,c]=tri.map(p) as [THREE.Vector3,THREE.Vector3,THREE.Vector3];
    const area=b.clone().sub(a).cross(c.clone().sub(a)).length()/2;
    const ratio=area/rest.get(k)!;
    ratios.push(ratio);min=Math.min(min,ratio);if(ratio<.2)collapsed++;
  });
  ratios.sort((x,y)=>x-y);
  return {min,p10:ratios[Math.floor(ratios.length*.1)]!,collapsed,triangles:band.length};
}

describe("C6.5 shoulder smoothing on the MakeHuman body",()=>{
  it("reduces raised-arm shoulder collapse without touching the rest pose",()=>{
    const rig=JSON.parse(asset("makehuman-default.mhskel")) as SourceRig;
    const weights=JSON.parse(asset("makehuman-default_weights.mhw")) as SourceWeights;
    const build=(smooth:boolean)=>bindTemplateToSemanticRig(
      parseAnatomicalOBJ(asset("makehuman-base.obj"),{includeGroups:["body"]}),
      {rig,weights,shoulderSmoothing:smooth?STUDIO_SHOULDER_WEIGHT_SMOOTHING:undefined});
    const off=build(false),on=build(true);
    try{
      // GPU weights: normalised everywhere; identical outside the shoulder patch.
      const patch=new Set<number>();
      for(const name of ["shoulder01.L","shoulder01.R","clavicle.L","clavicle.R"])
        for(const [id,w] of weights.weights[name]??[])if(w>.01)patch.add(id);
      const wOn=on.mesh.geometry.getAttribute("skinWeight");
      const iOn=on.mesh.geometry.getAttribute("skinIndex");
      const wOff=off.mesh.geometry.getAttribute("skinWeight");
      const iOff=off.mesh.geometry.getAttribute("skinIndex");
      let changedOutside=0,changedInside=0;
      for(let v=0;v<wOn.count;v++){
        let sum=0,differs=false;
        for(let k=0;k<4;k++){
          sum+=wOn.getComponent(v,k);
          if(wOn.getComponent(v,k)!==wOff.getComponent(v,k)||
            iOn.getComponent(v,k)!==iOff.getComponent(v,k))differs=true;
        }
        expect(sum).toBeCloseTo(1,6);
        if(differs){if(patch.has(on.template.sourceVertexIds[v]!))changedInside++;else changedOutside++;}
      }
      expect(changedOutside).toBe(0);
      expect(changedInside).toBeGreaterThan(50);

      const raised=(human:typeof on):JointTarget[]=>{
        const id=(role:string)=>human.spike.graph.joints.find(j=>j.role===role)!.id;
        return (["right","left"] as const).flatMap(side=>[
          {jointId:id("clavicle_"+side),motion:"abduction" as const,radians:.22},
          {jointId:id("shoulder_"+side),motion:"abduction" as const,radians:2.35},
        ]);
      };
      const measure=(human:typeof on)=>{
        const fk=new AnatomicalFK(human.spike.graph,human.spike.bones,{
          jawTipWorldRest:human.jawTipWorldRest,
          forearmSkinBones:human.spike.forearmSkinBones,
          shoulderSkinBones:human.spike.shoulderSkinBones,
        });
        const result:Record<string,ReturnType<typeof collapse>>={};
        for(const side of ["right","left"] as const){
          const band=shoulderBand(human,weights,side);
          fk.apply([]);human.spike.character.root.updateWorldMatrix(true,true);
          human.sourceSkinFidelity?.update();
          const rest=new Map<number,number>();
          band.forEach((tri,k)=>{
            const [a,b,c]=tri.map(i=>human.mesh.getVertexPosition(i,new THREE.Vector3())) as
              [THREE.Vector3,THREE.Vector3,THREE.Vector3];
            rest.set(k,b.clone().sub(a).cross(c.clone().sub(a)).length()/2);
          });
          fk.apply(raised(human));human.spike.character.root.updateWorldMatrix(true,true);
          human.sourceSkinFidelity?.update();
          result[side]=collapse(human,band,rest);
        }
        fk.apply([]);
        return result;
      };
      // Rest pose is unchanged by smoothing (weights only act once joints move).
      const restP=(h:typeof on,i:number)=>h.mesh.getVertexPosition(i,new THREE.Vector3());
      for(let v=0;v<wOn.count;v+=97)
        expect(restP(on,v).distanceTo(restP(off,v))).toBeLessThan(1e-6);

      const before=measure(off),after=measure(on);
      console.log("TRILOK_C65_SHOULDER "+JSON.stringify({before,after}));
      for(const side of ["right","left"] as const){
        expect(after[side]!.collapsed).toBeLessThanOrEqual(before[side]!.collapsed);
        // Owner decision 2026-11-28: smoothing removes the sharp pinch
        // (collapsed 8 -> 3, worst +33%) and may spread a little compression to
        // neighbours; the 10th-percentile area may drop by at most 5%.
        expect(after[side]!.p10).toBeGreaterThanOrEqual(before[side]!.p10*.95);
        expect(after[side]!.min).toBeGreaterThanOrEqual(before[side]!.min*.98);
      }
      // Left and right respond alike.
      expect(Math.abs(after.left!.p10-after.right!.p10)).toBeLessThan(.05);
    }finally{on.dispose();off.dispose();}
  },180_000);
});
