// From the repo root: node scripts/measure-combat-vfx.mjs
// Isolated fixed poses. Timing includes the driver apart from the final readback.
// Optional CHROMIUM_PATH selects a system browser. No assets or network required.
import {createServer} from "vite";
import {chromium} from "@playwright/test";
const server=await createServer({configFile:false,logLevel:"error",optimizeDeps:{include:["three"]},server:{host:"127.0.0.1",port:0},appType:"custom",
  plugins:[{name:"vfx-review",configureServer(s){
    s.middlewares.use("/measure.html",(_,res)=>{
      res.setHeader("Content-Type","text/html");
      res.end('<link rel="icon" href="data:,"><script type="module" src="/benchmarks/combat-vfx.mjs"></script>');
    });
  }}]});
let browser;
try{
  await server.listen();
  browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:["--enable-unsafe-swiftshader"]});
  const page=await browser.newPage();
  const errors=[];
  page.on("pageerror",err=>{errors.push(err.message);console.error(err.message);});
  page.on("console",m=>{if(m.type()==="error"){errors.push(m.text());console.error(m.text());}});
  await page.goto(server.resolvedUrls.local[0]+"measure.html");
  await page.waitForFunction(()=>!!window.measure);
  for(const [width,height,low] of [[1280,720,false],[1024,768,true]]){
    await page.setViewportSize({width,height});
    console.log(JSON.stringify(await page.evaluate(low=>window.measure(low),low)));
  }
  if(errors.length)throw Error("WebGL review failed");
}finally{
  await browser?.close();
  await server.close();
}
