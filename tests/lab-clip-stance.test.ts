import {describe,expect,it} from "vitest";
import {readFileSync} from "node:fs";
import * as THREE from "three";
import {bindTemplateToSemanticRig,parseAnatomicalOBJ} from "../apps/web/src/characters/geometry/AnatomicalTemplate";
import {StudioPosePreview} from "../apps/web/src/studio/StudioPosePreview";
import {createAnimationSampler,type AnimationClipV1} from "../packages/character-core/src/animation";
import {LabFootLock} from "../apps/web/src/actors/LabFootLock";
import {CLIP_STANCE,clipStance,LabLocomotion,LOCOMOTION_SWEEP_SAMPLES,type LocomotionClip} from "../apps/web/src/actors/LabLocomotion";
import {clipTravel} from "../apps/web/src/actors/LocomotionSway";
import {LAB_CLIPS,LAB_LOCOMOTION_SETS} from "../apps/web/src/actors/SkinnedWarriorMotions";
import {clipForward,clipLateral,travelScale} from "../apps/web/src/actors/LabRootMotion";

/** F batch: the foot lock follows each walk's own stance (clipStance). */
describe("F batch clip stance",()=>{
  const A="apps/web/public/anatomy/";
  const human=bindTemplateToSemanticRig(parseAnatomicalOBJ(readFileSync(A+"makehuman-base.obj","utf8"),{includeGroups:["body"]}),
    {rig:JSON.parse(readFileSync(A+"makehuman-default.mhskel","utf8")),weights:JSON.parse(readFileSync(A+"makehuman-default_weights.mhw","utf8"))});
  const pose=new StudioPosePreview({human,sourceJawOpeningRadians:0} as never);
  const g=human.spike.graph,body=human.spike.character.root;
  const bone=(r:string)=>human.spike.bones.get(g.joints.find(j=>j.role===r)!.id)!;
  pose.applyAnimationSamples([]);body.updateWorldMatrix(true,true);
  const hip=bone("hip_left").getWorldPosition(new THREE.Vector3()).y;
  const lock=new LabFootLock(bone);
  const stanceOf=(id:string)=>{
    const clip=JSON.parse(readFileSync("assets/animations/library/"+LAB_CLIPS[id]!.file+".clip.json","utf8")) as AnimationClipV1;
    const s=createAnimationSampler(clip,g),d=clip.durationSeconds,n=LOCOMOTION_SWEEP_SAMPLES;
    const soles:Record<string,{x:number;y:number;z:number}[]>={};
    for(let i=0;i<n;i++){
      pose.applyAnimationSamples(s.sample(d*i/n) as never);body.updateWorldMatrix(true,true);
      for(const [k,v] of Object.entries(lock.soleContacts())){const p=body.worldToLocal(v);(soles[k]??=[]).push({x:p.x,y:p.y,z:p.z});}
    }
    const speed=Math.hypot(clipForward(clip,d),clipLateral(clip,d))/d*travelScale(clip,hip);
    return {stance:clipStance(soles,d/n,clipTravel(clip,hip),speed),clip,speed};
  };
  const walks=[...new Set(Object.values(LAB_LOCOMOTION_SETS).flatMap(sets=>sets.flatMap(dirs=>Object.values(dirs).map(e=>e.walk))))];
  it("every Lab walk plants each foot for part of its cycle, and lifts it for the rest",()=>{
    const shares:string[]=[];
    for(const id of walks){
      const {stance,speed}=stanceOf(id);
      for(const side of ["left","right"] as const){
        const st=stance[side],down=st.filter(Boolean).length/st.length;
        shares.push(id+" "+side[0]+" "+Math.round(down*100)+"%");
        expect(down,id+" "+side).toBeGreaterThan(.2);
        expect(down,id+" "+side).toBeLessThan(.85);
      }
      // Never both feet in the air at a walk.
      const n=stance.left.length;
      let air=0;for(let i=0;i<n;i++)if(!stance.left[i]&&!stance.right[i])air++;
      // Movement rework (owner, 18 Dec): never, at a walk's speed (the lower
      // foot carries the body through the handover; it was up to 20%, and
      // the unheld supporting foot slid in game).
      if(speed<CLIP_STANCE.flightAboveMps)expect(air,id+" airborne").toBe(0);
      else expect(air/n,id+" airborne").toBeLessThan(.2);
    }
    console.log("CLIP_STANCE",shares.join(", "));
  });
  it("the blend reports the stance of the clip shown, at its phase",()=>{
    const {stance}=stanceOf("axe-walk-forward");
    const n=stance.left.length;
    const clip=(direction:LocomotionClip["direction"]):LocomotionClip=>({id:direction,direction,gait:"walk",speed:1,durationSeconds:1,leftContact:0,
      ...(direction==="forward"?{stance}:{})});
    const loco=new LabLocomotion([clip("forward"),clip("back"),clip("left"),clip("right")]);
    let agree=0;
    loco.step(.5/n,1,0);   // sample mid-bin from here on
    for(let i=0;i<n;i++){
      const s=loco.step(1/n,1,0);
      // The phase advanced by 1/n before sampling.
      const k=(i+1)%n;
      if(!!s.stance&&(s.stance.left>=.5)===stance.left[k]&&(s.stance.right>=.5)===stance.right[k])agree++;
    }
    expect(agree).toBe(n);
  });
});
