import {describe,expect,it} from "vitest";
import {HandedClips,otherHanded} from "../apps/web/src/actors/HandedClips";
import {LAB_AIM_WALK,LAB_CLIPS,LAB_FAMILIES,LAB_INJURED_CLIPS,LAB_LOCOMOTION_SETS,LAB_SHORT_DODGES,LAB_SIDESTEPS,type LabLocomotionSet} from "../apps/web/src/actors/SkinnedWarriorMotions";
import {EXCHANGE,PICK_UP,SNATCH,armGivesOut,mirroredRest,restPose,snatchShare,snatchWay,stoop} from "../apps/web/src/actors/WeaponCarry";
import {blowPower,type BlowBy} from "../apps/web/src/combat/BlowPower";

import {SOUND_BODY,swingInjury} from "../apps/web/src/combat/BodyCondition";
/** Owner (25 Dec): a hurt arm gives its weapon to the other; a weapon on
 * the ground is taken up in a roll or a slide. */
describe("the weapon goes to the other hand",()=>{
  it("when the arm that strikes is badly hurt and the other one is better",()=>{
    expect(armGivesOut({left:0,right:EXCHANGE.hurt},"right")).toBe(true);
    expect(armGivesOut({left:0,right:EXCHANGE.hurt-.05},"right")).toBe(false);
    expect(armGivesOut({left:.6,right:.7},"right")).toBe(false);
    // Once over, only a far worse arm sends it back.
    expect(armGivesOut({left:.7,right:.6},"left")).toBe(false);
    expect(armGivesOut({left:1,right:.6},"left")).toBe(true);
  });
  it("a side clip still goes its own way: it is the other side's, mirrored",()=>{
    const sides=[...LAB_FAMILIES.flatMap(f=>LAB_LOCOMOTION_SETS[f]),LAB_AIM_WALK.set as LabLocomotionSet];
    for(const s of sides)for(const pace of ["walk","run"] as const){
      const l=s.left?.[pace],r=s.right?.[pace];
      if(l&&r)expect([otherHanded(l),otherHanded(r)]).toEqual([{from:r,mirror:true},{from:l,mirror:true}]);
    }
    for(const s of [...Object.values(LAB_SIDESTEPS),LAB_SHORT_DODGES.slip,LAB_SHORT_DODGES.step])expect(otherHanded(s.left).from).toBe(s.right);
  });
  it("a limp, a fall and the hand on the ground stay on their own side",()=>{
    for(const id of [...LAB_INJURED_CLIPS,PICK_UP.clip,"knockdown-tripping","knockdown-tripping-mirror"])expect(otherHanded(id)).toEqual({from:id,mirror:false});
  });
  it("every clip has one to be made from",()=>{
    for(const id of Object.keys(LAB_CLIPS))expect(LAB_CLIPS[otherHanded(id).from],id).toBeDefined();
  });
  it("clips are mirrored once, when first asked for, and the right hand's are kept",()=>{
    let made=0;
    const c=new HandedClips<string>((id,x)=>{made++;return `${id}<${x}>`;});
    c.set("axe-horizontal","H");c.set("dodge-left","L");
    expect(c.get("axe-horizontal")).toBe("H");
    expect(c.prepare(["axe-horizontal"],1)).toBe(false);
    c.otherHand=true;
    expect([c.get("axe-horizontal"),c.get("axe-horizontal"),made]).toEqual(["axe-horizontal<H>","axe-horizontal<H>",1]);
    // Its twin is not here yet, so neither is it.
    expect(c.has("dodge-left")).toBe(false);expect(c.has("dodge-right")).toBe(true);expect(c.loaded("dodge-left")).toBe(true);
    c.otherHand=false;expect(c.get("axe-horizontal")).toBe("H");
  });
  it("the weaker hand hits a little less hard",()=>{
    const by:BlowBy={weapon:"sword",condition:1,muscle:.5,weight:.5,stamina:1,injury:0,injured:1,drive:1},on={muscle:.5,weight:.5,stamina:1,open:false};
    expect(blowPower({...by,weakerHand:true},on).share/blowPower(by,on).share).toBeCloseTo(EXCHANGE.weakerHand);
  });
  it("what hangs on the body hangs on its other side",()=>{
    const p=restPose("main","hip"),m=mirroredRest(p,true);
    expect([m.at,m.along,m.out].map(v=>v[0])).toEqual([-p.at[0],-p.along[0],-p.out[0]]);
    // A haft hangs head up from its loop, a scabbard down and back.
    expect(restPose("main","hip",true).along[1]).toBeGreaterThan(.9);expect(p.along[1]).toBeLessThan(0);
  });
});
describe("taken up in passing",()=>{
  const move={meters:3,profile:(t:number)=>t,lowAt:.5},ahead={x:0,z:1};
  it("goes by the weapon with it on the side of its hand",()=>{
    for(const hand of ["left","right"] as const){
      const way=snatchWay({x:0,z:1.6},ahead,move,hand)!;
      expect(Math.sign(way.dir.x)).toBe(hand==="right"?1:-1);
      // Where the body is lowest, the weapon is that far to its side.
      const low=way.meters*move.lowAt,off=Math.hypot(way.dir.x*low,way.dir.z*low-1.6);
      expect(off).toBeCloseTo(SNATCH.asideMeters,1);
    }
  });
  it("not one out of the way, nor one further than it goes",()=>{
    expect(snatchWay({x:2,z:.5},ahead,move,"right")).toBeNull();
    expect(snatchWay({x:0,z:4},ahead,move,"right")).toBeNull();
  });
  it("the hand goes for it as it comes within reach",()=>{
    expect(snatchShare(2)).toBe(0);expect(snatchShare(1)).toBe(1);
    expect(snatchShare(1.4)).toBeGreaterThan(0);expect(snatchShare(1.4)).toBeLessThan(1);
  });
  it("the knees bend for what the arm is short of, and no further than they do",()=>{
    expect(stoop(.5,.1,.7,.3)).toBe(0);
    expect(stoop(.9,0,.7,.3)).toBeCloseTo(.2);
    expect(stoop(2,0,.7,.3)).toBe(.3);
  });
});
describe("two hands on one weapon",()=>{
  it("the arm that leads counts in full, the other for less",()=>{
    const hurt={...SOUND_BODY,arm:{left:0,right:.8}};
    expect(swingInjury(hurt,"both","right")).toBe(.8);
    expect(swingInjury(hurt,"both","left")).toBeCloseTo(.8*EXCHANGE.second);
    expect(swingInjury(hurt,"both")).toBe(.8);
  });
});
