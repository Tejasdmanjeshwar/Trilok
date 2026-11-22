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
  twoHandContactErrorMeters:number|null;
  twoHandOrientationErrorDegrees:number|null;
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
async function capture(page:Page,seconds?:number):Promise<Snapshot>{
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
            !Number.isFinite(skin.maximumPenetrationMeters)){
            failures.push(`${morph} ${clip} @${fraction}: invalid real skinned contact report`);
          }else{
            // C5's real-skin interference tolerance is 3 mm; this
            // acceptance test must not pass visibly penetrating props.
            // At least thumb/index support is required for a credible grip;
            // this is a conservative sampled-surface proxy, not final art QC.
            if(skin.maximumPenetrationMeters>.003)
              failures.push(`${morph} ${clip} @${fraction}: ${(skin.maximumPenetrationMeters*1000).toFixed(1)} mm skin penetration (>3 mm)`);
            if(skin.supportedDigits<2)
              failures.push(`${morph} ${clip} @${fraction}: only ${skin.supportedDigits} supported digits (<2)`);
          }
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
  // Exercise LIVE crossfades and loop playback separately from forced
  // source-time snapshots. A seek-based capture intentionally clears the
  // 250ms transition; it must not be mistaken for transition evidence.
  const transitions:Array<{
    from:string;to:string;elapsedMs:number;observation:Snapshot;
  }>=[];
  if(morphs.includes("default")){
    await selector.selectOption("melee-combat-idle-1h");
    const playback=page.locator("#studio-animation-play");
    if(await playback.innerText()==="Play")await playback.click();
    for(const [from,to] of [
      ["melee-combat-idle-1h","melee-sword-shield-ready"],
      ["melee-sword-shield-ready","melee-combat-idle-2h"],
      ["melee-combat-idle-2h","melee-weapon-hold-2h"],
      ["throwing-spear-hold","throwing-boomerang-hold"],
      ["archer-bow-idle-01","archer-bow-shot-hold"],
    ] as const){
      await selector.selectOption(from);
      await page.waitForTimeout(300);
      await selector.selectOption(to);
      for(const elapsedMs of [80,170,300]){
        await page.waitForTimeout(elapsedMs===80?80:elapsedMs===170?90:130);
        const observation=await capture(page);
        transitions.push({from,to,elapsedMs,observation});
        if(observation.clipId!==to)
          failures.push(`Transition ${from} → ${to}: active clip differs`);
        const values=[...observation.actorRootPosition,
          ...Object.values(observation.landmarks).flatMap(v=>v??[]),
          ...Object.values(observation.orientations).flatMap(v=>v??[])];
        if(!values.every(Number.isFinite))
          failures.push(`Transition ${from} → ${to} @${elapsedMs}ms: non-finite transform`);
        if(elapsedMs===170){
          await view(page,"three-quarter");
          await page.locator("#studio-viewport canvas").screenshot({
            path:join(output,`transition--${from}--${to}.png`),
          });
        }
      }
    }
    if(await playback.innerText()==="Pause")await playback.click();
  }
  // A previous 23/23 "successful" visual workflow was a false green:
  // every sampled 2H/shaft pose invoked whole-arm C5 fallback. Source clip
  // identity, finite transforms and screenshots alone cannot accept Kevin.
  // Fail closed when the original source contributes ZERO accepted arm frames.
  const sourcePreservation:Record<string,{
    sampledFrames:number;wholeArmFallbackFrames:number;
    minGripGapMeters:number;maxGripGapMeters:number;
    maxContactErrorMeters:number|null;
    maxOrientationErrorDegrees:number|null;
  }>={};
  for(const clip of ["melee-combat-idle-2h","melee-combat-idle-polearm",
    "melee-weapon-hold-2h","melee-weapon-hold-polearm"]){
    const samples=rows.filter(row=>row.clip===clip);
    if(!samples.length)continue;
    const gaps=samples.map(row=>row.snapshot.twoHandSourceGapMeters)
      .filter((value):value is number=>value!==null&&Number.isFinite(value));
    const errors=samples.map(row=>row.snapshot.twoHandContactErrorMeters)
      .filter((value):value is number=>value!==null&&Number.isFinite(value));
    const rotations=samples.map(row=>row.snapshot.twoHandOrientationErrorDegrees)
      .filter((value):value is number=>value!==null&&Number.isFinite(value));
    const fallbackFrames=samples.filter(row=>row.snapshot.c5WholeArmFallback).length;
    sourcePreservation[clip]={
      sampledFrames:samples.length,wholeArmFallbackFrames:fallbackFrames,
      minGripGapMeters:gaps.length?Math.min(...gaps):NaN,
      maxGripGapMeters:gaps.length?Math.max(...gaps):NaN,
      maxContactErrorMeters:errors.length?Math.max(...errors):null,
      maxOrientationErrorDegrees:rotations.length?Math.max(...rotations):null,
    };
    if(gaps.length!==samples.length)
      failures.push(`${clip}: source grip separation metrics missing`);
    // Every documented authored preparation/holding frame must actually
    // preserve source shoulders and elbows; even intermittent fallback
    // introduces arm-pose snapping and must be explicitly reviewed.
    if(fallbackFrames>0)
      failures.push(`${clip}: ${fallbackFrames}/${samples.length} frames replaced by C5 whole-arm fallback; Kevin not visually accepted`);
  }
  writeFileSync(join(output,"baseline-matrix.json"),JSON.stringify({
    testedSha:process.env.GITHUB_SHA??"local",fullMorphology:process.env.C64_FORENSICS_FULL==="1",
    note:"Bone/socket proxies are not skinned grasp/contact acceptance; real skinned surface gaps are approximate sampled vertices, not triangle-complete",
    sourcePreservation,transitions,rows,failures,pageErrors:errors,
  },null,2));
  expect(errors).toEqual([]);
  expect(failures,"C6.4 observed rendering/transform failures").toEqual([]);
});
