import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {describe,expect,it} from "vitest";
import {createAnatomyPreset,validateAnimationClip} from "../packages/character-core/src/index";
import {isFullBodyStudioAnimation,loadBakedStudioAnimation,studioClipEvents}
  from "../apps/web/src/studio/StudioAnimationLibrary";
import {catalogEntry} from "../apps/web/src/studio/StudioAnimationCatalog";
import catalog from "../assets/animations/sources/kevin-free-combat-references-v1.json";
import manifest from "../assets/animations/library/combat-actions/manifest.json";

/** C6.5 Kevin action clips (library/combat-actions), baked in CI by
 * c65-kevin-bake.yml and committed after review. */
const dir="assets/animations/library/combat-actions/";
const graph=createAnatomyPreset({archetype:"human"});
const hash=(path:string)=>createHash("sha256").update(readFileSync(path)).digest("hex");
const expected=catalog.packs.flatMap(p=>p.selectedMaleClips
  .filter(c=>c.stage==="C6.5").map(c=>c.id)).sort();
const entries=manifest.families.flatMap(f=>f.entries);
const REQUIRED:[RegExp,string[]][]=[
  [/^attack\./,["windup","strike","recover"]],
  [/^throw\..*\.release$/,["windup","release","recover"]],
  [/^spell\.cast\./,["windup","release","recover"]],
  [/^bow\.release$/,["release","recover"]],
  [/^bow\.(un)?sheathe/,["swap"]],
];

describe("C6.5 Kevin action clips",()=>{
  it("ship exactly the C6.5 clips with pinned hashes",()=>{
    expect(manifest.kind).toBe("c6.5-kevin-combat-actions");
    // Six actions (Bow · draw was replaced by Bow · arrow from quiver) plus
    // take-from-back / put-on-back for each hand, and the two-handed thrust.
    expect(expected).toHaveLength(11);
    expect(entries.map(e=>e.id).sort()).toEqual(expected);
    for(const family of manifest.families){
      expect(catalog.packs.find(p=>p.id===family.pack)?.archiveSha256).toBe(family.archiveSha256);
      expect(hash(dir+family.profile)).toBe(family.profileSha256);
      for(const entry of family.entries){
        expect(hash(dir+entry.id+".clip.json"),entry.id).toBe(entry.bakeSha256);
        // Archer clips carry Kevin's prop bones in a pinned sidecar.
        const props=(entry as {props?:{propsSha256:string}}).props;
        // (From the batch 12 bake on, which also records Kevin's bow rig.)
        if(entry.id.startsWith("archer-")&&manifest.families.some(f=>"kevinBow" in f)){
          expect(props,entry.id).toBeDefined();
          expect(hash(dir+entry.id+".props.json"),entry.id).toBe(props!.propsSha256);
        }
      }
    }
  });
  it("are locked one-shot full-body clips with a reference-only hip path",()=>{
    for(const entry of entries){
      const clip=loadBakedStudioAnimation(entry.id,graph);
      validateAnimationClip(clip,graph);
      expect(entry.playback).toBe("once");
      expect(clip.rootMotion,entry.id).toBe("locked");
      expect(clip.tracks.some(t=>t.channel==="translation"),entry.id).toBe(false);
      expect(clip.tracks).toHaveLength(49);
      expect(clip.rootTrajectory?.behavior,entry.id).toBe("one_shot");
      expect(clip.source.creator).toBe("kevin-iglesias");
      expect(isFullBodyStudioAnimation(entry.id),entry.id).toBe(true);
    }
  });
  it("carry ordered timing markers with the kinds each action needs",()=>{
    for(const entry of entries){
      const productId=catalogEntry(entry.id)!.productId;
      const kinds=entry.events.map(e=>e.kind);
      const rule=REQUIRED.find(([pattern])=>pattern.test(productId));
      expect(rule,productId).toBeDefined();
      for(const kind of rule![1])expect(kinds,productId).toContain(kind);
      entry.events.forEach((e,i)=>{
        expect(e.at).toBeGreaterThanOrEqual(0);
        expect(e.at).toBeLessThanOrEqual(1);
        if(i)expect(e.at).toBeGreaterThanOrEqual(entry.events[i-1]!.at);
      });
      expect(studioClipEvents(productId)).toEqual(entry.events);
    }
  });
  it("bake the two throws for the left hand as mirrors with the source markers",()=>{
    type Mirrored={id:string;mirrorOf:string;bakeSha256:string;events:{kind:string;at:number}[]};
    const mirrored=manifest.families.flatMap(f=>
      ((f as {mirroredEntries?:Mirrored[]}).mirroredEntries??[]));
    expect(mirrored.map(e=>e.id).sort()).toEqual(
      ["throwing-spear-release-mirrored","throwing-weapon-release-mirrored"]);
    for(const entry of mirrored){
      expect(hash(dir+entry.id+".clip.json"),entry.id).toBe(entry.bakeSha256);
      const source=entries.find(e=>e.id===entry.mirrorOf)!;
      expect(entry.events).toEqual(source.events);
      expect(studioClipEvents(entry.id)).toEqual(entry.events);
      const clip=loadBakedStudioAnimation(entry.id,graph);
      validateAnimationClip(clip,graph);
      expect(clip.rootMotion).toBe("locked");
      expect(isFullBodyStudioAnimation(entry.id)).toBe(true);
    }
  });
});
