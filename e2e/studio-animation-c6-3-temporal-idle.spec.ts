import {test,expect,type Page} from "@playwright/test";
import {mkdirSync,writeFileSync} from "node:fs";

type Point=readonly [number,number,number];
type Frame={time:number;feet:readonly {side:string;worldPoint:Point;
  worldAnchor:Point;planted:boolean;blend:number}[];
  contact:{pelvisOffsetMeters:number;plantedFeet:number}};
async function capture(page:Page,ms:number):Promise<Frame[]>{
  return page.evaluate(async duration=>{
    const canvas=document.querySelector<HTMLCanvasElement>("#studio-viewport canvas");
    if(!canvas)throw new Error("Missing rendered Studio canvas");
    const values:Frame[]=[];
    const start=performance.now();
    return await new Promise<Frame[]>(resolve=>{
      const tick=()=>{
        const raw=canvas.dataset.c63GroundMetrics;
        if(raw){
          const data=JSON.parse(raw) as Omit<Frame,"time">;
          values.push({time:performance.now()-start,feet:data.feet,contact:data.contact});
        }
        if(performance.now()-start>=duration)resolve(values);
        else requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });
  },ms);
}
const distance=(a:Point,b:Point)=>Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
const signal=(frames:Frame[])=>{
  const peakStep=[0,0],totalStep=[0,0],peakAnchorSlip=[0,0];
  let maxPelvis=0,plantedSamples=0;
  for(let i=1;i<frames.length;i++){
    for(let foot=0;foot<2;foot++){
      const now=frames[i]!.feet[foot],prior=frames[i-1]!.feet[foot];
      if(!now||!prior)continue;
      const step=distance(now.worldPoint,prior.worldPoint);
      peakStep[foot]=Math.max(peakStep[foot]!,step);
      totalStep[foot]+=step;
      if(now.planted){
        peakAnchorSlip[foot]=Math.max(peakAnchorSlip[foot]!,
          distance(now.worldPoint,now.worldAnchor));
        plantedSamples++;
      }
    }
    maxPelvis=Math.max(maxPelvis,Math.abs(frames[i]!.contact.pelvisOffsetMeters));
  }
  return {samples:frames.length,peakStep,totalStep,peakAnchorSlip,
    maxPelvis,plantedSamples};
};
test("C6.3 full idle-loop authored versus reactive versus provisional comparison",async({browser},info)=>{
  test.setTimeout(480_000);
  const root="test-results/studio-c6-3-temporal/"+info.project.name;
  mkdirSync(root,{recursive:true});
  const output:Record<string,unknown>={};
  for(const mode of ["authored","legacy","animation-driven"]){
    const context=await browser.newContext({viewport:{width:1100,height:780}});
    const page=await context.newPage();
    try{
      await page.goto("/studio/?c63-ground-metrics&c63-contact-mode="+mode);
      await expect(page.locator("html")).toHaveAttribute("data-studio-ready","true",
        {timeout:180_000});
      await page.locator('[data-section="pose"]').click();
      await page.locator("#studio-animation-select").selectOption("locomotion-preview");
      await page.locator("#studio-animation-play").click();
      // Kevin idle duration ~2.7 s: observe more than two complete loops.
      const frames=await capture(page,6200);
      await page.locator("#studio-animation-play").click();
      const result=signal(frames);
      output[mode]=result;
      expect(result.samples).toBeGreaterThan(20);
      if(mode==="animation-driven"){
        expect(result.maxPelvis).toBe(0);
        expect(result.plantedSamples).toBe(0);
      }
      await page.locator("#studio-viewport canvas").screenshot({
        path:root+"/"+mode+"-idle.png",
      });
    }finally{await context.close();}
  }
  writeFileSync(root+"/time-series-summary.json",JSON.stringify(output,null,2));
  // Comparisons are recorded, not asserted as a claimed jitter fix until
  // the owner reviews actual screenshots/video on the skinned morphologies.
});
