import type {Page} from "@playwright/test";

/** Waits for two animation frames so a just-resized WebGL canvas has been
 * redrawn and composited before a screenshot is taken. */
export async function settleFrames(page:Page):Promise<void>{
  await page.evaluate(()=>new Promise<void>(resolve=>
    requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));
}

/** Share of sampled canvas pixels that look like a lit character, prop or
 * floor rather than the dark empty stage. Measured on what the browser
 * actually composited (a PNG screenshot of the canvas box), decoded in-page,
 * so it catches a cleared drawing buffer that the pose numbers cannot. */
export async function renderedCoverage(page:Page):Promise<number>{
  const canvas=page.locator(".studio-viewport canvas").first();
  // On a phone the controls are below the preview and scroll it away.
  await canvas.evaluate(element=>element.scrollIntoView({block:"nearest"}));
  const box=await canvas.boundingBox();
  if(!box||box.width<4||box.height<4)return 0;
  const png=(await page.screenshot({type:"png",clip:box,animations:"disabled",
    timeout:12_000})).toString("base64");
  return page.evaluate(async data=>{
    const image=await createImageBitmap(await (await fetch("data:image/png;base64,"+data)).blob());
    const scale=Math.min(1,160/Math.max(image.width,image.height));
    const width=Math.max(1,Math.round(image.width*scale));
    const height=Math.max(1,Math.round(image.height*scale));
    const context=new OffscreenCanvas(width,height).getContext("2d")!;
    context.drawImage(image,0,0,width,height);
    const pixels=context.getImageData(0,0,width,height).data;
    let lit=0;
    for(let i=0;i<pixels.length;i+=4){
      const luminance=.2126*pixels[i]!+.7152*pixels[i+1]!+.0722*pixels[i+2]!;
      if(luminance>80)lit++;
    }
    return lit/(width*height);
  },png);
}

/** Screenshot that refuses to record an empty stage. Retries once after a
 * short wait, then throws so the run fails instead of passing silently. */
export async function renderedScreenshot(page:Page,path:string,
  options:{minCoverage?:number;quality?:number}={}):Promise<number>{
  const minimum=options.minCoverage??.005;
  let coverage=0;
  for(let attempt=0;attempt<2;attempt++){
    await settleFrames(page);
    coverage=await renderedCoverage(page);
    if(coverage>=minimum)break;
    await page.waitForTimeout(400);
  }
  // page.screenshot avoids Playwright's element stability wait, which can
  // hang on the continuously animated WebGL canvas.
  await page.screenshot({path,type:"jpeg",quality:options.quality??76,
    animations:"disabled",timeout:12_000});
  if(coverage<minimum)
    throw new Error("blank Studio preview in "+path+" (lit coverage "+
      (coverage*100).toFixed(2)+"%)");
  return coverage;
}
