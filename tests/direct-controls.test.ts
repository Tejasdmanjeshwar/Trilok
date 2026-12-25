import {EncounterSession} from "../apps/web/src/combat/EncounterSession";
import {describe,it,expect} from "vitest";
import {branch,DirectIntent,resolveBranch} from "../apps/web/src/input/DirectIntent";
import {DIRECT_CATALOG} from "../apps/web/src/combat/direct-catalog";
import {presentationForAttack} from "../apps/web/src/combat/attack-presentation";

describe("direct input",()=>{
  it("normalizes diagonals and keeps partial joystick displacement",()=>{
    const c=new DirectIntent();
    c.x=.4;
    expect(c.axis().x).toBe(.4);
    c.press("w","up",5);c.press("d","right",6);
    const {x,y}=c.axis();
    expect(Math.hypot(x,y)).toBeCloseTo(1);
    c.clear();
    expect(c.axis()).toEqual({x:0,y:0});
    expect(c.events).toHaveLength(0);
  });
  it("cancels only the interrupted pointer and retains the first press time",()=>{
    const c=new DirectIntent();
    c.press("touch1","strike",1);
    c.press("touch2","guard",2);
    c.press("touch1","strike",3);
    c.release("touch2",4,true);
    expect(c.held("strike")).toBe(true);
    c.release("touch1",5);
    expect(c.events.map(e=>[e.phase,e.time])).toEqual([["down",1],["down",2],["cancel",4],["up",5]]);
  });
  it("requires release of all sources before committing",()=>{
    const c=new DirectIntent();
    c.press("mouse","strike",0);c.press("key","strike",1);c.release("key",2);
    expect(c.events).toHaveLength(1);
    c.release("mouse",12);
    expect(c.events[1]?.phase).toBe("up");
  });
  it("uses exact hold thresholds",()=>{
    expect([199,200,650,651].map(branch)).toEqual(["light","heavy","heavy","charged"]);
  });
  it("only follows a legal edge with an authored impact",()=>{
    const legal=DIRECT_CATALOG.equipment.sword!.attackMoveIds;
    expect(resolveBranch("light","rapid_slash",legal)).toBe("slash");
    expect(resolveBranch("light","slash",legal)).toBe("thrust");
    expect(resolveBranch("charged","slash",["slash"])).toBeUndefined();
    for(const kind of ["charged","heavy","light","special","technique","running","descending","evade","kick"] as const){
      const move=DIRECT_CATALOG.attacks[resolveBranch(kind,"",legal)!]!;
      expect(presentationForAttack(move).sequence.cues.some(c=>c.atMs===move.impactOffsetTicks)).toBe(true);
    }
  });
});

it("commits a charged sword attack at close range and charges energy once",()=>{
  const duel=new EncounterSession(DIRECT_CATALOG);
  duel.equip("hero","sword");
  const body=()=>({staminaShare:1,balanced:true});
  duel.advance(1,body);
  duel.advance(10001,body);
  const before=duel.state.actors.hero!.resource;
  const move="charged_crush";
  const cost=duel.cost("hero",move);
  expect(duel.legalAttacks("enemy",1.6)).toContain(move);
  duel.attack("hero","enemy",move,1.6,10001);
  expect(duel.strike("hero")?.moveId).toBe(move);
  expect(duel.state.actors.hero!.resource).toBeCloseTo(before-cost);
  expect(duel.legalAttacks("enemy",1.6)).not.toContain(move);
});
