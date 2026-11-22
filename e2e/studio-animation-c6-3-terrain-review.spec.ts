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
    // Exercise the real idle animation over multiple source frames, not a paused pose.
    await page.locator("#studio-animation-play").click();
    // Sample FROM PLAYBACK START. Previous QA started after 1.6 seconds
    // and hid the one-frame rejection that permanently latched both feet.
    const early=await page.evaluate(async()=>{
      const canvas=document.querySelector<HTMLCanvasElement>("#studio-viewport canvas");
      const frames:unknown[]=[];
      const started=performance.now();
      await new Promise<void>(resolve=>{
        const sample=()=>{
          const raw=canvas?.dataset.c63GroundMetrics;
          if(raw)frames.push({time:performance.now()-started,
            diagnostic:JSON.parse(raw)});
          if(performance.now()-started>=1600)resolve();
          else requestAnimationFrame(sample);
        };
        requestAnimationFrame(sample);
      });
      return frames;
    });
    writeFileSync(folder+"/"+mode+"-startup.json",JSON.stringify(early,null,2));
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
    // Capture real render-frame contact history, not just two screenshots.
    // A stationary sole must not alternate accepted IK and FK on consecutive
    // frames, nor reselect a new world anchor during an unchanged idle hold.
    const timeline=await page.evaluate(async()=>{
      const canvas=document.querySelector<HTMLCanvasElement>("#studio-viewport canvas");
      const frames:{time:number;contact:{plantedFeet:number;unreachableFeet:number};
        feet:{side:string;worldAnchor:number[];planted:boolean;worldPoint:number[]}[]}[]=[];
      const started=performance.now();
      await new Promise<void>(resolve=>{
        const sample=()=>{
          const raw=canvas?.dataset.c63GroundMetrics;
          if(raw){
            const state=JSON.parse(raw);
            frames.push({time:performance.now()-started,
              contact:state.contact,feet:state.feet});
          }
          if(performance.now()-started>=2200)resolve();
          else requestAnimationFrame(sample);
        };
        requestAnimationFrame(sample);
      });
      return frames;
    });
    writeFileSync(folder+"/"+mode+"-timeline.json",JSON.stringify(timeline,null,2));
    const refusalTotals={
      sourceDelta:0,analyticReach:0,rawSolve:0,filteredSolve:0,
      latched:0,pelvisSettling:0,
    };
    for(const frame of timeline){
      const causes=(frame.contact as typeof frame.contact & {
        staticRejections?:Partial<typeof refusalTotals>}).staticRejections;
      for(const key of Object.keys(refusalTotals) as (keyof typeof refusalTotals)[])
        refusalTotals[key]+=causes?.[key]??0;
    }
    writeFileSync(folder+"/"+mode+"-refusals.json",
      JSON.stringify(refusalTotals,null,2));
    expect(timeline.length).toBeGreaterThan(8);
    // Final-sample acceptance can conceal a later contact loss or a foot
    // suspended above the terrain. Test EVERY settled pose against the
    // immutable world anchor, not just the binary planted flag.
    for(const frame of timeline){
      expect(frame.contact.plantedFeet,
        mode+" must keep both actual skinned soles supported throughout idle")
        .toBe(2);
      for(const foot of frame.feet){
        expect(foot.planted).toBe(true);
        const slip=Math.hypot(...foot.worldPoint.map((axis,i)=>
          axis-foot.worldAnchor[i]!));
        expect(slip,mode+" stance-foot drift (m)").toBeLessThanOrEqual(.015);
        expect(Math.abs(foot.worldPoint[1]!-foot.worldAnchor[1]!),
          mode+" support vertical error (m)").toBeLessThanOrEqual(.015);
      }
    }
    const firstAnchor=new Map<string,number[]>();
    let rejectionFrames=0;
    let plantedToSwingTransitions=0;
    let swingToPlantedTransitions=0;
    for(let i=0;i<timeline.length;i++){
      const current=timeline[i]!;
      if(current.contact.unreachableFeet>0)rejectionFrames++;
      for(let k=0;k<current.feet.length;k++){
        const foot=current.feet[k]!;
        if(foot.planted){
          const anchored=firstAnchor.get(foot.side);
          if(anchored)expect(foot.worldAnchor).toEqual(anchored);
          else firstAnchor.set(foot.side,foot.worldAnchor);
        }
        if(i>0){
          const previous=timeline[i-1]!.feet[k]!;
          if(previous.planted&&!foot.planted)plantedToSwingTransitions++;
          if(!previous.planted&&foot.planted)swingToPlantedTransitions++;
        }
      }
    }
    expect(rejectionFrames,"A rejected idle target must not retry every frame")
      .toBeLessThanOrEqual(2);
    expect(swingToPlantedTransitions,"Stationary feet must not reacquire repeatedly")
      .toBeLessThanOrEqual(2);
    expect(plantedToSwingTransitions,"Stationary support must not chatter")
      .toBeLessThanOrEqual(2);
    expect(second.contact.sampledSoleFeet).toBe(2);
    expect(second.contact.plantedFeet,
      "Both stationary skinned feet must remain supported on mild terrain").toBe(2);
    expect(second.feet.every(f=>f.skinned)).toBe(true);
    const bySide=new Map(first.feet.map(foot=>[foot.side,foot]));
    for(const foot of second.feet){
      const before=bySide.get(foot.side);
      if(before?.planted&&foot.planted)
        expect(foot.worldAnchor).toEqual(before.worldAnchor);
    }
    // A five-centimetre presentation-only clearance budget is bounded and
    // does not modify the authoritative actor root on a 10cm split surface.
    expect(Math.abs(second.contact.pelvisOffsetMeters)).toBeLessThanOrEqual(.05001);
    // A Boolean contact flag is NOT evidence of ground contact. Previous
    // attempts passed despite a photographed skinned sole 6-8 cm underground.
    expect(second.contact.maxAnchorSlipMeters,
      "Stationary stance must not drift centimetres from its world anchor")
      .toBeLessThanOrEqual(.015);
    expect(second.contact.maxPenetrationMeters,
      "Stationary skinned sole must not visibly penetrate its terrain")
      .toBeLessThanOrEqual(.01);
  }
});
