import {describe,expect,it} from "vitest";
import {createHash} from "node:crypto";
import {readFileSync} from "node:fs";
import {createAnatomyPreset,validateAnimationClip} from "../packages/character-core/src/index";
import {STUDIO_ANIMATIONS,ensureStudioAnimation,isFullBodyStudioAnimation,isStudioAnimationReady,
  loadBakedStudioAnimation,studioClipEvents,studioClipSourceGrip} from "../apps/web/src/studio/StudioAnimationLibrary";
import {catalogEntry} from "../apps/web/src/studio/StudioAnimationCatalog";
import {optionCategory} from "../apps/web/src/studio/StudioPoseWorkspace";
import {ANCHOR_MAX_METERS,DEFAULT_LIMB_LENGTH_METERS,MAX_DRAW_LIMB_LENGTHS,ON_STRING_MAX_DEGREES} from "../apps/web/src/studio/BowDrawLimits";
import catalog from "../assets/animations/sources/mixamo-packs-v1.json";

const graph=createAnatomyPreset({archetype:"human"});
const dir="assets/animations/library/mixamo-packs/";
type Entry={id:string;productId:string;label:string;category:string;playback:"loop"|"once";
  events:{kind:string;at:number}[];bakeSha256:string;sourceSha256:string;
  maxWorldOrientationResidualDegrees:number};
const manifests=catalog.packs.map(pack=>({pack,manifest:JSON.parse(
  readFileSync(dir+pack.id+"/manifest.json","utf8")) as {pack:string;revision:string;entries:Entry[]}}));

describe("C6.6 Mixamo packs",()=>{
  it("bakes every catalogued clip once, hash-pinned, within the retarget residual",()=>{
    expect(catalog.sourceCommitted).toBe(false);
    const all=new Set<string>();
    for(const {pack,manifest} of manifests){
      expect(manifest.pack).toBe(pack.id);
      expect(manifest.revision).toBe("mixamo-packs-v1");
      expect(manifest.entries.map(e=>e.id)).toEqual(pack.clips.map(c=>c.id));
      for(const entry of manifest.entries){
        expect(all.has(entry.id),entry.id).toBe(false);all.add(entry.id);
        const bytes=readFileSync(dir+pack.id+"/"+entry.id+".clip.json");
        expect(createHash("sha256").update(bytes).digest("hex"),entry.id).toBe(entry.bakeSha256);
        expect(entry.maxWorldOrientationResidualDegrees,entry.id).toBeLessThanOrEqual(.01);
        const source=pack.clips.find(c=>c.id===entry.id)!;
        expect(entry.sourceSha256).toBe(source.sourceSha256);
        expect(entry.playback).toBe(source.behavior==="loop"?"loop":"once");
      }
    }
    // 272 + the knockdown & get-up pack (owner, 19 Dec: 20 clips) + the RPG
    // Character pack (owner, 19-20 Dec: 55 unarmed clips, the later release
    // first, and its 47-clip two-handed sword set).
    expect(all.size).toBe(394);
  });
  it("lists each clip under its pack chip with a product name",()=>{
    const listed=new Set(STUDIO_ANIMATIONS.map(a=>a.id));
    for(const {pack,manifest} of manifests)for(const entry of manifest.entries){
      expect(listed.has(entry.id),entry.id).toBe(true);
      expect(isFullBodyStudioAnimation(entry.id),entry.id).toBe(true);
      const found=catalogEntry(entry.id)!;
      expect(found.productId).toBe(entry.productId);
      expect(found.label).toBe(entry.label);
      expect(found.library).toBe(pack.id);
      expect(optionCategory(entry.id)).toBe(pack.id);
    }
    expect(STUDIO_ANIMATIONS.at(-1)?.id).toBe("locomotion-preview");
  });
  it("marks one-shot attacks and spells with ordered wind-up, strike or release and recover, and draws and sheathes with a swap",()=>{
    for(const {manifest} of manifests)for(const entry of manifest.entries){
      const events=studioClipEvents(entry.id);
      if(entry.playback==="once"&&(entry.category==="attack"||entry.category==="spell")){
        expect(events.map(e=>e.kind),entry.id).toEqual(
          ["windup",entry.category==="attack"?"strike":"release","recover"]);
        for(let i=1;i<events.length;i++)expect(events[i]!.at).toBeGreaterThanOrEqual(events[i-1]!.at);
      }else if((entry as {archery?:unknown}).archery)
        expect(events.map(e=>e.kind),entry.id).toEqual(entry.id==="longbow-aim-recoil"?["nock","release"]:["nock"]);
      else if((entry as {holder?:unknown}).holder)expect(events.map(e=>e.kind),entry.id).toEqual(["swap"]);
      else expect(events,entry.id).toEqual([]);
    }
  });
  it("measures the longbow aim clips' draw on the target body within the bow's limits",()=>{
    type Archery={kind:string;drawnFrames:number;releaseSeconds:number|null;maxDrawHandOffForearmDegrees:number;
      drawMeters:[number,number];maxAnchorMeters:number};
    const drawn=new Set(catalog.packs.flatMap(p=>p.clips).filter(c=>(c as {archery?:string}).archery==="drawn").map(c=>c.id));
    expect([...drawn].sort()).toEqual(["longbow-aim-overdraw","longbow-aim-recoil","longbow-aim-walk-back",
      "longbow-aim-walk-forward","longbow-aim-walk-left","longbow-aim-walk-right"]);
    // A clip that repeats the archery source clip is not baked twice.
    expect(catalog.packs.some(p=>p.clips.some(c=>c.id==="longbow-draw-arrow"))).toBe(false);
    for(const {manifest} of manifests)for(const entry of manifest.entries){
      const a=(entry as {archery?:Archery}).archery;
      expect(!!a,entry.id).toBe(drawn.has(entry.id));
      if(!a)continue;
      expect(a.kind).toBe("drawn");
      expect(a.drawnFrames).toBeGreaterThan(0);
      expect(a.maxDrawHandOffForearmDegrees,entry.id).toBeLessThanOrEqual(ON_STRING_MAX_DEGREES);
      expect(a.drawMeters[1],entry.id).toBeLessThanOrEqual(MAX_DRAW_LIMB_LENGTHS*DEFAULT_LIMB_LENGTH_METERS);
      expect(a.maxAnchorMeters,entry.id).toBeLessThanOrEqual(ANCHOR_MAX_METERS);
      expect(a.releaseSeconds!==null,entry.id).toBe(entry.id==="longbow-aim-recoil");
    }
  });
  it("loads a pack clip on demand as a locked full-body clip with its hip path",async()=>{
    for(const id of ["greatsword-slash-1","sword-shield-block-idle","axe-walk-forward"]){
      expect(()=>loadBakedStudioAnimation(id,graph)).toThrow(/not loaded/);
      expect(isStudioAnimationReady(id)).toBe(false);
      await ensureStudioAnimation(id);
      expect(isStudioAnimationReady(id)).toBe(true);
      const clip=loadBakedStudioAnimation(catalogEntry(id)!.productId,graph);
      validateAnimationClip(clip,graph);
      expect(clip.id).toBe(id);
      expect(clip.rootMotion).toBe("locked");
      expect(clip.tracks.some(t=>t.channel==="translation")).toBe(false);
      expect(clip.rootTrajectory?.behavior).toBe(id==="greatsword-slash-1"?"one_shot":"loop");
    }
    // Bundled clips need nothing.
    await ensureStudioAnimation("human-kevin-idle");
    expect(isStudioAnimationReady("human-kevin-idle")).toBe(true);
  });
  it("measures how the source held its weapon from the two-handed pack",()=>{
    const grip=(manifests.find(m=>m.pack.id==="greatsword")!.manifest as unknown as {grip:{
      framesUsed:number;spreadDegrees:{right:number;left:number};handGapMeters:number;
      rightHandUpperShare:number;handleLeftToRightInWrist:{right:number[];left:number[]}}}).grip;
    expect(grip.framesUsed).toBeGreaterThan(500);
    expect(grip.spreadDegrees.right).toBeLessThan(15);
    expect(grip.spreadDegrees.left).toBeLessThan(15);
    expect(grip.handGapMeters).toBeGreaterThan(.08);
    expect(grip.rightHandUpperShare).toBeGreaterThan(.8);
    for(const v of Object.values(grip.handleLeftToRightInWrist))
      expect(Math.hypot(...v)).toBeCloseTo(1,5);
    // Every Mixamo pack clip shares it; other clips use the fist line.
    expect(studioClipSourceGrip("sword-shield-attack-1")).toEqual(grip);
    expect(studioClipSourceGrip("human-kevin-idle")).toBeUndefined();
  });
});
