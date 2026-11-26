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
const SHARES=[.35,.5,.65,.8] as const;

function regionTriangles(human:ReturnType<typeof bindTemplateToSemanticRig>,
  weights:SourceWeights,suffix:".L"|".R"){
  const owners=new Set<number>();
  for(const name of ["shoulder01","clavicle","upperarm01","deltoid"])
    for(const [id,w] of weights.weights[name+suffix]??[])if(w>.05)owners.add(id);
  const ids=human.template.sourceVertexIds;
  const index=human.mesh.geometry.getIndex()!;
  const position=human.mesh.geometry.getAttribute("position");
  const out:{render:[number,number,number];area:number}[]=[];
  for(let i=0;i<index.count;i+=3){
    const render:[number,number,number]=[index.getX(i),index.getX(i+1),index.getX(i+2)];
    if(!render.some(v=>owners.has(ids[v]!)))continue;
    const [a,b,c]=render.map(v=>new THREE.Vector3().fromBufferAttribute(position,v));
    const area=b!.clone().sub(a!).cross(c!.clone().sub(a!)).length()/2;
    if(area>1e-12)out.push({render,area});
  }
  return out;
}
function measure(human:ReturnType<typeof bindTemplateToSemanticRig>,
  region:readonly {render:[number,number,number];area:number}[]){
  let min=Infinity,below50=0,below20=0;
  const cache=new Map<number,THREE.Vector3>();
  const at=(i:number)=>{let p=cache.get(i);
    if(!p){p=human.mesh.getVertexPosition(i,new THREE.Vector3());cache.set(i,p);}return p;};
  for(const t of region){
    const [a,b,c]=t.render.map(at);
    const ratio=b!.clone().sub(a!).cross(c!.clone().sub(a!)).length()/2/t.area;
    min=Math.min(min,ratio);
    if(ratio<.5)below50++;
    if(ratio<.2)below20++;
  }
  return {min,below50,below20};
}

describe("C6.4 raised-arm shoulder connector diagnosis",()=>{
  it("measures shoulder triangle collapse for candidate connector shares",()=>{
    const template=parseAnatomicalOBJ(asset("makehuman-base.obj"),{includeGroups:["body"]});
    const rig=JSON.parse(asset("makehuman-default.mhskel")) as SourceRig;
    const weights=JSON.parse(asset("makehuman-default_weights.mhw")) as SourceWeights;
    const human=bindTemplateToSemanticRig(template,{rig,weights});
    const fk=new AnatomicalFK(human.spike.graph,human.spike.bones,{
      jawTipWorldRest:human.jawTipWorldRest,
      forearmSkinBones:human.spike.forearmSkinBones,
      shoulderSkinBones:human.spike.shoulderSkinBones,
    });
    const correctives=new HumanPoseCorrectives(human);
    try{
      const regions={left:regionTriangles(human,weights,".R"),
        right:regionTriangles(human,weights,".L")};
      expect(regions.left.length).toBeGreaterThan(300);
      expect(regions.right.length).toBeGreaterThan(300);
      const dir=new URL("../assets/animations/studio-v1/kevin/c64/",import.meta.url);
      const rows:string[]=[];
      const totals=new Map<number,{below50:number;below20:number;min:number}>();
      for(const share of SHARES){
        fk.setShoulderConnectorShare(share);
        const total={below50:0,below20:0,min:Infinity};
        const perClip:string[]=[];
        for(const id of CLIPS){
          const clip=JSON.parse(readFileSync(new URL(id+".clip.json",dir),"utf8")) as AnimationClipV1;
          const sampler=createAnimationSampler(clip,human.spike.graph);
          let worst={below50:0,below20:0,min:Infinity};
          for(const fraction of [0,.5,1]){
            const samples=sampler.sample(clip.durationSeconds*fraction);
            fk.applyRestDeltas(samples);
            correctives.applyAnimationSamples(samples);
            for(const side of ["left","right"] as const){
              const m=measure(human,regions[side]);
              expect(Number.isFinite(m.min)).toBe(true);
              worst={below50:Math.max(worst.below50,m.below50),
                below20:Math.max(worst.below20,m.below20),min:Math.min(worst.min,m.min)};
            }
          }
          total.below50+=worst.below50;total.below20+=worst.below20;
          total.min=Math.min(total.min,worst.min);
          perClip.push(id.replace(/^(throwing|spellcasting|archer)-/,"")+
            " min="+worst.min.toFixed(2)+" <.5:"+worst.below50+" <.2:"+worst.below20);
        }
        totals.set(share,total);
        rows.push("share "+share+" TOTAL min="+total.min.toFixed(3)+" <.5:"+total.below50+
          " <.2:"+total.below20+" | "+perClip.join(" | "));
      }
      for(const row of rows)console.log("::notice title=C64 shoulder connector::"+row);
      fk.setShoulderConnectorShare(.5);
      fk.applyRestDeltas([]);
      correctives.applyAnimationSamples([]);
      expect(measure(human,regions.left).min).toBeCloseTo(1,4);
    }finally{correctives.dispose();human.dispose();}
  },180_000);
});
