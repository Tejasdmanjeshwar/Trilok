import {test,expect,type Page} from "@playwright/test";
import {mkdirSync,writeFileSync,readFileSync} from "node:fs";
/** A release pose shown for less than one frame of this length may not be
 * drawn at all (the shot then is checked by its log). */
const RELEASE_SHOWN_MIN_MS=400;

/** C6.6 Lab integration (L1 and phase A): the Gameplay Lab with
 * `?actors=skinned`. The Studio's skinned character presents both
 * combatants at human size, a random adult opponent each encounter
 * (`?opponent=<n>` fixes it), with the hit volumes on the body and the
 * camera framed by height. Screenshots of idle, a sword attack and an enemy
 * attack, with what each actor shows, go to the Chromium evidence. */
type View={ready:boolean;motion:string;clip:string|null;clipSeconds:number;family:string;
  clipsReady:boolean;fault:string|null;look:string;heightMeters:number;idle:string|null;
  held:string|null;shield:boolean;weaponFault:string|null;proxyDrawn:number;
  idleBreak:string|null;idleBreaks:number;aiming:boolean;load?:Record<string,number>;
  bow:{clip:string|null;mode:"carry"|"quiver"|"release"|"drawn";nocked:boolean;released:boolean;arrowInHand:boolean}|null};
type Volume={regionId:string;center:[number,number,number];radius:number};
type Lab={openedAfterMs?:number|null;hero:View;enemy:View;phase:string;separation:number;
  opponent:{seed:number;label:string;build:string;equipment:string[];
    loadout:{melee?:{prop:string;shield:boolean};bow:boolean}};
  volumes:{hero:Volume[];enemy:Volume[]};
  spacing?:{circling:number;distance:number;ideal:number;line:number;scheduled:boolean};
  feel:{slide:{hero?:Record<string,unknown>;enemy?:Record<string,unknown>};
    defences:Record<string,unknown>[];contacts:{gapMeters:number|null}[]};
  clock?:number;
  fighters?:{hero:string;enemy:string};guard?:{atMs:number;kind:string;detail:string}[];
  invariants?:{violations:number;phantomHits:number;snaps:number;disagreeSeconds:number;
    speed:Record<string,{maxSpeed:number;overSeconds:number;limit:number}>;worst:string[]};
  reaction?:{now:number;locked:boolean;options:{technique:string;opens:number;target:number;closes:number}[]}|null;
  strike?:{held:boolean;now:number;beat:number|null}};
const output="test-results/studio-pose-forensics";
async function lab(page:Page):Promise<Lab|null>{
  const raw=await page.locator("#viewport canvas").getAttribute("data-lab-actors");
  return raw?JSON.parse(raw) as Lab:null;
}
/** Presses the strike and keeps it held (the mouse on #attack): a bow draws. */
async function holdStrike(page:Page):Promise<void>{
  const box=(await page.locator("#attack").boundingBox())!;
  await page.mouse.move(box.x+box.width/2,box.y+box.height/2);
  await page.mouse.down();
}
async function shot(page:Page,name:string,log:Record<string,unknown>[]):Promise<void>{
  await page.locator("#viewport canvas").screenshot({path:output+"/lab--"+name+".jpg",type:"jpeg",quality:82});
  log.push({name,lab:await lab(page)});
}
/** What the actors show, every animation frame for `ms`, read in the page. */
function record(page:Page,ms:number):Promise<unknown[]>{
  return page.evaluate(duration=>new Promise<unknown[]>(resolve=>{
    const canvas=document.querySelector("#viewport canvas") as HTMLCanvasElement;
    const out:unknown[]=[];const start=performance.now();
    const g=globalThis as {labRecorded?:number};g.labRecorded=0;
    const step=()=>{
      out.push({ms:Math.round(performance.now()-start),lab:JSON.parse(canvas.dataset.labActors??"null")});
      g.labRecorded=out.length;
      if(performance.now()-start<duration)requestAnimationFrame(step);else resolve(out);
    };
    requestAnimationFrame(step);
  }),ms);
}
/** Waits until a running record() holds `frames` frames. */
async function recorded(page:Page,frames:number):Promise<void>{
  await page.waitForFunction(n=>((globalThis as {labRecorded?:number}).labRecorded??0)>=n,frames,{timeout:30_000});
}
/** The body is human sized and carries the hit volumes: head above the
 * shoulders, torso at the chest, each within the body's height. */
function expectBody(l:Lab,who:"hero"|"enemy",rootY:number):void{
  const v=l[who];
  expect(v.heightMeters,who+" height").toBeGreaterThan(1.5);
  expect(v.heightMeters,who+" height").toBeLessThan(2.45);
  expect(v.weaponFault,who+" weapon").toBeNull();
  // None of the placeholder body still drawn (its bow string was a line).
  expect(v.proxyDrawn,who+" placeholder surfaces drawn").toBe(0);
  expect(v.held,who+" weapon in hand").not.toBeNull();
  const head=l.volumes[who].find(x=>x.regionId==="head")!;
  const torso=l.volumes[who].filter(x=>x.regionId==="torso");
  // A guard idle may crouch (sword-shield-idle-4 takes the head to 0.71 of
  // the standing height), so the head is checked against the torso it sits
  // on, with a floor no crouch goes under.
  expect(head.center[1]-rootY,who+" head").toBeGreaterThan(v.heightMeters*.65);
  expect(head.center[1]-rootY,who+" head").toBeLessThan(v.heightMeters*1.02);
  expect(torso.length,who+" torso volumes").toBeGreaterThanOrEqual(2);
  for(const t of torso){
    expect(t.center[1]-rootY,who+" torso").toBeLessThan(v.heightMeters*.8);
    expect(head.center[1]-t.center[1],who+" head above the torso").toBeGreaterThan(head.radius);
  }
  for(const region of ["neck","left_arm","right_arm","left_leg","right_leg"])
    expect(l.volumes[who].some(x=>x.regionId===region),who+" "+region).toBe(true);
}
// The capture starts with the authored loadout. Once staging ends the
// opponent chooses its own actions, with no further test intervention.
async function finishStaging(page:Page):Promise<void>{
  // Observe each frame in the page. A remote polling interval can span
  // the entire windup, particularly under software WebGL.
  const phase = await page.evaluate(()=>new Promise<string>(resolve=>{
    const canvas = document.querySelector<HTMLCanvasElement>("#viewport canvas")!;
    const deadline = performance.now() + 180000;
    const observe = () => {
      const current = (JSON.parse(canvas.dataset.labActors ?? "null") as Lab | null)?.phase;
      if (current === "windup" || performance.now() >= deadline) resolve(current ?? "missing");
      else requestAnimationFrame(observe);
    };
    window.dispatchEvent(new Event("trilok:finish-staging"));
    requestAnimationFrame(observe);
  }));
  expect(phase).toBe("windup");
}
async function open(page:Page,seed:number,extra=""):Promise<Lab>{
  // The skinned characters are the Lab's default (no flag).
  // Regular opponents unless a test asks for a boss (bosses are rare).
  await page.goto("/?lab-stage-opponent&opponent="+seed+(extra.includes("boss=")?"":"&boss=0")+extra);
  // The battle screen opens only once both bodies are built and their clips
  // loaded: never the placeholder bodies (C6.6).
  await expect(page.locator("#loading")).toBeVisible();
  await expect(page.locator("#loading")).toBeHidden({timeout:150_000});
  const opened=await lab(page);
  expect([opened?.hero.ready,opened?.enemy.ready,opened?.hero.clipsReady,opened?.enemy.clipsReady],
    "both characters ready when the battle opens").toEqual([true,true,true,true]);
  // The volumes move onto the body in the frame it is ready.
  await page.waitForTimeout(600);
  await expect(page.locator("#actor-status")).toBeHidden();
  return (await lab(page))!;
}
test("C6.6 L1 and phase A: skinned actors present the Gameplay Lab",async({page})=>{
  test.setTimeout(420_000);
  mkdirSync(output,{recursive:true});
  const errors:string[]=[];
  page.on("pageerror",error=>errors.push(error.message));
  // C6.6 loading: what the page downloads before the fight opens.
  const downloads:{url:string;bytes:number}[]=[];
  page.on("response",response=>{
    const url=response.url();
    if(!/\/anatomy\/|clip|\.json/.test(url))return;
    void response.body().then(b=>downloads.push({url:new URL(url).pathname,bytes:b.length})).catch(()=>{});
  });
  // A tank with a gada (two-handed family).
  const first=await open(page,9);
  const sum=(re:RegExp)=>downloads.filter(d=>re.test(d.url)).reduce((n,d)=>n+d.bytes,0);
  const loadReport={openedAfterMs:first.openedAfterMs,hero:first.hero.load,enemy:first.enemy.load,
    bodyFiles:downloads.filter(d=>/makehuman-body-v1-bin\//.test(d.url)).length,
    bodyBytes:sum(/makehuman-body-v1/),anatomyBytes:sum(/\/anatomy\//),allJsonBytes:sum(/\.json/),
    atlasChunks:downloads.filter(d=>/makehuman-body-v1-0[0-9]{2}\.json\.gz/.test(d.url)).length};
  writeFileSync(output+"/lab-first--metrics.json",JSON.stringify({testedSha:process.env.GITHUB_SHA??"local",
    morphology:"seed-9",clip:"lab-first-load",issues:[],samples:[{snapshot:{...first,loadReport}}]},null,2));
  // The Lab never downloads the 846-target atlas (37 MB); only its bodies' targets.
  expect(loadReport.atlasChunks,"atlas chunks downloaded").toBe(0);
  expect(loadReport.bodyFiles).toBeGreaterThan(10);
  expect(loadReport.bodyFiles).toBeLessThan(200);
  await page.locator("#viewport canvas").screenshot({path:output+"/lab--first.jpg",type:"jpeg",quality:82});
  expect(first.opponent.label).toMatch(/^tank \([a-z-]+\), \d+ years, gada$/);
  expect(first.opponent.equipment).toEqual(["rakshasa_sword"]);
  expect(first.enemy.family).toBe("two-hand");
  expect([first.hero.held,first.enemy.held,first.enemy.shield]).toEqual(["bow","gada",false]);
  expectBody(first,"hero",.15);expectBody(first,"enemy",.12);
  const log:Record<string,unknown>[]=[];
  await shot(page,"idle",log);
  // Standing still, each plays its weapon idle (each fighter draws its own from its weapon's pool).
  await expect.poll(async()=>{const l=await lab(page);return [l?.hero.idle,l?.enemy.idle?.startsWith("greatsword-idle")];},
    {timeout:30_000}).toEqual([expect.stringMatching(/^(archer-bow-idle|longbow-idle)/),true]);
  // The hit marker, damage banner and numbers are scaled to the fighters.
  const markScale=await page.evaluate(()=>Number(getComputedStyle(document.querySelector("#app")!)
    .getPropertyValue("--lab-mark-scale")));
  expect(markScale).toBeGreaterThan(.4);expect(markScale).toBeLessThan(.8);
  // Idle breaks: a fighter standing in its idle breaks it within its first
  // wait. Either fighter counts: since phase 4 the swordsman stalks the
  // archer and stands only between advances, so its first break comes at
  // chance (measured locally, seed 9: 70 s in one run, none in 240 s in
  // another, on 803eb15 and on 909e2cc alike); the archer stands between
  // its moves (its first break by 41 s).
  await expect.poll(async()=>{const l=await lab(page);return (l?.hero.idleBreaks??0)+(l?.enemy.idleBreaks??0);},
    {timeout:150_000,message:"An idle break must play"}).toBeGreaterThan(0);
  await shot(page,"idle-break",log);
  // Holding the strike draws the bow (Precision Arrow is chosen): the
  // Studio's archery: an arrow from the quiver, nocked on the string, held
  // at full draw until the hold is let go.
  // Before the hold the bow is carried, no arrow on the string: the draw
  // seen next is the hold's own.
  const before=(await lab(page))?.hero;
  expect([before?.aiming,before?.bow?.nocked],"The bow is not drawn before the hold").toEqual([false,false]);
  // 6c (owner-approved): a drawing archer gives the stalking blade its
  // chance. If the blade takes its opening during the draw, the draw is cut
  // short (the bow lowers, the arrow stays nocked) and the turn is the
  // blade's: the game's intended behaviour, not a failed release. Slow
  // runners hit it (CI on 7f22d51, 1dad02b, 5afde09; reproduced locally:
  // the full-draw screenshot alone took seconds while the swordsman closed
  // in). Then wait for the hero's next chance and draw again (up to 3 draws);
  // the release checks below are unchanged.
  const pageText=()=>page.evaluate(()=>(globalThis as {trilokCombatLog?:()=>string}).trilokCombatLog?.()??"");
  const cutsSoFar=async()=>((await pageText()).match(/its draw is cut short/g)??[]).length;
  let shotFrames:{ms:number;lab:Lab|null}[]=[];
  for(let draw=1;;draw++){
    const cuts=await cutsSoFar();
    const cut=async()=>(await cutsSoFar())>cuts;
    await holdStrike(page);
    // The quiver draw lasts about 1.2 s and then the held aim (the overdraw
    // hold, mode "drawn") takes over; a slow page's first look can come after
    // it (CI on 8a23b5e), so either counts as drawing while held.
    await expect.poll(async()=>{if(await cut())return "cut";const h=(await lab(page))?.hero;
      return [h?.aiming,h?.bow?.nocked,h?.bow?.mode==="quiver"||h?.bow?.mode==="drawn"&&h?.bow?.clip==="longbow-aim-overdraw"].join();},
      {timeout:30_000,message:"The archer must draw while the strike is held"}).toMatch(/^(true,true,true|cut)$/);
    // Held to the shot's beat (the settled full draw), on the page's clock.
    await expect.poll(async()=>{if(await cut())return true;const s=(await lab(page))?.strike;return !!s?.beat&&s.now>=s.beat-150;},
      {timeout:30_000,message:"The held draw reaches its beat"}).toBe(true);
    if(!await cut())await shot(page,"hero-bow-full-draw",log);
    // The shot: let go, and the release plays.
    // (Phase 3b, ArrowFlight: the release comes by the arrow's flight time
    // before the impact.)
    // (Recorded from a few held frames before the let-go: the release follows
    // it at once.)
    const shooting=record(page,4435);
    await recorded(page,3);
    await page.mouse.up();
    shotFrames=await shooting as {ms:number;lab:Lab|null}[];
    if(!await cut()||draw>=3)break;
    test.info().annotations.push({type:"draw-cut-short",description:`draw ${draw}: the blade took its opening first; drawing again on the hero's next chance`});
    await expect(page.locator("#attack")).toBeEnabled({timeout:60_000});
    await expect.poll(async()=>{const l=await lab(page);return l?.phase==="choice"&&!l?.hero.aiming;},
      {timeout:60_000,message:"The hero can draw again"}).toBe(true);
  }
  const bowFrames=shotFrames.map(f=>({ms:f.ms,clip:f.lab?.hero.clip,bow:f.lab?.hero.bow}));
  log.push({name:"hero-bow-shot-frames",frames:bowFrames});
  // What the page did meanwhile (its own log: slow frames, the hero's clips
  // and cues), shown only if the release was not seen.
  // Two release paths: from the quiver draw (mode "release"), or, when the
  // hold outlasted the draw and the overdraw aim took over, out of the held
  // aim (6d stage C, LAB_AIM_RECOIL: clip longbow-aim-recoil, bow mode
  // "drawn" with the arrow released). A slow page holds past the draw.
  const isRelease=(f:typeof bowFrames[number])=>f.bow?.mode==="release"||f.clip==="longbow-aim-recoil"&&f.bow?.clip==="longbow-aim-recoil";
  const sawRelease=bowFrames.some(f=>isRelease(f)&&f.bow?.released);
  // The longest step of the page's clock between two recorded frames: a
  // pose shown for less than that may never be drawn (CI's software
  // renderer ran at 1-2.5 fps: one 1000 ms frame took the release and the
  // attack's end together).
  const clocks=shotFrames.map(f=>f.lab?.clock).filter((c):c is number=>typeof c==="number");
  const longestStepMs=clocks.slice(1).reduce((m,c,i)=>Math.max(m,c-clocks[i]!),0);
  const pageLog=await page.evaluate(()=>(globalThis as {trilokCombatLog?:()=>string}).trilokCombatLog?.()??"");
  const shotLog=sawRelease?"":pageLog.split("\n")
    .filter(l=>/slow frame|shaders|hero +(attack|cue|bow|anim)|cue +hero|phase/.test(l)).slice(-30).join("\n");
  if(!sawRelease&&longestStepMs>=RELEASE_SHOWN_MIN_MS){
    // Too slow to draw the release pose: the shot must still have been
    // released and the arrow launched (the fight's own log says so).
    test.info().annotations.push({type:"slow-renderer",description:
      `release pose not drawn (a ${Math.round(longestStepMs)} ms frame); checked the release cue and the arrow's launch instead`});
    expect(/cue +hero +bow_release/.test(pageLog)&&/hero +arrow leaves at/.test(pageLog),
      shotLog+"\nthe release cue fires and the arrow leaves").toBe(true);
  }else{
    expect(sawRelease,shotLog+"\nthe release plays and the arrow leaves; frames: "+
      JSON.stringify(shotFrames.map(f=>[f.ms,f.lab?.clock,f.lab?.phase,f.lab?.hero.clip,f.lab?.hero.bow?.mode,f.lab?.hero.bow?.released]))).toBe(true);
    const firstRelease=bowFrames.findIndex(isRelease);
    // Already at full draw when fired: nocked and held until the release
    // (never a second draw from the quiver). 6c: a long wait holds the aim
    // in the overdraw loop ("drawn"), still nocked.
    expect(firstRelease).toBeGreaterThan(0);
    expect(bowFrames.slice(0,firstRelease).every(f=>(f.bow?.mode==="quiver"||f.bow?.mode==="drawn")&&f.bow.nocked),
      "held at full draw until the release").toBe(true);
  }
  await shot(page,"hero-bow-after-release",log);
  await expect(page.locator("#attack")).toBeEnabled({timeout:30_000});
  // A sword attack by the hero: approach, strike, recover.
  await page.keyboard.press("Digit2");
  await expect(page.locator("#weapon-deck .is-equipped")).toContainText("Sword");
  // The canvas metrics are written each frame: wait for the sword in hand
  // and its clips (a read right after the key press can be a frame old).
  await expect.poll(async()=>{const h=(await lab(page))?.hero;return [h?.held,h?.weaponFault,h?.clipsReady];},
    {timeout:60_000,message:"The sword must be in hand and its clips loaded"}).toEqual(["sword",null,true]);
  await page.waitForTimeout(400);
  await shot(page,"hero-sword-idle",log);
  // Record what the actors show every frame through the attack (in the
  // page: screenshots on a software-rendered runner are slower than the
  // 1.19 s Rapid Slash), then capture the end state.
  // Long enough for a closing run first (R3.1) on a slow software renderer,
  // after the opponent's pursuit moves (it may still be finishing a charge).
  // 12 s: the archer now keeps a wider range (owner, 16 Dec), so the run in
  // is longer; on CI's software renderer 8 s missed the contact twice
  // (closest 2.01 m and 2.06 m).
  const recording=record(page,12000);
  await page.locator("#attack").click();
  const frames=await recording as {ms:number;lab:Lab|null}[];
  log.push({name:"hero-melee-frames",frames:frames.map(f=>({ms:f.ms,motion:f.lab?.hero.motion,
    clip:f.lab?.hero.clip,clipSeconds:f.lab?.hero.clipSeconds,separation:f.lab?.separation,
    phase:f.lab?.phase,scheduled:f.lab?.spacing?.scheduled,fighters:f.lab?.fighters}))},
    // What the Lab did with the click (refusals say why).
    {name:"hero-melee-guard",guard:(await lab(page))?.guard??null});
  // The combat event log (every event and its timing) goes with it.
  const combatLog=await page.evaluate(()=>(globalThis as {trilokCombatLog?:()=>string}).trilokCombatLog?.()??"");
  writeFileSync(output+"/lab-hero-melee--metrics.json",JSON.stringify({testedSha:process.env.GITHUB_SHA??"local",
    morphology:"seed-9",clip:"lab-hero-melee",issues:[],samples:[{snapshot:{frames:log[log.length-2],guard:log[log.length-1],
      combatLog:combatLog.split("\n")}}]},null,2));
  // The swing reaches: the attacker closes to its body's stop point, inside
  // the combat reach (1.9 m).
  const closest=Math.min(...frames.map(f=>f.lab?.separation??99));
  expect(closest).toBeLessThan(1.9);
  await shot(page,"hero-melee-after",log);
  await expect(page.locator("#runtime-fault")).toBeHidden();
  // The default sword move is the quick Rapid Slash (strike at 720 ms).
  const meleeShown=frames.some(f=>f.lab&&f.lab.hero.motion!=="idle"&&f.lab.hero.clip!==null);
  // Record the opponent initiating independently and the hero reacting.
  await expect(page.locator("#attack")).toBeEnabled({timeout:20_000});
  const enemyRecording=record(page,6000);
  await finishStaging(page);
  // R0: dodge the incoming strike as soon as its windup shows (accepted or
  // buffered), to time the defence response.
  await page.keyboard.press("KeyD");
  await page.waitForTimeout(500);
  await shot(page,"enemy-1",log);
  await page.waitForTimeout(900);
  await shot(page,"enemy-2",log);
  const enemyFrames=await enemyRecording as {ms:number;lab:Lab|null}[];
  log.push({name:"enemy-turn-frames",frames:enemyFrames.map(f=>({ms:f.ms,
    enemy:f.lab&&{motion:f.lab.enemy.motion,clip:f.lab.enemy.clip,clipSeconds:f.lab.enemy.clipSeconds},
    hero:f.lab&&{motion:f.lab.hero.motion,clip:f.lab.hero.clip}}))});
  writeFileSync(output+"/lab--metrics.json",JSON.stringify({testedSha:process.env.GITHUB_SHA??"local",
    morphology:"default",clip:"lab-skinned-actors",issues:errors,samples:log.map(x=>({snapshot:x}))},null,2));
  expect(meleeShown,"the hero plays its melee clip").toBe(true);
  await expect(page.locator("#runtime-fault")).toBeHidden();
  const last=await lab(page);
  expect([last?.hero.fault,last?.enemy.fault]).toEqual([null,null]);
  // Restart: a new opponent, and the arena stays covered until its body is
  // built.
  await page.locator("#restart").click();
  await expect(page.locator("#loading")).toBeVisible();
  await expect(page.locator("#loading")).toBeHidden({timeout:150_000});
  const next=(await lab(page))!;
  expect(next.opponent.seed).toBe(10);
  expect(next.enemy.look).toBe(next.opponent.label);
  expect([next.enemy.ready,next.enemy.clipsReady]).toEqual([true,true]);
  // Its own weapons, not the last opponent's (sheathed at first, then drawn).
  await expect.poll(async()=>(await lab(page))?.enemy.held,{timeout:30_000})
    .toBe(next.opponent.loadout.melee?.prop??"bow");
  await expect(page.locator("#message")).toContainText("Your opponent: "+next.opponent.label);
  await shot(page,"restart-new-opponent",log);
  expect(errors).toEqual([]);
});

/** Random opponents: a body, build and weapons per seed, each idle and
 * attacking (shield, bow only, mace, battle axe, sword and shield). */
test("C6.6 phase A: random opponents with their weapons",async({page})=>{
  test.setTimeout(600_000);
  mkdirSync(output,{recursive:true});
  const errors:string[]=[];
  page.on("pageerror",error=>errors.push(error.message));
  const log:Record<string,unknown>[]=[];
  const families:Record<number,string>={3:"shield",11:"bow",7:"one-hand",8:"two-hand",20:"shield"};
  for(const seed of [3,11,7,8,20]){
    const l=await open(page,seed);
    expectBody(l,"enemy",.12);
    expect(l.enemy.family,"seed "+seed).toBe(families[seed]);
    expect(l.enemy.shield,"seed "+seed).toBe(families[seed]==="shield");
    log.push({name:"opponent-"+seed+"-body",enemy:l.enemy,volumes:l.volumes.enemy});
    expect(l.opponent.equipment[0]).toBe(seed===11?"rakshasa_bow":"rakshasa_sword");
    await shot(page,"opponent-"+seed+"-idle",log);
    // Record the opponent initiating after the loadout check.
    await expect(page.locator("#attack")).toBeEnabled({timeout:20_000});
    const recording=record(page,4500);
    await finishStaging(page);
    await page.waitForTimeout(1400);
    await shot(page,"opponent-"+seed+"-attack",log);
    const frames=await recording as {ms:number;lab:Lab|null}[];
    const clips=[...new Set(frames.map(f=>f.lab?.enemy.clip).filter(Boolean))];
    log.push({name:"opponent-"+seed+"-frames",clips,label:l.opponent.label});
    await expect(page.locator("#runtime-fault")).toBeHidden();
    const last=await lab(page);
    expect([last?.hero.fault,last?.enemy.fault]).toEqual([null,null]);
  }
  writeFileSync(output+"/lab-opponents--metrics.json",JSON.stringify({testedSha:process.env.GITHUB_SHA??"local",morphology:"random",
    clip:"lab-random-opponents",issues:errors,samples:log.map(x=>({snapshot:x}))},null,2));
  expect(errors).toEqual([]);
});

/** C6.6 rework R0: the feel baseline on the fixed-step clock (every frame
 * is 1/60 s of game time, so a slow test machine measures what a fast one
 * would): foot slide per state, the dodge's response and the contact gaps.
 * One scripted exchange: the archer draws, switches to the sword and
 * attacks; the opponent attacks and is dodged at its windup. */
for(const variant of ["legacy","current"] as const)
test("C6.6 R0: combat feel ("+variant+" motion, fixed step)",async({page})=>{
  test.setTimeout(900_000);
  mkdirSync(output,{recursive:true});
  const errors:string[]=[];
  page.on("pageerror",error=>errors.push(error.message));
  // The spacing is measured without the idle charge (6c), which ends it on purpose.
  await open(page,9,"&lab-step=60&idle-charge-ms=off"+(variant==="legacy"?"&lab-legacy-motion":""));
  if(variant==="current"){
    // R2: during the decision the fighters circle and settle at their band
    // (a bow against a melee fighter keeps well clear, about 8 m).
    // Sampled over 2.5 s of game time (the fixed step: a slow machine
    // renders few frames a second, so real time says little).
    const lines:number[]=[],gaps:number[]=[];
    const begin=(await lab(page))?.clock??0;
    for(let i=0;i<1200;i++){
      const l=await lab(page);
      if(l?.spacing){lines.push(l.spacing.line);gaps.push(l.separation);}
      if((l?.clock??begin)-begin>=2500&&lines.length>=6)break;
      await page.waitForTimeout(250);
    }
    writeFileSync(output+"/lab-spacing--metrics.json",JSON.stringify({testedSha:process.env.GITHUB_SHA??"local",
      morphology:"seed-9",clip:"lab-spacing-r2",issues:[],samples:[{snapshot:{lines,gaps}}]},null,2));
    expect(Math.max(...lines)-Math.min(...lines),"the combat line turns (circling)").toBeGreaterThan(.05);
    // Owner (16 Dec): the archer keeps the blade well away and is never held
    // to a band; it only must not let the gap close.
    expect(gaps[gaps.length-1]!,"the archer keeps its range").toBeGreaterThan(Math.min(gaps[0]!,6)-.3);
  }
  // The archer draws while the strike is held, then lowers it (Escape).
  await holdStrike(page);
  await expect.poll(async()=>(await lab(page))?.hero.bow?.nocked,{timeout:120_000}).toBe(true);
  await page.keyboard.press("Escape");
  await expect.poll(async()=>(await lab(page))?.strike?.held,{timeout:30_000}).toBe(false);
  await page.mouse.up();
  await page.keyboard.press("Digit2");
  await expect.poll(async()=>{const h=(await lab(page))?.hero;return [h?.held,h?.clipsReady];},
    {timeout:120_000}).toEqual(["sword",true]);
  await page.locator("#attack").click();
  await expect.poll(async()=>(await lab(page))?.feel.contacts.length??0,{timeout:180_000}).toBeGreaterThan(0);
  await expect(page.locator("#attack")).toBeEnabled({timeout:180_000});
  await finishStaging(page);
  // Dodge once, just before the strike (R4: an early press whiffs and locks
  // the defence out, so the review waits for the window instead of mashing).
  for(let i=0;i<3000;i++){
    const l=await lab(page);
    if((l?.feel.defences.length??0)>0||l?.phase!=="windup")break;
    const r=l?.reaction;
    const o=r?.options.find(x=>x.technique==="dodge")??r?.options[0];
    if(r&&o&&!r.locked&&r.now>=Math.max(o.opens,o.target-60)){
      await page.keyboard.press("KeyD");
      await page.waitForTimeout(100);
      continue;
    }
    await page.waitForTimeout(20);
  }
  await expect.poll(async()=>(await lab(page))?.feel.defences.length??0,{timeout:60_000}).toBeGreaterThan(0);
  await expect(page.locator("#attack")).toBeEnabled({timeout:240_000});
  await page.waitForTimeout(1500);
  const end=(await lab(page))!;
  const feel=end.feel;
  await shot(page,"r0-"+variant+"-end",[]);
  // Save the slide measurements and invariants before checking for regressions.
  writeFileSync(output+"/lab-feel-"+variant+"--metrics.json",JSON.stringify({testedSha:process.env.GITHUB_SHA??"local",
    morphology:"seed-9",clip:"lab-feel-"+variant,issues:errors,
    samples:[{snapshot:{...feel,invariants:end.invariants??null,
      // Phase 1: pose pops (one-frame joint speed spikes) per fighter.
      pose:{hero:(end.hero as {pose?:unknown}).pose??null,enemy:(end.enemy as {pose?:unknown}).pose??null}}}]},null,2));
  expect(Object.keys(feel.slide.hero??{}).length,"foot slide measured").toBeGreaterThan(0);
  // Evaluate both fighters, independently of whether the legs were
  // correctly layered. A tiny plant sample cannot establish sustained slip.
  if(variant==="current")for(const who of ["hero","enemy"] as const){
    const slide=feel.slide[who]?.movingStrike as
      {plantedSeconds:number;meanSpeed:number;visibleShare:number}|undefined;
    if(slide&&slide.plantedSeconds>=.35){
      expect(slide.meanSpeed,`${who} moving strike planted-foot speed (m/s)`).toBeLessThan(1);
      expect(slide.visibleShare,`${who} moving strike visible sliding`).toBeLessThan(.8);
    }
  }
  expect(feel.contacts.length,"contact gaps measured").toBeGreaterThan(0);
  expect(errors).toEqual([]);
});

/** Owner direction: bosses are rare, stronger, and nimble to huge. A forced
 * boss: its phase banner, its stats, and a body taller than a regular's. */
test("C6.6: a boss opponent",async({page})=>{
  test.setTimeout(300_000);
  mkdirSync(output,{recursive:true});
  const errors:string[]=[];
  page.on("pageerror",error=>errors.push(error.message));
  const opened=await open(page,3,"&boss=1");
  expect(opened.opponent.label.startsWith("BOSS")).toBe(true);
  await expect(page.locator("#boss-phase-name")).toBeVisible();
  await expect(page.locator("#enemy-hp")).toContainText("170");
  expect(opened.enemy.heightMeters).toBeGreaterThan(1.6);
  await shot(page,"boss",[]);
  // A mark placed off-screen (a damage number for a hit near the camera)
  // never grows the page: unclipped, mobile Chrome zoomed out to fit it.
  const page0=await page.evaluate(()=>[document.documentElement.scrollWidth,document.documentElement.scrollHeight]);
  const grown=await page.evaluate(()=>{const d=document.createElement("div");d.style.position="absolute";
    d.style.left=(innerWidth+140)+"px";d.style.top=(innerHeight+90)+"px";d.textContent="12";
    document.querySelector("#app")!.append(d);const r=[document.documentElement.scrollWidth,document.documentElement.scrollHeight];
    d.remove();return r;});
  expect(grown).toEqual(page0);
  expect(errors).toEqual([]);
});

// Unlike the capture fixtures, exercise default autonomous initiation in CI.
test("a player strike can overlap an incoming attack", async ({page}) => {
  test.setTimeout(90000);
  const errors: string[] = [];
  page.on("pageerror", e => errors.push(e.message));
  await page.goto("/?actors=proxy");
  await expect(page.locator("#loading")).toBeHidden({timeout:30000});
  // Software WebGL can take longer to complete a pointer click than the
  // windup lasts. Activate the keyboard click path on the first incoming cue.
  const overlapped = await page.evaluate(() => new Promise<{phase:string;log:string}>(resolve => {
    const phase = document.querySelector("#phase")!;
    const button = document.querySelector<HTMLButtonElement>("#attack")!;
    const attempt = () => {
      if (phase.textContent !== "INCOMING" || button.disabled) return;
      observer.disconnect();
      button.click();
      const log = (globalThis as {trilokCombatLog?:()=>string}).trilokCombatLog?.() ?? "";
      resolve({phase:String(phase.textContent),log:log.split("\n").slice(-18).join("\n")});
    };
    const observer = new MutationObserver(attempt);
    observer.observe(phase, {childList:true,subtree:true});
    attempt();
  }));
  expect(overlapped.phase,overlapped.log).toBe("BOTH STRIKING");
  await expect(page.locator("#phase")).toHaveText("THE DUEL");
  await expect(page.locator("#runtime-fault")).toBeHidden();
  expect(errors).toEqual([]);
});

test("contextual strike goals work with pointer and keyboard", async ({page}) => {
  test.setTimeout(90000);
  await page.goto("/?actors=proxy&lab-stage-opponent");
  await expect(page.locator("#loading")).toBeHidden({timeout:30000});
  // Phase C, Slice 3. Inspect the actual deck before staging ends.
  const goal = (id: string) => page.locator('#move-deck [data-goal="' + id + '"]');
  await expect(goal("attack")).toHaveAttribute("aria-pressed","true");
  await goal("interrupt").click();
  await expect(goal("interrupt")).toHaveAttribute("data-combat-move","quick_draw");
  await expect(goal("interrupt")).toHaveAttribute("aria-pressed","true");
  await page.keyboard.press("KeyQ");
  await expect(goal("conserve")).toHaveAttribute("aria-pressed","true");
  await goal("attack").click();
  await expect(goal("attack")).toHaveAttribute("data-combat-move","arrow");
  await page.keyboard.press("Digit2");
  await expect(goal("exploit")).toBeEnabled();
  await goal("conserve").click();
  await expect(goal("conserve")).toHaveAttribute("data-combat-move","slash");
  await page.locator("#attack").click();
  await expect.poll(() => page.evaluate(() =>
    (globalThis as {trilokCombatLog?:()=>string}).trilokCombatLog?.() ?? "")).toContain("conserve -> slash");
  await expect(page.locator("#phase")).toHaveText("THE DUEL");
  await expect(page.locator("#runtime-fault")).toBeHidden();
});

test("performance capture reaches downloaded combat logs and fault reports",async({page})=>{
  test.setTimeout(90000);
  await page.goto("/?actors=proxy&lab-stage-opponent&lab-step=20");
  await expect(page.locator("#loading")).toBeHidden({timeout:30000});
  const log=()=>page.evaluate(()=>(globalThis as {trilokCombatLog?:()=>string}).trilokCombatLog?.() ?? "");
  expect(await log()).not.toContain("# PERF");
  await page.locator("#contact-tools summary").click();
  await page.getByLabel("Performance",{exact:true}).check();
  await page.locator("#contact-tools summary").click();
  await expect.poll(log,{timeout:30000}).toContain("# PERF sample");
  const download=page.waitForEvent("download");
  await page.locator("#combat-log").click();
  const text=readFileSync(await (await download).path(),"utf8");
  expect(text).toContain("# PERF summary");
  expect(text).toMatch(/# PERF sample f\d+-f\d+ .*GPUms=.*CPUms\/draw .*submit=.*peakSteps=3/);
  expect(text).toContain("# PERF graphics");
  expect(text).toContain("shadowSync=draw");
  expect(text).toContain("# pacing intervals=");
  expect(text).toContain("opaqueDraw=");
  expect(text).toMatch(/avgShadowCalls=[1-9]/);
  expect(text).toContain("shadowPass=");
  expect(text).toContain("renderList=");
  expect(text).toContain("sceneMatrices=");
  // Capture clipboard writes locally without requiring OS clipboard access.
  const report=await page.evaluate(async()=>{
    let copied="";
    Object.defineProperty(navigator,"clipboard",{value:{writeText:async(s:string)=>{copied=s;}}});
    document.querySelector<HTMLButtonElement>("#fault-copy")!.click();
    return copied;
  });
  expect(report).toContain("# PERF summary");
  expect(report).toContain("# PERF sample");
  await expect(page.locator("#runtime-fault")).toBeHidden();
});

test("a drawn arrow survives an incoming miss and releases once after dodging",async({page})=>{
  test.setTimeout(240_000);
  await page.setViewportSize({width:840,height:500});
  await page.addInitScript(()=>localStorage.setItem("trilok.selfCollision.v1.volumes","true"));
  await open(page,11,"&lab-step=20");
  await expect(page.locator("input[name=volumes]")).toBeChecked();
  await page.keyboard.down("Space");
  // Run input on the page clock. A round trip to the driver can outlast
  // a dodge window, especially with software rendering.
  const result=await page.evaluate(async()=>{
    const canvas=document.querySelector<HTMLCanvasElement>("#viewport canvas")!;
    const status=()=>JSON.parse(canvas.dataset.labActors!) as Lab;
    const frame=()=>new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()));
    // (The bow comes into its hand first, then the string back.)
    for(let n=0;n<120&&status().strike?.beat==null;n++)await frame();
    const before=status().strike?.beat;
    window.dispatchEvent(new Event("trilok:finish-staging"));
    let dodged=false,held=false;
    for(let n=0;n<100;n++){
      await frame();
      const s=status(),w=s.reaction,option=w?.options.find(o=>o.technique==="dodge");
      if(!dodged&&w&&option&&w.now>=option.opens&&w.now<=option.closes){
        window.dispatchEvent(new KeyboardEvent("keydown",{code:"KeyD"}));
        dodged=true;
      }
      if(dodged&&!w){
        held=!!s.strike?.held&&s.strike.beat===before&&before!=null;
        window.dispatchEvent(new KeyboardEvent("keyup",{code:"Space"}));
        break;
      }
    }
    for(let i=0;i<22;i++)await frame();
    const log=(globalThis as {trilokCombatLog?:()=>string}).trilokCombatLog?.()??"";
    return {held,shots:(log.match(/player-input attack arrow/g)??[]).length,
      outcome:log.split("\n").find(line=>line.includes("outcome")&&line.includes("on hero"))};
  });
  await page.keyboard.up("Space");
  expect(result.outcome).toMatch(/dodge .*dmg 0/);
  expect(result.held).toBe(true);
  expect(result.shots).toBe(1);
  await expect(page.locator("#runtime-fault")).toBeHidden();
});
