import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {describe,expect,it} from "vitest";
import {createAnatomyPreset,validateAnimationClip} from "../packages/character-core/src/index";
import {isFullBodyStudioAnimation,loadBakedStudioAnimation}
  from "../apps/web/src/studio/StudioAnimationLibrary";
import {catalogEntry} from "../apps/web/src/studio/StudioAnimationCatalog";
import catalog from "../assets/animations/sources/kevin-free-variants-v1.json";
import manifest from "../assets/animations/library/variants/manifest.json";

/** C6.5 motion variety (library/variants), baked in CI by the Kevin bake
 * workflow (--stage C6.5V) and committed after review. */
const dir="assets/animations/library/variants/";
const graph=createAnatomyPreset({archetype:"human"});
const hash=(path:string)=>createHash("sha256").update(readFileSync(path)).digest("hex");
const expected=catalog.packs.flatMap(p=>p.clips);

describe("C6.5 motion variety",()=>{
  it("ships every catalogued clip with pinned hashes",()=>{
    expect(manifest.kind).toBe("c6.5-kevin-variants");
    expect(expected).toHaveLength(46);
    const entries=manifest.families.flatMap(f=>f.entries);
    expect(entries.map(e=>e.id).sort()).toEqual(expected.map(c=>c.id).sort());
    for(const family of manifest.families){
      expect(catalog.packs.find(p=>p.id===family.pack)?.archiveSha256).toBe(family.archiveSha256);
      for(const entry of family.entries)
        expect(hash(dir+entry.id+".clip.json"),entry.id).toBe(entry.bakeSha256);
    }
  });
  it("are full-body Studio clips with product labels that name no source or sex",()=>{
    for(const info of expected){
      const clip=loadBakedStudioAnimation(info.id,graph);
      validateAnimationClip(clip,graph);
      expect(clip.source.revision).toBe("human-free-variants-v1");
      expect(clip.rootTrajectory?.behavior).toBe(info.behavior);
      expect(isFullBodyStudioAnimation(info.id)).toBe(true);
      const entry=catalogEntry(info.id)!;
      expect(entry.label).toBe(info.label);
      expect(entry.label).not.toMatch(/kevin|female|male|woman|man\b/i);
    }
  });
});
