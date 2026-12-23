import {describe,expect,it} from "vitest";
import {strikeHitWeight,hitWeight,superArmour,HIT_STUN_MS} from "../apps/web/src/combat/HitReactions";
import {LabActionStates} from "../apps/web/src/actors/LabActionStates";
import {labHeldWeaponName,rollLabOpponent} from "../apps/web/src/actors/LabOpponents";

const base={damage:9,defenderMaxHp:100,critical:false,moveCost:1,armour:0,moving:false};
describe("hit-stun and super-armour (state-machine rework)",()=>{
  it("weighs a hit by what landed",()=>{
    expect(hitWeight(base)).toBe("light");
    expect(hitWeight({...base,moving:true})).toBe("flinch");
    expect(hitWeight({...base,critical:true})).toBe("heavy");
    expect(hitWeight({...base,moveCost:4})).toBe("heavy");
    expect(hitWeight({...base,damage:25})).toBe("heavy");
    expect(HIT_STUN_MS.flinch).toBeLessThan(HIT_STUN_MS.light);
    expect(HIT_STUN_MS.light).toBeLessThan(HIT_STUN_MS.heavy);
  });
  it("armour lowers the weight: an armoured boss flinches at light hits and takes heavy ones as light",()=>{
    expect(superArmour({boss:false,phase:3})).toBe(0);
    expect(superArmour({boss:true,phase:1})).toBe(0);
    expect(superArmour({boss:true,phase:2})).toBe(1);
    expect(hitWeight({...base,armour:1})).toBe("flinch");
    expect(hitWeight({...base,critical:true,armour:1})).toBe("light");
  });
  it("layers the recorded 19 damage arrow over the armoured swing",()=>{
    const hit={...base,armour:1,damage:19,defenderMaxHp:170};
    const weight=strikeHitWeight(hit,hitWeight(hit),"absorb",true,false);
    const a=new LabActionStates();
    a.request("feint_melee",null,91416);
    expect(a.request("hit",null,91882,{weight})).toBe("layer");
    expect(a.state).toBe("attack");
    expect(strikeHitWeight(hit,hitWeight(hit),"absorb",true,true)).toBe("light");
    expect(strikeHitWeight(hit,hitWeight(hit),"step",true,false)).toBe("light");
    expect(strikeHitWeight(hit,hitWeight(hit),"down",true,false)).toBe("heavy");
  });
  it("only carries a small unarmoured hit through committed melee",()=>{
    expect(strikeHitWeight(base,"light","absorb",false,false)).toBe("light");
    expect(strikeHitWeight(base,"light","absorb",true,false)).toBe("flinch");
    expect(strikeHitWeight({...base,damage:11},"light","absorb",true,false)).toBe("light");
    expect(strikeHitWeight({...base,critical:true,armour:1},"light","absorb",true,false)).toBe("light");
  });
  it("the animation states honour the weight: a flinch layers, a heavy hit holds longest",()=>{
    const a=new LabActionStates();
    expect(a.request("hit",null,0,{weight:"flinch"})).toBe("layer");
    expect(a.state).toBe("idle");
    expect(a.recoveryUntil).toBe(HIT_STUN_MS.flinch);
    const b=new LabActionStates();
    expect(b.request("hit",null,0,{weight:"heavy"})).toBe("start");
    expect(b.recoveryUntil).toBe(HIT_STUN_MS.heavy);
  });
});
describe("the HUD names the weapon the opponent holds",()=>{
  it("uses the body's melee prop, with its shield, and the bow's own name",()=>{
    for(let seed=1;seed<40;seed++){
      const look=rollLabOpponent(seed,{boss:false});
      const melee=look.loadout.melee;
      if(!melee)continue;
      const name=labHeldWeaponName(look,"rakshasa_sword","Rakshasa Greatsword");
      expect(name.toLowerCase()).toContain(melee.prop.replace("-"," "));
      expect(name.includes("Shield")).toBe(melee.shield);
      expect(labHeldWeaponName(look,"rakshasa_bow","Rakshasa Warbow")).toBe("Rakshasa Warbow");
    }
  });
});
