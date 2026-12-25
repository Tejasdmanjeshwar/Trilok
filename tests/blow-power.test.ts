import {describe,expect,it} from "vitest";
import {BLOW_POWER,blowPower,blowType,isBlunt,type BlowBy,type BlowOn} from "../apps/web/src/combat/BlowPower";
import {BodyWounds,DURABILITY,blowShare} from "../apps/web/src/combat/BodyCondition";
import {WEAPON_WEAR} from "../apps/web/src/combat/WeaponWear";
import {DEFAULT_COMBAT_CATALOG,resolveRegionDamage,type DamageType} from "../packages/combat/src";

const by:BlowBy={weapon:"sword",condition:1,muscle:.5,weight:.5,stamina:1,injury:0,injured:1,drive:1};
const on:BlowOn={muscle:.5,weight:.5,stamina:1,open:false};
const share=(b:Partial<BlowBy>={},o:Partial<BlowOn>={})=>blowPower({...by,...b},{...on,...o}).share;

describe("what a blow does (owner, 26 Dec)",()=>{
  it("is the move's own damage for a sound sword between two average fresh fighters",()=>{
    expect(share()).toBeCloseTo(1,6);
  });
  it("counts the weapon and its state",()=>{
    expect(share({weapon:"gada"})).toBeGreaterThan(share({weapon:"battle-axe"}));
    expect(share({condition:.3})).toBeCloseTo(1-BLOW_POWER.dull,6);
    // (A dull edge cuts less; a dented mace strikes as hard.)
    expect(share({weapon:"mace",condition:.3})).toBe(share({weapon:"mace"}));
    expect(share({condition:WEAPON_WEAR.broken})).toBeCloseTo(WEAPON_WEAR.stubDamage,6);
  });
  it("counts who swings it: arms, breath, wounds and the speed it lands with",()=>{
    expect(share({muscle:1})).toBeGreaterThan(share({muscle:0})*1.2);
    expect(share({stamina:0})).toBeCloseTo(BLOW_POWER.spent,6);
    expect(share({stamina:.6})).toBeCloseTo(1,6);
    expect(share({injury:1,injured:blowShare(1)})).toBeCloseTo(blowShare(1),6);
    expect(share({drive:1.3})).toBeGreaterThan(1.15);
    expect(share({drive:.7})).toBeLessThan(.8);
    // A kick is its leg and its body, not its arms.
    expect(share({weapon:"kick",muscle:1})).toBe(share({weapon:"kick",muscle:0}));
    expect(share({weapon:"kick",injury:1})).toBeLessThan(.75);
  });
  it("counts who it strikes, and never runs away",()=>{
    expect(share({},{muscle:1,weight:1})).toBeLessThan(.9);
    expect(share({},{stamina:0})).toBeGreaterThan(1);
    expect(share({},{open:true})).toBeGreaterThan(1.1);
    expect(share({weapon:"gada",muscle:1,drive:3},{muscle:0,weight:0,stamina:0,open:true})).toBeLessThanOrEqual(BLOW_POWER.most);
    expect(share({condition:.2,muscle:0,stamina:0,injured:.7,drive:.1},{muscle:1,weight:1})).toBeGreaterThanOrEqual(BLOW_POWER.least);
  });
  it("hurts the way the weapon in hand does: armour counts by it",()=>{
    expect(blowType("mace","slash")).toBe("blunt");expect(blowType("sword","blunt")).toBe("slash");expect(blowType("sword","pierce")).toBe("pierce");
    const defender={id:"enemy",team:"enemy",hp:100,maxHp:100,anatomyId:"humanoid",equippedArmorIds:["iron_helmet"]} as never;
    const hit=(damageType:DamageType)=>resolveRegionDamage({attackerId:"hero",defender,moveId:"slash",hitId:"h",baseDamage:20,damageType,
      targeting:{mode:"actor"},intendedRegionId:null,actualRegionId:"head",reactionMultiplier:1,inReach:true},DEFAULT_COMBAT_CATALOG).finalDamage;
    expect(hit("blunt")).toBeGreaterThan(hit("slash"));
  });
});
describe("blunt weapons and blood (owner, 26 Dec)",()=>{
  it("break no skin over the body, however often or hard they land",()=>{
    const w=new BodyWounds();
    for(const region of ["torso","left_arm","right_leg","abdomen"])for(let i=0;i<8;i++)
      expect(w.hurt(.1,region,0,{blunt:true,critical:i>5})).toBe(0);
    expect(w.bleeding(0)).toBe(0);
  });
  it("split the head's or the neck's once nothing is left of it, or on a critical hit",()=>{
    const w=new BodyWounds(),half=DURABILITY.part.head!*.45;
    expect(w.hurt(half,"head",0,{blunt:true})).toBe(0);
    expect(w.hurt(half,"head",0,{blunt:true})).toBe(0);
    expect(w.open("head")).toBe(false);
    expect(w.hurt(half,"head",0,{blunt:true})).toBeGreaterThan(.2);
    expect(w.open("head")).toBe(true);
    expect(new BodyWounds().hurt(.03,"head",0,{blunt:true,critical:true})).toBeGreaterThanOrEqual(DURABILITY.split);
  });
  it("an edge still opens any part",()=>{
    expect(isBlunt("sword")).toBe(false);expect(new BodyWounds().hurt(.3,"torso",0)).toBeGreaterThan(.5);
  });
});
