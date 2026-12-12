import {describe,expect,it} from "vitest";
import {travel,travelProfile} from "../apps/web/src/movement/CombatMovementController";

/** C6.6 Phase 4: a run handed into a strike moves continuously. */
const speedAt=(f:(t:number)=>number,t:number)=>(f(Math.min(1,t+1e-4))-f(Math.max(0,t-1e-4)))/(Math.min(1,t+1e-4)-Math.max(0,t-1e-4));
describe("C6.6 Phase 4: travel profiles with moving ends",()=>{
  it("is the old trapezoid from and to rest",()=>{
    for(const t of [0,.1,.3,.5,.8,1])expect(travelProfile(t,0,0)).toBeCloseTo(travel(t),6);
  });
  it("arrives on time and never goes back",()=>{
    for(const [s0,s1,a,b] of [[0,0,.25,.25],[1.5,0,.3,.7],[0,1,.25,0],[2.4,0,.3,.7],[.8,0,.3,.7]] as const){
      expect(travelProfile(0,s0,s1,a,b)).toBeCloseTo(0,6);
      expect(travelProfile(1,s0,s1,a,b)).toBeCloseTo(1,4);
      let last=0;for(let t=0;t<=1;t+=.01){const p=travelProfile(t,s0,s1,a,b);expect(p).toBeGreaterThanOrEqual(last-1e-9);last=p;}
    }
  });
  it("starts at the speed it was given and ends at rest (a carried run)",()=>{
    const f=(t:number)=>travelProfile(t,1.5,0,.3,.7);
    expect(speedAt(f,0)).toBeCloseTo(1.5,1);
    expect(speedAt(f,1)).toBeLessThan(.05);
  });
  it("ends at its cruise speed when asked to keep moving (a run into a strike)",()=>{
    const f=(t:number)=>travelProfile(t,0,1,.25,0);
    expect(speedAt(f,0)).toBeLessThan(.05);
    expect(speedAt(f,.99)).toBeGreaterThan(1);
  });
});
