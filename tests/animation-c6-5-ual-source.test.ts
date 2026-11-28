import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {describe,expect,it} from "vitest";

/** C6.5 UAL1+UAL2 inputs: the owner-approved selection and the source JSON
 * extracted from the pinned CC0 GLBs must agree clip for clip. */
const read=(path:string)=>readFileSync(path);
const selectionBytes=read("assets/animations/sources/ual-c65-selection-v1.json");
const selection=JSON.parse(selectionBytes.toString("utf8"));
const source=JSON.parse(read("assets/animations/sources/ual-c65-actions-v1.json").toString("utf8"));

describe("C6.5 UAL source inputs",()=>{
  it("pins both packs and the shared UAL1 rig",()=>{
    expect(source.license).toBe("CC0-1.0");
    expect(source.families.ual1.archiveSha256).toBe("cc73fc4e495b82958207316596317a3f40b9fa38065bde1027937452da537724");
    expect(source.families.ual1.glbSha256).toBe("69591853d817488edaa8fd9bf8fc1d821eaeaf789f8627b3cd23b41c4ed67997");
    expect(source.families.ual2.archiveSha256).toBe("4008ea208a604773a2b2177d965f0f5d3195498b5bf838c3f5785d68e95f2a68");
    expect(source.families.ual2.glbSha256).toBe("8cee20ab1bc55130092447e810e26df22dd2803eccc54f52137a7d54d7ab88a8");
    expect(source.sourceArchiveSha256).toBe(source.families.ual1.archiveSha256);
    expect(source.sourceSkin.inverseBindMatrices.length).toBe(source.sourceSkin.jointNames.length);
  });
  it("was extracted from exactly this selection",()=>{
    expect(source.selectionSha256).toBe(createHash("sha256").update(selectionBytes).digest("hex"));
    expect(source.clips.map((c:{id:string})=>c.id))
      .toEqual(selection.clips.map((c:{id:string})=>c.id));
    for(const [i,entry] of selection.clips.entries()){
      const clip=source.clips[i];
      for(const key of ["family","sourceName","folder","playback","root"])
        expect(clip[key],entry.id+" "+key).toBe(entry[key]);
      expect(clip.timesSeconds[0]).toBe(0);
      expect(clip.durationSeconds).toBe(clip.timesSeconds.at(-1));
    }
  });
  it("keeps every selected clip unique and inside the approved policy",()=>{
    const ids=selection.clips.map((c:{id:string})=>c.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.length).toBe(41);
    for(const c of selection.clips){
      expect(["ual1","ual2"]).toContain(c.family);
      expect(["actions","locomotion/traversal"]).toContain(c.folder);
      expect(["loop","once"]).toContain(c.playback);
      expect(c.root).toBe("trajectory");
      // Asset ids name the pack; product labels never do.
      expect(c.id.startsWith(c.family+"-")).toBe(true);
    }
  });
});
