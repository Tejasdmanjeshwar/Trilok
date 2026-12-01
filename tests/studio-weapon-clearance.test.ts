import {describe,expect,it} from "vitest";
import {readFileSync} from "node:fs";
import {createAnimationSampler,parseAnimationClip} from "../packages/character-core/src/animation";
import {AnatomicalFK} from "../apps/web/src/characters/geometry/AnatomicalFK";
import {bindTemplateToSemanticRig,parseAnatomicalOBJ} from
  "../apps/web/src/characters/geometry/AnatomicalTemplate";
import type {SourceRig,SourceWeights} from
  "../apps/web/src/characters/geometry/OfficialHumanRig";
import {StudioSwordPreview,calibrateGripSpreads,swordGripTargets} from
  "../apps/web/src/studio/StudioWeaponGrip";
import {StudioWeaponClearance} from "../apps/web/src/studio/StudioWeaponClearance";
import type {StudioHumanModel} from "../apps/web/src/studio/StudioHumanModel";

const asset=(file:string)=>readFileSync(
  new URL("../apps/web/public/anatomy/"+file,import.meta.url),"utf8");

describe("body-aware held sword during unarmed full-body clips",()=>{
  it("moves the blade out of the head in Slide · start, cheaply and smoothly",()=>{
    const template=parseAnatomicalOBJ(asset("makehuman-base.obj"),{includeGroups:["body"]});
    const human=bindTemplateToSemanticRig(template,{
      rig:JSON.parse(asset("makehuman-default.mhskel")) as SourceRig,
      weights:JSON.parse(asset("makehuman-default_weights.mhw")) as SourceWeights});
    const rig=human.spike,model={human} as StudioHumanModel;
    const fk=new AnatomicalFK(rig.graph,rig.bones,{jawTipWorldRest:human.jawTipWorldRest,
      forearmSkinBones:rig.forearmSkinBones,shoulderSkinBones:rig.shoulderSkinBones});
    try{
      fk.apply(swordGripTargets(rig.graph,"right",
        calibrateGripSpreads(rig.graph,rig.bones,fk.frames,"right")));
      const sword=new StudioSwordPreview(model,"right");
      const clearance=new StudioWeaponClearance(model,"right",fk.frames);
      expect(clearance.capsuleSummary.map(c=>c.name)).toEqual(expect.arrayContaining(
        ["head","neck","chest","abdomen","pelvis","thigh-left","thigh-right"]));
      const clip=parseAnimationClip(readFileSync(
        "assets/animations/library/locomotion/traversal/ual2-slide-start.clip.json","utf8"),rig.graph);
      const sampler=createAnimationSampler(clip,rig.graph);
      const steps=Math.ceil(clip.durationSeconds*60);
      let previousTip:number[]|undefined,maxStep=0;
      for(let i=0;i<=steps;i++){
        fk.applyRestDeltas(sampler.sample(i/60));
        rig.character.root.updateMatrixWorld(true);
        clearance.apply(()=>sword.bladeWorld());
        const tip=sword.bladeWorld()[1].toArray();
        if(previousTip)maxStep=Math.max(maxStep,Math.hypot(...tip.map((v,k)=>v-previousTip![k]!)));
        previousTip=tip;
      }
      const s=clearance.stats;
      expect(s.framesPenetrating,"the unarmed slide does push the blade into the body").toBeGreaterThan(0);
      expect(s.maxPenetrationBeforeMeters).toBeGreaterThan(.05);
      // Inflated by blade radius + margin (2 cm): this is clear of the skin.
      expect(s.maxPenetrationAfterMeters).toBeLessThan(.02);
      expect(s.totalMilliseconds/s.frames).toBeLessThan(5);
      // Rate-limited: the blade tip never jumps more than the clip itself moves it.
      expect(maxStep).toBeLessThan(.25);
    }finally{human.dispose();}
  },120_000);
  it("clears in one frame after a seek instead of easing at the per-frame rate",()=>{
    const template=parseAnatomicalOBJ(asset("makehuman-base.obj"),{includeGroups:["body"]});
    const human=bindTemplateToSemanticRig(template,{
      rig:JSON.parse(asset("makehuman-default.mhskel")) as SourceRig,
      weights:JSON.parse(asset("makehuman-default_weights.mhw")) as SourceWeights});
    const rig=human.spike,model={human} as StudioHumanModel;
    const fk=new AnatomicalFK(rig.graph,rig.bones,{jawTipWorldRest:human.jawTipWorldRest,
      forearmSkinBones:rig.forearmSkinBones,shoulderSkinBones:rig.shoulderSkinBones});
    try{
      fk.apply(swordGripTargets(rig.graph,"right",
        calibrateGripSpreads(rig.graph,rig.bones,fk.frames,"right")));
      const sword=new StudioSwordPreview(model,"right");
      const clearance=new StudioWeaponClearance(model,"right",fk.frames);
      const clip=parseAnimationClip(readFileSync(
        "assets/animations/library/locomotion/traversal/ual2-slide-start.clip.json","utf8"),rig.graph);
      const sampler=createAnimationSampler(clip,rig.graph);
      const show=(t:number)=>{
        fk.applyRestDeltas(sampler.sample(t));
        rig.character.root.updateMatrixWorld(true);
        clearance.apply(()=>sword.bladeWorld());
      };
      show(0);
      // Paused timeline: one seek to the end, then a single frame.
      clearance.reset();
      const before=clearance.stats.maxPenetrationAfterMeters;
      show(clip.durationSeconds);
      expect(clearance.stats.maxPenetrationBeforeMeters,"the end frame does collide").toBeGreaterThan(.05);
      expect(Math.max(before,clearance.stats.maxPenetrationAfterMeters)).toBeLessThan(.02);
    }finally{human.dispose();}
  },120_000);
});
