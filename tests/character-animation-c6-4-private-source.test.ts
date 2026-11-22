import {describe,expect,it} from "vitest";
import {readFileSync} from "node:fs";
import {execFileSync} from "node:child_process";

/** Non-secret CI coverage for private licensed-bake integration. Actual
 * source FBX motion is checked separately, never committed as a test fixture. */
const catalog=JSON.parse(readFileSync(
  "assets/animations/sources/kevin-free-combat-references-v1.json","utf8")) as {
  schemaVersion:number;exposedToBrowser:boolean;
  packs:{id:string;archiveSha256:string;archiveBytes:number;
    animationFbxVersions:number[];
    selectedMaleClips:{id:string;sourceFile:string;stage:string}[]}[];
};
describe("C6.4 Kevin FREE private source pipeline",()=>{
  it("contains 23 traceable licensed holding/preparation references",()=>{
    const expected=[["kevin-free-melee-2",7,7700],["kevin-free-archer-2",3,7300],
      ["kevin-free-spellcasting-2",8,7300],["kevin-free-throwing-2",5,7300]] as const;
    expect(catalog.schemaVersion).toBe(1);
    expect(catalog.exposedToBrowser).toBe(false);
    expect(catalog.packs).toHaveLength(expected.length);
    const ids=new Set<string>();
    for(const [packId,count,version] of expected){
      const pack=catalog.packs.find(p=>p.id===packId)!;
      expect(pack).toBeDefined();
      expect(pack.animationFbxVersions).toEqual([version]);
      expect(pack.archiveSha256).toMatch(/^[0-9a-f]{64}$/);
      expect(pack.archiveBytes).toBeGreaterThan(1e7);
      const selected=pack.selectedMaleClips.filter(c=>c.stage==="C6.4");
      expect(selected).toHaveLength(count);
      for(const clip of selected){
        expect(clip.id).toMatch(/^[a-z0-9-]+$/);
        expect(ids.has(clip.id)).toBe(false);
        ids.add(clip.id);
        expect(clip.sourceFile).toMatch(/\.fbx$/);
        expect(clip.sourceFile).not.toContain("..");
        expect(clip.sourceFile).not.toMatch(/^\//);
      }
    }
    expect(ids.size).toBe(23);
  });
  it("parses the private baker and source bind adapter using the installed Node engine",()=>{
    for(const path of ["scripts/bake-c64-kevin.mjs",
      "scripts/lib/kevin-fbx-source.mjs"]){
      expect(()=>execFileSync(process.execPath,["--check",path],{
        stdio:"pipe",timeout:10_000,
      })).not.toThrow();
    }
  });
  it("keeps licensed motion out of normal browser assets and root-motion authority",()=>{
    const source=readFileSync("scripts/bake-c64-kevin.mjs","utf8");
    expect(source).toContain("archiveSha256");
    expect(source).toContain("browserDistributionApproved:false");
    expect(source).toContain("privateSourceOnly:true");
    expect(source).toContain("normalizeKevinFBXScene");
    expect(source).toContain("createRetargetProfile");
    expect(source).toContain("retargetWorldPose");
    expect(source).toContain('rootMotion:"locked"');
    expect(source).toContain('resolve(root,"apps/web/public")');
    expect(source).toContain('resolve(root,"assets")');
    const library=readFileSync("apps/web/src/studio/StudioAnimationLibrary.ts","utf8");
    expect(library).not.toMatch(/kevin-free-combat-references-v1|bake-c64-kevin/);
  });
});
