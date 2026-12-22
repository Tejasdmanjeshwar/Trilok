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
