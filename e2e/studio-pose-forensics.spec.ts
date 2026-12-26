import {test,expect,type Page} from "@playwright/test";
import {mkdirSync,readFileSync,writeFileSync} from "node:fs";
import {join} from "node:path";
import {renderedScreenshot} from "./rendered-canvas";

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
  footGroundingShiftMeters?:number;
  footGroundingClamped?:boolean;
  c5WholeArmFallback:boolean;c5WholeArmFallbackCount:number;
  bowVisible?:boolean;archeryState?:string;authoredBowStageFallback?:string|null;
  statureMeters?:number;framingScale?:number;framingWorstNdc?:number;
  throwingProp:null|{
    hand:"left"|"right";attachmentOffsetMeters:number;
    originWorldMeters:number[]|null;localLongitudinalAxisWorld:number[]|null;
  };
  twoHandCalibration:null|{status:string;sourceSpanMeters:number;
    legalMinMeters:number;legalMaxMeters:number;leadAxisDot:number;offAxisDot:number};
  twoHandSourceGapMeters:number|null;
  twoHandContactErrorMeters:number|null;
  twoHandOrientationErrorDegrees:number|null;
  twoHandBladeUpDot:number|null;
};
const fullGroups=process.env.POSE_FORENSICS_THROWING_ONLY==="1"?{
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
/** "side-wide": the side view pulled back to the camera limit, for thrown
 * weapons on their way to a near target (use the throw-target query). */
/** Melee metrics from the Studio (grip solver, draw and sheathe holder). */
type Fit={depthBeforeMeters:number;depthAfterMeters:number}|null;
type MeleeMetrics={twoHandShare:number;residual:{main:{meters:number;degrees:number};
  off:{meters:number;degrees:number}};holder:null|{body:boolean;correction:number;grab?:number;
  depthBeforeMeters:number|null;depthAfterMeters:number|null};
  /** Fitted clearance in the hand (outside draw and sheathe) and of the
   * shield arm (batch 4c), on the fit's key frames. */
  clearance?:{weapon:Fit;shield:Fit;fitting?:boolean}};
type Angle="front"|"side"|"three-quarter"|"rear"|"left-shoulder"|"right-shoulder"|"side-wide"|
  "three-quarter-close"|"right-hand"|"left-hand";
/** Focus close-ups use the Studio's own body-area focus (View → Body area);
 * the hand areas frame a grip from close in. */
const FOCUS_ANGLES:ReadonlySet<string>=new Set(["left-shoulder","right-shoulder","right-hand","left-hand"]);
/** Optional targeted quick check (e2e/chromium-targets.json). It narrows the
 * clips, body types, screenshot frames, angles and live transitions to the
 * issue under investigation. C64_FORENSICS_FULL still forces all body types. */
type Targets={clips:string[];morphologies:Morph[];screenshotFractions:number[];
  angles:Angle[];transitions:Array<[string,string]>;
  /** Optional A/B variants: each adds a Studio URL query and a file-name tag,
   * for example {"name":"source","query":"shoulder-smoothing=off"}. */
  variants?:Array<{name:string;query:string}>;
  /** Optional full-body clips (Animation list asset IDs). They own every
   * joint and move the body along their hip path, so the stance checks above
   * do not apply; images are taken from the timeline at each fraction. */
  fullBodyClips?:string[];
  /** Weapon for the full-body clips: one "Weapon and grip" value (e.g.
   * "right") for all, or a map from clip to value ("default" for the rest).
   * A list runs the clip once per value (same clip, each weapon choice). */
  fullBodyEquipment?:string|Record<string,string|string[]>;
  /** Optional archery positions (Prop · held item): each {state, draw?} is
   * picked in the Pose tab with the bow in the left hand and rendered at
   * every angle; "draw" (0-100) sets Draw amount for Partial draw. */
  archeryPositions?:Array<{state:string;draw?:number}>;
  /** Optional real-time playback checks (not seeks): each clip plays once
   * (loop off) with its "Weapon and grip" value while the Studio metrics are
   * read every animation frame. Records the carried bow's turn (share, string
   * roll, penetration) and the thrown weapon. Turning faster than 6 shares
   * a second, or rolling the string side faster than 7 rad/s (a pop rather
   * than an ease), is an issue. */
  playbackClips?:Array<{clip:string;equipment?:string;seconds:number}>};
const targets:Targets|undefined=process.env.POSE_FORENSICS_TARGETS?
  JSON.parse(readFileSync(process.env.POSE_FORENSICS_TARGETS,"utf8")) as Targets:undefined;
if(targets&&(!Array.isArray(targets.clips)||!targets.morphologies?.length||!targets.angles?.length||
  !(targets.clips.length||targets.fullBodyClips?.length||targets.archeryPositions?.length||
    targets.playbackClips?.length)||
  !Array.isArray(targets.screenshotFractions)||!Array.isArray(targets.transitions)))
  throw new Error("chromium-targets.json needs clips or fullBodyClips, morphologies, angles, screenshotFractions and transitions");
const groups:Readonly<Record<string,readonly string[]>>=
  targets?targets.clips.length?{targeted:targets.clips}:{}:fullGroups;
const morphologies:readonly Morph[]=process.env.C64_FORENSICS_FULL==="1"?
  ["default","short","tall","muscular"]:targets?targets.morphologies:["default"];
const screenshotFractions:readonly number[]=targets?targets.screenshotFractions:[0,.5,1];
const angles:readonly Angle[]=targets?targets.angles:["front","side","three-quarter"];
const output="test-results/studio-pose-forensics";
const testedSha=process.env.AUDITED_SOURCE_SHA??process.env.GITHUB_SHA??"local";
async function capture(page:Page,seconds?:number):Promise<Snapshot>{
  return page.evaluate(seconds=>new Promise<Snapshot>((resolve,reject)=>{
    const on=(event:Event)=>{
      window.clearTimeout(timer);
      window.removeEventListener("trilok:studio:pose-forensic-result",on);
      resolve((event as CustomEvent<Snapshot>).detail);
    };
    const timer=window.setTimeout(()=>{
      window.removeEventListener("trilok:studio:pose-forensic-result",on);
      reject(new Error("C6.4 source-skin capture event exceeded 15s"));
    },15_000);
    window.addEventListener("trilok:studio:pose-forensic-result",on,{once:true});
    try{window.dispatchEvent(new CustomEvent("trilok:studio:pose-forensic-capture",{detail:{seconds}}));}
    catch(error){
      window.clearTimeout(timer);
      window.removeEventListener("trilok:studio:pose-forensic-result",on);
      reject(error);
    }
  }),seconds);
}
/** "Weapon and grip" value, or a melee loadout written
 * "melee:<weapon>:<hand>:<shield>" (e.g. "melee:battle-axe:right:none"). */
async function chooseEquipment(page:Page,equipment:string):Promise<void>{
  const hand=page.locator("#studio-sword-hand");
  if(!equipment.startsWith("melee:")){
    if(await hand.inputValue()!==equipment)await hand.selectOption(equipment);
    return;
  }
  const [,weapon,side,shield]=equipment.split(":");
  if(!weapon||!side||!shield)throw new Error("Bad melee loadout "+equipment);
  // The loadout controls show once "melee" is chosen; each change applies.
  if(await hand.inputValue()!=="melee")await hand.selectOption("melee");
  await page.locator("#studio-melee-weapon").selectOption(weapon);
  await page.locator("#studio-melee-hand").selectOption(side);
  await page.locator("#studio-melee-shield").selectOption(shield);
}
async function view(page:Page,angle:Angle):Promise<void>{
  await page.locator('[data-section="view"]').click();
  if(FOCUS_ANGLES.has(angle)){
    await page.locator("#studio-focus-area").selectOption(angle);
    await page.locator("#studio-focus").click();
    await page.waitForTimeout(500);
  }else{
    // While a body area is focused, presets orbit that area by design; leave
    // the focus first so preset angles show the whole body.
    const leave=page.locator("#studio-return-focus");
    if(await leave.isEnabled())await leave.click();
    await page.locator('[data-view="'+(angle==="side-wide"?"side":
      angle==="three-quarter-close"?"three-quarter":angle)+'"]').click();
    if(angle==="three-quarter-close"){
      // Pulled in toward the hands and the weapon (grip checks).
      const canvas=page.locator("canvas").first();
      const bounds=await canvas.boundingBox();
      if(!bounds)throw new Error("Studio WebGL canvas is not visible for the close view");
      await page.mouse.move(bounds.x+bounds.width/2,bounds.y+bounds.height*.55);
      await page.mouse.wheel(0,-700);
      await page.waitForTimeout(400);
    }
    if(angle==="side-wide"){
      const canvas=page.locator("canvas").first();
      const bounds=await canvas.boundingBox();
      if(!bounds)throw new Error("Studio WebGL canvas is not visible for the wide view");
      await page.mouse.move(bounds.x+bounds.width/2,bounds.y+bounds.height/2);
      await page.mouse.wheel(0,6000);
      await page.waitForTimeout(400);
    }
  }
  await page.locator('[data-section="pose"]').click();
}
async function zoomOutForLongProp(page:Page):Promise<void>{
  const canvas=page.locator("canvas").first();
  const bounds=await canvas.boundingBox();
  if(!bounds)throw new Error("Studio WebGL canvas is not visible for prop framing");
  await page.mouse.move(bounds.x+bounds.width/2,bounds.y+bounds.height/2);
  // The humanoid framing clips the long spear's distal head. Pull back only
  // the review camera so the complete prop silhouette is visible in evidence.
  await page.mouse.wheel(0,1200);
  await page.waitForTimeout(350);
}
/** Evidence screenshot that fails when the preview is empty (a cleared
 * WebGL buffer once passed 49 of 72 captures without any error). */
async function screenshot(page:Page,path:string,issues?:string[]):Promise<void>{
  try{await renderedScreenshot(page,path);}
  catch(error){
    if(!issues)throw error;
    issues.push(String(error instanceof Error?error.message:error));
  }
}
function persist(name:string,data:unknown):void{
  mkdirSync(output,{recursive:true});
  writeFileSync(join(output,name+".json"),JSON.stringify(data,null,2));
}
async function studio(page:Page,morph:Morph,query=""):Promise<void>{
  mkdirSync(output,{recursive:true});
  await page.setViewportSize({width:1100,height:780});
  await page.emulateMedia({reducedMotion:"reduce"});
  await page.goto("/studio/?pose-forensics"+(query?"&"+query:""));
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
function poseSignature(sample:Snapshot):string{
  return JSON.stringify({
    landmarks:sample.landmarks,orientations:sample.orientations,
    actorRootPosition:sample.actorRootPosition,
    pelvisWorldPosition:sample.pelvisWorldPosition,
    actorRootQuaternion:sample.actorRootQuaternion,
    actorRootScale:sample.actorRootScale,
    sourcePelvisOffsetMeters:sample.sourcePelvisOffsetMeters,
    throwingProp:sample.throwingProp?{
      hand:sample.throwingProp.hand,
      attachmentOffsetMeters:sample.throwingProp.attachmentOffsetMeters,
      originWorldMeters:sample.throwingProp.originWorldMeters,
      localLongitudinalAxisWorld:sample.throwingProp.localLongitudinalAxisWorld,
    }:null,
  });
}
function failures(sample:Snapshot,clip:string):string[]{
  const issues:string[]=[];
  const numeric=numericFailure(sample);
  if(numeric)issues.push(numeric);
  if(!sample.pelvisWorldPosition||sample.sourcePelvisOffsetMeters.length!==3)
    issues.push("missing source/target pelvis translation evidence");
  if(clip.startsWith("throwing-")&&clip!=="throwing-combat-idle"&&!sample.throwingProp)
    issues.push("missing visible throwing prop");
  // Fitted camera views must keep crown, wrists and feet inside the frame.
  if(typeof sample.framingWorstNdc==="number"&&sample.framingWorstNdc>1)
    issues.push("body leaves the fitted view frame (|ndc| "+
      sample.framingWorstNdc.toFixed(3)+", stature "+(sample.statureMeters??0).toFixed(3)+" m)");
  // Every bow clip must show a bow; an unreachable stage once removed it.
  if(clip.startsWith("archer-bow-")&&!sample.bowVisible)
    issues.push("missing visible bow ("+(sample.archeryState??"?")+
      (sample.authoredBowStageFallback?"; "+sample.authoredBowStageFallback:"")+")");
  if(sample.throwingProp){
    const propNumbers=[...(sample.throwingProp.originWorldMeters??[]),
      ...(sample.throwingProp.localLongitudinalAxisWorld??[])];
    if(sample.throwingProp.attachmentOffsetMeters!==0||
      propNumbers.length!==6||!propNumbers.every(Number.isFinite))
      issues.push("invalid or non-static authored wrist attachment transform");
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

const variants=targets?.variants?.length?targets.variants:[{name:"",query:""}];
for(const morph of morphologies)for(const variant of variants){
  // File and test names carry the variant, e.g. "tall@source--clip--...".
  const tag=variant.name?morph+"@"+variant.name:morph;
  for(const [group,clips] of Object.entries(groups)){
    test("C6.4 "+group+" / "+tag+" authored pose and prop matrix",async({page})=>{
      // Spellcasting at the touch size ran out of 12 minutes one clip short.
      test.setTimeout(1_200_000);
      const browserErrors:string[]=[];
      page.on("pageerror",e=>browserErrors.push(e.message));
      // The Studio handler intentionally catches failed source loads. Capture
      // its console diagnostic as well, otherwise the forensic clip id can
      // misleadingly remain on the previous successfully loaded sampler.
      page.on("console",message=>{
        if(message.type()==="error"&&/Combat animation unavailable|Invalid Studio upper-body pose/.test(message.text()))
          browserErrors.push(message.text());
      });
      await studio(page,morph,variant.query);
      const selector=page.locator("#studio-private-upper-clip");
      const available=await selector.locator("option").evaluateAll(options=>
        options.map(option=>(option as HTMLOptionElement).value).filter(Boolean));
      // Full matrix: 23 manifest entries (7 melee, 3 archery, 8 spellcasting,
      // 5 throwing). Throwing-only smoke deliberately selects the 5-item subset.
      const throwingOnly=process.env.POSE_FORENSICS_THROWING_ONLY==="1";
      expect(expected).toHaveLength(targets?targets.clips.length:throwingOnly?5:23);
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
              if(observation.throwingProp?.attachmentOffsetMeters!==0)
                issues.push("Kevin prop attachment offset is not the fixed source calibration");
              if(observation.c5WholeArmFallback)
                issues.push("C5 whole-arm fallback modified Kevin's throwing pose");
            }
            if(observation.footGroundingClamped)
              issues.push("t="+fraction+" foot grounding limited by the 0.35 m visual-root bound");
            if(observation.actorRootPosition.some((value,i)=>
              Math.abs(value-first.actorRootPosition[i]!)>1e-4))
              issues.push("t="+fraction+" actor-root drift exceeds locked 0.1mm");
            if(observation.pelvisWorldPosition&&first.pelvisWorldPosition){
              const actual=observation.pelvisWorldPosition.map((value,i)=>
                value-first.pelvisWorldPosition![i]!);
              const localOffset=observation.sourcePelvisOffsetMeters.map((value,i)=>
                value-first.sourcePelvisOffsetMeters[i]!);
              // Stationary full-body holds also lower the pelvis by the foot
              // grounding shift that keeps Kevin's bent stance on the floor.
              localOffset[1]=localOffset[1]!-((observation.footGroundingShiftMeters??0)-
                (first.footGroundingShiftMeters??0));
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
            if(screenshotFractions.includes(fraction)){
              for(const angle of angles){
                await view(page,angle);
                if(clip==="throwing-spear-hold"&&!FOCUS_ANGLES.has(angle))
                  await zoomOutForLongProp(page);
                await screenshot(page,join(output,tag+"--"+clip+"--"+fraction+"--"+angle+".jpg"),issues);
              }
            }
          }
          // Visit a different source clip, then return to the exact same
          // authored timestamp. All sampled joints and the attached prop must
          // reproduce byte-for-byte; no previous-preview state may leak in.
          const revisitClip=clips.find(candidate=>candidate!==clip)??"throwing-combat-idle";
          await selector.selectOption(revisitClip);
          await capture(page,0);
          await selector.selectOption(clip);
          const revisited=await capture(page,0);
          if(poseSignature(revisited)!==poseSignature(first))
            issues.push("pose or prop transform changed after identical-timestamp revisit");
        }catch(error){
          issues.push("clip failed: "+String(error));
        }finally{
          // Durably preserve partial evidence on every completed/failed clip.
          persist(tag+"--"+clip+"--metrics",{
            testedSha:testedSha,
            morphology:morph,group,clip,samples,issues,browserErrors});
        }
        allFailures.push(...issues.map(issue=>clip+": "+issue));
      }
      persist(tag+"--"+group+"--summary",{
        testedSha:testedSha,morphology:morph,
        group,clips,failures:allFailures,browserErrors});
      expect(browserErrors,"runtime Chromium errors").toEqual([]);
      expect(allFailures,group+"/"+morph+" authored-pose or prop-transform failures").toEqual([]);
    });
  }
}

/** Archery positions: frames of the shot clips, picked from the Pose tab.
 * Each must change instantly (no background solve) and show the bow. */
const archeryPositions=targets?.archeryPositions??[];
for(const morph of archeryPositions.length?morphologies:[])for(const variant of variants){
  const tag=variant.name?morph+"@"+variant.name:morph;
  test("C6.5 archery positions / "+tag,async({page})=>{
    test.setTimeout(600_000);
    const browserErrors:string[]=[];
    page.on("pageerror",e=>browserErrors.push(e.message));
    await studio(page,morph,variant.query);
    await page.getByRole("button",{name:"Pose",exact:true}).first().click().catch(()=>undefined);
    const hand=page.locator("#studio-sword-hand");
    if(await hand.inputValue()!=="bow-left")await hand.selectOption("bow-left");
    const state=page.locator("#studio-archery-state"),draw=page.locator("#studio-archery-draw");
    const time=page.locator("#studio-animation-time");
    const failures:string[]=[];
    const shown:{state:string;draw:number|null;seconds:number;status:string;elapsedMs:number}[]=[];
    for(const position of archeryPositions){
      const issues:string[]=[];
      const begin=Date.now();
      await state.selectOption(position.state);
      if(position.draw!==undefined)await draw.evaluate((element,value)=>{
        const slider=element as HTMLInputElement;
        slider.value=String(value);
        slider.dispatchEvent(new Event("input",{bubbles:true}));
      },position.draw);
      await page.waitForTimeout(500);
      const elapsedMs=Date.now()-begin;
      const status=await page.locator("#studio-edit-status").innerText().catch(()=>"");
      if(/Adjusting|cannot/i.test(status))issues.push("status: "+status);
      shown.push({state:position.state,draw:position.draw??null,
        seconds:Number(await time.inputValue().catch(()=>"NaN")),status,elapsedMs});
      const name=position.state+(position.draw!==undefined?"-"+position.draw:"");
      for(const angle of angles){
        await view(page,angle);
        await screenshot(page,join(output,tag+"--archery-"+name+"--"+angle+".jpg"),issues);
      }
      failures.push(...issues.map(issue=>name+": "+issue));
    }
    persist(tag+"--archery-positions--metrics",{testedSha:testedSha,morphology:morph,
      group:"archery-positions",clip:"archery-positions",samples:[],issues:failures,
      shown,browserErrors});
    expect(browserErrors,"runtime Chromium errors").toEqual([]);
    expect(failures,"archery positions/"+morph).toEqual([]);
  });
}

/** C6.5 full-body clips: select each in the Animation list, pause, seek the
 * timeline to each fraction and render every angle. Fails on page errors,
 * blank previews and clips that do not load. Targeted runs only. */
const fullBodyClips=targets?.fullBodyClips??[];
for(const morph of fullBodyClips.length?morphologies:[])for(const variant of variants){
  const tag=variant.name?morph+"@"+variant.name:morph;
  test("C6.5 full-body / "+tag+" clips",async({page})=>{
    test.setTimeout(900_000);
    const browserErrors:string[]=[],consoleErrors:string[]=[];
    page.on("pageerror",e=>browserErrors.push(e.message));
    page.on("console",message=>{
      if(message.type()!=="error")return;
      consoleErrors.push(message.text());
      if(/animation unavailable|Invalid Studio|full-body|clearance|grip/i.test(message.text()))
        browserErrors.push(message.text());
    });
    await studio(page,morph,variant.query);
    const equipmentFor=(clip:string):(string|undefined)[]=>{
      const e=targets?.fullBodyEquipment;
      const v=typeof e==="string"?e:e?(e[clip]??e.default):undefined;
      return Array.isArray(v)?v:[v];
    };
    const selector=page.locator("#studio-animation-select");
    const available=await selector.locator("option").evaluateAll(options=>
      options.map(option=>(option as HTMLOptionElement).value).filter(Boolean));
    expect(available).toEqual(expect.arrayContaining(fullBodyClips));
    const play=page.locator("#studio-animation-play");
    const time=page.locator("#studio-animation-time");
    const allFailures:string[]=[];
    /** Blade clearance on the shown (seeked) frame; null without a sword. */
    const clearanceNow=()=>page.evaluate(()=>new Promise<{before:number;after:number;bow:unknown;throwFlight:unknown;
      melee:MeleeMetrics|null}|null>(resolve=>{
      window.addEventListener("trilok:studio:metrics",event=>{
        const detail=(event as CustomEvent<{weaponClearance:null|
          {lastPenetrationBeforeMeters:number;lastPenetrationAfterMeters:number};liveBow:unknown;
          throwFlight:unknown}>).detail;
        const stats=detail.weaponClearance;
        const melee=(detail as {melee?:MeleeMetrics|null}).melee??null;
        resolve(stats||detail.liveBow||detail.throwFlight||melee?{before:stats?.lastPenetrationBeforeMeters??0,melee,
          after:stats?.lastPenetrationAfterMeters??0,bow:detail.liveBow??null,
          throwFlight:detail.throwFlight??null}:null);
      },{once:true});
      window.dispatchEvent(new CustomEvent("trilok:studio:request-metrics"));
    }));
    for(const clip of fullBodyClips)for(const equipment of equipmentFor(clip)){
      // Several weapon choices for one clip: images and metrics per choice.
      const choice=equipmentFor(clip).length>1&&equipment?"--"+equipment.replace(/[^a-z0-9-]+/gi,"-"):"";
      const issues:string[]=[];
      const clearance:{fraction:number;beforeMeters:number;afterMeters:number;bow:unknown;throwFlight:unknown;
        melee:unknown}[]=[];
      let durationSeconds=0;
      try{
        if(equipment)await chooseEquipment(page,equipment);
        await selector.selectOption(clip);
        // Pack clips are fetched on demand; wait until this one is showing.
        await expect(selector).toHaveAttribute("data-loaded",clip,{timeout:60_000});
        await expect(play).toBeEnabled({timeout:60_000});
        if(await play.innerText()==="Pause")await play.click();
        durationSeconds=Number(await time.getAttribute("max"));
        if(!(durationSeconds>0))issues.push("clip has no duration");
        // Weapon and shield fits run over animation frames after the clip is
        // chosen (batch 4c): wait for them before measuring.
        for(let wait=0;wait<180;wait++){
          const now=await clearanceNow();
          if(!now?.melee?.clearance?.fitting)break;
          await page.waitForTimeout(500);
        }
        // The frame shown on load, before any seek, is solved like any other
        // (props are built after the clip samples its first frame).
        const onLoad=await clearanceNow();
        await time.evaluate(input=>{
          (input as HTMLInputElement).value=(input as HTMLInputElement).value;
          input.dispatchEvent(new Event("input",{bubbles:true}));
        });
        await page.waitForTimeout(400);
        const reposed=await clearanceNow();
        if(reposed?.melee&&onLoad?.melee&&
          Math.abs(reposed.melee.twoHandShare-onLoad.melee.twoHandShare)>.01)
          issues.push("frame shown on load is not grip-solved (hold "+
            onLoad.melee.twoHandShare.toFixed(2)+" vs "+reposed.melee.twoHandShare.toFixed(2)+")");
        for(const fraction of screenshotFractions){
          await time.evaluate((input,seconds)=>{
            (input as HTMLInputElement).value=String(seconds);
            input.dispatchEvent(new Event("input",{bubbles:true}));
          },durationSeconds*fraction);
          await page.waitForTimeout(800);
          const blade=await clearanceNow();
          if(blade)clearance.push({fraction,beforeMeters:blade.before,afterMeters:blade.after,
            bow:blade.bow,throwFlight:blade.throwFlight,melee:blade.melee});
          // Grip solver: the handle runs through the main fist's socket,
          // and through the other fist's whenever it holds the handle.
          const grip=blade?.melee?.residual;
          // Draw and sheathe: resting in its holder, turning into it or
          // turning about the grip to clear the body, the weapon is not on
          // the main socket; the holder fit must clear.
          const holder=blade?.melee?.holder;
          const inHolder=!!holder;
          if(holder&&(holder.depthAfterMeters??0)>.01)
            issues.push("holder rests "+((holder.depthAfterMeters??0)*1000).toFixed(0)+" mm inside the body");
          // Batch 4c: the main arm follows the weapon (holder shift and
          // clearance turn), so the fist is on the handle in every frame the
          // hand holds it, the hand-over at the holder included (grab 1).
          void inHolder;
          if(grip&&(grip.main.meters>.001||grip.main.degrees>1))
            issues.push("main fist "+(grip.main.meters*1000).toFixed(1)+" mm / "+
              grip.main.degrees.toFixed(1)+"° off the handle at "+fraction+
              (holder?" ("+(holder.body?"on the body, grab "+(holder.grab??0).toFixed(2):"in the hand")+")":""));
          const fits=blade?.melee?.clearance;
          for(const [part,fit] of [["weapon",fits?.weapon],["shield",fits?.shield]] as const)
            if(fit&&fit.depthAfterMeters>.001)
              issues.push(part+" clearance fit leaves "+(fit.depthAfterMeters*1000).toFixed(1)+" mm inside the body");
          if(grip&&blade!.melee!.twoHandShare>.99&&(grip.off.meters>.003||grip.off.degrees>2))
            issues.push("other fist "+(grip.off.meters*1000).toFixed(1)+" mm / "+
              grip.off.degrees.toFixed(1)+"° off the handle at "+fraction);
          for(const angle of angles){
            await view(page,angle);
            await screenshot(page,join(output,tag+"--"+clip+choice+"--"+fraction+"--"+angle+".jpg"),issues);
          }
        }
      }catch(error){
        issues.push("clip failed: "+String(error));
      }finally{
        persist(tag+"--"+clip+choice+"--metrics",{testedSha:testedSha,morphology:morph,
          group:"full-body",clip,equipment:equipment??"none",
          query:variant.query,durationSeconds,samples:[],clearance,issues,browserErrors,consoleErrors});
      }
      allFailures.push(...issues.map(issue=>clip+choice+": "+issue));
    }
    for(const run of targets?.playbackClips??[]){
      const issues:string[]=[];
      let frames:{ms:number;t:number|null;turn:{share:number;flipDegrees:number;penetrationMeters:number}|null;
        thrown:unknown}[]=[];
      try{
        if(run.equipment)await chooseEquipment(page,run.equipment);
        await selector.selectOption(run.clip);
        await expect(selector).toHaveAttribute("data-loaded",run.clip,{timeout:60_000});
        await expect(play).toBeEnabled({timeout:60_000});
        const loop=page.locator("#studio-animation-loop");
        if(await loop.isChecked())await loop.uncheck();
        if(await play.innerText()==="Pause")await play.click();
        await page.locator("#studio-animation-reset").click().catch(()=>undefined);
        await play.click();
        frames=await page.evaluate(async seconds=>{
          const out:{ms:number;t:number|null;turn:{share:number;flipDegrees:number;penetrationMeters:number}|null;
            thrown:unknown}[]=[];
          const listen=(event:Event)=>{
            const d=(event as CustomEvent<{animationSeconds:number|null;
              liveBowTurn:{share:number;flipDegrees:number;penetrationMeters:number}|null;
              throwFlight:unknown}>).detail;
            out.push({ms:performance.now(),t:d.animationSeconds,turn:d.liveBowTurn,thrown:d.throwFlight});
          };
          window.addEventListener("trilok:studio:metrics",listen);
          const start=performance.now();
          while(performance.now()-start<seconds*1000){
            await new Promise(r=>requestAnimationFrame(r));
            window.dispatchEvent(new CustomEvent("trilok:studio:request-metrics"));
          }
          window.removeEventListener("trilok:studio:metrics",listen);
          return out;
        },run.seconds);
        for(let i=1;i<frames.length;i++){
          const a=frames[i-1]!.turn,b=frames[i]!.turn;
          if(!a||!b)continue;
          const dt=Math.max(1e-3,Math.min(.1,(frames[i]!.ms-frames[i-1]!.ms)/1000));
          if(Math.abs(b.share-a.share)>6*dt+.02)issues.push("turn share jumped "+a.share.toFixed(2)+
            " -> "+b.share.toFixed(2)+" in "+(dt*1000).toFixed(0)+" ms at t="+frames[i]!.t);
          const roll=Math.abs(((b.flipDegrees-a.flipDegrees+540)%360)-180)*Math.PI/180;
          if(roll>7*dt+.05)issues.push("string side rolled "+a.flipDegrees+" -> "+b.flipDegrees+
            " in "+(dt*1000).toFixed(0)+" ms at t="+frames[i]!.t);
        }
        await view(page,"three-quarter");
        await screenshot(page,join(output,tag+"--playback--"+run.clip+"--end--three-quarter.jpg"),issues);
      }catch(error){
        issues.push("playback failed: "+String(error));
      }finally{
        persist(tag+"--playback--"+run.clip+"--metrics",{testedSha:testedSha,morphology:morph,
          group:"playback",clip:run.clip,equipment:run.equipment??"none",
          query:variant.query,samples:[],frames,issues,browserErrors});
      }
      allFailures.push(...issues.map(issue=>"playback "+run.clip+": "+issue));
    }
    persist(tag+"--full-body--summary",{testedSha:testedSha,morphology:morph,
      group:"full-body",clips:fullBodyClips,failures:allFailures,browserErrors});
    expect(browserErrors,"runtime Chromium errors").toEqual([]);
    expect(allFailures,"full-body/"+morph+" failures").toEqual([]);
  });
}

test("C6.4 default live clip transitions preserve finite authored pose",async({page})=>{
  test.skip(targets!==undefined&&targets.transitions.length===0,"no transitions targeted");
  test.setTimeout(240_000);
  await studio(page,"default");
  const selector=page.locator("#studio-private-upper-clip");
  const playback=page.locator("#studio-animation-play");
  const issues:string[]=[];
  const transitions=targets?targets.transitions:process.env.POSE_FORENSICS_THROWING_ONLY==="1"?[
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
  const firstClip=transitions[0]?.[0];
  if(!firstClip)throw new Error("No live transitions selected");
  await selector.selectOption(firstClip);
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
        await screenshot(page,join(output,"transition--"+from+"--"+to+".jpg"),issues);
      }
    }
  }
  expect(issues).toEqual([]);
});
