import {describe,expect,it} from "vitest";
import {FootSlideProbe} from "../apps/web/src/actors/LabFeelProbe";
import {footSweepSpeed} from "../apps/web/src/actors/LabLocomotion";

describe("planted feet are judged on the point they pivot on",()=>{
  it("a foot rolling over its ball (ankle travels, toe still) is not sliding",()=>{
    const probe=new FootSlideProbe();
    for(let i=0;i<60;i++){
      const t=i/60;
      probe.sample({"left:ankle":{x:.3*t,y:.06,z:0},"left:toe":{x:.15,y:.02,z:0}},"locomotion",1/60);
    }
    expect(probe.report().locomotion!.visibleShare).toBe(0);
  });
  it("a foot whose every point skates is sliding",()=>{
    const probe=new FootSlideProbe();
    for(let i=0;i<60;i++){
      const t=i/60;
      probe.sample({"left:ankle":{x:.5*t,y:.06,z:0},"left:toe":{x:.15+.5*t,y:.02,z:0}},"locomotion",1/60);
    }
    expect(probe.report().locomotion!.visibleShare).toBeGreaterThan(.9);
  });
  it("measures a stance sweep from the pivot",()=>{
    // 1 m/s under the hips for half the cycle, lifted for the other half.
    const n=48,step=1/n;
    const ankle=[...Array(n)].map((_,i)=>({x:i<n/2?.3-i*step:0,y:i<n/2?.05:.2,z:0}));
    const toe=ankle.map(p=>({x:p.x+.15,y:p.y-.03,z:0}));
    expect(footSweepSpeed([[ankle,toe]],step)).toBeCloseTo(1,5);
  });
});
