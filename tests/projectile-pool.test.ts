import {describe,expect,it} from "vitest";
import * as THREE from "three";
import {ProjectileClashEffects,PROJECTILE_POOL_CONFIG} from "../apps/web/src/effects/ProjectileClashEffects";
import type {ProjectileTrajectory} from "../packages/combat/src/index";

/** C6.6 Phase 4: a missed arrow flies on, lands, fades and returns to the pool. */
const arena={ground:{height:()=>0},center:new THREE.Vector3(),radius:9.5};
const shot=(start:number,vy=-2,vx=45):ProjectileTrajectory=>({kind:"ballistic",startTick:start,
  origin:{x:0,y:1.6,z:0},velocity:{x:vx,y:vy,z:0},acceleration:{x:0,y:0,z:0}});
const run=(p:ProjectileClashEffects,from:number,to:number)=>{for(let t=from;t<=to;t+=16)p.update(t);};

describe("C6.6 Phase 4: arrow pool",()=>{
  it("a missed arrow drops to the ground, stays, fades, and its slot returns",()=>{
    const p=new ProjectileClashEffects(new THREE.Scene());
    p.launchTrajectory("a",shot(0,-6,8),0);
    p.flyOn("a",100,arena);
    run(p,100,1200);
    expect(p.poolState).toMatchObject({inUse:1,lodged:1});
    run(p,1200,1200+PROJECTILE_POOL_CONFIG.lodgedMs+PROJECTILE_POOL_CONFIG.fadeMs+50);
    expect(p.poolState).toMatchObject({inUse:0,lodged:0,size:2});
  });
  it("a new attack leaves what has landed where it is",()=>{
    const p=new ProjectileClashEffects(new THREE.Scene());
    p.launchTrajectory("a",shot(0,-6,8),0);p.flyOn("a",100,arena);run(p,100,1200);
    p.clearActive();
    expect(p.poolState).toMatchObject({lodged:1});
    p.clear();
    expect(p.poolState).toMatchObject({inUse:0,lodged:0});
  });
  it("one flying off past the arena goes back to the pool at once",()=>{
    const p=new ProjectileClashEffects(new THREE.Scene());
    p.launchTrajectory("a",shot(0,6,45),0);
    p.flyOn("a",100,arena);
    // 9.5 + 12 m out at 45 m/s: about half a second, long before it lands.
    run(p,100,700);
    expect(p.poolState).toMatchObject({inUse:0,lodged:0});
  });
  it("grows only while every slot is busy, then recycles the oldest lodged arrow",()=>{
    const p=new ProjectileClashEffects(new THREE.Scene());
    let t=0;
    for(let i=0;i<PROJECTILE_POOL_CONFIG.maxFlights;i++){
      p.launchTrajectory("s"+i,shot(t,-6,8),t);p.flyOn("s"+i,t+50,arena);run(p,t+50,t+500);t+=520;
    }
    expect(p.poolState).toMatchObject({lodged:PROJECTILE_POOL_CONFIG.maxFlights,size:PROJECTILE_POOL_CONFIG.maxFlights});
    p.launchTrajectory("next",shot(t,-2),t);
    expect(p.poolState.size).toBe(PROJECTILE_POOL_CONFIG.maxFlights);
    expect(p.poolState.lodged).toBe(PROJECTILE_POOL_CONFIG.maxFlights-1);
  });
  it("7c: a guard knocks it aside: off its face, it falls, lies there and goes back",()=>{
    const p=new ProjectileClashEffects(new THREE.Scene());
    p.launchTrajectory("a",shot(0),0);
    run(p,0,96);
    const at=p.position("a",96);
    p.knockAside("a",at,new THREE.Vector3(45,-2,0),new THREE.Vector3(-1,0,.6),arena.ground);
    const arrow=()=>(p as unknown as {flights:{id:string|null;root:THREE.Group;flying:boolean}[]}).flights.find(f=>f.id==="a")!;
    let flown=0;
    for(let t=112;t<=2400&&arrow().flying;t+=16){p.update(t);flown=t;}
    // Down in its own time, back or aside, never on through the guard.
    expect(flown).toBeGreaterThan(300);expect(flown).toBeLessThan(2300);
    expect(arrow().root.position.x).toBeLessThan(at.x+.3);
    expect(arrow().root.position.y).toBeGreaterThan(-.02);
    expect(arrow().root.position.y).toBeLessThan(.25);
    expect(p.poolState).toMatchObject({lodged:1});
    run(p,flown,flown+PROJECTILE_POOL_CONFIG.lodgedMs+PROJECTILE_POOL_CONFIG.fadeMs+50);
    expect(p.poolState).toMatchObject({inUse:0,lodged:0});
  });
});
