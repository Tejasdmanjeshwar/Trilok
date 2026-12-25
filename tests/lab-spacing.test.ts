import {describe,expect,it} from "vitest";
import * as THREE from "three";
import {CombatSpacing,LAB_ARENA,escapeDirection,escapePlan,spacingBand} from "../apps/web/src/movement/CombatSpacing";

/** C6.6 rework R2: spacing bands and the dance between actions. */
/** The arena the logged cases below were fought in. */
const LOGGED={center:LAB_ARENA.center,radius:9.5};
describe("C6.6 R2 spacing",()=>{
  it("sets the band by what both hold: melee close, mixed middle, archers far",()=>{
    const mm=spacingBand("melee","melee"),mr=spacingBand("melee","ranged"),rr=spacingBand("ranged","ranged");
    expect(mm.ideal).toBeLessThan(mr.ideal);expect(mr.ideal).toBeLessThan(rr.ideal);
    expect(spacingBand("ranged","melee")).toEqual(mr);
    // Melee fighters wait just outside a step-in strike (combat reach 1.9 m).
    expect(mm.min).toBeGreaterThan(1.9);
    // Two archers fit the arena.
    expect(rr.max).toBeLessThan(LAB_ARENA.radius*2);
  });
  it("brings the pair to its band, circles, and stays in the arena",()=>{
    for(const [cls,start] of [[["melee","melee"],9],[["ranged","ranged"],4],[["melee","ranged"],2]] as const){
      const spacing=new CombatSpacing(42);
      let a=new THREE.Vector3(-start/2,.15,0),b=new THREE.Vector3(start/2,.12,0);
      const band=spacingBand(cls[0],cls[1]);
      const angles:number[]=[];
      for(let i=0;i<60*20;i++){
        ({a,b}=spacing.step(1/60,a,b,band));
        angles.push(Math.atan2(b.z-a.z,b.x-a.x));
        for(const p of [a,b])expect(Math.hypot(p.x,p.z)).toBeLessThan(LAB_ARENA.radius+.51);
      }
      const d=Math.hypot(b.x-a.x,b.z-a.z);
      expect(d,cls.join("-")).toBeGreaterThan(band.min);expect(d).toBeLessThan(band.max);
      // The line between them turned: they circled.
      expect(Math.max(...angles)-Math.min(...angles),cls.join("-")).toBeGreaterThan(.3);
      expect(a.y).toBe(.15);expect(b.y).toBe(.12);
    }
  });
  it("moves at a walk, never faster",()=>{
    const spacing=new CombatSpacing(7);
    let a=new THREE.Vector3(-8,0,0),b=new THREE.Vector3(8,0,0);
    for(let i=0;i<600;i++){
      const n=spacing.step(1/60,a,b,spacingBand("melee","melee"));
      expect(n.a.distanceTo(a)*60).toBeLessThan(2.3);
      ({a,b}=n);
    }
  });
  it("the melee fighter presses (never backs off), the archer opens the distance",()=>{
    const spacing=new CombatSpacing(5);
    const band=spacingBand("melee","ranged");
    // Right after a melee strike: 1.7 m apart.
    const m0=new THREE.Vector3(0,0,0),r0=new THREE.Vector3(1.7,0,0);
    let m=m0.clone(),r=r0.clone();
    for(let i=0;i<120;i++){({a:m,b:r}=spacing.step(1/60,m,r,band,0,false,{a:"melee",b:"ranged"}));}
    expect(m.distanceTo(m0)).toBeLessThan(.05);
    expect(r.x).toBeGreaterThan(r0.x+.8);
    // Far apart: only the melee fighter closes.
    let m2=new THREE.Vector3(-5,0,0),r2=new THREE.Vector3(5,0,0);
    const r2start=r2.clone();
    for(let i=0;i<60;i++){({a:m2,b:r2}=spacing.step(1/60,m2,r2,band,0,false,{a:"melee",b:"ranged"}));}
    expect(m2.x).toBeGreaterThan(-5+.5);
    expect(r2.distanceTo(r2start)).toBeLessThan(.05);
  });
  it("an archer drawing at its band holds its ground while the opponent circles and keeps the band",()=>{
    const spacing=new CombatSpacing(42);
    const a0=new THREE.Vector3(-3,.15,1);
    let a=a0.clone(),b=new THREE.Vector3(5,.12,1);
    const band=spacingBand("ranged","melee");
    const angles:number[]=[];
    for(let i=0;i<900;i++){
      const n=spacing.step(1/60,a,b,band,1,true);
      expect(n.b.distanceTo(b)*60).toBeLessThan(2.3);
      ({a,b}=n);
      angles.push(Math.atan2(b.z-a.z,b.x-a.x));
    }
    expect(a.distanceTo(a0)).toBe(0);
    expect(Math.abs(a.distanceTo(b)-band.ideal)).toBeLessThan(.3);
    expect(Math.max(...angles)-Math.min(...angles)).toBeGreaterThan(.1);
  });
  it("an archer drawing with a melee opponent too close backs away to its band (owner, 11 Dec)",()=>{
    const spacing=new CombatSpacing(7);
    let a=new THREE.Vector3(0,0,0),b=new THREE.Vector3(1.5,0,0);
    const band=spacingBand("ranged","melee");
    for(let i=0;i<60*12;i++){
      const n=spacing.step(1/60,a,b,band,1,true,{a:"ranged",b:"melee"});
      expect(n.a.distanceTo(a)*60).toBeLessThan(2.6);
      ({a,b}=n);
    }
    expect(a.distanceTo(b)).toBeGreaterThan(band.min);
  });
  it("escapes backwards, or sideways toward the centre when the edge is behind",()=>{
    expect(escapeDirection(new THREE.Vector3(0,0,0),new THREE.Vector3(2,0,0),2.4)).toBe("back");
    const edge=new THREE.Vector3(-8.5,0,0);
    const way=escapeDirection(edge,new THREE.Vector3(-6.5,0,0),2.4,LOGGED);
    expect(way).not.toBe("back");
  });
  it("from the outskirts it never steps toward the threat (owner log 12 Dec: 1.84 -> 0.61 m)",()=>{
    // The hero after a perfect dodge, 10.8 m out; the opponent between it
    // and the centre.
    const hero=new THREE.Vector3(-8.17,0,7.1),threat=new THREE.Vector3(-6.82,0,5.98);
    const plan=escapePlan(hero,threat,.6,LOGGED);
    expect(plan.to.distanceTo(threat)).toBeGreaterThanOrEqual(hero.distanceTo(threat)-1e-9);
    expect(plan.to.length()).toBeLessThanOrEqual(hero.length()+1e-9);
  });
  it("a cornered archer steps out toward open ground and keeps its distance (arena aware)",()=>{
    const open=escapePlan(new THREE.Vector3(0,0,0),new THREE.Vector3(2,0,0),2.4);
    expect(open.way).toBe("back");
    expect(open.to.x).toBeCloseTo(-2.4,5);
    // Back to the wall: a diagonal or sidestep that lands a metre inside
    // and still opens the gap from the threat.
    const archer=new THREE.Vector3(-8.5,0,0),threat=new THREE.Vector3(-6.5,0,0);
    const cornered=escapePlan(archer,threat,2.4,LOGGED);
    expect(cornered.way).toBe("step");
    expect(cornered.to.length()).toBeLessThanOrEqual(LOGGED.radius-1+1e-6);
    expect(cornered.to.distanceTo(threat)).toBeGreaterThan(archer.distanceTo(threat));
    // In a corner-like squeeze (wall behind and to one side) it still finds a way.
    const tight=escapePlan(new THREE.Vector3(-6,0,-6.3),new THREE.Vector3(-4.6,0,-4.9),2.4,LOGGED);
    expect(tight.to.length()).toBeLessThanOrEqual(LOGGED.radius-1+1e-6);
  });
  it("adjusts the gap at a walking pace or not at all (no creeping shuffle)",()=>{
    const band=spacingBand("melee","ranged");
    const spacing=new CombatSpacing(7);
    let a=new THREE.Vector3(-4.5,0,0),b=new THREE.Vector3(4.5,0,0);
    const radial:number[]=[];
    for(let i=0;i<60*12;i++){
      const before=Math.hypot(b.x-a.x,b.z-a.z);
      ({a,b}=spacing.step(1/60,a,b,band,0,false,{a:"melee",b:"ranged"}));
      radial.push(Math.abs(Math.hypot(b.x-a.x,b.z-a.z)-before)*60);
    }
    // Every frame either stands (circling off: calm 0) or walks at >= 0.7 m/s,
    // except the final, shortened step that lands on the band.
    const creeping=radial.filter(v=>v>.02&&v<.7);
    expect(creeping.length).toBeLessThanOrEqual(1);
    expect(Math.abs(Math.hypot(b.x-a.x,b.z-a.z)-band.ideal)).toBeLessThan(.13);
    // Inside the start threshold nothing moves.
    const still=new CombatSpacing(7);
    const a2=new THREE.Vector3(-3.65,0,0),b2=new THREE.Vector3(3.65,0,0);
    const r=still.step(1/60,a2,b2,band,0,false,{a:"melee",b:"ranged"});
    expect(r.a.distanceTo(a2)+r.b.distanceTo(b2)).toBeLessThan(1e-9);
  });
});
