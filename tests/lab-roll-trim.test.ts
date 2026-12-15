import {describe,expect,it} from "vitest";
import {readFileSync} from "node:fs";
import type {AnimationClipV1} from "../packages/character-core/src/animation";
import {clipForward,clipTravelFrom} from "../apps/web/src/actors/LabRootMotion";

/** 6c close-out: an escape roll is trimmed to its distance, not stretched
 * (a 1.95 m roll on the whole 3.6 m dive moved the body at 54% of the clip). */
const dive=JSON.parse(readFileSync("assets/animations/library/mixamo-packs/longbow/longbow-dive-forward.clip.json","utf8")) as AnimationClipV1;
describe("6c close-out: the escape roll trimmed to its distance",()=>{
  it("starts into the dive so what is left covers the roll, at the clip's own travel",()=>{
    const fit=clipTravelFrom(dive,1.95,1,.7);
    expect(fit.startSeconds).toBeGreaterThan(.3);
    expect(fit.startSeconds).toBeLessThan(.7);
    expect(fit.meters).toBeCloseTo(1.95,2);
    expect(fit.profile(0)).toBeCloseTo(0,6);
    expect(fit.profile(1)).toBeCloseTo(1,6);
    let last=0;for(let t=0;t<=1;t+=.05){const p=fit.profile(t);expect(p).toBeGreaterThanOrEqual(last-1e-9);last=p;}
  });
  it("scales with the body and never starts past its bound",()=>{
    const small=clipTravelFrom(dive,1.95,.9,.7);
    expect(small.meters).toBeCloseTo(1.95,2);
    const short=clipTravelFrom(dive,.5,1,.7);
    expect(short.startSeconds).toBeCloseTo(.7,6);
    expect(short.meters).toBeCloseTo(clipForward(dive,dive.durationSeconds)-clipForward(dive,.7),6);
  });
  it("plays the whole clip when the roll asks for more than it travels",()=>{
    expect(clipTravelFrom(dive,9,1,.7).startSeconds).toBe(0);
  });
});
