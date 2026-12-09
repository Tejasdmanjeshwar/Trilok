import {test,expect,type Page} from "@playwright/test";
import {mkdirSync,writeFileSync} from "node:fs";

/** C6.6 Lab integration (L1): the Gameplay Lab with `?actors=skinned`. The
 * Studio's skinned character presents both combatants; combat runs on the
 * same proxies. Screenshots of idle, a sword attack and an enemy attack, with
 * what each actor shows, go to the Chromium evidence. */
type View={ready:boolean;motion:string;clip:string|null;clipSeconds:number;weapon:string;
  clipsReady:boolean;fault:string|null};
type Lab={hero:View;enemy:View;phase:string};
const output="test-results/studio-pose-forensics";
async function lab(page:Page):Promise<Lab|null>{
  const raw=await page.locator("#viewport canvas").getAttribute("data-lab-actors");
  return raw?JSON.parse(raw) as Lab:null;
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
    const step=()=>{
      out.push({ms:Math.round(performance.now()-start),lab:JSON.parse(canvas.dataset.labActors??"null")});
      if(performance.now()-start<duration)requestAnimationFrame(step);else resolve(out);
    };
    requestAnimationFrame(step);
  }),ms);
}
test("C6.6 L1: skinned actors present the Gameplay Lab",async({page})=>{
  test.setTimeout(420_000);
  mkdirSync(output,{recursive:true});
  const errors:string[]=[];
  page.on("pageerror",error=>errors.push(error.message));
  await page.goto("/?actors=skinned");
  await expect(page.locator("#loading")).toBeHidden({timeout:30_000});
  await expect.poll(async()=>{const l=await lab(page);return !!l?.hero.ready&&!!l?.enemy.ready;},
    {timeout:120_000,message:"Both skinned actors must load"}).toBe(true);
  const log:Record<string,unknown>[]=[];
  await page.waitForTimeout(600);
  await shot(page,"idle",log);
  // A sword attack by the hero: approach, strike, recover.
  await page.keyboard.press("Digit2");
  await expect(page.locator("#weapon-deck .is-equipped")).toContainText("Sword");
  await expect.poll(async()=>(await lab(page))?.hero.clipsReady,
    {timeout:60_000,message:"Sword clips must load"}).toBe(true);
  await page.waitForTimeout(400);
  await shot(page,"hero-sword-idle",log);
  // Record what the actors show every frame through the attack (in the
  // page: screenshots on a software-rendered runner are slower than the
  // 1.19 s Rapid Slash), then capture the end state.
  const recording=record(page,2500);
  await page.locator("#attack").click();
  const frames=await recording as {ms:number;lab:Lab|null}[];
  log.push({name:"hero-melee-frames",frames:frames.map(f=>({ms:f.ms,motion:f.lab?.hero.motion,
    clip:f.lab?.hero.clip,clipSeconds:f.lab?.hero.clipSeconds}))});
  await shot(page,"hero-melee-after",log);
  await expect(page.locator("#runtime-fault")).toBeHidden();
  // The default sword move is the free Rapid Slash (strike at 720 ms).
  const meleeShown=frames.some(f=>f.lab&&f.lab.hero.motion!=="idle"&&f.lab.hero.clip!==null);
  // The enemy's turn: its attack and the hero's reaction.
  await expect(page.locator("#end-turn")).toBeEnabled({timeout:20_000});
  const enemyRecording=record(page,6000);
  await page.locator("#end-turn").click();
  for(const name of ["enemy-1","enemy-2"]){
    await page.waitForTimeout(900);
    await shot(page,name,log);
  }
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
  expect(errors).toEqual([]);
});
