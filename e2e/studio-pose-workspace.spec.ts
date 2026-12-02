import {test,expect,type Page} from "@playwright/test";
import {mkdirSync} from "node:fs";
import {renderedScreenshot} from "./rendered-canvas";

/** Pose workspace layout: modes, layer stack, chips, direction pad, stance
 * transition tester and the transport bar under the preview. Screenshots go
 * to the targeted-evidence folder so each run publishes them. */
const output="test-results/studio-pose-forensics";
async function shot(page:Page,name:string):Promise<void>{
  mkdirSync(output,{recursive:true});
  await renderedScreenshot(page,`${output}/ui-${name}.jpg`,{quality:80});
}

test("pose workspace modes, chips, pad and A→B transition",async({page})=>{
  test.setTimeout(240_000);
  const errors:string[]=[];
  page.on("pageerror",e=>errors.push(e.message));
  page.on("console",m=>{if(m.type()==="error")console.log("[studio console error]",m.text());});
  await page.emulateMedia({reducedMotion:"reduce"});
  await page.goto("/studio/");
  await expect(page.locator("html")).toHaveAttribute("data-studio-ready","true",{timeout:180_000});
  const transport=page.locator("#studio-transport");
  await expect(transport).toBeHidden();
  await page.locator('[data-section="pose"]').click();

  // Animate is the default: every layer card except the tester, transport visible.
  await expect(page.locator("#studio-pose-panel")).toHaveAttribute("data-pose-mode","animate");
  await expect(transport).toBeVisible();
  for(const layer of ["base","body-pose","stance","prop","face"])
    await expect(page.locator(`[data-layer="${layer}"]`)).toBeVisible();
  await expect(page.locator('[data-layer="transition"]')).toBeHidden();
  // The transport never covers the canvas.
  await expect.poll(async()=>{
    const canvas=await page.locator("#studio-viewport").boundingBox();
    const bar=await transport.boundingBox();
    return !!canvas&&!!bar&&canvas.y+canvas.height<=bar.y+1;
  }).toBe(true);
  // Desktop transport is one row: Static sits beside Play (it used to wrap
  // onto its own full-width row).
  // Checked at the 1100 px evidence width too, where the preview is narrowest.
  if((page.viewportSize()?.width??0)>=900){
    const before=page.viewportSize()!;
    for(const width of [before.width,1100]){
      await page.setViewportSize({width,height:before.height});
      await page.waitForTimeout(150);
      const play=await page.locator("#studio-animation-play").boundingBox();
      const still=await page.locator("#studio-animation-static").boundingBox();
      expect(play&&still&&Math.abs(play.y-still.y)<4,"Static wraps below Play at "+width+"px").toBe(true);
    }
    await page.setViewportSize(before);
  }
  await shot(page,"01-animate");

  // Direction pad drives the movement mixer.
  await page.locator("#studio-animation-select").selectOption("locomotion-preview");
  await expect(page.locator("#studio-movement-settings")).toBeVisible({timeout:60_000});
  await page.locator('.studio-dpad [data-direction="left"]').click();
  await expect(page.locator("#studio-movement-direction")).toHaveValue("left");
  await expect(page.locator("#studio-movement-speed-value")).not.toHaveText("Standing");
  await page.locator('.studio-dpad [data-direction="stop"]').click();
  await expect(page.locator("#studio-movement-speed-value")).toHaveText("Standing");

  // Stance chips filter the clip list.
  const stance=page.locator("#studio-private-upper-clip");
  await page.locator('[data-chip-target="studio-private-upper-clip"] [data-chip="throw"]').click();
  const visible=await stance.locator("option").evaluateAll(options=>
    options.filter(o=>!(o as HTMLOptionElement).hidden).map(o=>(o as HTMLOptionElement).dataset.category??""));
  expect(visible.filter(Boolean).every(c=>c==="throw")).toBe(true);
  // Five authored throw stances plus four mirrored left-hand copies.
  expect(visible.filter(c=>c==="throw").length).toBe(9);
  await stance.selectOption("throwing-spear-hold");
  await expect(page.locator("#studio-upper-mode")).toHaveValue("authored");
  await expect(page.locator("#studio-animation-select")).toHaveValue("locomotion-preview");
  // The preview header names what is playing, not the old static pose.
  await expect(page.locator("#studio-scene-label")).toHaveText("Human · Spear · ready to throw");
  await shot(page,"02-throw-chip-spear");

  // Pose mode hides playback and the base motion card.
  await page.locator('[data-pose-mode-button="pose"]').click();
  await expect(transport).toBeHidden();
  await expect(page.locator('[data-layer="base"]')).toBeHidden();
  await expect(page.locator('[data-layer="body-pose"]')).toBeVisible();
  await shot(page,"03-pose-mode");

  // Transition mode: A then B through the existing stance blend.
  await page.locator('[data-pose-mode-button="transition"]').click();
  await expect(page.locator('[data-layer="transition"]')).toBeVisible();
  await expect(transport).toBeVisible();
  await page.locator('[data-chip-target="studio-private-upper-clip"] [data-chip="all"]').click();
  await page.locator("#studio-transition-from").selectOption("melee-combat-idle-1h");
  await page.locator("#studio-transition-to").selectOption("spellcasting-idle");
  await page.locator("#studio-transition-hold").fill(".5");
  await page.locator("#studio-transition-run").click();
  await expect(stance).toHaveValue("melee-combat-idle-1h");
  await expect(stance).toHaveValue("spellcasting-idle",{timeout:5_000});
  await page.waitForTimeout(400);
  await shot(page,"04-transition-b");

  // Developer drawer reveals hidden reference poses.
  const dev=page.locator('#studio-upper-mode option[value="cast-one"]');
  expect(await dev.evaluate(o=>(o as HTMLOptionElement).hidden)).toBe(true);
  await page.locator("#studio-dev-drawer summary").click();
  await page.locator("#studio-dev-show").check();
  expect(await dev.evaluate(o=>(o as HTMLOptionElement).hidden)).toBe(false);
  expect(errors).toEqual([]);
});
