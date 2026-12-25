import {CombatMovementController} from "../apps/web/src/movement/CombatMovementController";
import {describe,expect,it} from "vitest";
import {Group,Matrix4,Quaternion,Vector3} from "three";
import {DrawPose} from "../apps/web/src/core/DrawPose";
import {DrawClock,SIM_STEP_MS} from "../apps/web/src/core/LabClock";
import {FrameSummary} from "../apps/web/src/core/PerformanceHistory";
import {ShadowGrid} from "../apps/web/src/core/ShadowGrid";
import {AdaptiveDisplay} from "../apps/web/src/core/RenderPerformance";
import {blendPoses} from "../apps/web/src/actors/BlendPoses";

describe("Phase C, Slice 5b live motion",()=>{
  it("keeps a five-minute jittered 60 Hz stream in phase, including missed refreshes",()=>{
    const clock=new DrawClock(),actor=new Group(),camera=new Group();
    const pose=new DrawPose([actor,camera]);
    let tick=0,draws=0,worst=0,drift=0;
    const step=SIM_STEP_MS;
    for(let i=0;i<18000;i++){
      if(i%100===50) continue;
      const now=i*step+(i%2 ? -1.4 : 0);
      if(!clock.ready(now)) continue;
      draws++;
      while((tick+1)*step<=now){
        pose.capture();
        actor.position.x=++tick*step*.007;
        camera.position.x=actor.position.x;
      }
      if(!pose.active) continue;
      pose.apply((now-tick*step)/step);
      actor.updateMatrixWorld(true);
      camera.updateMatrixWorld(true);
      const x=actor.matrixWorld.elements[12]!;
      worst=Math.max(worst,Math.abs(x-(now-step)*.007));
      drift=Math.max(drift,Math.abs(x-camera.matrixWorld.elements[12]!));
      pose.restore();
      if(actor.position.x!==tick*step*.007) throw Error("mutated simulation");
    }
    expect(draws).toBe(17820);
    expect(worst).toBeLessThan(1e-9);
    expect(drift).toBe(0);
  });
  it("snaps the shadow center to projected texels and resists boundary chatter",()=>{
    const light=new Vector3(-23,31,19),grid=new ShadowGrid(light);
    const right=new Vector3(0,1,0).cross(light).normalize();
    const up=light.clone().cross(right).normalize();
    const c={halfMeters:6,spreadShare:.6,maxHalfMeters:14,stepMeters:1};
    for(const d of [5.01,4.99,5.01,4.98]){
      const p=grid.center(new Matrix4().makeTranslation(0,0,.123),
        new Matrix4().makeTranslation(d,0,.123),c,2048);
      expect(grid.half).toBe(10);
      for(const axis of [right,up]){
        const t=p.dot(axis)*2048/20;
        expect(t).toBeCloseTo(Math.round(t),9);
      }
    }
    grid.center(new Matrix4(),new Matrix4().makeTranslation(4,0,0),c,512);
    expect(grid.half).toBe(9);
  });
  it("recovers resolution with measured headroom despite an occasional late draw",()=>{
    const d=new AdaptiveDisplay();
    for(let i=0;i<120;i++) d.observe(25,60);
    expect(d.scale).toBe(.9);
    for(let i=0;i<480;i++) d.observe(i%30===0?33:1000/60,60,5,11);
    expect(d.scale).toBe(1);
  });
  it("recovers through sparse missed refreshes only with sustained callback headroom",()=>{
    for(const cpu of [12,17]){
      const d=new AdaptiveDisplay();
      for(let i=0;i<120;i++)d.observe(25,60);
      for(let i=0;i<540;i++)d.observe(i%16===0?2*SIM_STEP_MS:SIM_STEP_MS,60,5,cpu);
      if(cpu===12)expect(d.scale).toBe(1);
      else expect(d.scale).toBeLessThan(1);
    }
  });
  it("keeps both bodies on fixed ticks when a pointer replan leads the next frame",()=>{
    const m=new CombatMovementController("fixed",7),hero=new Group(),enemy=new Group();
    hero.position.x=-5; enemy.position.x=5;
    m.physicsBody=true;
    m.register(hero); m.register(enemy);
    m.update(0);
    m.approach(hero,enemy,3,0,1800);
    m.approach(enemy,hero,3,0,1800);
    for(let i=1;i<=30;i++)m.update(i*SIM_STEP_MS);
    const x=hero.position.x,y=enemy.position.x;
    expect(x).toBeGreaterThan(-5);
    expect(y).toBeLessThan(5);
    m.approach(hero,enemy,3,540,250);
    expect([hero.position.x,enemy.position.x]).toEqual([x,y]);
    m.update(31*SIM_STEP_MS);
    expect(Math.abs(hero.position.x-x)).toBeLessThanOrEqual(7/60);
    expect(Math.abs(enemy.position.x-y)).toBeLessThanOrEqual(7/60);
    const atTick=[hero.position.x,enemy.position.x];
    m.update(500);
    expect([hero.position.x,enemy.position.x]).toEqual(atTick);
  });
  it("limits a fast body before applying travel on every fixed tick",()=>{
    const m=new CombatMovementController("fixed",7),actor=new Group(),goal=new Group();
    goal.position.x=50;
    m.physicsBody=true;
    m.register(actor);
    m.setLimits(actor,{...m.limitsOf(actor),topMps:12});
    m.update(0);
    m.approach(actor,goal,1,0,500);
    let peak=0;
    for(let i=1;i<=360;i++){
      const x=actor.position.x;
      m.update(i*SIM_STEP_MS);
      peak=Math.max(peak,Math.abs(actor.position.x-x)*60);
    }
    expect(peak).toBeGreaterThan(3);
    expect(peak).toBeLessThanOrEqual(7+1e-8);
  });
  it("distinguishes delayed callback entry from time spent between callbacks",()=>{
    const s=new FrameSummary();
    s.add(1,"intro",0,398,400,412,0);
    s.add(2,"intro",400,413,415,426,400);
    expect(s.text()).toContain("betweenCallbacksMs=1.00 priorCallbackDelayMs=398.00 callbackDelayMs=13.00");
  });
  it("attributes the longest gap to the prior callback and resets between fights",()=>{
    const s=new FrameSummary();
    s.add(1,"intro",0,0,3,10);
    s.add(2,"choice",500,500,520,550);
    s.add(3,"choice",17,551,552,553);
    expect(s.text()).toContain("worstMs=500.00 f2 previous=intro priorSimMs=3.00 priorDrawMs=7.00 betweenCallbacksMs=490.00");
    s.reset();
    expect(s.text()).toBe("");
  });
  it("blends aligned clips identically to keyed, reordered joints including missing rotations",()=>{
    const a=[{jointId:"a"},{jointId:"b"}];
    const b=[{jointId:"a",rotation:new Quaternion().setFromAxisAngle(new Vector3(0,1,0),1).toArray()},
      {jointId:"b",rotation:new Quaternion().toArray()}];
    expect(blendPoses(a,b,.25)).toEqual(blendPoses(a,[...b].reverse(),.25));
    expect(blendPoses(a,b.slice(0,1),.25)).toEqual(blendPoses(a,b,.25));
  });
});
