import {describe,expect,it} from "vitest";
import {createAnatomyPreset,createAnimationSampler,sampleAnimationRootTrajectory,
  validateAnimationClip,type AnimationClipV1,type Quat} from "../packages/character-core/src/index";
import {FEINT_ID,FEINT_RETURN_SECONDS,buildFeintClip,feintCommitSeconds,feintReturnWeight}
  from "../apps/web/src/studio/StudioFeint";
import {STUDIO_ANIMATIONS,isFullBodyStudioAnimation,loadBakedStudioAnimation,studioClipEvents,
  studioGroundingWeight}
  from "../apps/web/src/studio/StudioAnimationLibrary";
import {animationLabel,assetIdFor} from "../apps/web/src/studio/StudioAnimationCatalog";
import source from "../assets/animations/library/actions/ual2-sword-regular-a.clip.json";
import actions from "../assets/animations/library/actions/manifest.json";
import swordReady from "../assets/animations/library/combat/melee-combat-idle-1h.clip.json";

const graph=createAnatomyPreset({archetype:"human"});
const light=source as unknown as AnimationClipV1;
const ready=swordReady as unknown as AnimationClipV1;
const markers=actions.entries.find(e=>e.id===light.id)!.events;
const degrees=(a:Quat|undefined,b:Quat|undefined)=>{
  const d=Math.abs(a![0]*b![0]+a![1]*b![1]+a![2]*b![2]+a![3]*b![3]);
  return 2*Math.acos(Math.min(1,d))*180/Math.PI;
};

describe("sword feint built from light 1's wind-up",()=>{
  const build=buildFeintClip(light,markers,ready);
  const {clip,events}=build;
  const commit=feintCommitSeconds(light,markers);
  it("is a valid locked one-shot that stops short of the strike",()=>{
    validateAnimationClip(clip,graph);
    expect(clip.id).toBe(FEINT_ID);
    expect(clip.rootMotion).toBe("locked");
    expect(clip.rootTrajectory?.behavior).toBe("one_shot");
    const strike=markers.find(e=>e.kind==="strike")!.at*light.durationSeconds;
    expect(commit).toBeGreaterThan(0);
    expect(commit).toBeLessThan(strike);
    expect(clip.durationSeconds).toBeCloseTo(commit+FEINT_RETURN_SECONDS,9);
    expect(events).toEqual([{kind:"windup",at:0},{kind:"recover",at:1}]);
  });
  it("plays the authored wind-up exactly, then eases into the sword ready stance",()=>{
    const a=createAnimationSampler(light,graph),b=createAnimationSampler(clip,graph);
    for(let i=0;i<=20;i++){
      const t=commit*i/20,x=a.sample(t),y=b.sample(t);
      x.forEach((joint,j)=>expect(degrees(joint.rotation,y[j]!.rotation),joint.jointId).toBeLessThan(1e-3));
    }
    const stance=createAnimationSampler(ready,graph).sample(0),end=b.sample(clip.durationSeconds);
    for(const joint of end){
      const target=stance.find(s=>s.jointId===joint.jointId)!;
      expect(degrees(joint.rotation,target.rotation),joint.jointId).toBeLessThan(1e-3);
    }
    const hips=sampleAnimationRootTrajectory(clip,clip.durationSeconds)!;
    expect(Math.hypot(...hips.positionMeters)).toBeLessThan(1e-6);
  });
  it("grounds the feet only over the return",()=>{
    expect(feintReturnWeight(build,0)).toBe(0);
    expect(feintReturnWeight(build,commit)).toBe(0);
    expect(feintReturnWeight(build,commit+FEINT_RETURN_SECONDS/2)).toBeCloseTo(.5,9);
    expect(feintReturnWeight(build,clip.durationSeconds)).toBe(1);
    expect(studioGroundingWeight(FEINT_ID,clip.durationSeconds)).toBe(1);
    expect(studioGroundingWeight(light.id,light.durationSeconds)).toBe(0);
  });
  it("is a full-body Studio clip with its own markers and a vendor-free name",()=>{
    expect(STUDIO_ANIMATIONS.some(a=>a.id===FEINT_ID)).toBe(true);
    expect(isFullBodyStudioAnimation(FEINT_ID)).toBe(true);
    expect(assetIdFor("attack.sword.feint")).toBe(FEINT_ID);
    expect(animationLabel(FEINT_ID)).toBe("Sword · feint");
    expect(studioClipEvents("attack.sword.feint")).toEqual(events);
    validateAnimationClip(loadBakedStudioAnimation("attack.sword.feint",graph),graph);
    // The authored source is untouched.
    expect(loadBakedStudioAnimation(light.id,graph)).toEqual(light);
  });
});
