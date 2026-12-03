import {existsSync,readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {describe,expect,it} from "vitest";
import {createAnatomyPreset,validateAnimationClip} from "../packages/character-core/src/index";
import {isFullBodyStudioAnimation,loadBakedStudioAnimation,studioArrowInDrawHand,studioClipEvents}
  from "../apps/web/src/studio/StudioAnimationLibrary";
import {catalogEntry} from "../apps/web/src/studio/StudioAnimationCatalog";
import catalog from "../assets/animations/sources/mixamo-archery-references-v1.json";
import manifest from "../assets/animations/library/archery-actions/manifest.json";

/** C6.5 Bow · arrow from quiver: the owner-supplied archery source clip,
 * baked in CI by c65-archery-bake.yml and committed after review. */
const ID="archer-draw-arrow-from-quiver";
const dir="assets/animations/library/archery-actions/";
const graph=createAnatomyPreset({archetype:"human"});
const hash=(path:string)=>createHash("sha256").update(readFileSync(path)).digest("hex");

describe("C6.5 archery source clip",()=>{
  it("ships the pinned source and bake",()=>{
    const source=catalog.clips[0]!;
    expect(catalog.clips).toHaveLength(1);
    // The raw source is not redistributed: only its hash is kept.
    expect(catalog.sourceCommitted).toBe(false);
    if(existsSync(source.sourceFile))expect(hash(source.sourceFile)).toBe(source.sourceSha256);
    expect(manifest.entries.map(e=>e.id)).toEqual([ID]);
    const entry=manifest.entries[0]!;
    expect(entry.sourceSha256).toBe(source.sourceSha256);
    expect(hash(dir+ID+".clip.json")).toBe(entry.bakeSha256);
    expect(entry.maxWorldOrientationResidualDegrees).toBeLessThan(.01);
  });
  it("is a full-body bow clip with grab before nock, ending at full draw",()=>{
    const clip=loadBakedStudioAnimation(ID,graph);
    validateAnimationClip(clip,graph);
    expect(clip.source).toMatchObject({creator:"mixamo",revision:"archery-source-actions-v1"});
    expect(clip.rootMotion).toBe("locked");
    expect(clip.tracks.some(t=>t.channel==="translation")).toBe(false);
    expect(isFullBodyStudioAnimation(ID)).toBe(true);
    expect(catalogEntry("bow.nock.quiver")?.assetId).toBe(ID);
    expect(catalogEntry("bow.nock.quiver")?.label).toBe("Bow · arrow from quiver");
    const events=studioClipEvents("bow.nock.quiver");
    expect(events.map(e=>e.kind)).toEqual(["grab","nock"]);
    expect(events[0]!.at).toBeGreaterThan(.1);
    expect(events[0]!.at).toBeLessThan(events[1]!.at);
    expect(events[1]!.at).toBeLessThan(.8);
    const arrow=studioArrowInDrawHand(ID)!;
    expect(Math.hypot(...arrow)).toBeCloseTo(1,3);
  });
});
