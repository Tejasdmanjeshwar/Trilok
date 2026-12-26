import {test,expect,type Page} from "@playwright/test";
import {mkdirSync,writeFileSync} from "node:fs";

const output="test-results/studio-c6-4";
async function capture(page:Page,label:string):Promise<Buffer>{
  mkdirSync(output,{recursive:true});
  await page.waitForTimeout(175);
  return page.locator("#studio-viewport canvas").screenshot({
    path:output+"/"+label+".png",
  });
}
async function openPose(page:Page):Promise<void>{
  await page.emulateMedia({reducedMotion:"reduce"});
  await page.goto("/studio/");
  await expect(page.locator("html")).toHaveAttribute("data-studio-ready","true",
    {timeout:180_000});
  await page.locator('[data-section="pose"]').click();
}
async function view(page:Page,angle:"front"|"rear"|"side"|"three-quarter"):Promise<void>{
  await page.locator('[data-section="view"]').click();
  await page.locator('[data-view="'+angle+'"]').click();
  await page.locator('[data-section="pose"]').click();
}
async function pace(page:Page,value:number):Promise<void>{
  await page.locator("#studio-movement-speed").evaluate((element,next)=>{
    const slider=element as HTMLInputElement;
    slider.value=String(next);
    slider.dispatchEvent(new Event("input",{bubbles:true}));
  },value);
}
async function blend(page:Page,value:number):Promise<void>{
  await page.locator("#studio-upper-weight").evaluate((element,next)=>{
    const slider=element as HTMLInputElement;
    slider.value=String(next);
    slider.dispatchEvent(new Event("input",{bubbles:true}));
  },value);
}
test("C6.4 licensed-safe MakeHuman skinned equipment + FK + preparation evidence",
  async({page},info)=>{
  test.setTimeout(780_000);
  const errors:string[]=[];
  page.on("pageerror",e=>errors.push(e.message));
  await page.setViewportSize({width:1250,height:850});
  const runtime:Record<string,unknown>={project:info.project.name,
    captureTime:new Date().toISOString(),scenes:[]};
  const metrics=runtime.scenes as Record<string,unknown>[];
  async function record(name:string){
    const started=Date.now();
    await capture(page,name);
    const memory=await page.evaluate(()=>{
      const perf=performance as Performance&{
        memory?:{usedJSHeapSize:number;totalJSHeapSize:number}};
      return {usedJsHeapBytes:perf.memory?.usedJSHeapSize??null,
        heapTotalBytes:perf.memory?.totalJSHeapSize??null};
    });
    metrics.push({name,capturedAtMs:started,elapsedMs:Date.now()-started,
      ...memory});
  }

  await openPose(page);
  await page.locator("#studio-animation-select").selectOption("locomotion-preview");
  await expect(page.locator("#studio-animation-play")).toBeEnabled({timeout:60_000});
  const animation=page.locator("#studio-animation-select");
  const play=page.locator("#studio-animation-play");
  const weapon=page.locator("#studio-sword-hand");
  const upper=page.locator("#studio-upper-mode");

  await record("01-fk-idle-unarmed");
  await weapon.selectOption("right");
  await expect(animation).toHaveValue("locomotion-preview");
  // A weapon comes with its own stance clip (C6.6 batch 4c).
  await expect(upper).toHaveValue("authored");
  await record("02-sword-ready-idle");
  await view(page,"side");
  await record("03-sword-ready-side");
  await view(page,"front");
  await pace(page,.58);
  await play.click();
  await expect(play).toHaveText("Pause");
  await page.waitForTimeout(580);
  await record("04-sword-walk-playing");
  await page.locator("#studio-animation-reset").click();
  await expect(play).toHaveText("Play");
  // A weapon comes with its own stance clip (C6.6 batch 4c).
  await expect(upper).toHaveValue("authored");
  await record("05-sword-reset-contact");
  await pace(page,.86);
  await play.click();
  await page.waitForTimeout(580);
  await record("06-sword-run-playing");
  await play.click();

  await blend(page,.25);
  await page.waitForTimeout(400);
  await expect(page.locator("#studio-upper-weight-value")).toHaveText("25%");
  await record("07-sword-torso-blend");
  await blend(page,1);
  await page.waitForTimeout(400);

  await weapon.selectOption("sword-shield-right");
  await expect(animation).toHaveValue("locomotion-preview");
  await record("08-sword-shield-idle");
  await page.locator("#studio-shield-stance").selectOption("attack-ready");
  await expect(animation).toHaveValue("locomotion-preview");
  await pace(page,.6);
  await record("09-sword-shield-walk");
  await view(page,"rear");
  await record("10-sword-shield-rear");
  await view(page,"front");

  await weapon.selectOption("longsword-right");
  await expect(animation).toHaveValue("locomotion-preview");
  await record("11-two-handed-sword");
  await weapon.selectOption("staff-right");
  await record("12-staff-ready");

  await weapon.selectOption("bow-left");
  await page.locator("#studio-archery-state").selectOption("rest");
  await record("13-bow-rest");
  // An archery position is a frame of the archer's own clip (C6.5 batch 16);
  // walking with the bow is chosen again after it.
  await page.locator("#studio-archery-state").selectOption("aim");
  await expect(animation).toHaveValue("archer-draw-arrow-from-quiver");
  await record("14-bow-aim");
  await animation.selectOption("locomotion-preview");
  await expect(animation).toHaveValue("locomotion-preview");
  await pace(page,.54);
  await record("15-bow-walk-aim");
  await view(page,"three-quarter");
  await record("16-bow-aim-three-quarter");
  await view(page,"front");

  await weapon.selectOption("none");
  await upper.selectOption("cast-one");
  await record("17-one-hand-cast-ready");
  await upper.selectOption("cast-two");
  await record("18-two-hand-cast-ready");
  await upper.selectOption("throw-stone");
  await record("19-stone-throw-ready");
  await upper.selectOption("throw-spear");
  await record("20-spear-throw-ready-no-prop");

  await upper.selectOption("equipment");
  await weapon.selectOption("right");
  for(const body of ["short","tall","muscular"]){
    await page.locator('[data-section="body"]').click();
    await page.locator("#studio-preset").selectOption(body);
    await expect(page.locator("#studio-editor-message")).toBeEmpty({timeout:120_000});
    await page.locator('[data-section="pose"]').click();
    await expect(animation).toHaveValue("locomotion-preview");
    await pace(page,.6);
    await record("21-"+body+"-sword-walk");
  }
  await weapon.selectOption("left");
  await record("24-mirrored-left-hand");
  await view(page,"rear");
  await record("25-left-hand-rear");
  await expect(page.locator("#studio-error")).toBeHidden();
  expect(errors,"uncaught browser errors").toEqual([]);
  mkdirSync(output,{recursive:true});
  writeFileSync(output+"/runtime-evidence.json",
    JSON.stringify({...runtime,pageErrors:errors},null,2));
  expect(metrics.length).toBe(25);
});
