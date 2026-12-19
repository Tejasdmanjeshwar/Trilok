import {describe,expect,it} from "vitest";
import {readFileSync} from "node:fs";
import type {AnimationClipV1} from "../packages/character-core/src/animation";
import {blendedSway,cyclicRootOffset,fromTurnedHips} from "../apps/web/src/actors/LocomotionSway";
import {travelInTurnedHips} from "../apps/web/src/actors/PoseLayers";
import {LAB_CLIPS,LAB_LOCOMOTION_SETS} from "../apps/web/src/actors/SkinnedWarriorMotions";

const clip=(id:string):AnimationClipV1=>JSON.parse(readFileSync(
  "assets/animations/library/"+LAB_CLIPS[id]!.file+".clip.json","utf8")) as AnimationClipV1;

/** F batch: the walk's own hip sway on steady travel (LocomotionSway). */
describe("F batch locomotion sway",()=>{
  it("is the clip's hip path less its mean travel: zero at the cycle's ends, never drifting",()=>{
    for(const sets of Object.values(LAB_LOCOMOTION_SETS))for(const dirs of sets)for(const ids of Object.values(dirs)){
      for(const id of [ids.walk,ids.run].filter(Boolean) as string[]){
        const c=clip(id),d=c.durationSeconds;
        for(const t of [0,d]){
          const o=cyclicRootOffset(c,t,1);
          expect(Math.abs(o.left)+Math.abs(o.forward),id+" at "+t).toBeLessThan(1e-9);
        }
        // Inside the cycle it is the clip's own rhythm: present, and small
        // against the cycle's travel (a sway, not a second walk).
        let peak=0;
        for(let i=1;i<40;i++){const o=cyclicRootOffset(c,d*i/40,1);peak=Math.max(peak,Math.hypot(o.left,o.forward));}
        // In hip heights (owner, 19 Dec: the RPG Character's source is a
        // 1.33 m-hip figure; the Mixamo ones are about 1 m).
        const hips=c.rootTrajectory!.sourceHipHeightMeters!;
        expect(peak/hips,id).toBeGreaterThan(.002);
        expect(peak/hips,id).toBeLessThan(.25);
      }
    }
  });
  it("measures the axe forward walk's sway: about 5 cm either side (source)", ()=>{
    const c=clip("axe-walk-forward"),d=c.durationSeconds;
    let lo=Infinity,hi=-Infinity;
    for(let i=0;i<=60;i++){const l=cyclicRootOffset(c,d*i/60,1).left;lo=Math.min(lo,l);hi=Math.max(hi,l);}
    expect(hi-lo).toBeGreaterThan(.07);
    expect(hi-lo).toBeLessThan(.12);
  });
  it("scales with the body and blends by weight",()=>{
    const a=clip("axe-walk-forward"),b=clip("axe-walk-left");
    const t=.4;
    const oa=cyclicRootOffset(a,t,1),ob=cyclicRootOffset(b,t,1);
    const two=cyclicRootOffset(a,t,2);
    expect(two.left).toBeCloseTo(oa.left*2,9);expect(two.forward).toBeCloseTo(oa.forward*2,9);
    const mix=blendedSway([{clip:a,seconds:t,weight:.25},{clip:b,seconds:t,weight:.75}],()=>1);
    expect(mix.left).toBeCloseTo(oa.left*.25+ob.left*.75,9);
    expect(mix.forward).toBeCloseTo(oa.forward*.25+ob.forward*.75,9);
  });
  it("brings the turned hips' frame back to the body's (the inverse of travelInTurnedHips)",()=>{
    for(const yaw of [0,.4,-1.2,2.5]){
      const h=travelInTurnedHips(.7,-.3,yaw),b=fromTurnedHips(h.forward,h.left,yaw);
      expect(b.forward).toBeCloseTo(.7,9);expect(b.left).toBeCloseTo(-.3,9);
    }
  });
});
