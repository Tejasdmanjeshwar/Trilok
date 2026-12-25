import {describe,expect,it} from "vitest";
import {CombatEventLog} from "../apps/web/src/combat/CombatEventLog";
import {PerformanceHistory} from "../apps/web/src/core/PerformanceHistory";
import {RenderMeter} from "../apps/web/src/core/RenderPerformance";

describe("Phase C, Slice 5a performance export",()=>{
  it("correlates catch-up events to real draw intervals and reanchors after hiding",()=>{
    const log=new CombatEventLog();
    log.beginDraw(0,100);
    log.add(0,"move","hero","approach");
    log.beginDraw(17,250);
    log.add(34,"contact","hero","hit");
    log.add(50,"reaction","enemy","stagger");
    expect(log.text()).toMatch(/f2 +dt150 +contact/);
    expect(log.text()).toMatch(/f2 +dt150 +reaction/);
    log.reanchor();
    log.beginDraw(67,99999);
    expect(log.counts().frame).toBe(1);
    log.reset();
    expect(log.frameId).toBe(0);
  });

  it("ranks exclusive stage time, accumulates repeated ticks and labels asynchronous GPU samples",()=>{
    let now=0;
    const h=new PerformanceHistory(()=>now), meter=new RenderMeter();
    h.mark("pose");
    expect(h.text()).toBe("");
    for(let f=1;f<=21;f++){
      h.begin(now);
      now+=1; h.mark("pose");
      now+=5; h.mark("weaponIK");
      now+=3; h.mark("pose");
      now+=2; h.mark("submit");
      now+=4; h.mark(null);
      if(f===10) h.gpu(8,12.5);
      h.finish(f,f===1?0:50,3,"attack","low",12,200,true,meter.draw(f*50,3,30,true));
    }
    const text=h.text();
    expect(text).toContain("draws=21 elapsedMs=1000.00 fps=20.00");
    expect(text).toContain("GPUms=12.50 gpuSamples=1");
    expect(text).toContain("pose=7.00 submit=4.00 weaponIK=3.00 combat=1.00");
    expect(text).toContain("sample f1-f21 attack");
    expect(text).toContain("latestGPUms f8=12.50");
    expect(text).toContain("simHz=60.00");
    expect(text).not.toContain("NaN");
  });

  it("keeps previous work distinct from catch-up, retains partial captures and changes",()=>{
    let now=0;
    const h=new PerformanceHistory(()=>now);
    h.begin(0);
    now=5; h.mark(null);
    h.finish(1,0,1,"choice","high",2,50,false,null);
    h.begin(150);
    now=152; h.mark("contacts");
    now=160; h.mark(null);
    h.finish(2,150,9,"attack","low",1,40,false,null);
    expect(h.text()).toContain("GPUms=unsupported");
    expect(h.text()).toContain("previous=choice previousCPUms combat=5.00 currentCPUms contacts=8.00");
    expect(h.text()).toContain("graphics f2 low");
    expect(h.text()).toContain("partial f1-f2");
    h.boundary();
    expect(h.text()).toContain("hitches=1");
    h.begin(160); h.mark("selfCollision"); now+=3; h.fault(3);
    expect(h.text(1)).toContain("fault f3 during=selfCollision");
    expect(h.text(1)).not.toContain("graphics f2");
    h.reset();
    expect(h.text()).toBe("");
  });

  it("profiles main-pass draws only, with no renderer state carried over a reset",()=>{
    const h=new PerformanceHistory(()=>1);
    h.begin(0);
    h.mark("shadowPass");
    expect(h.submitting).toBe(false);
    h.mark("submit");
    expect(h.submitting).toBe(true);
    h.reset();
    expect(h.submitting).toBe(false);
  });

  it("bounds detail independently of the full capture summary",()=>{
    const h=new PerformanceHistory(()=>1,4);
    for(let f=1;f<=30;f++){
      h.begin(0); h.mark(null);
      h.finish(f,120,7,"attack","low",10,100,false,null);
    }
    expect(h.text()).toContain("draws=30");
    expect(h.text()).toContain("Older records omitted=27");
    expect(h.text()).not.toContain("hitch f1 ");
  });
});
