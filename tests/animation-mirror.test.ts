import {readFileSync} from "node:fs";
import {describe,it,expect} from "vitest";
import * as THREE from "three";
import {createAnimationSampler,parseAnimationClip} from "../packages/character-core/src/animation";
import {mirrorRestDeltaClip,mirroredJointId} from "../packages/character-core/src/animation-mirror";
import {bindTemplateToSemanticRig,parseAnatomicalOBJ} from
  "../apps/web/src/characters/geometry/AnatomicalTemplate";
import {AnatomicalFK} from "../apps/web/src/characters/geometry/AnatomicalFK";
import type {SourceRig,SourceWeights} from
  "../apps/web/src/characters/geometry/OfficialHumanRig";

const source=(name:string)=>readFileSync("apps/web/public/anatomy/"+name,"utf8");
const S=(q:THREE.Quaternion)=>new THREE.Quaternion(q.x,-q.y,-q.z,q.w);
const angleDeg=(a:THREE.Quaternion,b:THREE.Quaternion)=>
  2*Math.acos(Math.min(1,Math.abs(a.dot(b))))*180/Math.PI;

describe("left/right mirror of authored rest-delta clips",()=>{
  it("reflects every tracked joint's model-space orientation on the real body",()=>{
    const template=parseAnatomicalOBJ(source("makehuman-base.obj"),{includeGroups:["body"]});
    const rig=JSON.parse(source("makehuman-default.mhskel")) as SourceRig;
    const weights=JSON.parse(source("makehuman-default_weights.mhw")) as SourceWeights;
    const human=bindTemplateToSemanticRig(template,{rig,weights});
    const {graph,bones}=human.spike;
    const fk=new AnatomicalFK(graph,bones,{jawTipWorldRest:human.jawTipWorldRest,
      forearmSkinBones:human.spike.forearmSkinBones,
      shoulderSkinBones:human.spike.shoulderSkinBones});
    try{
      const rest=new Map(graph.joints.map(j=>[j.id,
        fk.frames.get(j.id)!.rest.toArray() as [number,number,number,number]]));
      const root=human.spike.character.root;
      for(const id of ["melee-combat-idle-1h","archer-bow-idle-01","throwing-spear-hold"]){
        const clip=parseAnimationClip(readFileSync(
          "assets/animations/library/combat/"+id+".clip.json","utf8"),graph);
        const mirrored=mirrorRestDeltaClip(clip,graph,rest,id+"-mirrored");
        // Round trip: mirroring twice restores the authored deltas.
        const twice=mirrorRestDeltaClip(mirrored,graph,rest,id);
        for(const [k,track] of clip.tracks.entries()){
          const back=twice.tracks[k]!;
          expect(back.jointId).toBe(track.jointId);
          track.values.forEach((v,i)=>v.forEach((x,c)=>
            expect(Math.abs(Math.abs(x)-Math.abs(back.values[i]![c]!))).toBeLessThan(1e-9)));
        }
        const a=createAnimationSampler(clip,graph),b=createAnimationSampler(mirrored,graph);
        const tracked=clip.tracks.filter(t=>t.channel==="rotation").map(t=>t.jointId);
        let worst=0;
        for(const t of [0,.37,.81].map(f=>f*clip.durationSeconds)){
          const model=(pose:ReturnType<typeof a.sample>)=>{
            fk.applyRestDeltas(pose);root.updateMatrixWorld(true);
            const inverse=root.getWorldQuaternion(new THREE.Quaternion()).invert();
            return new Map(tracked.map(j=>[j,inverse.clone().multiply(
              bones.get(j)!.getWorldQuaternion(new THREE.Quaternion()))]));
          };
          const original=model(a.sample(t)),reflected=model(b.sample(t));
          for(const j of tracked)
            worst=Math.max(worst,angleDeg(reflected.get(mirroredJointId(j))!,S(original.get(j)!)));
        }
        expect(worst,id+" worst mirrored orientation error (deg)").toBeLessThan(1e-3);
        // Sides really swap: the left wrist now carries the right wrist's motion.
        expect(mirrored.layer.jointMask).toContain("root/humanoid[0]/arm[left,0]/wrist/joint");
      }
    }finally{human.dispose();}
  },120_000);
});

describe("shipped mirrored stance clips",()=>{
  it("are hash-pinned, and every hand choice has an authored default",async()=>{
    const {createHash}=await import("node:crypto");
    const manifest=JSON.parse(readFileSync("assets/animations/library/combat/manifest.json","utf8")) as
      {families:{entries:{id:string}[];mirroredEntries?:{id:string;mirrorOf:string;bakeSha256:string}[]}[]};
    const mirrored=manifest.families.flatMap(f=>f.mirroredEntries??[]);
    expect(mirrored).toHaveLength(14);
    for(const entry of mirrored){
      expect(entry.id).toBe(entry.mirrorOf+"-mirrored");
      const bytes=readFileSync("assets/animations/library/combat/"+entry.id+".clip.json");
      expect(createHash("sha256").update(bytes).digest("hex")).toBe(entry.bakeSha256);
    }
    const {COMBAT_DEFAULT_EQUIPMENT_CLIPS,COMBAT_HOLD_PRESETS}=
      await import("../apps/web/src/studio/StudioCombatClips");
    for(const equipment of ["right","left","sword-shield-right","sword-shield-left",
      "longsword-right","longsword-left","staff-right","staff-left","bow-left","bow-right"]){
      const id=COMBAT_DEFAULT_EQUIPMENT_CLIPS[equipment];
      expect(id,equipment).toBeDefined();
      expect(COMBAT_HOLD_PRESETS.find(p=>p[0]===id)?.[2],equipment).toBe(equipment);
    }
  });
});
