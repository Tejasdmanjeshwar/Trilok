import {describe,expect,it} from "vitest";
import {createSkinningSpike} from "../apps/web/src/characters/geometry/SkinningSpike";
import {GroundedFootContacts} from "../apps/web/src/studio/GroundedFootContacts";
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
  it("does not translate the actor and keeps a one-time static support anchor",()=>{
    const spike=createSkinningSpike();
    const root=spike.character.root;
    const before=root.position.clone();
    const contacts=new GroundedFootContacts(spike.character,
      createStudioTerrainSurface("incline"));
    try{
      const first=contacts.applyStaticIdleTerrain(1/60);
      const anchors=contacts.contactSnapshots()
        .filter(foot=>foot.planted).map(foot=>foot.worldAnchor);
      for(let n=0;n<12;n++){
        const current=contacts.applyStaticIdleTerrain(1/60);
        expect(Number.isFinite(current.maxAnchorSlipMeters)).toBe(true);
        expect(contacts.contactSnapshots().filter(foot=>foot.planted)
          .map(foot=>foot.worldAnchor)).toEqual(anchors);
        expect(root.position).toEqual(before);
      }
      expect(first.plantedFeet).toBeGreaterThanOrEqual(0);
    }finally{contacts.dispose();spike.dispose();}
  });
});
