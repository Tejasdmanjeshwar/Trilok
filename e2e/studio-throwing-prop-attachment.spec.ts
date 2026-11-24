import {test,expect} from "@playwright/test";
import {mkdirSync} from "node:fs";

test("source-backed throwing spear frame equips and survives Studio pose/body regeneration",async({page})=>{
  test.setTimeout(180_000);
  const errors:string[]=[];
  page.on("pageerror",error=>errors.push(error.message));
  await page.goto("/studio/");
  await expect(page.locator("html")).toHaveAttribute("data-studio-ready","true",
    {timeout:90_000});
  await page.getByRole("button",{name:"Pose",exact:true}).click();
  const equipment=page.locator("#studio-sword-hand");
  await equipment.selectOption("throwing-right");
  await expect(equipment).toHaveValue("throwing-right");
  const focus=page.locator("#studio-sword-focus");
  await expect(focus).toBeEnabled();
  await focus.click();
  await expect(page.locator("#studio-return-focus")).toBeEnabled();
  await page.waitForTimeout(650);
  mkdirSync("test-results/studio-throwing-prop",{recursive:true});
  await page.screenshot({
    path:"test-results/studio-throwing-prop/"+test.info().project.name+"-right-hand-source-frame.png",
    fullPage:true,
  });
  await page.locator("#studio-pose-select").selectOption("shoulder");
  await expect(equipment).toHaveValue("throwing-right");
  await focus.click();
  await page.waitForTimeout(650);
  await page.screenshot({
    path:"test-results/studio-throwing-prop/"+test.info().project.name+"-right-hand-posed.png",
    fullPage:true,
  });
  await page.getByRole("button",{name:"Body",exact:true}).click();
  await page.locator("#studio-preset").selectOption("largeHands");
  await expect(page.locator("#studio-editor-message")).toBeEmpty({timeout:90_000});
  await page.getByRole("button",{name:"Pose",exact:true}).click();
  await expect(equipment).toHaveValue("throwing-right");
  await expect(focus).toBeEnabled();
  await focus.click();
  await page.waitForTimeout(650);
  await page.screenshot({
    path:"test-results/studio-throwing-prop/"+test.info().project.name+"-right-hand-large-hands.png",
    fullPage:true,
  });
  await equipment.selectOption("none");
  await expect(focus).toBeDisabled();
  expect(errors).toEqual([]);
});
