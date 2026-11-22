import {describe,expect,it} from "vitest";
import {createStudioTerrainSurface,studioTerrainMode}
  from "../apps/web/src/studio/StudioTerrainTestSurface";

describe("C6.3 Studio world-space uneven terrain fixtures",()=>{
  it("defaults safely to flat ground and never substitutes a height for invalid coordinates",()=>{
    expect(studioTerrainMode(null)).toBe("flat");
    expect(studioTerrainMode("unrecognized")).toBe("flat");
    const surface=createStudioTerrainSurface("flat");
    expect(surface.heightAt(-1,1)).toBe(0);
    expect(surface.heightAt(Number.NaN,1)).toBeUndefined();
    expect(()=>createStudioTerrainSurface("invalid" as never)).toThrow();
  });
  it("has reproducible nonflat support heights, in actor-independent world coordinates",()=>{
    for(const mode of ["incline","split","step","irregular"] as const){
      const ground=createStudioTerrainSurface(mode);
      const values=[ground.heightAt(-.3,-.2),ground.heightAt(.3,.2),
        ground.heightAt(-.3,.2),ground.heightAt(.3,-.2)];
      expect(values.every(v=>typeof v==="number"&&Number.isFinite(v))).toBe(true);
      expect(new Set(values).size).toBeGreaterThan(1);
      expect(ground.heightAt(.3,.2)).toBe(ground.heightAt(.3,.2));
    }
    const incline=createStudioTerrainSurface("incline");
    expect(incline.heightAt(.3,0)!-incline.heightAt(-.3,0)!).toBeCloseTo(.066);
    const step=createStudioTerrainSurface("step");
    expect(step.heightAt(0,.2)).toBeCloseTo(.072);
    expect(step.heightAt(0,-.2)).toBe(0);
  });
});
