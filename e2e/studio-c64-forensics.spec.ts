import {test,expect,type Page} from "@playwright/test";
import {mkdirSync,writeFileSync} from "node:fs";
import {join} from "node:path";

/** Bounded source-SHA forensic cases. Every clip writes evidence BEFORE any
 * subsequent clip is attempted. Viewport screenshots do not wait for an
 * actively rendered WebGL canvas to become "stable". */
type Snapshot={
  clipId:string;sourceTimeSeconds:number;sourceDurationSeconds:number;
  landmarks:Record<string,number[]|null>;
  orientations:Record<string,number[]|null>;
  actorRootPosition:number[];
  pelvisWorldPosition:number[]|null;
  actorRootQuaternion:number[];
  actorRootScale:number[];
  sourcePelvisOffsetMeters:number[];
  c5WholeArmFallback:boolean;c5WholeArmFallbackCount:number;
  throwingGripFit?:{source:"authored"|"c5"|null;flexionFactor:number|null;
    attachmentOffsetMeters:number|null;accepted:boolean|null};
  throwingGripFitCandidates?:ReadonlyArray<{source:"authored"|"c5";
    flexionFactor:number;attachmentOffsetMeters:number;contact:{
      nearestByRegionMeters:Record<string,number>;maximumPenetrationMeters:number;
      supportedDigits:number;thumbContact:boolean;
      contactVerticesByRegion:Record<string,number>;
    }}>;
  throwingProp:null|{
    attachmentOffsetMeters:number;originWorldMeters:number[]|null;
    localLongitudinalAxisWorld:number[]|null;
    palmJointToPropOriginMeters:number|null;
    axisToAnatomicalHandDegrees:number|null;metricKind:string;
    skinnedGrip:{nearestByRegionMeters:Record<string,number>;
      maximumPenetrationMeters:number;supportedDigits:number;thumbContact:boolean;
      contactVerticesByRegion:Record<string,number>};
  };
  twoHandCalibration:null|{status:string;sourceSpanMeters:number;
    legalMinMeters:number;legalMaxMeters:number;leadAxisDot:number;offAxisDot:number};
  twoHandSourceGapMeters:number|null;
  twoHandContactErrorMeters:number|null;
  twoHandOrientationErrorDegrees:number|null;
  twoHandBladeUpDot:number|null;
};
const groups=process.env.C64_FORENSICS_THROWING_ONLY==="1"?{
  throwing:["throwing-combat-idle","throwing-spear-hold","throwing-weapon-hold",
    "throwing-boomerang-hold","throwing-ball-hold"],
}:{
  melee:["melee-combat-idle-1h","melee-combat-idle-2h",
    "melee-combat-idle-polearm","melee-shoulder-carry-01",
    "melee-shoulder-carry-02","melee-weapon-hold-2h",
    "melee-weapon-hold-polearm"],
  archery:["archer-bow-idle-01","archer-bow-idle-02","archer-bow-shot-hold"],
  spellcasting:["spellcasting-book-right","spellcasting-call-left-load",
    "spellcasting-directional-right-load","spellcasting-enter",
    "spellcasting-exit","spellcasting-idle","spellcasting-omni-load",
    "spellcasting-two-hand-load"],
  throwing:["throwing-combat-idle","throwing-spear-hold",
    "throwing-weapon-hold","throwing-boomerang-hold","throwing-ball-hold"],
} as const;
type Morph="default"|"short"|"tall"|"muscular";
const morphologies:readonly Morph[]=process.env.C64_FORENSICS_FULL==="1"?
  ["default","short","tall","muscular"]:["default"];
const output="test-results/studio-c64-forensics";
const testedSha=process.env.AUDITED_SOURCE_SHA??process.env.GITHUB_SHA??"local";
async function capture(page:Page,seconds?:number):Promise<Snapshot>{
  return page.evaluate(seconds=>new Promise<Snapshot>((resolve,reject)=>{
    const on=(event:Event)=>{
      window.clearTimeout(timer);
      window.removeEventListener("trilok:studio:c64-forensic-result",on);
      resolve((event as CustomEvent<Snapshot>).detail);
    };
    const timer=window.setTimeout(()=>{
      window.removeEventListener("trilok:studio:c64-forensic-result",on);
      reject(new Error("C6.4 source-skin capture event exceeded 15s"));
    },15_000);
    window.addEventListener("trilok:studio:c64-forensic-result",on,{once:true});
    try{window.dispatchEvent(new CustomEvent("trilok:studio:c64-forensic-capture",{detail:{seconds}}));}
    catch(error){
      window.clearTimeout(timer);
      window.removeEventListener("trilok:studio:c64-forensic-result",on);
      reject(error);
    }
  }),seconds);
}
async function view(page:Page,angle:"front"|"side"|"three-quarter"):Promise<void>{
  await page.locator('[data-section="view"]').click();
  await page.locator('[data-view="'+angle+'"]').click();
  await page.locator('[data-section="pose"]').click();
}
async function zoomOutForLongProp(page:Page):Promise<void>{
  const canvas=page.locator("canvas").first();
  const bounds=await canvas.boundingBox();
  if(!bounds)throw new Error("Studio WebGL canvas is not visible for prop framing");
  await page.mouse.move(bounds.x+bounds.width/2,bounds.y+bounds.height/2);
  // The humanoid framing clips the long spear's distal head. Pull back only
  // the review camera so the complete prop silhouette is visible in evidence.
  await page.mouse.wheel(0,480);
  await page.waitForTimeout(250);
}
async function screenshot(page:Page,path:string):Promise<void>{
  // page.screenshot avoids Playwright's element stability wait, which can
  // hang indefinitely on the animated WebGL canvas.
  await page.screenshot({path, type:"jpeg", quality:76, animations:"disabled", timeout:12_000});
}
function persist(name:string,data:unknown):void{
  mkdirSync(output,{recursive:true});
  writeFileSync(join(output,name+".json"),JSON.stringify(data,null,2));
}
async function studio(page:Page,morph:Morph):Promise<void>{
  mkdirSync(output,{recursive:true});
  await page.setViewportSize({width:1100,height:780});
  await page.emulateMedia({reducedMotion:"reduce"});
  await page.goto("/studio/?c64-forensics");
  await expect(page.locator("html")).toHaveAttribute("data-studio-ready","true",
    {timeout:180_000});
  if(morph!=="default"){
    await page.locator('[data-section="body"]').click();
    await page.locator("#studio-preset").selectOption(morph);
    await expect(page.locator("#studio-editor-message")).toBeEmpty({timeout:120_000});
  }
  await page.locator('[data-section="pose"]').click();
}
function numericFailure(sample:Snapshot):string|null{
  const numbers=[...sample.actorRootPosition,...(sample.pelvisWorldPosition??[]),
    ...sample.actorRootQuaternion,...sample.actorRootScale,...sample.sourcePelvisOffsetMeters,
    ...Object.values(sample.landmarks).flatMap(v=>v??[]),
    ...Object.values(sample.orientations).flatMap(v=>v??[])];
  return numbers.every(Number.isFinite)?null:"non-finite canonical transform";
}
function failures(sample:Snapshot,clip:string):string[]{
  const issues:string[]=[];
  const numeric=numericFailure(sample);
  if(numeric)issues.push(numeric);
  if(!sample.pelvisWorldPosition||sample.sourcePelvisOffsetMeters.length!==3)
    issues.push("missing source/target pelvis translation evidence");
  if(clip.startsWith("throwing-")&&clip!=="throwing-combat-idle"&&!sample.throwingProp)
    issues.push("missing visible throwing prop");
  if(sample.throwingProp){
    const skin=sample.throwingProp.skinnedGrip;
    if(!skin||!Object.values(skin.nearestByRegionMeters).every(Number.isFinite)||
      !Number.isFinite(skin.maximumPenetrationMeters)){
      issues.push("invalid source-skinned contact measurements");
    }else{
      if(skin.maximumPenetrationMeters>.003)
        issues.push("source-skin penetration "+(skin.maximumPenetrationMeters*1000).toFixed(1)+"mm (>3mm)");
      if(skin.supportedDigits<3)
        issues.push("insufficient triangle-supported digits: "+skin.supportedDigits+" (<3)");
      if(!skin.thumbContact)
        issues.push("thumb opposition has no three-vertex contact patch");
      if(Object.values(skin.contactVerticesByRegion).some(v=>!Number.isFinite(v)))
        issues.push("non-finite triangle contact patch count");
    }
  }
  if(["melee-combat-idle-2h","melee-combat-idle-polearm",
    "melee-weapon-hold-2h","melee-weapon-hold-polearm"].includes(clip)){
    if(sample.c5WholeArmFallback)issues.push("C5 whole-arm fallback displaced Kevin arms");
    if(["melee-combat-idle-2h","melee-weapon-hold-2h"].includes(clip)&&
      sample.sourceTimeSeconds===0&&
      (sample.twoHandBladeUpDot===null||
        !Number.isFinite(sample.twoHandBladeUpDot)||
        sample.twoHandBladeUpDot<=0))
      issues.push("source sword blade inverted relative to actor up");
    if(sample.twoHandSourceGapMeters===null||
      !Number.isFinite(sample.twoHandSourceGapMeters)||
      sample.twoHandContactErrorMeters===null||
      !Number.isFinite(sample.twoHandContactErrorMeters)||
      sample.twoHandOrientationErrorDegrees===null||
      !Number.isFinite(sample.twoHandOrientationErrorDegrees))
      issues.push("missing source two-hand grip measurements");
  }
  return issues;
}
const expected=Object.values(groups).flat();

for(const morph of morphologies){
  for(const [group,clips] of Object.entries(groups)){
    test("C6.4 "+group+" / "+morph+" rendered contact matrix",async({page})=>{
      test.setTimeout(720_000);
      const browserErrors:string[]=[];
      page.on("pageerror",e=>browserErrors.push(e.message));
      // The Studio handler intentionally catches failed source loads. Capture
      // its console diagnostic as well, otherwise the forensic clip id can
      // misleadingly remain on the previous successfully loaded sampler.
      page.on("console",message=>{
        if(message.type()==="error"&&/Kevin combat animation unavailable|Invalid Studio upper-body pose/.test(message.text()))
          browserErrors.push(message.text());
      });
      await studio(page,morph);
      const selector=page.locator("#studio-private-upper-clip");
      const available=await selector.locator("option").evaluateAll(options=>
        options.map(option=>(option as HTMLOptionElement).value).filter(Boolean));
      // Full matrix: 23 manifest entries (7 melee, 3 archery, 8 spellcasting,
      // 5 throwing). Throwing-only smoke deliberately selects the 5-item subset.
      const throwingOnly=process.env.C64_FORENSICS_THROWING_ONLY==="1";
      expect(expected).toHaveLength(throwingOnly?5:23);
      // The selector also exposes the C5-backed sword+shield preset, which
      // aliases melee-combat-idle-1h and is not a 24th source-baked clip.
      expect(available).toEqual(expect.arrayContaining(expected));
      const allFailures:string[]=[];
      for(const clip of clips){
        const samples:Array<{fraction:number;snapshot:Snapshot}>=[];
        const issues:string[]=[];
        try{
          await selector.selectOption(clip);
          await expect(page.locator("#studio-upper-mode")).toHaveValue("authored");
          const first=await capture(page,0);
          expect(first.clipId).toBe(clip);
          for(const fraction of [0,.25,.5,.75,1]){
            const observation=fraction===0?first:
              await capture(page,first.sourceDurationSeconds*fraction);
            samples.push({fraction,snapshot:observation});
            if(clip.startsWith("throwing-")&&clip!=="throwing-combat-idle"){
              const fit=observation.throwingGripFit;
              if(!fit||fit.attachmentOffsetMeters===null||
                Math.abs(fit.attachmentOffsetMeters)>.025+1e-8)
                issues.push("missing or out-of-bound throwing contact correction");
              const appliedOffset=observation.throwingProp?.attachmentOffsetMeters;
              if(appliedOffset===undefined||fit?.attachmentOffsetMeters===null||
                Math.abs(appliedOffset-fit.attachmentOffsetMeters)>1e-6)
                issues.push("measured prop does not use the selected contact correction");
              if(observation.throwingGripFitCandidates?.length!==45||
                observation.throwingGripFitCandidates.some(candidate=>
                  Math.abs(candidate.attachmentOffsetMeters)>.025+1e-8))
                issues.push("incomplete or out-of-bound grip fit candidate ledger");
            }
            if(observation.actorRootPosition.some((value,i)=>
              Math.abs(value-first.actorRootPosition[i]!)>1e-4))
              issues.push("t="+fraction+" actor-root drift exceeds locked 0.1mm");
            if(observation.pelvisWorldPosition&&first.pelvisWorldPosition){
              const actual=observation.pelvisWorldPosition.map((value,i)=>
                value-first.pelvisWorldPosition![i]!);
              const localOffset=observation.sourcePelvisOffsetMeters.map((value,i)=>
                value-first.sourcePelvisOffsetMeters[i]!);
              const [x,y,z]=localOffset;
              const [qx,qy,qz,qw]=first.actorRootQuaternion;
              const tx=2*(qy*z-qz*y),ty=2*(qz*x-qx*z),tz=2*(qx*y-qy*x);
              const rotated=[x+qw*tx+(qy*tz-qz*ty),
                y+qw*ty+(qz*tx-qx*tz),z+qw*tz+(qx*ty-qy*tx)];
              const expected=rotated.map((value,i)=>value*first.actorRootScale[i]!);
              const error=Math.hypot(...actual.map((value,i)=>value-expected[i]!));
              if(error>.001)issues.push("t="+fraction+
                " visual pelvis offset residual "+(error*1000).toFixed(2)+"mm (>1mm)");
            }
            for(const problem of failures(observation,clip))
              issues.push("t="+fraction+" "+problem);
            if(fraction===0||fraction===.5||fraction===1){
              if(clip==="throwing-spear-hold"&&fraction===0)
                await zoomOutForLongProp(page);
              for(const angle of ["front","side","three-quarter"] as const){
                await view(page,angle);
                await screenshot(page,join(output,morph+"--"+clip+"--"+fraction+"--"+angle+".jpg"));
              }
            }
          }
        }catch(error){
          issues.push("clip failed: "+String(error));
        }finally{
          // Durably preserve partial evidence on every completed/failed clip.
          persist(morph+"--"+clip+"--metrics",{
            testedSha:testedSha,
            morphology:morph,group,clip,samples,issues,browserErrors});
        }
        allFailures.push(...issues.map(issue=>clip+": "+issue));
      }
      persist(morph+"--"+group+"--summary",{
        testedSha:testedSha,morphology:morph,
        group,clips,failures:allFailures,browserErrors});
      expect(browserErrors,"runtime Chromium errors").toEqual([]);
      expect(allFailures,group+"/"+morph+" contact or authored-source failures").toEqual([]);
    });
  }
}

test("C6.4 default live clip transitions preserve finite source skin",async({page})=>{
  test.setTimeout(240_000);
  await studio(page,"default");
  const selector=page.locator("#studio-private-upper-clip");
  const playback=page.locator("#studio-animation-play");
  const issues:string[]=[];
  const transitions=process.env.C64_FORENSICS_THROWING_ONLY==="1"?[
    ["throwing-spear-hold","throwing-boomerang-hold"],
    ["throwing-boomerang-hold","throwing-ball-hold"],
    ["throwing-ball-hold","throwing-weapon-hold"],
  ] as const:[
    ["melee-combat-idle-1h","melee-sword-shield-ready"],
    ["melee-sword-shield-ready","melee-combat-idle-2h"],
    ["melee-combat-idle-2h","melee-weapon-hold-2h"],
    ["throwing-spear-hold","throwing-boomerang-hold"],
    ["archer-bow-idle-01","archer-bow-shot-hold"],
  ] as const;
  const available=await selector.locator("option").evaluateAll(options=>
    options.map(option=>(option as HTMLOptionElement).value).filter(Boolean));
  expect(transitions.flat().every(id=>available.includes(id))).toBe(true);
  const rows:Array<{from:string;to:string;elapsedMs:number;observation:Snapshot}>=[];
  // Static/default Studio has no active clip, so playback controls are disabled.
  // Load the first authored source clip before starting the live transition run.
  await selector.selectOption(transitions[0][0]);
  await expect(page.locator("#studio-upper-mode")).toHaveValue("authored");
  await expect(playback).toBeEnabled();
  if(await playback.innerText()==="Play")await playback.click();
  for(const [from,to] of transitions){
    await selector.selectOption(from);
    await page.waitForTimeout(300);
    await selector.selectOption(to);
    for(const [elapsedMs,delay] of [[80,80],[170,90],[300,130]] as const){
      await page.waitForTimeout(delay);
      const observation=await capture(page);
      rows.push({from,to,elapsedMs,observation});
      if(observation.clipId!==to||numericFailure(observation))
        issues.push(from+"->"+to+" @"+elapsedMs+"ms: invalid transition");
      persist("transitions",{
        testedSha:testedSha,rows,issues});
      if(elapsedMs===170){
        await view(page,"three-quarter");
        await screenshot(page,join(output,"transition--"+from+"--"+to+".jpg"));
      }
    }
  }
  expect(issues).toEqual([]);
});
