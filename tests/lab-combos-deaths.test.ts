import {describe,expect,it} from "vitest";
import {LAB_CLIPS,LAB_FAMILIES,LAB_DEATH_CLIPS,labClipLength,labDeathFor,labMotionPool,LabMoveStyle,LAB_LEFT_SWINGS,leftSwing,strikesLeft} from "../apps/web/src/actors/SkinnedWarriorMotions";
import {LAB_DUAL_WIELD,labHeldWeaponName,labMeleeFamily,rollLabOpponent} from "../apps/web/src/actors/LabOpponents";
import {PREVIEW_CATALOG} from "../apps/web/src/combat/preview-encounter";
import {validateCombatCatalog} from "../packages/combat/src/index";

const ids=(f:Parameters<typeof labMotionPool>[0],prop?:string)=>labMotionPool(f,"flurry_melee",prop).map(s=>s.clips[0]!.id);

describe("owner's combos (16 Dec)",()=>{
  it("each combo plays only for its weapons",()=>{
    expect(ids("one-hand","mace")).toContain("combo-one-hand-club");
    expect(ids("one-hand","hand-axe")).toContain("combo-one-hand-club");
    expect(ids("one-hand","sword")).not.toContain("combo-one-hand-club");
    expect(ids("two-hand","gada")).toContain("combo-two-hand-club");
    expect(ids("two-hand","gada")).not.toContain("combo-two-hand-sword");
    expect(ids("two-hand","greatsword")).toContain("combo-two-hand-sword");
    expect(ids("two-hand","greatsword")).not.toContain("combo-two-hand-club");
    expect(ids("dual","sword")).toContain("combo-dual-weapon");
  });
  it("a fighter's style keeps to its weapon",()=>{
    const style=new LabMoveStyle(3);
    for(let i=0;i<20;i++)expect(style.pick("two-hand","flurry_melee","greatsword").clips[0]!.id).not.toBe("combo-two-hand-club");
  });
  it("each combo has a blow for each of the combo move's three hits",()=>{
    const hits=PREVIEW_CATALOG.attacks.rakshasa_combo!.hits!.length;
    expect(hits).toBe(3);
    for(const id of ["combo-one-hand-club","combo-dual-weapon","combo-two-hand-sword","combo-two-hand-club"]){
      const source=LAB_FAMILIES.flatMap(f=>labMotionPool(f,"flurry_melee")).find(s=>s.clips[0]!.id===id)!;
      expect(source.clips.reduce((n,c)=>n+c.strikes!.length,0),id).toBe(hits);
      for(const c of source.clips)expect(c.strikes!.at(-1)!).toBeLessThan(labClipLength(c));
    }
    // The one-hand club's fourth blow (2.73 s) is left out.
    expect(labClipLength({id:"combo-one-hand-club"})).toBeLessThan(2.73);
  });
  it("the combo move is legal and the rakshasa's sword carries it",()=>{
    expect(()=>validateCombatCatalog(PREVIEW_CATALOG)).not.toThrow();
    expect(PREVIEW_CATALOG.equipment.rakshasa_sword!.attackMoveIds).toContain("rakshasa_combo");
  });
});

describe("rare dual wield (owner, 16 Dec)",()=>{
  const looks=Array.from({length:2000},(_,i)=>rollLabOpponent(i+1));
  const dual=looks.filter(l=>l.loadout.melee?.offhand);
  it("is rare, light weapons only, never with a shield",()=>{
    expect(dual.length).toBeGreaterThan(0);
    expect(dual.length/looks.length).toBeLessThan(.12);
    for(const l of dual){
      const m=l.loadout.melee!;
      expect(m.shield).toBe(false);
      expect(LAB_DUAL_WIELD.weapons).toContain(m.prop);
      expect(LAB_DUAL_WIELD.weapons).toContain(m.offhand!);
      expect(labMeleeFamily(m)).toBe("dual");
      expect(l.label).toContain(" + "+m.offhand);
    }
  });
  it("leaves every other opponent as it was",()=>{
    const look=looks.find(l=>!l.loadout.melee?.offhand&&l.loadout.melee)!;
    expect(labMeleeFamily(look.loadout.melee)).not.toBe("dual");
  });
  it("strikes with either hand: each single swing from both, the twin combo in turn",()=>{
    for(const m of ["melee","rapid_melee","heavy_melee","windup","riposte"] as const){
      const all=labMotionPool("dual",m).map(s=>s.clips[0]!.id),left=all.filter(id=>strikesLeft(id));
      expect(left.length,m).toBeGreaterThan(0);
      expect(left.length,m).toBe(all.length-left.length);
    }
    expect([.6,.8,1.1,1.7,3].map(t=>strikesLeft("combo-dual-weapon",t))).toEqual([true,true,false,true,true]);
    // The same blow at the same moment, and nobody else's.
    for(const id of LAB_LEFT_SWINGS)expect(LAB_CLIPS[leftSwing(id)]).toMatchObject({mirrorOf:id,strikes:LAB_CLIPS[id]!.strikes});
    for(const f of ["one-hand","shield","two-hand"] as const)
      expect(labMotionPool(f,"melee").some(s=>strikesLeft(s.clips[0]!.id))).toBe(false);
    expect(strikesLeft("injured-walk-mirror")).toBe(false);
  });
  it("names both weapons on the HUD",()=>{
    expect(labHeldWeaponName(dual[0]!,"rakshasa_sword","x")).toMatch(/ \+ (Sword|Hand Axe|Mace)$/);
  });
});

describe("death by the killing blow (owner, 16 Dec)",()=>{
  // The push in the fighter's own frame: +z ahead (a blow from behind).
  it("from behind falls forward",()=>{
    expect(labDeathFor({x:0,z:1},"light","torso")).toBe("death-from-the-back");
    expect(labDeathFor({x:.2,z:1},"heavy","head")).toBe("death-from-back-headshot");
  });
  it("from the front: heavy throws back, body folds forward, head drops back",()=>{
    expect(labDeathFor({x:0,z:-1},"heavy","torso")).toBe("death-flying-back");
    expect(labDeathFor({x:0,z:-1},"light","torso")).toBe("death-falling-forward");
    expect(labDeathFor({x:0,z:-1},"light","head")).toBe("death-falling-back");
    expect(labDeathFor({x:0,z:-1},"light","left_leg")).toBe("death-falling-back");
  });
  it("from the side, or no blow, keeps the fighter's own death",()=>{
    expect(labDeathFor({x:1,z:0},"heavy","torso")).toBeNull();
    expect(labDeathFor(null,"heavy","torso")).toBeNull();
  });
  it("every death it chooses is a known clip",()=>{
    for(const id of LAB_DEATH_CLIPS)expect(LAB_CLIPS[id]).toBeDefined();
  });
});
