import {describe,expect,it} from "vitest";
import * as THREE from "three";
import {ARENA_RISES,arenaRelief} from "../apps/web/src/world/terrain";
import {gradeAlong,slopeEffort,slopeLimits,slopePace,slopeSlide} from "../apps/web/src/movement/Slope";
import {CombatMovementController} from "../apps/web/src/movement/CombatMovementController";
import {LAB_ARENA} from "../apps/web/src/movement/CombatSpacing";
import {RigidProp} from "../apps/web/src/actors/LabPropPhysics";

const ground={height:arenaRelief};
describe("the arena's ground",()=>{
  it("is level where fights start and in a whole quarter, with ground to climb round it",()=>{
    for(const [x,z] of [[0,0],[-3.8,2.7],[3.3,-3.8],[-6,7],[-3,9]] as const)expect(Math.abs(arenaRelief(x,z))).toBe(0);
    const {mound,terrace,hollow}=ARENA_RISES;
    expect(arenaRelief(mound.x,mound.z)).toBeCloseTo(.9,3);
    for(const d of [-1.5,0,1.5])expect(arenaRelief(terrace.x+d,terrace.z)).toBeCloseTo(.7,3);
    expect(arenaRelief(hollow.x,hollow.z)).toBeCloseTo(-.4,3);
  });
  it("is never too steep to walk, and level again at its rim",()=>{
    let steepest=0;
    for(let x=-14;x<=14;x+=.25)for(let z=-14;z<=14;z+=.25){
      const g=Math.hypot(gradeAlong(ground,x,z,1,0),gradeAlong(ground,x,z,0,1));
      if(Math.hypot(x,z)<LAB_ARENA.radius)steepest=Math.max(steepest,g);
      if(Math.hypot(x,z)>14.3)expect(Math.abs(arenaRelief(x,z))).toBe(0);
    }
    expect(steepest).toBeGreaterThan(.2);expect(steepest).toBeLessThan(.4);
  });
});
describe("a body on a slope",()=>{
  /** Driven at 4 m/s for 1.5 s on an even slope, then let go. */
  const run=(grade:number)=>{
    const c=new CombatMovementController();c.physicsBody=true;c.ground={height:x=>x*grade};
    const a=new THREE.Object3D();c.register(a);
    let t=0;const to=(end:number,mps:number)=>{for(;t<end;t+=1000/60){if(mps)c.drive(a,new THREE.Vector3(mps,0,0),t,true);c.update(t);}};
    to(300,4);const early=c.speedOf(a.children.length?a:a,t);
    to(1500,4);const speed=c.speedOf(a,t),from=a.position.x;c.clearDrive(a);
    to(3500,0);
    return {early,speed,stop:a.position.x-from,rest:c.speedOf(a,t)};
  };
  it("climbs slower, gathers pace downhill and takes longer to stop there",()=>{
    const flat=run(0),up=run(.25),down=run(-.15);
    expect(up.early).toBeLessThan(flat.early);expect(down.early).toBeGreaterThan(flat.early);
    expect(up.speed/flat.speed).toBeCloseTo(slopePace(.25),1);expect(down.speed).toBeGreaterThan(flat.speed);
    expect(up.stop).toBeLessThan(flat.stop);expect(down.stop).toBeGreaterThan(flat.stop);
    for(const r of [flat,up,down])expect(r.rest).toBeLessThan(.02);
  });
  it("is itself on level ground, and never powerless on steep ground",()=>{
    const l={accel:3,brake:3.5,lateral:5};
    expect(slopeLimits(l,0)).toEqual(l);expect(slopePace(0)).toBe(1);expect(slopeEffort(0)).toBe(1);expect(slopeSlide(0)).toBe(1);
    for(const g of [-1,1]){const s=slopeLimits(l,g);expect(Math.min(s.accel,s.brake)).toBeGreaterThan(1);expect(slopePace(g)).toBeGreaterThan(.5);}
    expect(slopeEffort(.2)).toBeGreaterThan(1.5);expect(slopeSlide(-.2)).toBeGreaterThan(slopeSlide(.2));
  });
  it("a dropped weapon comes to rest on the slope under it",()=>{
    const box=new THREE.Box3(new THREE.Vector3(-.03,-.45,-.02),new THREE.Vector3(.03,.45,.02));
    const p=new RigidProp({box,massKg:1.5} as never,new THREE.Matrix4().makeTranslation(0,1.2,0),new THREE.Vector3(),new THREE.Vector3(1,0,2));
    const floor=(x:number)=>x*.2;
    for(let i=0;i<600&&!p.asleep;i++)p.step(1/60,floor);
    const low=p.rest().low;
    expect(Math.abs(p.position.y-floor(p.position.x))).toBeLessThan(.08);expect(low).toBeGreaterThan(-.12);
  });
});
