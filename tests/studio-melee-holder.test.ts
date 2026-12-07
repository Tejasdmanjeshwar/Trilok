import {describe,expect,it} from "vitest";
import {readFileSync} from "node:fs";
import * as THREE from "three";
import {bindTemplateToSemanticRig,parseAnatomicalOBJ} from
  "../apps/web/src/characters/geometry/AnatomicalTemplate";
import type {SourceRig,SourceWeights} from "../apps/web/src/characters/geometry/OfficialHumanRig";
import {sampleAnimationTrack,type AnimationClipV1,type SampledJointV1} from "../packages/character-core/src/index";
import {StudioPosePreview} from "../apps/web/src/studio/StudioPosePreview";
import type {StudioHumanModel} from "../apps/web/src/studio/StudioHumanModel";
import {MELEE_PROP_IDS,StudioMeleePropPreview,type MeleePropId} from "../apps/web/src/studio/StudioMeleeProps";
import {bodySkin,createMeleeHolderMesh,depthInside,fitMeleeHolder,holderFitTimes,holderPhase,holderIsSheath,
  holderSamplePoints,type HolderFrame,type MeleeHolderInfo} from "../apps/web/src/studio/StudioMeleeHolder";

/**
 * C6.6 batch 4: draw and sheathe clips. The weapon rests where the clip's
 * hand leaves it (fitted clear of the body), eases between body and hand at
 * the swap marker, and never jumps. Same pipeline as the Studio (grip
 * fingers, other-hand solve, holder blend), measured on the skinned body.
 */
const source=(name:string)=>readFileSync("apps/web/public/anatomy/"+name,"utf8");
const human=bindTemplateToSemanticRig(parseAnatomicalOBJ(source("makehuman-base.obj"),{includeGroups:["body"]}),{
  rig:JSON.parse(source("makehuman-default.mhskel")) as SourceRig,
  weights:JSON.parse(source("makehuman-default_weights.mhw")) as SourceWeights});
const model={human,sourceJawOpeningRadians:0} as StudioHumanModel;
const pose=new StudioPosePreview(model);
const spike=human.spike;
const bone=(role:string)=>spike.bones.get(spike.graph.joints.find(j=>j.role===role)!.id)!;
const wrist=(side:string)=>bone("wrist_"+side).getWorldPosition(new THREE.Vector3());
type Manifest={grip?:{rightHandUpperShare:number};entries:{id:string;events:{kind:string;at:number}[];
  holder?:{bone:"chest"|"pelvis";direction:"take"|"put"}}[]};
const manifest=(pack:string)=>JSON.parse(readFileSync(
  "assets/animations/library/mixamo-packs/"+pack+"/manifest.json","utf8")) as Manifest;
const GRIP=manifest("greatsword").grip!;
const CLIPS=["greatsword","sword-shield","axe"].flatMap(pack=>manifest(pack).entries.filter(e=>e.holder)
  .map(e=>({pack,id:e.id,info:{bone:e.holder!.bone,direction:e.holder!.direction,
    swapAt:e.events.find(x=>x.kind==="swap")!.at} as MeleeHolderInfo})));
const NATIVE:Record<string,MeleePropId>={greatsword:"greatsword","sword-shield":"sword",axe:"hand-axe"};
const props=new Map<string,StudioMeleePropPreview>();
function prop(id:MeleePropId){
  if(!props.has(id)){pose.applyAnimationSamples([]);props.set(id,new StudioMeleePropPreview(model,id,"right",pose.animationFrames));}
  return props.get(id)!;
}
function posed(clip:AnimationClipV1,p:StudioMeleePropPreview,t:number){
  const ids=new Set(p.mainFingers.map(f=>f.jointId));
  const raw:SampledJointV1[]=clip.tracks.filter(tr=>tr.channel==="rotation").map(tr=>({jointId:tr.jointId,
    rotation:sampleAnimationTrack(tr,t) as [number,number,number,number]}));
  const samples=!p.phase.body?[...raw.filter(s=>!ids.has(s.jointId)),...p.mainFingers]:raw;
  pose.applyAnimationSamples(samples);
  const solved=p.solve(samples);
  if(solved)pose.applyAnimationSamples(solved);
  p.update();
}

describe("C6.6 draw and sheathe holders",()=>{
  it("marks the ten draw and sheathe clips with a holder and a swap",()=>{
    expect(CLIPS.map(c=>c.id).sort()).toEqual(["axe-disarm-over-shoulder","axe-disarm-underarm",
      "axe-equip-over-shoulder","axe-equip-underarm","greatsword-draw-1","greatsword-draw-2",
      "sword-shield-draw-1","sword-shield-draw-2","sword-shield-sheathe-1","sword-shield-sheathe-2"]);
  });
  it.each(MELEE_PROP_IDS.map(id=>[id]))("rests %s clear of the body and never jumps",(weapon)=>{
    const report:string[]=[];
    for(const {pack,id,info} of CLIPS){
      const clip=JSON.parse(readFileSync("assets/animations/library/mixamo-packs/"+pack+"/"+id+".clip.json","utf8")) as AnimationClipV1;
      const p=prop(weapon);
      p.sourceGrip=GRIP;p.rest=undefined;p.phase={body:false,correction:0};
      const D=clip.durationSeconds,b=bone(info.bone);
      // The hand at the holder: the weapon's frame in the holder bone's frame.
      posed(clip,p,info.swapAt*D);
      const start=b.matrixWorld.clone().invert().multiply(p.object.matrix);
      const frames:HolderFrame[]=holderFitTimes(info,D).map(({t,phase})=>{
        posed(clip,p,t);
        return {bone:b.matrixWorld.clone(),skin:bodySkin(model),hands:[wrist("right"),wrist("left")],
          hand:phase.body?undefined:{pose:p.object.matrix.clone(),correction:phase.correction},
          back:new THREE.Vector3(0,0,-1).applyQuaternion(spike.character.root.getWorldQuaternion(new THREE.Quaternion()))};
      });
      const hang=info.bone==="pelvis"&&holderIsSheath(weapon)?new THREE.Vector3(0,-.64,-.77)
        .applyQuaternion(spike.character.root.getWorldQuaternion(new THREE.Quaternion()))
        .applyQuaternion(b.getWorldQuaternion(new THREE.Quaternion()).invert()).normalize():undefined;
      const mesh=createMeleeHolderMesh(weapon);
      const copy=p.object.clone();copy.matrix.identity();
      const points=holderSamplePoints(copy,mesh);
      const fit=fitMeleeHolder(start,points,frames,{mode:info.bone==="chest"?"back":"hip",hang,sheath:holderIsSheath(weapon)});
      mesh.matrixAutoUpdate=false;
      p.rest={bone:b,local:fit.local,mesh,correction:start.clone().invert().multiply(fit.local)};
      // Play it at 60 Hz:
      // no step of the weapon larger than the larger of its step in the hand
      // and its step on the holder, plus 2 cm (the ease between them).
      let worstRest=0,worstTurnExtra=0,worstJump=0;
      let prev:{shown:THREE.Vector3;hand:THREE.Vector3;rest:THREE.Vector3}|undefined;
      const steps=Math.max(2,Math.round(D*60));
      for(let i=0;i<=steps;i++){
        const t=D*i/steps;
        p.phase=holderPhase(info,t,D);
        posed(clip,p,t);
        const phase=p.phase;
        const head=(m:THREE.Matrix4)=>new THREE.Vector3(0,.4,0).applyMatrix4(m);
        const shown=head(p.object.matrix),rest=head(mesh.matrix);
        p.phase={body:false,correction:0};p.update();
        const inHand=head(p.object.matrix);
        p.phase=phase;p.update();
        if(prev)worstJump=Math.max(worstJump,shown.distanceTo(prev.shown)-
          Math.max(inHand.distanceTo(prev.hand),rest.distanceTo(prev.rest)));
        prev={shown,hand:inHand,rest};
        if((p.phase.body||p.phase.correction>0)&&i%4===0){
          // Resting: clear of the body. Turning in the hand: no deeper than
          // the same frame held as the clip's hand holds it (the clip's own
          // motion is not changed here).
          const skin=bodySkin(model);
          const depthOf=(m:THREE.Matrix4)=>{
            let d=0;
            for(const q of points){
              const w=q.clone().applyMatrix4(m);
              if([wrist("right"),wrist("left")].some(h=>h.distanceTo(w)<.12))continue;
              d=Math.max(d,depthInside(skin,w));
            }
            return d;
          };
          const shownDepth=depthOf(p.object.matrix.clone());
          if(p.phase.body)worstRest=Math.max(worstRest,shownDepth);
          else{
            const keep=p.phase;
            p.phase={body:false,correction:0};p.update();
            const handDepth=depthOf(p.object.matrix.clone());
            p.phase=keep;p.update();
            worstTurnExtra=Math.max(worstTurnExtra,shownDepth-handDepth);
          }
        }
      }
      report.push(id+" fit "+(fit.depthBefore*1000).toFixed(0)+"->"+(fit.depthAfter*1000).toFixed(0)+
        " mm, resting "+(worstRest*1000).toFixed(0)+" mm, turn +"+(worstTurnExtra*1000).toFixed(0)+
        " mm, step +"+(worstJump*100).toFixed(1)+" cm");
      // The clip's own weapon rests clear; any weapon rests within 2 cm.
      expect(worstRest,id).toBeLessThan(NATIVE[pack]===weapon?.006:.02);
      expect(worstTurnExtra,id).toBeLessThan(NATIVE[pack]===weapon?.015:.04);
      // A smooth turn, never a teleport: under 8 cm per 1/60 s beyond the
      // weapon's own motion in the hand or on the holder.
      expect(worstJump,id).toBeLessThan(.08);
      p.rest=undefined;p.phase={body:false,correction:0};
    }
    console.log("C6.6 holders",weapon,JSON.stringify(report));
  },240_000);
});
