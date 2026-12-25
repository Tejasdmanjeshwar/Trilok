import {test,expect} from "@playwright/test";

test("Animals shows the elephant, plays its clips and returns to the character",async({page})=>{
  test.setTimeout(180_000);
  const errors:string[]=[];
  page.on("pageerror",error=>errors.push(error.message));
  await page.emulateMedia({reducedMotion:"reduce"});
  await page.goto("/studio/");
  await expect(page.locator("html")).toHaveAttribute("data-studio-ready","true",{timeout:90_000});
  await page.locator('[data-section="animals"]').click();
  await expect(page.locator("#studio-animal-play")).toBeEnabled({timeout:60_000});
  await expect(page.locator("#studio-viewport")).toBeHidden();
  await expect(page.locator("#studio-scene-label")).toHaveText("Asian elephant · Idle");

  await page.locator('#studio-animal-uses [data-choice="battle"]').click();
  await expect(page.locator('#studio-animal-clips [data-choice="Walk"]')).toHaveCount(0);
  // One-shot clips play once, then stop on their last frame.
  await page.locator('#studio-animal-clips [data-choice="Attack"]').click();
  await expect(page.locator("#studio-animal-loop")).not.toBeChecked();
  await expect(page.locator("#studio-animal-clock")).toHaveText("1.30 / 1.30 s",{timeout:30_000});
  await expect(page.locator("#studio-animal-play")).toHaveText("Play");

  const canvas=page.locator("#studio-animal-viewport canvas");
  const seek=(value:number)=>page.locator("#studio-animal-time").evaluate((node,seconds)=>{
    (node as HTMLInputElement).value=String(seconds);
    node.dispatchEvent(new Event("input",{bubbles:true}));
  },value);
  await seek(0);
  const rest=await canvas.screenshot();
  await seek(.6);
  expect(rest.equals(await canvas.screenshot()),"attack must move the animal").toBe(false);

  await page.locator('[data-section="character"]').click();
  await expect(page.locator("#studio-viewport canvas")).toBeVisible();
  await expect(page.locator("#studio-animal-stage")).toBeHidden();
  await expect(page.locator("#studio-scene-label")).toContainText("Human");
  expect(errors).toEqual([]);
});
