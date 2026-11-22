import {describe,expect,it} from "vitest";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";

type Clip={id:string;sourceFile:string;stage:"C6.4"|"C6.5";role:string};
type Pack={id:string;sourceUrl:string;originalArchive:string;archiveSha256:string;
  archiveBytes:number;documentedAnimationFiles:number;archiveFbxFiles:number;
  animationFbxVersions:number[];selectedMaleClips:Clip[]};
type Catalog={schemaVersion:number;kind:string;status:string;exposedToBrowser:boolean;
  packs:Pack[]};
const file="assets/animations/sources/kevin-free-combat-references-v1.json";
const catalog=JSON.parse(readFileSync(file,"utf8")) as Catalog;

describe("C6.4/C6.5 restricted source reference catalog",()=>{
  it("indexes the four owner-supplied archive identities, without bundling FBX",()=>{
    expect(catalog.schemaVersion).toBe(1);
    expect(catalog.kind).toBe("licensed-source-reference");
    expect(catalog.status).toBe("owner-uploaded-source-reference-only");
    expect(catalog.exposedToBrowser).toBe(false);
    expect(catalog.packs).toHaveLength(4);
    expect(catalog.packs.reduce((sum,pack)=>sum+pack.documentedAnimationFiles,0))
      .toBe(423);
    expect(catalog.packs.reduce((sum,pack)=>sum+pack.selectedMaleClips.length,0))
      .toBe(30);
    for(const pack of catalog.packs){
      expect(pack.sourceUrl).toMatch(/^https:\/\/kevdev\.itch\.io\//);
      expect(pack.archiveSha256).toMatch(/^[a-f0-9]{64}$/);
      expect(pack.archiveBytes).toBeGreaterThan(0);
      expect(pack.archiveFbxFiles).toBeGreaterThan(pack.documentedAnimationFiles);
      expect(pack.animationFbxVersions.every(x=>x===7300||x===7700)).toBe(true);
    }
  });
  it("accepts only immutable source-relative FBX paths and distinct semantic ids",()=>{
    const ids=new Set<string>();
    for(const pack of catalog.packs)for(const clip of pack.selectedMaleClips){
      expect(clip.id).toMatch(/^[a-z0-9-]+$/);
      expect(ids.has(clip.id)).toBe(false);
      ids.add(clip.id);
      expect(clip.sourceFile).toMatch(/\.fbx$/);
      expect(clip.sourceFile).toMatch(/(?:HumanM@|Human@)/);
      expect(clip.sourceFile).not.toMatch(/(^\/|\\|\.\.|[\r\n])/);
      expect(clip.role.length).toBeGreaterThan(0);
      expect(["C6.4","C6.5"]).toContain(clip.stage);
    }
  });
  it("retains provenance without introducing distribution of source keyframes",()=>{
    const raw=readFileSync(file,"utf8");
    expect(raw).not.toContain("timesSeconds");
    expect(raw).not.toContain("values:");
    expect(raw).not.toContain("base64");
    const digest=createHash("sha256").update(raw).digest("hex");
    expect(digest).toMatch(/^[a-f0-9]{64}$/);
  });
});
