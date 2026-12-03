import {describe,expect,it} from "vitest";
import {existsSync,readFileSync,readdirSync} from "node:fs";
import {createHash} from "node:crypto";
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
  it("validates complete game-integrated combat inventory whenever baked assets exist",()=>{
    const dir="assets/animations/library/combat";
    expect(existsSync(dir)).toBe(true);
    const expected=catalog.packs.flatMap(p=>p.selectedMaleClips.filter(
      c=>c.stage==="C6.4").map(c=>c.id)).sort();
    // Baked opposite-hand mirrors are checked in tests/animation-mirror.test.ts.
    const actual=readdirSync(dir).filter(f=>f.endsWith(".clip.json")&&!f.endsWith("-mirrored.clip.json"))
      .map(f=>f.slice(0,-".clip.json".length)).sort();
    expect(actual).toEqual(expected);
    const manifest=JSON.parse(readFileSync(dir+"/manifest.json","utf8"));
    expect(manifest.sourcePackCount).toBe(4);
    expect(manifest.mappedJointCount).toBe(49);
    expect(manifest.distinctSourceRetargetProfiles).toBe(2);
    expect(manifest.distribution).toBe("game-integrated-canonical-motion-resources");
    expect(manifest.browserDistributionApproved).toBe(true);
    expect(manifest.standaloneClipExportAllowed).toBe(false);
    const hash=(path:string)=>createHash("sha256").update(
      readFileSync(path)).digest("hex");
    const records=manifest.families.flatMap((family:{
      pack:string;archiveSha256:string;profile:string;profileSha256:string;
      entries:{id:string;bakeSha256:string;sourceSha256:string;keyCount:number}[];
    })=>{
      expect(catalog.packs.find(p=>p.id===family.pack)?.archiveSha256)
        .toBe(family.archiveSha256);
      expect(hash(dir+"/"+family.profile)).toBe(family.profileSha256);
      return family.entries;
    });
    expect(records.map((x:{id:string})=>x.id).sort()).toEqual(expected);
    for(const record of records){
      const id=record.id;
      expect(hash(dir+"/"+id+".clip.json")).toBe(record.bakeSha256);
      const clip=JSON.parse(readFileSync(dir+"/"+id+".clip.json","utf8"));
      expect(clip.id).toBe(id);
      expect(clip.source.creator).toBe("kevin-iglesias");
      expect(clip.source.sha256).toBe(record.sourceSha256);
      // Authored B-hips pose shifts are kept as ONE bounded visual-only
      // pelvis translation track; the actor/world root is never moved.
      expect(["locked","visual_only"]).toContain(clip.rootMotion);
      const rotations=clip.tracks.filter((t:{channel:string})=>t.channel==="rotation");
      const translations=clip.tracks.filter((t:{channel:string})=>t.channel==="translation");
      expect(rotations).toHaveLength(49);
      expect(translations).toHaveLength(clip.rootMotion==="visual_only"?1:0);
      for(const track of translations)
        expect(track.jointId).toBe(clip.rig.rootJointId);
      expect(clip.tracks).toHaveLength(49+translations.length);
      expect(clip.tracks.every((t:{values:unknown[]})=>
        t.values.length===record.keyCount)).toBe(true);
    }
  });
  it("keeps authored equipment defaults source-identified and handedness-safe",()=>{
    const source=readFileSync("apps/web/src/studio/StudioCombatClips.ts","utf8");
    const presets=new Set(catalog.packs.flatMap(pack=>pack.selectedMaleClips
      .filter(clip=>clip.stage==="C6.4").map(clip=>clip.id)));
    for(const clip of ["melee-combat-idle-1h","melee-combat-idle-2h",
      "melee-combat-idle-polearm","archer-bow-idle-01"]){
      expect(presets.has(clip)).toBe(true);
      expect(source).toContain(clip);
    }
    expect(source).toContain("COMBAT_DEFAULT_EQUIPMENT_CLIPS");
    expect(source).toContain('"sword-shield-right":"melee-sword-shield-ready"');
    expect(source).toContain('"melee-sword-shield-ready":"melee-combat-idle-1h"');
    expect(source).not.toMatch(/"longsword-left"\s*:\s*"melee-combat-idle-2h"/);
    // Kevin's archer is right-handed: the bow is in the anatomical left hand.
    expect(source).toContain('"bow-left":"archer-bow-idle-01"');
    expect(source).not.toMatch(/"bow-right"\s*:\s*"archer-bow-idle-01"/);
  });
  it("keeps authored clip transitions canonical and avoids overwriting motion source",()=>{
    const viewport=readFileSync("apps/web/src/studio/StudioViewport.ts","utf8");
    const controls=readFileSync("apps/web/src/studio/main.ts","utf8");
    expect(viewport).toContain("blendStudioVisualRootPose(graph,");
    expect(viewport).toContain("upperClipTransition");
    expect(viewport).toContain("status.loop?next%privateUpperDuration");
    expect(controls).toContain("preferredCombatHoldPreset(hand)");
    expect(controls).toContain("selectingAuthoredEquipment");
  });
  it("composes authored arms before bounded C5 grip fallback on the current frame",()=>{
    const viewport=readFileSync("apps/web/src/studio/StudioViewport.ts","utf8");
    const twoHand=readFileSync("apps/web/src/studio/StudioTwoHandGrip.ts","utf8");
    const bow=readFileSync("apps/web/src/studio/StudioArchery.ts","utf8");
    expect(viewport).toContain("function applyAuthoritativeC5Contact(");
    expect(viewport).toContain("posePreview.applyAnimationSamples(poseSamples)");
    expect(viewport).toContain("posePreview.applyAnimationSamples(corrected)");
    expect(viewport).toContain('const arms=canonicalBodyMask(active.human.spike.graph,"both-arms")');
    expect(viewport).toContain("sword.trySourceAuthoredContact()");
    expect(viewport).toContain("sword.authoredNockGapMeters()");
    expect(viewport).not.toContain('const contact=dual?canonicalBodyMask(graph,"both-arms")');
    expect(twoHand).toContain("trySourceAuthoredContact():boolean");
    expect(twoHand).toContain("this.lastSourceGripGapMeters=state.gap");
    expect(twoHand).toContain("this.lastSourceContactErrorMeters=Math.max(state.leadError,state.offError)");
    expect(twoHand).toContain("this.sourceContactActive=state.valid");
    expect(twoHand).toContain("return state.valid");
    expect(bow).toContain("authoredNockGapMeters():number");
  });
  it("uses bundled Kevin clips automatically with no player file/model upload",()=>{
    const source=readFileSync("apps/web/src/studio/StudioCombatClips.ts","utf8");
    const ui=readFileSync("apps/web/src/studio/main.ts","utf8");
    const viewport=readFileSync("apps/web/src/studio/StudioViewport.ts","utf8");
    expect(source).toContain("const clip=gameClip(resolved)");
    expect(source).toContain("resolveCombatPresetClip(id)");
    expect(source).toContain('assets/animations/library/combat/*.clip.json');
    expect(source).toContain("validatedCombatClip(");
    expect(source).not.toContain("ownerClips");
    expect(source).not.toContain("importOwnerC64Clips");
    expect(source).not.toContain(".local/kevin-c64");
    expect(ui).toContain("All 23 combat, archery, spellcasting and throwing animations are included");
    expect(ui).toContain('id="studio-private-upper-clip"');
    expect(ui).toContain("populateCombatClips()");
    expect(ui).toContain('viewport.selectAnimation("human-idle")');
    expect(ui).toContain("preferredCombatHoldPreset(hand)");
    expect(ui).not.toContain('type="file"');
    expect(ui).not.toContain("ownerC64Files");
    expect(ui).not.toContain("importOwnerC64Clips");
    expect(viewport).not.toContain("importOwnerC64Clips");
    expect(ui).toContain("Weapon-ready pose (procedural)");
    expect(ui).toContain("Authored stance clip");
    expect(ui).toContain("[data-dev-tool]");
  });
  it("parses the private baker and source bind adapter using the installed Node engine",()=>{
    for(const path of ["scripts/bake-c64-kevin.mjs",
      "scripts/lib/kevin-fbx-source.mjs"]){
      expect(()=>execFileSync(process.execPath,["--check",path],{
        stdio:"pipe",timeout:10_000,
      })).not.toThrow();
    }
  });
  it("permits game-integrated combat motion while protecting original sources and root authority",()=>{
    const source=readFileSync("scripts/bake-c64-kevin.mjs","utf8");
    expect(source).toContain("archiveSha256");
    expect(source).toContain("browserDistributionApproved:integrated");
    expect(source).toContain("privateSourceOnly:!integrated");
    expect(source).toContain('standaloneClipExportAllowed:false');
    expect(source).toContain('process.argv.includes("--game-integrated")');
    expect(source).toContain('assets/animations/library/combat');
    expect(source).toContain("normalizeKevinFBXScene");
    expect(source).toContain("createRetargetProfile");
    expect(source).toContain("retargetWorldPose");
    // C6.4 stances keep their visual-only pelvis track; C6.5 actions are
    // locked and carry the hip path only as a reference-only trajectory.
    expect(source).toContain('rootMotion:!actionStage&&pelvisMotion.hasMotion?"visual_only":"locked"');
    expect(source).toContain('if(!actionStage&&pelvisMotion.hasMotion)tracks.push({');
    expect(source).toContain('orientation:"reference-only",behavior:variantStage?input.info.behavior:"one_shot"');
    expect(source).toContain("deriveVisualPelvisOffsets");
    expect(source).toContain("source B-root moves; actor-root semantics need a separate bake");
    expect(source).toContain('resolve(root,"apps/web/public")');
    expect(source).toContain('resolve(root,"assets")');
    const library=readFileSync("apps/web/src/studio/StudioAnimationLibrary.ts","utf8");
    const reference=readFileSync("apps/web/src/studio/StudioCombatClips.ts","utf8");
    const vite=readFileSync("apps/web/vite.config.mjs","utf8");
    expect(library).not.toMatch(/kevin-free-combat-references-v1|bake-c64-kevin/);
    expect(reference).toContain('assets/animations/library/combat/*.clip.json');
    expect(reference).toContain("const clip=gameClip(resolved)");
    expect(reference).toContain("resolveCombatPresetClip(id)");
    expect(vite).not.toContain('existsSync(new URL("../../assets/animations/library/combat/"');
  });
});
