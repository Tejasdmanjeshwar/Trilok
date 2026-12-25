import {describe,it,expect,vi} from "vitest";
import {Matrix4,Vector3} from "three";
import {BindContest,WeaponBind,bindForce,chooseBindAction,type Grip,type Side} from "../apps/web/src/combat/WeaponBind";
import {LiveBind} from "../apps/web/src/combat/LiveBind";
import {EncounterSession} from "../apps/web/src/combat/EncounterSession";
import {createMeleePropMesh} from "../apps/web/src/studio/StudioMeleeProps";
import {propFrame} from "../apps/web/src/studio/PropCollisionShapes";
import type {SkinnedWarrior} from "../apps/web/src/actors/SkinnedWarrior";

const grip:Grip={weapon:"sword",stamina:1,condition:1,muscle:.5,twoHands:false,heavy:false};
const equal={hero:1,enemy:1};
function crossing(){
  const hero=propFrame(createMeleePropMesh("sword")),enemy=propFrame(createMeleePropMesh("sword"));
  enemy.matrix.makeRotationZ(Math.PI/2).setPosition(.4,.4,.044);
  return {hero,enemy};
}
describe("7b.3b settling contact",()=>{
  it("requires several successive poses and a real interval",()=>{
    const p=crossing(),link=WeaponBind.start(0,p,1)!;
    for(const t of [0,10,20,40,49]){expect(link.observe(t,p)).toBe(true);expect(link.contest).toBeUndefined();}
    expect(link.observe(50,p)).toBe(true);
    expect(link.contest?.began).toBe(50);
  });
  it("never counts repeated hit-stop poses as sustained contact",()=>{
    const p=crossing(),link=WeaponBind.start(0,p,1)!;
    for(const t of [15,30,45,60,75])link.observe(t,p,true);
    expect(link.contest).toBeUndefined();
    link.observe(90,p);
    expect(link.contest).toBeUndefined();
    p.enemy.matrix.setPosition(.4,.4,.2);
    expect(link.observe(106,p)).toBe(false);
  });
  it("excludes fast crossings, deep intersections, parallel blades and boards",()=>{
    const p=crossing();
    expect(WeaponBind.start(0,p,7)).toBeUndefined();
    const enemy={...p.enemy,matrix:new Matrix4().makeTranslation(.046,0,0)};
    expect(WeaponBind.start(0,{...p,enemy},0)).toBeUndefined();
    p.enemy.matrix.setPosition(.4,.4,0);
    expect(WeaponBind.start(0,p,0)).toBeUndefined();
    expect(WeaponBind.start(0,{...p,enemy:{...p.enemy,shapes:[{kind:"disc",half:new Vector3(.4,.4,.02),z:0}]}},0)).toBeUndefined();
  });
  it("rejects separation, sliding, skipped samples and weapon swaps",()=>{
    const p=crossing(),link=WeaponBind.start(0,p,0)!;
    expect(link.observe(80,p)).toBe(false);
    expect(link.observe(15,crossing())).toBe(false);
    p.enemy.matrix.setPosition(.46,.4,.044);
    expect(link.observe(15,p)).toBe(false);
    p.enemy.matrix.setPosition(.4,.4,.09);
    expect(link.observe(15,p)).toBe(false);
  });
});
describe("pressure, leverage and responses",()=>{
  it("uses the live grip, weapon, contact lever, muscle, fatigue and condition",()=>{
    const base=bindForce(grip,.4);
    for(const g of [{muscle:1},{twoHands:true},{weapon:"gada" as const}])
      expect(bindForce({...grip,...g},.4)).toBeGreaterThan(base);
    expect(bindForce(grip,.7)).toBeLessThan(base);
    for(const g of [{condition:.4},{stamina:.2}])
      expect(bindForce({...grip,...g},.4)).toBeLessThan(base);
  });
  it.each(["hero","enemy"] as const)("allows %s to push through with continued effort",id=>{
    const c=new BindContest(0);
    let end;
    for(let t=0;t<2400&&!end;t+=20)end=c.step(t,equal,1.3,t%500?{}:{[id]:"push"});
    expect(end).toEqual({reason:"pressure",winner:id});
    expect(c.cost[id]).toBeGreaterThan(c.cost[id==="hero"?"enemy":"hero"]);
  });
  it("resists repeated presses, tied pushes and timeouts",()=>{
    const c=new BindContest(0);
    for(let t=0;t<=400;t+=20)c.step(t,equal,1.4,{hero:"push",enemy:"push"});
    expect(c.effort.hero.at).toBe(0);
    expect(c.pressure).toBe(0);
    expect(c.step(2600,equal,1.4,{})).toEqual({reason:"timeout"});
  });
  it("requires a readable commitment to redirect and permits withdrawal under pressure",()=>{
    const response=(at:number)=>{
      const c=new BindContest(0);
      c.step(0,equal,1.2,{enemy:"push"});
      return c.step(at,equal,1.2,{hero:"redirect"});
    };
    expect(response(60)).toBeUndefined();
    expect(response(220)).toEqual({reason:"redirect",winner:"hero"});
    expect(response(440)).toBeUndefined();
    expect(new BindContest(0).step(20,equal,1,{hero:"release",enemy:"push"})).toEqual({reason:"released",leaver:"hero"});
  });
  it("needs leverage and proximity for the close strike",()=>{
    const c=new BindContest(0);
    expect(c.canStrike("hero",1)).toBe(false);
    for(let t=0;t<=340;t+=20)c.step(t,equal,1.3,t===0?{hero:"push"}:{});
    expect(c.canStrike("hero",1.3)).toBe(true);
    expect(c.canStrike("hero",1.8)).toBe(false);
    expect(c.step(440,equal,1.3,{hero:"strike"})).toEqual({reason:"strike",winner:"hero"});
  });
  it("chooses AI responses by perceived action, stamina and leverage",()=>{
    const c=new BindContest(0);
    expect(chooseBindAction(c,"brace",1,1,.7,.7)).toBe("push");
    expect(chooseBindAction(c,"push",1,1,.7,.7)).toBe("redirect");
    expect(chooseBindAction(c,"push",1,.05,.7,.7)).toBe("release");
    c.pressure=-.5;
    expect(chooseBindAction(c,"push",1,1,.7,.7)).toBe("strike");
  });
});
describe("live bind integration",()=>{
  it("lets the opponent redirect a perceived push only after its reaction delay",()=>{
    const poses=crossing(),exit=vi.fn();
    const actor=(id:Side)=>({bindWeapon:()=>({frame:poses[id],twoHands:false})}) as unknown as SkinnedWarrior;
    const link=new LiveBind({actor,side:()=>grip,mind:()=>({perceptionDelayTicks:200,aggression:.5,insight:1}),
      spend:vi.fn(),log:vi.fn(),enter:vi.fn(),exit});
    link.offer(0,"clash",1,vi.fn());
    for(let t=10;t<=50;t+=10)link.tick(t,1.2,true,true);
    link.choose("push");
    link.tick(50,1.2,true,true);
    for(let t=60;t<250;t+=10)link.tick(t,1.2,true,true);
    expect(exit).not.toHaveBeenCalled();
    link.tick(250,1.2,true,true);
    expect(exit).toHaveBeenCalledWith(250,{reason:"redirect",winner:"enemy"});
    expect(link.tracking).toBe(false);
  });
  it("resumes recoil only on a brief crossing and clears on reset or contact loss",()=>{
    const poses=crossing(),recoil=vi.fn(),enter=vi.fn(),exit=vi.fn(),spend=vi.fn();
    const actor=(id:Side)=>({bindWeapon:()=>({frame:poses[id],twoHands:false})}) as unknown as SkinnedWarrior;
    const link=new LiveBind({actor,side:()=>grip,mind:()=>({perceptionDelayTicks:170,aggression:.5}),
      spend,log:vi.fn(),enter,exit});
    link.offer(0,"clash",1,recoil);
    poses.enemy.matrix.setPosition(.4,.4,.1);
    link.tick(16,1.2,true,true);
    expect(recoil).toHaveBeenCalledTimes(1);
    poses.enemy.matrix.setPosition(.4,.4,.044);
    link.offer(40,"block",1,recoil);
    for(let t=50;t<=160;t+=10)link.tick(t,1.2,true,true);
    expect(enter).toHaveBeenCalledOnce();
    expect(spend).toHaveBeenCalled();
    poses.enemy.matrix.setPosition(.4,.4,.1);
    link.tick(170,1.2,true,true);
    expect(exit).toHaveBeenCalledWith(170,{reason:"separated"});
    expect(recoil).toHaveBeenCalledTimes(1);
    link.reset();
    expect(link.report()).toMatchObject({entered:0,phase:"free"});
  });
  it.each(["hero","enemy"] as const)("gives %s one opening which must still make body contact",id=>{
    const d=new EncounterSession();
    d.equip("hero","sword");
    const victim=id==="hero"?"enemy":"hero",hp=d.state.actors[victim]!.hp;
    expect(d.winBind(id,1000)).toBe(true);
    expect(d.winBind(victim,1001)).toBe(false);
    expect(d.state.counterWindow).toMatchObject({cause:"bind",actorId:id,againstId:victim});
    d.takeCounter(id,1050,1.2);
    expect(d.winBind(victim,1100)).toBe(false);
    const result=d.counterIfReady(1700,{actualRegionId:null})!;
    expect(result.outcome.damage).toBe(0);
    expect(d.state.actors[victim]!.hp).toBe(hp);
    expect(d.state.pendingCounter).toBeNull();
  });
  it("cannot interrupt unresolved attacks or use an unequipped melee weapon",()=>{
    const d=new EncounterSession();
    expect(d.winBind("hero",100)).toBe(false);
    d.equip("hero","sword");
    d.attack("hero","enemy","slash",1.5,200);
    expect(d.winBind("enemy",210)).toBe(false);
  });
});
