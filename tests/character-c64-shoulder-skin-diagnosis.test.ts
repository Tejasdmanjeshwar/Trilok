import {readFileSync} from "node:fs";
import {describe,expect,it} from "vitest";
import * as THREE from "three";
import {createAnimationSampler,type AnimationClipV1} from "../packages/character-core/src/index";
import {bindTemplateToSemanticRig,parseAnatomicalOBJ} from
  "../apps/web/src/characters/geometry/AnatomicalTemplate";
import {AnatomicalFK} from "../apps/web/src/characters/geometry/AnatomicalFK";
import {HumanPoseCorrectives} from
  "../apps/web/src/characters/geometry/HumanPoseCorrectives";
import type {SourceRig,SourceWeights} from
  "../apps/web/src/characters/geometry/OfficialHumanRig";

/**
 * C6.4 raised-arm shoulder skin diagnosis (issue #121 family). CPU-skins the
 * real MakeHuman mesh through the production FK + correctives for Kevin holds
 * whose arms go above the shoulder, and compares candidate shoulder01
 * connector shares. Measurement only: it reports CI notices and asserts
 * that the measurement itself is valid, not a visual acceptance.
 */
const asset=(name:string)=>readFileSync(
  new URL("../apps/web/public/anatomy/"+name,import.meta.url),"utf8");
const CLIPS=["throwing-weapon-hold","throwing-spear-hold","throwing-ball-hold",
  "spellcasting-two-hand-load","archer-bow-shot-hold"] as const;
const FILLS=[0,.015,.03,.045] as const;

function regionTriangles(human:ReturnType<typeof bindTemplateToSemanticRig>,
  weights:SourceWeights,suffix:".L"|".R"){
  const owners=new Set<number>();
  for(const name of ["shoulder01","clavicle","upperarm01","deltoid"])
    for(const [id,w] of weights.weights[name+suffix]??[])if(w>.05)owners.add(id);
  const ids=human.template.sourceVertexIds;
  const index=human.mesh.geometry.getIndex()!;
  const position=human.mesh.geometry.getAttribute("position");
  const out:{render:[number,number,number];area:number;centroid:THREE.Vector3}[]=[];
  for(let i=0;i<index.count;i+=3){
    const render:[number,number,number]=[index.getX(i),index.getX(i+1),index.getX(i+2)];
    if(!render.some(v=>owners.has(ids[v]!)))continue;
    const [a,b,c]=render.map(v=>new THREE.Vector3().fromBufferAttribute(position,v));
    const area=b!.clone().sub(a!).cross(c!.clone().sub(a!)).length()/2;
    if(area>1e-12)out.push({render,area,centroid:a!.clone().add(b!).add(c!).divideScalar(3)});
  }
  return out;
}
type Tri={render:[number,number,number];area:number;centroid:THREE.Vector3};
function measure(human:ReturnType<typeof bindTemplateToSemanticRig>,
  region:readonly Tri[],joint?:THREE.Vector3,where?:Map<string,number>){
  let min=Infinity,below50=0,below20=0;
  const cache=new Map<number,THREE.Vector3>();
  const at=(i:number)=>{let p=cache.get(i);
    if(!p){p=human.mesh.getVertexPosition(i,new THREE.Vector3());cache.set(i,p);}return p;};
  for(const t of region){
    const [a,b,c]=t.render.map(at);
    const ratio=b!.clone().sub(a!).cross(c!.clone().sub(a!)).length()/2/t.area;
    min=Math.min(min,ratio);
    if(ratio<.5){
      below50++;
      if(joint&&where){
        const d=t.centroid.clone().sub(joint);
        const key=(d.y>.02?"superior":d.y<-.02?"inferior":"level")+"/"+
          (d.z>.02?"anterior":d.z<-.02?"posterior":"mid");
        where.set(key,(where.get(key)??0)+1);
      }
    }
    if(ratio<.2)below20++;
  }
  return {min,below50,below20};
}

describe("C6.4 raised-arm shoulder skin diagnosis",()=>{
  it("locates shoulder triangle collapse and measures shoulder-top fill strengths",()=>{
    const template=parseAnatomicalOBJ(asset("makehuman-base.obj"),{includeGroups:["body"]});
    const rig=JSON.parse(asset("makehuman-default.mhskel")) as SourceRig;
    const weights=JSON.parse(asset("makehuman-default_weights.mhw")) as SourceWeights;
    const human=bindTemplateToSemanticRig(template,{rig,weights});
    const fk=new AnatomicalFK(human.spike.graph,human.spike.bones,{
      jawTipWorldRest:human.jawTipWorldRest,
      forearmSkinBones:human.spike.forearmSkinBones,
      shoulderSkinBones:human.spike.shoulderSkinBones,
    });
    const regions={left:regionTriangles(human,weights,".R"),
      right:regionTriangles(human,weights,".L")};
    expect(regions.left.length).toBeGreaterThan(300);
    expect(regions.right.length).toBeGreaterThan(300);
    human.spike.character.root.updateMatrixWorld(true);
    const jointAt=(role:string)=>human.spike.bones.get(
      human.spike.graph.joints.find(j=>j.role===role)!.id)!.getWorldPosition(new THREE.Vector3());
    const joints={left:jointAt("shoulder_left"),right:jointAt("shoulder_right")};
    // Superior shoulder-cap vertices (bind space) for the "sinking" measure:
    // posed distance to the posed shoulder joint divided by bind distance.
    const position=human.mesh.geometry.getAttribute("position");
    const cap={left:[] as {i:number;rest:number}[],right:[] as {i:number;rest:number}[]};
    for(const side of ["left","right"] as const){
      for(let i=0;i<position.count;i++){
        const d=new THREE.Vector3().fromBufferAttribute(position,i).sub(joints[side]);
        if(d.y>.02&&d.length()<.1)cap[side].push({i,rest:d.length()});
      }
      expect(cap[side].length).toBeGreaterThan(20);
    }
    const shoulderIds={left:human.spike.graph.joints.find(j=>j.role==="shoulder_left")!.id,
      right:human.spike.graph.joints.find(j=>j.role==="shoulder_right")!.id};
    const sinking=(side:"left"|"right")=>{
      const joint=human.mesh.worldToLocal(human.spike.bones.get(shoulderIds[side])!
        .getWorldPosition(new THREE.Vector3()));
      const ratios=cap[side].map(v=>human.mesh.getVertexPosition(v.i,new THREE.Vector3())
        .distanceTo(joint)/v.rest).sort((a,b)=>a-b);
      return {min:ratios[0]!,p10:ratios[Math.floor(ratios.length*.1)]!};
    };
    const dir=new URL("../assets/animations/studio-v1/kevin/c64/",import.meta.url);
    const rows:string[]=[];
    for(const amplitude of FILLS){
      // Correctives measure joint centres at construction: build from bind.
      fk.applyRestDeltas([]);
      const correctives=new HumanPoseCorrectives(human,
        amplitude>0?{elevationFill:{amplitudeMeters:amplitude}}:{});
      try{
        const total={below50:0,below20:0,min:Infinity};
        const where=new Map<string,number>();
        const perClip:string[]=[];
        let maxInfluence=0;
        let capMin=Infinity,capP10=Infinity;
        const fillTargets=(human.mesh.geometry.morphAttributes.position??[]).slice(4);
        let filledVertices=0,maxFill=0;
        for(const target of fillTargets)for(let i=0;i<target.count;i++){
          const y=Math.abs(target.getY(i));
          if(y>1e-6){filledVertices++;maxFill=Math.max(maxFill,y);}
        }
        for(const id of CLIPS){
          const clip=JSON.parse(readFileSync(new URL(id+".clip.json",dir),"utf8")) as AnimationClipV1;
          const sampler=createAnimationSampler(clip,human.spike.graph);
          let worst={below50:0,below20:0,min:Infinity};
          for(const fraction of [0,.5,1]){
            const samples=sampler.sample(clip.durationSeconds*fraction);
            fk.applyRestDeltas(samples);
            correctives.applyAnimationSamples(samples);
            const inf=human.mesh.morphTargetInfluences??[];
            for(let i=4;i<inf.length;i++)maxInfluence=Math.max(maxInfluence,inf[i]!);
            for(const side of ["left","right"] as const){
              const sink=sinking(side);
              capMin=Math.min(capMin,sink.min);capP10=Math.min(capP10,sink.p10);
              const m=measure(human,regions[side],amplitude===0&&fraction===.5?joints[side]:undefined,where);
              expect(Number.isFinite(m.min)).toBe(true);
              worst={below50:Math.max(worst.below50,m.below50),
                below20:Math.max(worst.below20,m.below20),min:Math.min(worst.min,m.min)};
            }
          }
          total.below50+=worst.below50;total.below20+=worst.below20;
          total.min=Math.min(total.min,worst.min);
          perClip.push(id.replace(/^(throwing|spellcasting|archer)-/,"")+
            " <.5:"+worst.below50+" <.2:"+worst.below20);
        }
        rows.push("fill "+amplitude+" TOTAL min="+total.min.toFixed(3)+" <.5:"+total.below50+
          " <.2:"+total.below20+" maxInfluence="+maxInfluence.toFixed(2)+" filledVertices="+filledVertices+
          " maxFill="+maxFill.toFixed(4)+" capRadiusMin="+capMin.toFixed(3)+" capRadiusP10="+capP10.toFixed(3)+" | "+perClip.join(" | ")+
          (where.size?" | collapsed@mid: "+[...where].sort((x,y)=>y[1]-x[1])
            .map(([k,v])=>k+"="+v).join(" "):""));
      }finally{correctives.dispose();}
    }
    // One notice: GitHub drops the first line vitest prints for a test.
    console.log("C64 shoulder diagnosis follows");
    console.log("::notice title=C64 shoulder fill::"+rows.join(" ## "));
    fk.applyRestDeltas([]);
    expect(measure(human,regions.left).min).toBeCloseTo(1,4);
    human.dispose();
  },180_000);
});
