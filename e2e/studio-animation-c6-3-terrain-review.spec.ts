import {test,expect} from "@playwright/test";
import {mkdirSync,writeFileSync} from "node:fs";

type ContactFrame={
  contact:{plantedFeet:number;sampledSoleFeet:number;unreachableFeet:number;
    maxAnchorSlipMeters:number;maxPenetrationMeters:number;pelvisOffsetMeters:number};
  feet:{side:"left"|"right";worldPoint:number[];worldAnchor:number[];
    planted:boolean;skinned:boolean}[];
  profile:{samples:number;plantSamples:number;contactMeanMs:number};
};
const read=async(page:import("@playwright/test").Page):Promise<ContactFrame>=>{
  const raw=await page.locator("#studio-viewport canvas")
    .getAttribute("data-c63-ground-metrics");
  expect(raw).toBeTruthy();
  return JSON.parse(raw!) as ContactFrame;
};

test("C6.3 visible uneven Studio terrain and fixed stationary support QA",async({page},info)=>{
  test.setTimeout(480_000);
  const folder="test-results/studio-c6-3-terrain/"+info.project.name;
  mkdirSync(folder,{recursive:true});
  for(const mode of ["incline","split","step","irregular"]){
    await page.goto("/studio/?c63-terrain="+mode+"&c63-ground-metrics");
    await expect(page.locator("html")).toHaveAttribute("data-studio-ready","true",
      {timeout:180_000});
    await page.locator('[data-section="pose"]').click();
    await page.locator("#studio-animation-select").selectOption("locomotion-preview");
    await page.waitForTimeout(300);
    const first=await read(page);
    await page.waitForTimeout(600);
    const second=await read(page);
    writeFileSync(folder+"/"+mode+".json",JSON.stringify({first,second},null,2));
    for(const view of ["front","side","rear","three-quarter"]){
      await page.locator('[data-section="view"]').click();
      await page.locator('[data-view="'+view+'"]').click();
      await page.locator('[data-section="pose"]').click();
      await page.locator("#studio-viewport canvas").screenshot({
        path:folder+"/"+mode+"-"+view+".jpg",type:"jpeg",quality:80,
      });
    }
    expect(second.contact.sampledSoleFeet).toBe(2);
    expect(second.contact.plantedFeet,
      "Static nonflat terrain must establish a visible supporting foot").toBeGreaterThan(0);
    expect(second.feet.every(f=>f.skinned)).toBe(true);
    const bySide=new Map(first.feet.map(foot=>[foot.side,foot]));
    for(const foot of second.feet){
      const before=bySide.get(foot.side);
      if(before?.planted&&foot.planted)
        expect(foot.worldAnchor).toEqual(before.worldAnchor);
    }
    expect(Math.abs(second.contact.pelvisOffsetMeters)).toBeLessThanOrEqual(.02501);
    expect(second.contact.maxAnchorSlipMeters).toBeLessThanOrEqual(.12);
    expect(second.contact.maxPenetrationMeters).toBeLessThanOrEqual(.12);
  }
});
