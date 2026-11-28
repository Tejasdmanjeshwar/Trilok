import {describe,it,expect} from "vitest";
import {STUDIO_VIEWS,STUDIO_FRAMING_REFERENCE_STATURE,fitStudioView,studioFramingScale,
  type StudioView} from "../apps/web/src/studio/StudioPresentation";

const views=Object.keys(STUDIO_VIEWS) as StudioView[];

describe("Studio body-fitted view framing",()=>{
  it("keeps the exact preset framing up to the reference stature",()=>{
    for(const stature of [1.5,1.7,STUDIO_FRAMING_REFERENCE_STATURE])
      for(const view of views){
        const fitted=fitStudioView(view,stature);
        expect(fitted.scale).toBe(1);
        expect(fitted.position).toEqual([...STUDIO_VIEWS[view].position]);
        expect(fitted.target).toEqual([...STUDIO_VIEWS[view].target]);
      }
  });
  it("scales taller bodies uniformly about the floor, preserving view angles",()=>{
    const stature=STUDIO_FRAMING_REFERENCE_STATURE*1.2;
    for(const view of views){
      const preset=STUDIO_VIEWS[view];
      const fitted=fitStudioView(view,stature);
      expect(fitted.scale).toBeCloseTo(1.2,12);
      const offset=(p:readonly number[],t:readonly number[])=>p.map((v,i)=>v-t[i]!);
      const before=offset(preset.position,preset.target);
      const after=offset(fitted.position,fitted.target);
      after.forEach((v,i)=>expect(v).toBeCloseTo(before[i]!*1.2,12));
      expect(fitted.target[1]).toBeCloseTo(preset.target[1]*1.2,12);
    }
  });
  it("falls back to the preset for missing or invalid stature",()=>{
    for(const value of [0,-1,Number.NaN,Number.POSITIVE_INFINITY])
      expect(studioFramingScale(value)).toBe(1);
  });
});
