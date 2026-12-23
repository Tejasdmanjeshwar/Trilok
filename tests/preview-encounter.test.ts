import { DEFAULT_COMBAT_CATALOG } from "../packages/combat/src/index";
import { describe, expect, it } from "vitest";
import {
  getLegalAttackMoves, getLegalReactions, getLegalReactions as reactions,
  type ReactionTechnique,
} from "../packages/combat/src/index";
import { EncounterSession } from "../apps/web/src/combat/EncounterSession";
import { createPreviewEncounter, PREVIEW_CATALOG } from "../apps/web/src/combat/preview-encounter";

describe("v0.4-B0 playable encounter adapter", () => {
  it("starts a versioned preview with visible Energy and a real action budget", () => {
    const session = new EncounterSession();
    expect(session.state.actors.hero).toMatchObject({ hp: 100, resource: 4, maxResource: 8, equippedId: "bow" });
    expect(session.continuous).toBe(true);
    expect(session.legalAttacks("enemy", 9)).toEqual(["arrow", "quick_draw", "recover_shot"]);
  });

  it("supports repeated basic arrows and rewards successful hits", () => {
    const session = new EncounterSession();
    for (let i = 0; i < 2; i++) {
      const now = 100 + i * 3000;
      session.attack("hero", "enemy", "arrow", 9, now);
      expect(session.state.actors.hero!.resource).toBe(4 + .5 * i);
      expect(session.resolveIfReady(now + 1149, 9)).toBeNull();
      const result = session.resolveIfReady(now + 1150, 9)!;
      expect(result.outcome).toMatchObject({ damage: 18, finalHit: true, attackerId: "hero" });
      expect(session.state.actors.enemy!.hp).toBe(88 - 18 * (i + 1));
      expect(session.state.activeActorId).toBe("hero");
    }
    // Basic shots remain available.
    const legal = session.legalAttacks("enemy", 9);
    expect(legal).toContain("arrow");
    expect(legal).toContain("recover_shot");
  });

  it("uses domain timing window for early parry, and a dodge only until its clearance before the blow (melee clearance)", () => {
    // The hero holds its bow: a light weapon's clearance (owner, 16 Dec).
    const clear = Math.round(DEFAULT_COMBAT_CATALOG.defenses.evade!.meleeClearanceTicks! *
      DEFAULT_COMBAT_CATALOG.equipment.bow!.evadeClearanceShare!);
    const session = new EncounterSession();
    // Either fighter can initiate without a handover.
    session.attack("enemy", "hero", "overhead_slash", 6, 2000);
    expect(session.state.pending?.impactTick).toBe(3850);
    const early = session.state.pending!.hits[0]!.timingByDefenseId.evade!.earlyTicks;
    expect(session.legalReactions().map(x => x.technique)).toEqual(["dodge"]);
    expect(session.captureDefense("weapon_deflect", 3810).accepted).toBe(false);
    expect(session.captureDefense("dodge", 3850 - clear - early - 1)).toEqual({ accepted: false, reason: "too_early" });
    expect(session.captureDefense("dodge", 3850 - clear + 1)).toEqual({ accepted: false, reason: "too_late" });
    const accepted = session.captureDefense("dodge", 3850 - clear);
    expect(accepted.accepted).toBe(true);
    const outcome = session.resolveIfReady(3850, 1.8)!;
    expect(outcome.outcome).toMatchObject({ grade: "perfect", damage: 0, technique: "dodge" });
    expect(session.state.activeActorId).toBe("hero");
    expect(session.state.actors.hero!.resource).toBe(4.5); // Free evade and clean dodge reward.
  });

  it("applies an undefended melee hit at its impact (no late grace)", () => {
    const session = new EncounterSession();
    // Either fighter can initiate without a handover.
    session.attack("enemy", "hero", "overhead_slash", 6, 1000);
    expect(session.resolveIfReady(2849, 1.8)).toBeNull();
    const outcome = session.resolveIfReady(2850, 1.8)!;
    expect(outcome.outcome.damage).toBe(14);
    expect(session.state.actors.hero!.hp).toBe(86);
    expect(session.resolveIfReady(4000, 1.8)).toBeNull();
  });

  it("uses sword-deflect rules after a free weapon switch", () => {
    const session = new EncounterSession();
    session.equip("hero", "sword");
    expect(session.state.actors.hero!.resource).toBe(4);
    expect(session.legalAttacks("enemy", 9)).toEqual(["rapid_slash", "slash", "thrust", "kick", "feint_slash", "heavy_crush"]);
    // Either fighter can initiate without a handover.
    session.attack("enemy", "hero", "overhead_slash", 6, 100);
    const techniques = session.legalReactions().map(x => x.technique);
    expect(techniques).toContain("weapon_deflect");
    expect(techniques).toContain("dodge");
    expect(session.captureDefense("weapon_deflect", 1950).accepted).toBe(true);
    const result = session.resolveIfReady(1950, 1.8)!;
    expect(result.outcome.grade).toBe("perfect");
    expect(result.outcome.damage).toBe(0);
  });

  it("recovery shot rewards contact, then restart clears everything", () => {
    const session = new EncounterSession();
    session.attack("hero", "enemy", "recover_shot", 8, 0);
    expect(session.state.actors.hero!.resource).toBe(4);
    session.resolveIfReady(1150, 8);
    expect(session.state.actors.hero!.resource).toBe(4.5);
    expect(session.state.phase).toBe("decision");
    session.reset();
    expect(session.state.actors.hero!.resource).toBe(4);
    expect(session.state.actors.enemy!.hp).toBe(88);
    expect(session.state.phase).toBe("decision");
  });

  it("keeps legal-attack queries authoritative and distance aware", () => {
    let state = createPreviewEncounter();
    expect(getLegalAttackMoves(state, PREVIEW_CATALOG, "enemy", 40)).toEqual([]);
    state = { ...state, actors: { ...state.actors, hero: { ...state.actors.hero!, resource: 0 } } };
    expect(getLegalAttackMoves(state, PREVIEW_CATALOG, "enemy", 9)).toEqual(["arrow", "recover_shot"]);
    expect(getLegalReactions(state, PREVIEW_CATALOG)).toEqual([]);
  });
});

describe("Phase C, Slice 1 and Slice 2", () => {
  const fresh = () => ({staminaShare: 1, balanced: true});
  const contact = {contact: true, actualRegionId: "torso"};
  function overlap(reverse = false, stagger = 0) {
    const duel = new EncounterSession();
    duel.equip("hero", "sword");
    const hero = () => duel.attack("hero", "enemy", "rapid_slash", 1.5, 100);
    const enemy = () => duel.attack("enemy", "hero", "rakshasa_rapid_slash", 1.5, 100 + stagger, "torso");
    if (reverse) { enemy(); hero(); } else { hero(); enemy(); }
    return duel;
  }
  it("preserves the defender's shield and reaction timings through a 600 ms shot", () => {
    const d = new EncounterSession(PREVIEW_CATALOG, () =>
      createPreviewEncounter(undefined, undefined, {enemy:["shield_guard"]}));
    d.attack("hero", "enemy", "arrow", 5.95, 49100, "torso", undefined, [600]);
    expect(d.state.pending?.impactTick).toBe(49700);
    const reactions = d.legalReactions();
    expect(reactions.map(o => o.moveId)).toContain("shield_guard");
    // A plan made before the shot may try switching at the next AI tick.
    expect(d.legalSwitches("enemy")).toEqual([]);
    expect(() => d.equip("enemy","rakshasa_bow")).toThrow(/switch unavailable/i);
    expect(d.legalReactions()).toEqual(reactions);
    expect(d.legalAttacks("hero",5.95)).toContain("overhead_slash");
    expect(d.resolveIfReady(49700,5.95,undefined,contact)?.outcome.damage).toBeGreaterThan(0);
    expect(d.state.pending).toBeNull();
    expect(d.legalSwitches("enemy")).toContain("rakshasa_bow");
  });
  it("keeps the player's loadout through the last hit, including after a miss", () => {
    const d = new EncounterSession();
    d.attack("enemy","hero","rakshasa_crosscut",1.7,1000,"head");
    expect(d.legalSwitches("hero")).toEqual([]);
    expect(d.legalAttacks("enemy",1.7)).toContain("arrow");
    const miss = {contact:false,actualRegionId:null};
    expect(d.resolveIfReady(2080,1.7,undefined,miss)?.outcome.finalHit).toBe(false);
    expect(() => d.equip("hero","sword")).toThrow(/switch unavailable/i);
    expect(d.legalReactions().map(o => o.technique)).toContain("dodge");
    expect(d.resolveIfReady(2880,1.7,undefined,miss)?.outcome.finalHit).toBe(true);
    d.equip("hero","sword");
    expect(d.state.actors.hero!.equippedId).toBe("sword");
  });
  it("keeps independent strikes and trades on the same step in either order", () => {
    const run = (reverse: boolean) => {
      const d = overlap(reverse);
      expect(d.state.threats).toHaveLength(1);
      expect(d.legalReactions()).toEqual([]);
      expect(() => d.attack("hero","enemy","slash",1.5,110)).toThrow();
      expect(d.resolveIfReady(820,1.5,undefined,contact,()=>"heavy")!.outcome.interruption?.result).toBe("due");
      expect(d.resolveIfReady(820,1.5,undefined,contact)!.outcome.damage).toBeGreaterThan(0);
      expect(d.resolveIfReady(821,1.5)).toBeNull();
      return d.state.actors;
    };
    expect(run(false)).toEqual(run(true));
  });
  it.each([true,false])("keeps the 91.882s flinch and checks the swing's own contact (%s)", connects => {
    const d = new EncounterSession();
    d.attack("enemy","hero","rakshasa_deceiver",1.5,90516,"torso",undefined,[1460]);
    d.attack("hero","enemy","arrow",1.5,91282,"torso",undefined,[600]);
    const arrow = d.resolveIfReady(91882,1.26,undefined,contact,()=>"flinch")!;
    expect(arrow.outcome.interruption).toEqual({moveId:"rakshasa_deceiver",weight:"flinch",result:"continued"});
    expect(d.state.pending?.impactTick).toBe(91976);
    expect(d.resolveIfReady(91975,1.26,undefined,contact)).toBeNull();
    const swing = d.resolveIfReady(91976,1.26,undefined,connects?contact:{contact:false,actualRegionId:null})!;
    expect(swing.outcome.damage>0).toBe(connects);
    expect(d.resolveIfReady(91977,1.26)).toBeNull();
  });
  it.each(["light","heavy"] as const)("a %s reaction cancels a later strike", weight => {
    const d = overlap(true,200);
    const hit = d.resolveIfReady(820,1.5,undefined,contact,()=>weight)!;
    expect(hit.outcome.interruption).toMatchObject({weight,result:"interrupted"});
    expect(d.spent).toMatchObject({hero:1,enemy:1});
    expect(d.resolveIfReady(1020,1.5)).toBeNull();
  });
  it("a lethal hit stops even an armoured attack",()=>{
    const d = overlap(true,200);
    d.state={...d.state,actors:{...d.state.actors,enemy:{...d.state.actors.enemy!,hp:1}}};
    expect(d.resolveIfReady(820,1.5,undefined,contact,()=>"flinch")!.outcome.interruption?.result).toBe("interrupted");
    expect(d.state.victorId).toBe("hero");
  });
  it.each([819,821])("only preserves an arrow already released at impact (release %s)",release=>{
    const d=new EncounterSession();
    const zero={x:0,y:0,z:0};
    d.attack("hero","enemy","arrow",1.5,50,"torso",{
      incoming:{kind:"ballistic",startTick:release,origin:zero,velocity:{...zero,z:45},acceleration:zero},
      defenderLaunchOrigin:{...zero,z:1.5},
      attackerPosition:{kind:"ballistic",startTick:50,origin:zero,velocity:zero,acceleration:zero},
    });
    d.attack("enemy","hero","rakshasa_rapid_slash",1.5,100,"torso");
    const hit=d.resolveIfReady(820,1.5,undefined,contact,()=>"heavy")!;
    expect(hit.outcome.interruption?.result).toBe(release<=820?"released":"interrupted");
    expect(!!d.strike("hero")).toBe(release<=820);
  });
  it("interrupts a later windup once, without refunding it or duplicating contact", () => {
    const d = overlap(false, 200);
    d.focus("hero");
    expect(d.resolveIfReady(820,1.5,undefined,contact)!.outcome.damage).toBeGreaterThan(0);
    expect(d.strike("enemy")).toBeUndefined();
    expect(d.spent).toMatchObject({hero:1, enemy:1});
    expect(d.resolveIfReady(1020,1.5)).toBeNull();
    expect(() => d.attack("hero","enemy","slash",1.5,900)).toThrow();
    d.attack("hero","enemy","slash",1.5,1120);
  });
  it("a rejected contact cannot interrupt or leak into the other attack", () => {
    const d = overlap(false, 200);
    d.focus("hero");
    expect(d.resolveIfReady(820,1.5,undefined,{contact:false,actualRegionId:null})!.outcome.damage).toBe(0);
    expect(d.strike("enemy")).toBeDefined();
    expect(d.resolveIfReady(1020,1.5,undefined,contact)!.outcome.damage).toBeGreaterThan(0);
    expect(d.state.pending).toBeNull();
  });
  it("permits basic actions at zero and rejects charged actions for either fighter", () => {
    const d = new EncounterSession();
    d.equip("hero","sword");
    const {hero,enemy} = d.state.actors;
    d.state = {...d.state, actors:{hero:{...hero!,resource:0},enemy:{...enemy!,resource:0}}};
    expect(d.legalAttacks("enemy",1.5)).toEqual(["slash"]);
    expect(d.legalAttacks("hero",1.5)).toContain("overhead_slash");
    expect(() => d.attack("hero","enemy","heavy_crush",1.5,100)).toThrow();
    expect(() => d.attack("enemy","hero","rakshasa_rapid_slash",1.5,100)).toThrow();
    d.attack("enemy","hero","overhead_slash",1.5,100);
    expect(d.legalReactions().map(o => [o.technique,o.resourceCost])).toEqual(
      expect.arrayContaining([["dodge",0],["weapon_deflect",0]]));
    expect(d.spent.enemy).toBe(0);
  });
  it("regenerates by elapsed time, respects fatigue, balance, commitment and capacity", () => {
    const simulate = (hz:number) => {
      const d = new EncounterSession();
      for(let i=0;i<=hz;i++) d.advance(i*1000/hz,fresh);
      return d.state.actors.hero!.resource;
    };
    expect(simulate(30)).toBeCloseTo(simulate(120),9);
    const d = new EncounterSession();
    d.advance(0,fresh);
    d.advance(1000,()=>({staminaShare:0,balanced:true}));
    expect(d.state.actors.hero!.resource).toBeCloseTo(4.21);
    d.advance(2000,()=>({staminaShare:1,balanced:false}));
    d.advance(1500,fresh);
    d.attack("hero","enemy","quick_draw",8,2000);
    d.advance(2400,fresh);
    expect(d.state.actors.hero!.resource).toBeCloseTo(3.21);
    expect(d.state.actors.enemy!.resource).toBeLessThanOrEqual(d.state.actors.enemy!.maxResource);
    d.reset();
    d.advance(0,fresh);
    d.advance(60000,fresh);
    expect(d.state.actors.hero!.resource).toBe(8);
  });
});
