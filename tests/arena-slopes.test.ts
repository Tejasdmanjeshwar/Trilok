import {describe,expect,it} from "vitest";
import * as THREE from "three";
import {ARENA_RISES,ARENA_TERRACE,TERRACE_WAY,arenaRelief,terraceHeight,terraceSpot} from "../apps/web/src/world/terrain";
import {gradeAlong,slopeEffort,slopeLimits,slopePace,slopeSlide} from "../apps/web/src/movement/Slope";
import {CombatMovementController} from "../apps/web/src/movement/CombatMovementController";
import {collideAndSlide} from "../apps/web/src/movement/CollideAndSlide";
import {nextOnWay,walkable} from "../apps/web/src/movement/Route";
import {fallHarm,landingFor,meansToDrop} from "../apps/web/src/movement/Landing";
import {LAB_ARENA} from "../apps/web/src/movement/CombatSpacing";
import {RigidProp} from "../apps/web/src/actors/LabPropPhysics";

const ground={height:arenaRelief};
describe("the arena's ground",()=>{
  it("is level where fights start and in a whole quarter, with ground to climb round it",()=>{
    for(const [x,z] of [[0,0],[-3.8,2.7],[3.3,-3.8],[-6,7],[-3,9]] as const)expect(Math.abs(arenaRelief(x,z))).toBe(0);
    const {mound,hollow}=ARENA_RISES;
    expect(arenaRelief(mound.x,mound.z)).toBeCloseTo(.9,3);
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
describe("the terrace",()=>{
  const both={height:(x:number,z:number)=>Math.max(arenaRelief(x,z),terraceHeight(x,z))},t=ARENA_TERRACE;
  it("goes up by its ramp to a level deck three metres up, clear of where fights start",()=>{
    const top=terraceSpot((t.head+t.end)/2,0),foot=terraceSpot(t.foot-.5,0);
    expect(both.height(top.x,top.z)).toBeCloseTo(3,6);expect(both.height(foot.x,foot.z)).toBe(0);
    expect(walkable(foot,top,both)).toBe(true);
    for(const [x,z] of [[-3.8,2.7],[3.3,-3.8],[0,0]] as const)expect(terraceHeight(x,z)).toBe(0);
    for(const u of [t.foot,t.end])for(const v of [-t.half,t.half]){const p=terraceSpot(u,v);expect(Math.hypot(p.x,p.z)).toBeLessThan(13.5);}
  });
  it("is gone up and round, never through its walls",()=>{
    const deck=terraceSpot((t.head+t.end)/2,0),before=terraceSpot((t.head+t.end)/2,-5),behind=terraceSpot(0,t.half+1);
    expect(walkable(before,deck,both)).toBe(false);
    for(const [from,to] of [[before,deck],[deck,before],[before,behind]] as const){
      let at=from,went=0;
      for(let i=0;i<10&&at!==to;i++){
        const next=nextOnWay(at,to,TERRACE_WAY,both);
        expect(walkable(at,next,both)).toBe(true);
        went+=Math.hypot(next.x-at.x,next.z-at.z);at=next;
      }
      expect(at).toBe(to);expect(went).toBeLessThan(26);
    }
    expect(nextOnWay({x:0,z:0},{x:3,z:3},TERRACE_WAY,both)).toEqual({x:3,z:3});
  });
  it("stops a body at its walls, slides it along them, and keeps one that minds the edge up there",()=>{
    const push=(from:{x:number;z:number},to:{x:number;z:number},edge?:number)=>{
      let p={x:from.x,z:from.z};
      for(let i=0;i<120;i++){const d={x:to.x-from.x,z:to.z-from.z},n=Math.hypot(d.x,d.z);
        p=collideAndSlide(p,{x:p.x+d.x/n*.05,z:p.z+d.z/n*.05},.3,both.height(p.x,p.z),{solids:[],ground:both,bounds:null,...(edge?{edge}:{})});}
      return p;
    };
    const across=(p:{x:number;z:number})=>(p.x-t.x)*t.along.z-(p.z-t.z)*t.along.x;
    const from=terraceSpot(3,-5),square=push(from,terraceSpot(3,0)),slanted=push(from,terraceSpot(5,-2));
    expect(both.height(square.x,square.z)).toBe(0);expect(across(square)).toBeLessThan(-t.half);
    expect(both.height(slanted.x,slanted.z)).toBe(0);
    expect(Math.hypot(slanted.x-from.x,slanted.z-from.z)).toBeGreaterThan(3.5);
    const deck=terraceSpot(4,0);
    expect(both.height(...Object.values(push(deck,terraceSpot(4,-5))) as [number,number])).toBe(0);
    const kept=push(deck,terraceSpot(4,-5),.7);
    expect(both.height(kept.x,kept.z)).toBeCloseTo(3,6);
  });
  it("lands a body by the speed it meets the ground at",()=>{
    const v=(m:number)=>Math.sqrt(2*12.5*m);
    expect(landingFor(v(.9),0)).toBe("soft");
    expect(landingFor(v(3),0)).toBe("hard");expect(landingFor(v(3),4)).toBe("roll");expect(landingFor(v(5),4)).toBe("crash");
    // Gone down on purpose, a walk is enough to roll out of it, a jump's extra height too.
    expect(landingFor(v(3),1.2,true)).toBe("roll");expect(landingFor(v(4.2),3,true)).toBe("roll");expect(landingFor(v(3),0,true)).toBe("hard");
    // On purpose: in charge of its feet and looking where it goes.
    expect(meansToDrop(true,3,1)).toBe(true);expect(meansToDrop(true,3,-1)).toBe(false);
    expect(meansToDrop(true,3,0)).toBe(false);expect(meansToDrop(false,3,1)).toBe(false);
    expect(fallHarm(v(1),"hard")).toBe(0);
    expect(fallHarm(v(3),"roll")).toBeLessThan(fallHarm(v(3),"hard"));expect(fallHarm(v(3),"hard")).toBeLessThan(fallHarm(v(3),"limp"));
    expect(fallHarm(v(3),"limp")).toBeGreaterThan(.1);expect(fallHarm(v(3),"limp")).toBeLessThan(.4);
    expect(fallHarm(v(12),"hard")).toBe(1);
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
