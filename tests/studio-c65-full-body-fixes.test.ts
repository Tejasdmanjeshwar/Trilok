import {readFileSync} from "node:fs";
import {describe,expect,it} from "vitest";
import * as THREE from "three";
import {bindTemplateToSemanticRig,parseAnatomicalOBJ} from
  "../apps/web/src/characters/geometry/AnatomicalTemplate";
import {AnatomicalFK} from "../apps/web/src/characters/geometry/AnatomicalFK";
import {STUDIO_SHOULDER_WEIGHT_SMOOTHING,type SourceRig,type SourceWeights} from
  "../apps/web/src/characters/geometry/OfficialHumanRig";
import {createAnimationSampler,type SampledJointV1} from "../packages/character-core/src/index";
import {STUDIO_SPINE_SHARE,shareSpineBend,studioSpineShare} from "../apps/web/src/studio/StudioSpineShare";
import {fullBodyGripHands,gripFingerJoints,withHeldGrip} from "../apps/web/src/studio/StudioFullBodyGrip";

/** C6.5 owner review 2026-11-30: a rib-side skin fold in the athletic jump,
 * and held weapons slipping out of the fingers during full-body clips. */
const asset=(name:string)=>readFileSync(new URL("../apps/web/public/anatomy/"+name,import.meta.url),"utf8");
const clipFile=(path:string)=>JSON.parse(readFileSync(
  new URL("../assets/animations/library/"+path+".clip.json",import.meta.url),"utf8"));

function buildHuman(){
  const rig=JSON.parse(asset("makehuman-default.mhskel")) as SourceRig;
  const weights=JSON.parse(asset("makehuman-default_weights.mhw")) as SourceWeights;
  const human=bindTemplateToSemanticRig(parseAnatomicalOBJ(asset("makehuman-base.obj"),{includeGroups:["body"]}),
    {rig,weights,shoulderSmoothing:STUDIO_SHOULDER_WEIGHT_SMOOTHING});
  const fk=new AnatomicalFK(human.spike.graph,human.spike.bones,{jawTipWorldRest:human.jawTipWorldRest,
    forearmSkinBones:human.spike.forearmSkinBones,shoulderSkinBones:human.spike.shoulderSkinBones});
  return {human,fk};
}
type Built=ReturnType<typeof buildHuman>;
const pose=({human,fk}:Built,samples:readonly SampledJointV1[])=>{
  fk.applyRestDeltas(samples);
  human.spike.character.root.updateWorldMatrix(true,true);
  human.sourceSkinFidelity?.update();
};
const sampleAt=(built:Built,path:string,u:number)=>{
  const clip=clipFile(path);
  return createAnimationSampler(clip,built.human.spike.graph).sample(u*clip.durationSeconds);
};

/** Pairs of adjacent triangles whose normals face apart (the skin folded over). */
function sideRibFolds(built:Built,samples:readonly SampledJointV1[]):number {
  const {mesh}=built.human,geo=mesh.geometry,index=geo.getIndex()!;
  const bind=geo.getAttribute("position") as THREE.BufferAttribute;
  const world=(i:number)=>mesh.getVertexPosition(i,new THREE.Vector3());
  const tris:number[][]=[];
  for(let t=0;t<index.count;t+=3)tris.push([index.getX(t),index.getX(t+1),index.getX(t+2)]);
  // Seam copies share a position; key edges by rest position so they join.
  pose(built,[]);
  const key=(i:number)=>world(i).toArray().map(x=>Math.round(x*1e5)).join(",");
  const keys=Array.from({length:bind.count},(_,i)=>key(i));
  const edges=new Map<string,number[]>();
  tris.forEach((t,k)=>{for(let e=0;e<3;e++){
    const a=keys[t[e]!]!,b=keys[t[(e+1)%3]!]!,id=a<b?a+"|"+b:b+"|"+a;
    (edges.get(id)??edges.set(id,[]).get(id)!).push(k);
  }});
  // Lateral torso between the lower ribs and the armpit, back half (bind space).
  const inRegion=(k:number)=>{
    const p=new THREE.Vector3().fromBufferAttribute(bind,tris[k]![0]!);
    return Math.abs(p.x)>.11&&p.y>1.15&&p.y<1.36&&p.z<.02;
  };
  const normals=()=>tris.map(t=>{
    const [a,b,c]=t.map(world) as [THREE.Vector3,THREE.Vector3,THREE.Vector3];
    return b.clone().sub(a).cross(c.clone().sub(a)).normalize();
  });
  const folded=(n:THREE.Vector3[])=>{
    const out=new Set<number>();
    for(const ks of edges.values())
      if(ks.length===2&&n[ks[0]!]!.dot(n[ks[1]!]!)<-.2){out.add(ks[0]!);out.add(ks[1]!);}
    return out;
  };
  const atRest=folded(normals());
  pose(built,samples);
  return [...folded(normals())].filter(k=>!atRest.has(k)&&inRegion(k)).length;
}

describe("C6.5 full-body spine share",()=>{
  it("moves half the chest bend to the lower spine without turning the chest",()=>{
    const built=buildHuman();
    try{
      const graph=built.human.spike.graph;
      const chest=graph.joints.find(j=>j.role==="chest")!.id;
      const head=graph.joints.find(j=>j.role==="head")!.id;
      const restOf=(id:string)=>built.fk.frames.get(id)?.rest;
      const samples=sampleAt(built,"locomotion/traversal/ual2-ninjajump-land",0);
      const shared=shareSpineBend(graph,restOf,samples,STUDIO_SPINE_SHARE);
      const worldQ=(id:string)=>built.human.spike.bones.get(id)!.getWorldQuaternion(new THREE.Quaternion());
      pose(built,samples);
      const before=[worldQ(chest),worldQ(head)];
      const chestPos=built.human.spike.bones.get(chest)!.getWorldPosition(new THREE.Vector3());
      pose(built,shared);
      const after=[worldQ(chest),worldQ(head)];
      for(let i=0;i<2;i++)expect(before[i]!.angleTo(after[i]!)).toBeLessThan(1e-5);
      // The chest joint itself moves (the bend now starts lower).
      expect(built.human.spike.bones.get(chest)!.getWorldPosition(new THREE.Vector3())
        .distanceTo(chestPos)).toBeGreaterThan(.005);
      // The chest joint's own rotation halves (about 79° -> about 40°).
      const angle=(q:readonly number[])=>2*Math.acos(Math.min(1,Math.abs(q[3]!)))*180/Math.PI;
      const rot=(list:readonly SampledJointV1[])=>list.find(j=>j.jointId===chest)!.rotation!;
      expect(angle(rot(samples))).toBeGreaterThan(75);
      expect(angle(rot(shared))).toBeLessThan(45);
      expect(shareSpineBend(graph,restOf,samples,0)).toBe(samples);
      expect(studioSpineShare("?spine-share=off")).toBe(0);
      expect(studioSpineShare("")).toBe(STUDIO_SPINE_SHARE);
    }finally{built.human.dispose();}
  },180_000);

  it("removes the rib-side fold in the athletic jump and crouch",()=>{
    const built=buildHuman();
    try{
      const graph=built.human.spike.graph;
      const restOf=(id:string)=>built.fk.frames.get(id)?.rest;
      const result:Record<string,[number,number]>={};
      for(const [path,u] of [["locomotion/traversal/ual2-ninjajump-land",0],
        ["locomotion/traversal/ual2-ninjajump-idle-loop",.8],
        ["locomotion/traversal/ual1-crouch-idle-loop",0]] as const){
        const samples=sampleAt(built,path,u);
        result[path]=[sideRibFolds(built,samples),
          sideRibFolds(built,shareSpineBend(graph,restOf,samples,STUDIO_SPINE_SHARE))];
      }
      console.log("TRILOK_C65_RIB_FOLDS "+JSON.stringify(result));
      expect(result["locomotion/traversal/ual2-ninjajump-land"]![0]).toBeGreaterThan(10);
      for(const [before,after] of Object.values(result)){
        expect(after).toBe(0);
        expect(after).toBeLessThanOrEqual(before);
      }
    }finally{built.human.dispose();}
  },180_000);
});

describe("C6.5 held grip during full-body clips",()=>{
  it("keeps the fitted grip on the holding fingers only",()=>{
    const built=buildHuman();
    try{
      const graph=built.human.spike.graph;
      expect(fullBodyGripHands("none")).toEqual([]);
      expect(fullBodyGripHands("right")).toEqual(["right"]);
      expect(fullBodyGripHands("sword-shield-right")).toEqual(["left","right"]);
      const fingers=gripFingerJoints(graph,["right"]);
      expect(fingers.length).toBeGreaterThanOrEqual(14);
      expect(fingers.every(id=>id.includes("arm[right,")&&id.includes("finger"))).toBe(true);
      const samples=sampleAt(built,"locomotion/traversal/ual1-crouch-idle-loop",0);
      // A stand-in "fitted grip": every upper-body joint bent by a fixed delta.
      const fist=[0.5,0,0,Math.sqrt(.75)] as const;
      const captured=graph.joints.map(j=>({jointId:j.id,rotation:fist}));
      const held=withHeldGrip(graph,samples,captured,fingers);
      const byId=new Map(held.map(j=>[j.jointId,j]));
      // q and -q are the same rotation.
      for(const id of fingers){
        const q=byId.get(id)!.rotation!;
        expect(Math.abs(q.reduce((sum,v,k)=>sum+v*fist[k]!,0))).toBeCloseTo(1,6);
      }
      for(const s of samples)if(!fingers.includes(s.jointId))
        expect(byId.get(s.jointId)!.rotation).toEqual(s.rotation);
      // Empty hands and empty captures leave the clip alone.
      expect(withHeldGrip(graph,samples,captured,[])).toBe(samples);
      expect(withHeldGrip(graph,samples,[],fingers)).toBe(samples);
    }finally{built.human.dispose();}
  },180_000);
});
