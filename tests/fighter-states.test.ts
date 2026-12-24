import {describe,expect,it} from "vitest";
import {FighterStates} from "../apps/web/src/combat/FighterStates";

/** C6.6: the fighter's gameplay state machine. */
describe("C6.6 fighter states",()=>{
  it("a staggered fighter may not move, circle or attack until its recovery frame",()=>{
    let reeling=true;
    const f=new FighterStates(()=>reeling);
    expect(f.send("hit",0)).toBe(true);
    expect(f.state).toBe("staggered");
    expect(f.send("move",100)).toBe(false);
    expect(f.send("attack",100)).toBe(false);
    f.settle(200,false);
    expect(f.state).toBe("staggered");
    // The next strike of a combination may still be defended.
    expect(f.can("defend",200)).toBe(true);
    reeling=false;
    f.settle(900,false);
    expect(f.state).toBe("ready");
    expect(f.send("move",900)).toBe(true);
    expect(f.send("attack",1500)).toBe(true);
  });
  it("settles only when its action is over; defeat is final until reset",()=>{
    const f=new FighterStates(()=>false);
    f.send("attack",0);
    f.settle(10,true);
    expect(f.state).toBe("attacking");
    f.settle(20,false);
    expect(f.state).toBe("ready");
    f.send("defeat",30);
    expect(f.send("move",40)).toBe(false);
    f.settle(50,false);
    expect(f.state).toBe("down");
    expect(f.send("reset",60)).toBe(true);
    expect(f.state).toBe("ready");
  });
  it("a riposte follows a parry; every refusal is logged",()=>{
    const f=new FighterStates(()=>false);
    f.send("defend",0);
    expect(f.send("attack",10)).toBe(true);
    const g=new FighterStates(()=>true);
    g.send("hit",0);g.send("move",1);
    expect(g.log.at(-1)).toMatchObject({event:"move",from:"staggered",to:null});
  });
  it("a fighter knocked down does nothing until it is back on its feet",()=>{
    let recovering=true;
    const f=new FighterStates(()=>recovering);
    f.send("defend",0);
    expect(f.send("knockdown",10)).toBe(true);
    expect(f.state).toBe("floored");
    for(const e of ["move","attack","defend"] as const)expect(f.send(e,20),e).toBe(false);
    f.settle(500,false);
    expect(f.state).toBe("floored");
    recovering=false;f.settle(2000,false);
    expect(f.state).toBe("ready");
  });
});
