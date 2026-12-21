import {describe,expect,it} from "vitest";
import {AdaptiveDisplay, RenderMeter} from "../apps/web/src/core/RenderPerformance";
import {CombatRuntimeGuard} from "../apps/web/src/combat/CombatRuntimeGuard";

describe("Phase C, Slice 5 real draw timing",()=>{
  it.each([60,30,20,15])("measures %i draws in one second with 60 combat ticks",fps=>{
    const meter=new RenderMeter();
    let sample;
    for(let i=0;i<=fps;i++) sample=meter.draw(i*1000/fps,60/fps,60,true,2,1,3);
    expect(sample).toMatchObject({fps,hz:60,peak:60/fps,steps:60/fps,missed:60-fps,
      simulation:2,presentation:1,submit:3});
    expect(sample?.meanMs).toBeCloseTo(1000/fps);
    expect(sample?.p99).toBeCloseTo(1000/fps);
  });
  it("measures long frames and percentiles even when game time is slowed",()=>{
    const m=new RenderMeter();
    let at=0;
    m.draw(at,1,30,true);
    for(let i=0;i<19;i++) m.draw(at+=40,1,30,true);
    expect(m.draw(at+240,1,30,true)).toMatchObject({fps:20,hz:20,long:1,p95:40,p99:240,meanMs:50});
    expect(m.intervalMs).toBe(240);
  });
  it("reanchors on resume, with no fabricated first interval or hidden time",()=>{
    const m=new RenderMeter();
    m.draw(100,1,30,false);
    m.draw(550,1,30,false);
    m.reset();
    expect(m.draw(90000,15,30,false)).toBeNull();
    expect(m.intervalMs).toBe(0);
    expect(m.draw(91000,1,30,false)?.fps).toBe(1);
  });
  it("keeps runtime fault metrics independent of simulated deadlines",()=>{
    const g=new CombatRuntimeGuard();
    g.drawn(0); g.drawn(85);
    const snap={nowMs:5,phaseAtMs:0,presentation:"choice",domainPhase:"decision",
      actorId:"hero",turn:1,pendingImpactTick:null,counterImpactTick:null,
      projectileImpactTick:null,sequenceId:null} as const;
    g.inspect(snap);
    g.inspect({...snap,nowMs:10000});
    expect(JSON.parse(g.report("",snap)).metrics).toEqual({frames:2,slowFrames:1,longestFrameMs:85});
  });
});

describe("display budgets never change combat time",()=>{
  it("absorbs a hitch, then reduces shadows once before lowering pixels under sustained load",()=>{
    const d=new AdaptiveDisplay();
    expect(d.observe(8000,30)).toBeNull();
    for(let i=0;i<60;i++) d.observe(1000/60,30);
    for(let i=0;i<59;i++) expect(d.observe(50,30)).toBeNull();
    expect(d.observe(50,30)).toBe("shadow");
    expect(d.scale).toBe(1);
    for(let i=0;i<200;i++) d.observe(50,30);
    expect(d.fallback).toBe(true);
    expect(d.scale).toBe(.7);
    d.reset();
    expect(d.fallback).toBe(false);
    expect(d.scale).toBe(1);
  });
  it("preserves stable mobile 30 Hz and clears partial pressure after hiding",()=>{
    const d=new AdaptiveDisplay();
    for(let i=0;i<180;i++) expect(d.observe(1000/30,30)).toBeNull();
    for(let i=0;i<80;i++) d.observe(33,60);
    d.clearPressure();
    for(let i=0;i<80;i++) d.observe(33,60);
    expect(d.scale).toBe(1);
    for(let i=0;i<20;i++) d.observe(33,60);
    expect(d.scale).toBe(.9);
    expect(d.fallback).toBe(false);
  });
});
