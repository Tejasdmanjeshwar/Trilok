import {expect,type Page} from "@playwright/test";

/** The placeholder bodies take a weapon only between the enemy's actions, so
 * press as a player does: again, until it is in the hand. (Quickly: with no
 * defence the enemy archer ends the fight within seconds.) */
export async function takeSword(page:Page):Promise<void>{
  await expect(async()=>{
    await page.keyboard.press("Digit2");
    await expect(page.locator("#weapon-deck .is-equipped")).toContainText("Sword",{timeout:200});
  }).toPass({timeout:20_000,intervals:[50]});
}
