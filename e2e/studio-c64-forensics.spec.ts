import {test,expect,type Page} from "@playwright/test";
import {mkdirSync,writeFileSync} from "node:fs";
import {join} from "node:path";

type Snapshot={
  clipId:string;sourceTimeSeconds:number;sourceDurationSeconds:number;
  landmarks:Record<string,number[]|null>;
  orientations:Record<string,number[]|null>;
  actorRootPosition:number[];
  c5WholeArmFallback:boolean;c5WholeArmFallbackCount:number;
  throwingProp:null|{
    originWorldMeters:number[]|null;localYAxisWorld:number[]|null;
    palmJointToPropOriginMeters:number|null;
    axisToAnatomicalHandDegrees:number|null;
    metricKind:string;
    skinnedGrip:{nearestByRegionMeters:Record<string,number>;
      maximumPenetrationMeters:number;supportedDigits:number};
  };
  twoHandSourceGapMeters:number|null;
};
const clips=[
  "melee-combat-idle-1h","melee-combat-idle-2h","melee-combat-idle-polearm",
  "melee-shoulder-carry-01","melee-shoulder-carry-02","melee-weapon-hold-2h",
  "melee-weapon-hold-polearm",
  "archer-bow-idle-01","archer-bow-idle-02","archer-bow-shot-hold",
  "spellcasting-book-right","spellcasting-call-left-load",
  "spellcasting-directional-right-load","spellcasting-enter","spellcasting-exit",
  "spellcasting-idle","spellcasting-omni-load","spellcasting-two-hand-load",
  "throwing-combat-idle","throwing-spear-hold","throwing-weapon-hold",
  "throwing-boomerang-hold","throwing-ball-hold",
] as const;
const output="test-results/studio-c64-forensics";
async function capture(page:Page,seconds:number):Promise<Snapshot>{
  return page.evaluate(seconds=>new Promise<Snapshot>((resolve,reject)=>{
    const on=(event:Event)=>{
      window.removeEventListener("trilok:studio:c64-forensic-result",on);
      resolve((event as CustomEvent<Snapshot>).detail);
    };
    window.addEventListener("trilok:studio:c64-forensic-result",on,{once:true});
    try{window.dispatchEvent(new CustomEvent("trilok:studio:c64-forensic-capture",{detail:{seconds}}));}
    catch(error){window.removeEventListener("trilok:studio:c64-forensic-result",on);reject(error);}
  }),seconds);
}
async function view(page:Page,angle:"front"|"side"|"three-quarter"):Promise<void>{
  await page.locator('[data-section="view"]').click();
  await page.locator('[data-view="'+angle+'"]').click();
  await page.locator('[data-section="pose"]').click();
}
test("C6.4 23 authored clips: rendered baseline, real MakeHuman landmarks and prop-axis matrix",
  async({page},info)=>{
  test.setTimeout(1_800_000);
  const errors:string[]=[];
  page.on("pageerror",error=>errors.push(error.message));
  await page.setViewportSize({width:1100,height:780});
  await page.emulateMedia({reducedMotion:"reduce"});
  await page.goto("/studio/?c64-forensics");
  await expect(page.locator("html")).toHaveAttribute("data-studio-ready","true",
    {timeout:180_000});
  await page.locator('[data-section="pose"]').click();
  const selector=page.locator("#studio-private-upper-clip");
  const actual=await selector.locator("option").evaluateAll(options=>
    options.map(option=>(option as HTMLOptionElement).value).filter(Boolean));
  expect([...actual].sort()).toEqual([...clips,"melee-sword-shield-ready"].sort());
  mkdirSync(output,{recursive:true});
  const rows:Array<{morphology:string;clip:string;fraction:number;snapshot:Snapshot}>=[];
  const failures:string[]=[];
  const morphs=process.env.C64_FORENSICS_FULL==="1"?
    ["default","short","tall","muscular"]:
    ["default"];
  for(const morph of morphs){
    if(morph!=="default"){
      await page.locator('[data-section="body"]').click();
      await page.locator("#studio-preset").selectOption(morph);
      await expect(page.locator("#studio-editor-message")).toBeEmpty({timeout:120_000});
      await page.locator('[data-section="pose"]').click();
    }
    for(const clip of clips){
      await selector.selectOption(clip);
      await expect(page.locator("#studio-upper-mode")).toHaveValue("authored");
      const first=await capture(page,0);
      expect(first.clipId).toBe(clip);
      for(const fraction of [0,.25,.5,.75,1]){
        const sample=fraction===0?first:await capture(page,first.sourceDurationSeconds*fraction);
        rows.push({morphology:morph,clip,fraction,snapshot:sample});
        const values=[...sample.actorRootPosition,...Object.values(sample.landmarks).flatMap(v=>v??[]),
          ...Object.values(sample.orientations).flatMap(v=>v??[])];
        if(!values.every(Number.isFinite))failures.push(`${morph} ${clip} @${fraction}: invalid transform`);
        if(clip.startsWith("throwing-")&&clip!=="throwing-combat-idle"&&!sample.throwingProp)
          failures.push(`${morph} ${clip} @${fraction}: missing visible throwing prop`);
        if(sample.throwingProp){
          const skin=sample.throwingProp.skinnedGrip;
          if(!skin||!Object.values(skin.nearestByRegionMeters).every(Number.isFinite)||
            !Number.isFinite(skin.maximumPenetrationMeters))
            failures.push(`${morph} ${clip} @${fraction}: invalid real skinned contact report`);
        }
        if(fraction===0||fraction===.5||fraction===1){
          for(const angle of ["front","side","three-quarter"] as const){
            await view(page,angle);
            await page.locator("#studio-viewport canvas").screenshot({
              path:join(output,`${morph}--${clip}--${fraction}--${angle}.png`),
            });
          }
        }
      }
    }
    // The extra selection reuses the genuine melee 1H clip, while preserving
    // both C5 equipment attachments. It is not a fabricated 24th animation.
    await selector.selectOption("melee-sword-shield-ready");
    await expect(page.locator("#studio-sword-hand")).toHaveValue("sword-shield-right");
    await expect(page.locator("#studio-upper-mode")).toHaveValue("authored");
    const shield=await capture(page,0);
    expect(shield.clipId).toBe("melee-sword-shield-ready");
    rows.push({morphology:morph,clip:"melee-sword-shield-ready",fraction:0,snapshot:shield});
    for(const angle of ["front","side","three-quarter"] as const){
      await view(page,angle);
      await page.locator("#studio-viewport canvas").screenshot({
        path:join(output,`${morph}--melee-sword-shield-ready--0--${angle}.png`),
      });
    }
  }
  writeFileSync(join(output,"baseline-matrix.json"),JSON.stringify({
    testedSha:process.env.GITHUB_SHA??"local",fullMorphology:process.env.C64_FORENSICS_FULL==="1",
    note:"Bone/socket origin distances are proxies; NOT real posed skin surface contacts or visual acceptance",
    rows,failures,pageErrors:errors,
  },null,2));
  expect(errors).toEqual([]);
  expect(failures,"C6.4 observed rendering/transform failures").toEqual([]);
});
