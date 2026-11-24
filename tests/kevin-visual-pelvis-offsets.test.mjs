import {describe,expect,it} from "vitest";
import {
  deriveVisualPelvisOffsets,
  KEVIN_MAX_VISUAL_PELVIS_OFFSET_METERS,
} from "../scripts/lib/kevin-visual-pelvis-offsets.mjs";

describe("Kevin visual pelvis translation preservation",()=>{
  it("preserves full XYZ pelvis displacement relative to the first source key",()=>{
    const result=deriveVisualPelvisOffsets([
      [1,2,3],
      [1.03,1.98,3.02],
      [1.01,2.01,2.99],
    ]);
    expect(result.hasMotion).toBe(true);
    expect(result.offsets[0]).toEqual([0,0,0]);
    expect(result.offsets[1][0]).toBeCloseTo(.03,12);
    expect(result.offsets[1][1]).toBeCloseTo(-.02,12);
    expect(result.offsets[1][2]).toBeCloseTo(.02,12);
    expect(result.offsets[2][0]).toBeCloseTo(.01,12);
    expect(result.offsets[2][1]).toBeCloseTo(.01,12);
    expect(result.offsets[2][2]).toBeCloseTo(-.01,12);
    expect(result.maxDisplacementMeters).toBeCloseTo(Math.hypot(.03,.02,.02),12);
  });

  it("keeps static source holds locked and removes sub-threshold float noise",()=>{
    const result=deriveVisualPelvisOffsets([
      [0,0,0],[.00002,-.00003,.00004],[0,0,0],
    ]);
    expect(result.hasMotion).toBe(false);
    expect(result.offsets).toEqual([[0,0,0],[0,0,0],[0,0,0]]);
  });

  it("rejects non-finite or malformed source positions",()=>{
    expect(()=>deriveVisualPelvisOffsets([[0,0,0],[0,Number.NaN,0]])).toThrow();
    expect(()=>deriveVisualPelvisOffsets([[0,0]])).toThrow();
    expect(()=>deriveVisualPelvisOffsets([[0,0,0]])).toThrow();
  });

  it("fails closed above the canonical 25 cm visual-root bound",()=>{
    expect(KEVIN_MAX_VISUAL_PELVIS_OFFSET_METERS).toBe(.25);
    expect(()=>deriveVisualPelvisOffsets([[0,0,0],[.250001,0,0]])).toThrow(
      /canonical FK limit/,
    );
  });
});
