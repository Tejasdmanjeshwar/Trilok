import {describe,it,expect} from "vitest";
import {STUDIO_VIEWS,STUDIO_FRAMING_REFERENCE_STATURE,STUDIO_FRAMING_HEADROOM,fitStudioView,
  studioFramingScale,type StudioView} from "../apps/web/src/studio/StudioPresentation";

const views=Object.keys(STUDIO_VIEWS) as StudioView[];
const H=STUDIO_FRAMING_HEADROOM;

describe("Studio body-fitted view framing",()=>{
  it("uses the preset plus headroom up to the reference stature",()=>{
    expect(H).toBeGreaterThan(1);
    for(const stature of [1.45,1.7,STUDIO_FRAMING_REFERENCE_STATURE])
      for(const view of views){
        const fitted=fitStudioView(view,stature);
        expect(fitted.scale).toBe(H);
        fitted.position.forEach((v,i)=>expect(v).toBeCloseTo(STUDIO_VIEWS[view].position[i]!*H,12));
        fitted.target.forEach((v,i)=>expect(v).toBeCloseTo(STUDIO_VIEWS[view].target[i]!*H,12));
      }
  });
  it("scales taller bodies uniformly about the floor, preserving view angles",()=>{
    const stature=STUDIO_FRAMING_REFERENCE_STATURE*1.43;
    for(const view of views){
      const preset=STUDIO_VIEWS[view];
      const fitted=fitStudioView(view,stature);
      const s=H*1.43;
      expect(fitted.scale).toBeCloseTo(s,12);
      const offset=(p:readonly number[],t:readonly number[])=>p.map((v,i)=>v-t[i]!);
      const before=offset(preset.position,preset.target);
      const after=offset(fitted.position,fitted.target);
      after.forEach((v,i)=>expect(v).toBeCloseTo(before[i]!*s,12));
    }
  });
  it("falls back to the headroom-only framing for missing or invalid stature",()=>{
    for(const value of [0,-1,Number.NaN,Number.POSITIVE_INFINITY])
      expect(studioFramingScale(value)).toBe(H);
  });
});
