import {describe,expect,it} from "vitest";
import {CombatInvariants} from "../apps/web/src/combat/CombatInvariants";

const frame=(x:number,state:"ready"|"attacking"|"staggered"|"defending"|"down",animation:"idle"|"attack"|"hit"|"defence")=>
  ({x,z:0,state,animation});

describe("combat invariants (state-machine rework step 1)",()=>{
  it("flags a fighter gliding faster than its state allows",()=>{
    const inv=new CombatInvariants();
    for(let i=0;i<=10;i++){inv.tick(.05);inv.sample("enemy",frame(i*.45,"attacking","idle"),.05);}
    const r=inv.report();
    expect(r.speed["enemy:attacking"]!.maxSpeed).toBeCloseTo(9,1);
    expect(r.speed["enemy:attacking"]!.overSeconds).toBeGreaterThan(.4);
    expect(r.violations).toBeGreaterThan(0);
  });
  it("a shove still moving on the frame a fighter goes down is the stagger's; still moving after, it is a breach",()=>{
    const inv=new CombatInvariants();
    // Staggered and shoved at 1.6 m/s, defeated mid-shove (owner logs, 13 Dec).
    for(let i=0;i<=4;i++){inv.tick(.05);inv.sample("enemy",frame(i*.08,"staggered","hit"),.05);}
    inv.tick(.05);inv.sample("enemy",frame(.4,"down","hit"),.05);
    expect(inv.report().violations).toBe(0);
    // Sliding on while down is still caught.
    inv.tick(.05);inv.sample("enemy",frame(.48,"down","hit"),.05);
    expect(inv.report().violations).toBeGreaterThan(0);
  });
  it("accepts a walk while circling and a sprint while running in",()=>{
    const inv=new CombatInvariants();
    for(let i=0;i<=10;i++){inv.tick(.05);inv.sample("hero",frame(i*.1,"ready","idle"),.05);}
    expect(inv.report().violations).toBe(0);
  });
  it("skips stalls and placements",()=>{
    const inv=new CombatInvariants();
    inv.sample("hero",frame(0,"ready","idle"),.05);
    inv.sample("hero",frame(5,"ready","idle"),.5);
    inv.forget("hero");
    inv.sample("hero",frame(-5,"ready","idle"),.05);
    expect(inv.report().violations).toBe(0);
  });
  it("flags a staggered fighter that does not show its hit, after a short grace",()=>{
    const inv=new CombatInvariants();
    for(let i=0;i<4;i++){inv.tick(.05);inv.sample("hero",frame(0,"staggered","idle"),.05);}
    expect(inv.report().disagreeSeconds).toBe(0);
    for(let i=0;i<10;i++){inv.tick(.05);inv.sample("hero",frame(0,"staggered","idle"),.05);}
    expect(inv.report().disagreeSeconds).toBeGreaterThan(.3);
    expect(inv.report().disagreements["hero:staggered/idle"]).toBeGreaterThan(0);
  });
  it("counts hits through the air and snaps back to a mark",()=>{
    const inv=new CombatInvariants();
    inv.strikeLanded("enemy",2.79,9);
    inv.strikeLanded("enemy",.2,9);
    inv.strikeLanded("enemy",2.79,0);
    inv.snapped("enemy",5.9);
    inv.snapped("enemy",.1);
    const r=inv.report();
    expect([r.phantomHits,r.snaps]).toEqual([1,1]);
  });
});

/** Audit: the event log names the newest breach (the list keeps only the
 * first 40), and a new encounter counts from zero. */
describe("combat invariants: newest breach and per-encounter reset",()=>{
  it("keeps the newest breach after the list is full, and resets",()=>{
    const inv=new CombatInvariants();
    for(let i=0;i<45;i++)inv.strikeLanded("enemy",1+i/100,9);
    inv.strikeLanded("hero",3.21,9);
    expect(inv.latest).toBe("hero hit from 3.21 m away");
    expect(inv.violations).toBe(inv.report().violations);
    expect(inv.violations).toBe(46);
    inv.reset();
    expect([inv.violations,inv.latest]).toEqual([0,null]);
  });
});
