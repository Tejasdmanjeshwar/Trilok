import {describe,expect,it} from "vitest";
import * as THREE from "three";
import {CONTROLLER,collideAndSlide,supportHeight,type SlideWorld} from "../apps/web/src/movement/CollideAndSlide";
import {CombatMovementController} from "../apps/web/src/movement/CombatMovementController";

const world=(w:Partial<SlideWorld>):SlideWorld=>({solids:[],ground:null,bounds:null,...w});
const stone={x:2,z:0,radius:.8,top:.5};
const off=(p:{x:number;z:number},s=stone)=>Math.hypot(p.x-s.x,p.z-s.z)-s.radius;
describe("collide and slide",()=>{
  it("never enters a solid, however fast it comes, and slides on round it",()=>{
    for(const z of [-1,-.6,-.2,0,.05,.4,.9])for(const reach of [.1,1,4,12]){
      const r=collideAndSlide({x:0,z},{x:reach,z},.3,0,world({solids:[stone]}));
      expect(off(r)).toBeGreaterThan(.299);
    }
    const r=collideAndSlide({x:0,z:.5},{x:2,z:.5},.3,0,world({solids:[stone]}));
    expect(r.normals).toHaveLength(1);expect(r.z).toBeGreaterThan(.6);
    // Clear of it, a move is itself.
    expect(collideAndSlide({x:0,z:3},{x:4,z:3},.3,0,world({solids:[stone]}))).toEqual({x:4,z:3,normals:[]});
    expect(collideAndSlide({x:1,z:0},{x:-1,z:0},.3,0,world({solids:[{...stone,x:3}]})).x).toBe(-1);
  });
  it("stops in a corner, and slides along the arena's edge",()=>{
    const r=collideAndSlide({x:0,z:0},{x:3,z:0},.3,0,world({solids:[{x:1.5,z:.62,radius:.6,top:2},{x:1.5,z:-.62,radius:.6,top:2}]}));
    expect(r.x).toBeLessThan(1.1);
    const e=collideAndSlide({x:9.9,z:0},{x:11,z:1},.3,0,world({bounds:{center:{x:0,z:0},radius:10}}));
    expect(Math.hypot(e.x,e.z)).toBeLessThan(10.06);expect(e.z).toBeGreaterThan(.7);
  });
  it("clears it in the air, stands on its top, and steps onto a low one",()=>{
    const w=world({solids:[stone]});
    expect(collideAndSlide({x:0,z:0},{x:4,z:0},.3,.4,w)).toEqual({x:4,z:0,normals:[]});
    expect(supportHeight(w,2,0,0)).toBe(0);expect(supportHeight(w,2,0,.5)).toBe(.5);
    expect(supportHeight(world({solids:[{...stone,top:CONTROLLER.step}]}),2,0,0)).toBe(CONTROLLER.step);
  });
  it("climbs a hill and is turned along a slope too steep to climb",()=>{
    const cliff=(k:number)=>world({ground:{height:(x:number)=>Math.max(0,x)*k}});
    expect(collideAndSlide({x:.1,z:0},{x:.3,z:.2},.3,.05,cliff(.4)).normals).toHaveLength(0);
    const r=collideAndSlide({x:.1,z:0},{x:.3,z:.2},.3,.2,cliff(2));
    expect(r.x).toBeLessThan(.11);expect(r.z).toBeGreaterThan(.15);
  });
  it("goes round a stone it is steered at dead square",()=>{
    const c=new CombatMovementController();c.physicsBody=true;c.solids=[stone];
    const a=new THREE.Object3D();c.register(a);c.setBodyRadius(a,.3);c.update(0);
    for(let t=1000/60;t<2500;t+=1000/60){c.drive(a,new THREE.Vector3(3.2,0,0),t,true);c.update(t);}
    expect(a.position.x).toBeGreaterThan(stone.x+stone.radius);
  });
  it("lands from a running jump at the speed it ran",()=>{
    for(const ms of [560.4,566.9,575]){
      const c=new CombatMovementController();c.physicsBody=true;const a=new THREE.Object3D();c.register(a);c.update(0);
      c.dodgeAway(a,new THREE.Vector3(1,0,0),0,ms,3.25*ms/1000,t=>t,true);
      let t=0;while(t<ms){t+=1000/60;c.update(t);}
      expect(c.speedOf(a,t)).toBeCloseTo(3.25,2);
    }
  });
  it.each(["steered","dodge","shove"] as const)("holds for a body that is %s into a stone, and lets go of the speed into it",how=>{
    const c=new CombatMovementController();c.physicsBody=true;c.solids=[stone];
    const a=new THREE.Object3D();a.position.z=.3;c.register(a);c.setBodyRadius(a,.3);
    let least=Infinity,met=0;c.onCollide=()=>met++;c.update(0);
    if(how==="dodge")c.dodgeAway(a,new THREE.Vector3(1,0,0),0,400,3);
    if(how==="shove")c.push(a,new THREE.Vector3(3,0,.3),0,0,500);
    for(let t=1000/60;t<1600;t+=1000/60){
      if(how==="steered")c.drive(a,new THREE.Vector3(4,0,0),t,true);
      c.update(t);least=Math.min(least,off({x:a.position.x,z:a.position.z}));
    }
    expect(least).toBeGreaterThan(.299);expect(met).toBeGreaterThan(0);
    // It went round, not dead against it.
    expect(Math.abs(a.position.z)).toBeGreaterThan(.4);
  });
  it("works out of an overlap gently, from several at once, and never deeper",()=>{
    // Just off the stone's edge, its feet now under the top.
    const r=collideAndSlide({x:1.15,z:0},{x:1.15,z:0},.3,0,world({solids:[stone]}),.04);
    expect(1.15-r.x).toBeCloseTo(.04,6);
    expect(collideAndSlide({x:1.15,z:0},{x:1.6,z:0},.3,0,world({solids:[stone]}),.04).x).toBeLessThan(1.15);
    const two=[{x:0,z:0,radius:.5,top:2},{x:1.1,z:0,radius:.5,top:2}];
    const o=collideAndSlide({x:.55,z:.3},{x:.55,z:.3},.3,0,world({solids:two}));
    for(const s of two)expect(off(o,s)).toBeGreaterThan(.29);
  });
  it("sees a thin ridge in a fast move, and ignores a broken one",()=>{
    const ridge=world({ground:{height:x=>x>2&&x<2.3?1:0}});
    expect(collideAndSlide({x:0,z:0},{x:9,z:0},.3,0,ridge).x).toBeLessThan(2);
    expect(collideAndSlide({x:0,z:0},{x:9,z:0},.3,1,ridge).x).toBe(9);
    expect(collideAndSlide({x:1,z:2},{x:NaN,z:0},.3,0,ridge)).toEqual({x:1,z:2,normals:[]});
  });
  it("keeps two bodies apart when one has its back to a stone, whatever pushes",()=>{
    const c=new CombatMovementController();c.physicsBody=true;c.solids=[{...stone,radius:3,x:5}];
    const a=new THREE.Object3D(),b=new THREE.Object3D();a.position.x=1.5;b.position.x=.2;
    for(const o of [a,b]){c.register(o);c.setBodyRadius(o,.3);}
    c.update(0);
    for(let t=1000/60;t<1500;t+=1000/60){
      c.drive(b,new THREE.Vector3(4,0,0),t,true);c.drive(a,new THREE.Vector3(1,0,0),t,true);c.update(t);
      expect(Math.hypot(a.position.x-5,a.position.z)).toBeGreaterThan(3.29);
      expect(a.position.distanceTo(b.position)).toBeGreaterThan(c.bodyGap(a,b)-.01);
    }
  });
  it("keeps its speed in a fall, with nothing to push on, and is not swept across a placing",()=>{
    const c=new CombatMovementController();c.physicsBody=true;c.solids=[stone];
    const a=new THREE.Object3D();a.position.set(0,0,5);c.register(a);c.update(0);
    let t=0;const go=(ms:number,x:number)=>{for(const end=t+ms;t<end;){t+=1000/60;c.drive(a,new THREE.Vector3(x,0,0),t,true);c.update(t);}};
    go(1500,3);const run=c.speedOf(a,t);
    c.offGround=()=>true;go(250,-3);
    expect(c.velocityOf(a).x).toBeCloseTo(run,6);
    c.rehome(a,new THREE.Vector3(4,0,0));go(17,0);
    expect(a.position.x).toBeGreaterThan(3.9);
  });
  it("ends in the same place at 60 and at 120 steps a second",()=>{
    const end=(hz:number)=>{
      const c=new CombatMovementController();c.physicsBody=true;c.solids=[stone];
      const a=new THREE.Object3D();a.position.z=.35;c.register(a);c.update(0);
      for(let i=1;i<=1.5*hz;i++){const t=i*1000/hz;c.drive(a,new THREE.Vector3(3,0,0),t,true);c.update(t);}
      return a.position;
    };
    expect(end(60).distanceTo(end(120))).toBeLessThan(.12);
  });
});
