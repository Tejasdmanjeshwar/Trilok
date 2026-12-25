import {describe,expect,it} from "vitest";
import {readFileSync} from "node:fs";
import * as THREE from "three";
import {bindTemplateToSemanticRig,parseAnatomicalOBJ} from
  "../apps/web/src/characters/geometry/AnatomicalTemplate";
import type {SourceRig,SourceWeights} from "../apps/web/src/characters/geometry/OfficialHumanRig";
import {sampleAnimationTrack,type AnimationClipV1,type SampledJointV1} from "../packages/character-core/src/index";
import {StudioPosePreview} from "../apps/web/src/studio/StudioPosePreview";
import type {StudioHumanModel} from "../apps/web/src/studio/StudioHumanModel";
import {MELEE_PROPS,MELEE_PROP_IDS,StudioMeleePropPreview,type MeleePropId}
  from "../apps/web/src/studio/StudioMeleeProps";
import {fitMeleeHandSocket} from "../apps/web/src/studio/StudioMeleeGrip";
import catalog from "../assets/animations/sources/mixamo-packs-v1.json";

/**
 * C6.6 batch 3b grip solver. Contact is measured on the skinned hand mesh
 * against the handle cylinder, independently of the socket frames the solver
 * uses, so a frame that is wrong in the solver's own terms still fails here.
 */
const source=(name:string)=>readFileSync("apps/web/public/anatomy/"+name,"utf8");
function fixture(){
  const human=bindTemplateToSemanticRig(parseAnatomicalOBJ(source("makehuman-base.obj"),{includeGroups:["body"]}),{
    rig:JSON.parse(source("makehuman-default.mhskel")) as SourceRig,
    weights:JSON.parse(source("makehuman-default_weights.mhw")) as SourceWeights});
  const model={human,sourceJawOpeningRadians:0} as StudioHumanModel;
  return {model,pose:new StudioPosePreview(model)};
}
type Hand="right"|"left";
type Part="thumb"|"index"|"middle"|"ring"|"little"|"palm";
/** Closest skin to the handle surface and deepest skin inside it (m), per
 * digit and the palm, over the handle span, from the posed skinned mesh. */
function skinContact(model:StudioHumanModel,hand:Hand,handle:THREE.Matrix4,radius:number,
  span:readonly [number,number]):Record<Part,{near:number;gap:number;pen:number}>{
  const {mesh,spike}=model.human;
  const inverse=handle.clone().invert();
  const skinIndex=mesh.geometry.getAttribute("skinIndex"),skinWeight=mesh.geometry.getAttribute("skinWeight");
  const bones=(match:(role:string)=>boolean)=>new Set(spike.graph.joints
    .filter(j=>j.id.includes("arm["+hand+",0]")&&match(j.role))
    .map(j=>spike.skeleton.bones.indexOf(spike.bones.get(j.id)!)));
  const parts:Record<Part,Set<number>>={
    thumb:bones(r=>r==="finger_thumb_1"),index:bones(r=>r.startsWith("finger_index_")),
    middle:bones(r=>r.startsWith("finger_middle_")),ring:bones(r=>r.startsWith("finger_ring_")),
    little:bones(r=>r.startsWith("finger_little_")),palm:bones(r=>r==="palm_"+hand)};
  const p=new THREE.Vector3();
  const out={} as Record<Part,{near:number;gap:number;pen:number}>;
  for(const [part,set] of Object.entries(parts) as [Part,Set<number>][]){
    let near=0,gap=Infinity,pen=0;
    for(let i=0;i<skinIndex.count;i++){
      let influence=0;
      for(let k=0;k<4;k++)if(set.has(skinIndex.getComponent(i,k)))influence+=skinWeight.getComponent(i,k);
      if(influence<.5)continue;
      mesh.getVertexPosition(i,p).applyMatrix4(mesh.matrixWorld).applyMatrix4(inverse);
      if(p.y<span[0]||p.y>span[1])continue;
      const r=Math.hypot(p.x,p.z);
      if(r>radius+.05)continue;
      near++;gap=Math.min(gap,Math.abs(r-radius));pen=Math.max(pen,radius-r);
    }
    out[part]={near,gap,pen};
  }
  return out;
}
const GRIP=(JSON.parse(readFileSync("assets/animations/library/mixamo-packs/greatsword/manifest.json","utf8")) as
  {grip:{rightHandUpperShare:number}}).grip;
function clipSamples(clip:AnimationClipV1,t:number):SampledJointV1[]{
  return clip.tracks.filter(tr=>tr.channel==="rotation").map(tr=>({jointId:tr.jointId,
    rotation:sampleAnimationTrack(tr,t) as [number,number,number,number]}));
}

describe("C6.6 melee hand sockets",()=>{
  const {model,pose}=fixture();
  it.each(["right","left"] as const)("closes every %s digit on each handle thickness without entering it",hand=>{
    for(const radius of new Set(MELEE_PROP_IDS.map(id=>MELEE_PROPS[id].handleRadius))){
      pose.applyAnimationSamples([]);
      const socket=fitMeleeHandSocket(model,pose.animationFrames,hand,radius);
      pose.applyAnimationSamples(socket.fingers);
      const handle=socket.palm.matrixWorld.clone().multiply(socket.local);
      const half=socket.widthMeters/2+.01;
      const c=skinContact(model,hand,handle,radius,[-half,half]);
      console.log("C6.6 melee socket",hand,radius,JSON.stringify(Object.fromEntries(Object.entries(c).map(
        ([k,v])=>[k,[v.near,+(v.gap*1000).toFixed(1),+(v.pen*1000).toFixed(1)]]))));
      for(const digit of ["index","middle","ring","little"] as const){
        expect(c[digit].near,digit).toBeGreaterThan(20);
        expect(c[digit].gap,digit+" touches").toBeLessThan(.002);
        expect(c[digit].pen,digit+" stays out").toBeLessThan(.0025);
      }
      expect(c.thumb.gap,"thumb touches").toBeLessThan(.003);
      expect(c.thumb.pen,"thumb stays out").toBeLessThan(.0025);
      expect(c.palm.gap,"palm under the handle").toBeLessThan(.003);
      expect(c.palm.pen).toBeLessThan(.0025);
      // The handle runs across the fingers: the fingers wrap it, so their
      // skin lies on more than half of its circumference.
      expect(socket.widthMeters).toBeGreaterThan(.06);
    }
  });
  it("fits once per hand and thickness for a body shape (cached)",()=>{
    const a=fitMeleeHandSocket(model,pose.animationFrames,"right",.017);
    expect(fitMeleeHandSocket(model,pose.animationFrames,"right",.017)).toBe(a);
  });
});

describe("C6.6 two-handed grip solve over every pack clip",()=>{
  const {model,pose}=fixture();
  const props=new Map<string,StudioMeleePropPreview>();
  const prop=(id:MeleePropId,hand:Hand)=>{
    const key=id+hand;
    if(!props.has(key)){
      pose.applyAnimationSamples([]);
      props.set(key,new StudioMeleePropPreview(model,id,hand,pose.animationFrames));
    }
    return props.get(key)!;
  };
  it.each([["greatsword","right"],["greatsword","left"],["battle-axe","right"],["war-hammer","left"],["gada","right"]] as const)(
    "keeps the %s handle in both fists (%s hand leads) on every key",(id,hand)=>{
      const p=prop(id,hand);
      p.sourceGrip=GRIP;
      const ids=new Set(p.mainFingers.map(f=>f.jointId));
      let frames=0,held=0,worstMeters=0,worstDegrees=0,checked=0;
      const heldByPack=new Map<string,[number,number]>();
      // The hit pack is authored unarmed (a boxer's guard): its arms are
      // never shown with a weapon in hand (LAB_KEEP_ARMS keeps the
      // fighter's own guard over them), so its fists are not held to a handle.
      for(const pack of catalog.packs.filter(x=>x.id!=="hit")){
        for(const entry of pack.clips){
          const clip=JSON.parse(readFileSync("assets/animations/library/mixamo-packs/"+pack.id+"/"+entry.id+".clip.json","utf8")) as AnimationClipV1;
          const times=[...new Set(clip.tracks.flatMap(t=>t.timesSeconds))].sort((a,b)=>a-b);
          times.forEach((t,i)=>{
            const samples=[...clipSamples(clip,t).filter(s=>!ids.has(s.jointId)),...p.mainFingers];
            pose.applyAnimationSamples(samples);
            const solved=p.solve(samples);
            if(solved)pose.applyAnimationSamples(solved);
            p.update();
            frames++;
            const counts=heldByPack.get(pack.id)??[0,0];counts[1]++;
            // Main fist: the prop rides its socket, so the handle is in it.
            expect(p.residual.main.meters).toBeLessThan(1e-6);
            if(p.twoHandShare>.99){
              held++;counts[0]++;
              worstMeters=Math.max(worstMeters,p.residual.off.meters);
              worstDegrees=Math.max(worstDegrees,p.residual.off.degrees);
              // Skin check on a spread of held frames, both hands.
              if(i%12===0){
                checked++;
                for(const side of ["right","left"] as const){
                  const c=skinContact(model,side,p.object.matrix,MELEE_PROPS[id].handleRadius,MELEE_PROPS[id].handle);
                  for(const digit of ["index","middle","ring","little"] as const){
                    expect(c[digit].gap,entry.id+" "+t+" "+side+" "+digit).toBeLessThan(.0035);
                    expect(c[digit].pen,entry.id+" "+t+" "+side+" "+digit).toBeLessThan(.003);
                  }
                }
              }
            }
            heldByPack.set(pack.id,counts);
          });
        }
      }
      console.log("C6.6 grip sweep",id,hand,JSON.stringify({frames,held,checked,
        worstMillimetres:+(worstMeters*1000).toFixed(2),worstDegrees:+worstDegrees.toFixed(2),
        heldShare:Object.fromEntries([...heldByPack].map(([k,[a,b]])=>[k,+(a/b).toFixed(2)]))}));
      expect(frames).toBeGreaterThan(7000);
      expect(checked).toBeGreaterThan(100);
      expect(worstMeters).toBeLessThan(.003);
      expect(worstDegrees).toBeLessThan(1);
      // The two-handed pack holds with both hands nearly throughout.
      const [gs,total]=heldByPack.get("greatsword")!;
      expect(gs/total).toBeGreaterThan(.85);
    },240_000);
  it("keeps a shield hand off a two-handed handle",()=>{
    pose.applyAnimationSamples([]);
    const p=new StudioMeleePropPreview(model,"greatsword","right",pose.animationFrames,{twoHands:false});
    expect(p.otherSocket).toBeUndefined();
    expect(p.solve([])).toBeUndefined();
  });
});
