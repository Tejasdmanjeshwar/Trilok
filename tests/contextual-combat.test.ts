import { describe, expect, it } from "vitest";
import { resolveStrikeGoal, getLegalAttackMoves, type CombatRead, type StrikeGoal } from "../packages/combat/src";
import { EnemyCombatBrain, ENEMY_PROFILES, tacticalGoal } from "../packages/combat-ai/src";
import { EncounterSession } from "../apps/web/src/combat/EncounterSession";

const base: CombatRead = { distance: 1.7, separatingMps: 0, facingError: 0, targetFacingError: 0,
  guarded: false, targetRanged: false, targetGuarded: false, incomingMs: null, openingMs: 0, stamina: 1 };

function choose(goal: StrikeGoal, changes: Partial<CombatRead> = {}, bow = false) {
  const session = new EncounterSession();
  if (!bow) session.equip("hero","sword");
  const read = {...base,...changes};
  return resolveStrikeGoal(goal,read,session.catalog,session.legalAttacks("enemy",read.distance),
    id => session.cost("hero",id));
}

describe("Phase C, Slice 3 contextual intent", () => {
  it("uses the current weapon, movement, guard and target exposure", () => {
    expect(choose("attack")?.moveId).toBe("rapid_slash");
    expect(choose("attack",{guarded:true})?.moveId).toBe("slash");
    expect(choose("attack",{separatingMps:2})?.moveId).toBe("thrust");
    expect(choose("attack",{openingMs:900})?.moveId).toBe("heavy_crush");
    expect(choose("exploit",{targetGuarded:true})?.moveId).toBe("feint_slash");
    expect(choose("attack",{distance:30})).toBeNull();
  });
  it("strikes an opponent on the ground, with its heaviest blow or its soonest",()=>{
    const down={openingMs:3000,targetDown:true};
    expect(choose("attack",{...down,finish:true})).toMatchObject({moveId:"heavy_crush",reason:"finishing blow"});
    // One that would land after it is up again is no finishing blow.
    expect(choose("attack",{...down,openingMs:700,finish:true})?.reason).not.toBe("finishing blow");
    const quick=choose("exploit",{...down,finish:false})!;
    expect(quick.contactMs).toBeLessThan(choose("exploit",{...down,finish:true})!.contactMs);
    for(const distance of [.8,1,1.7])for(const goal of ["attack","interrupt","exploit"] as const)
      expect(choose(goal,{...down,distance,incomingMs:700})?.moveId).not.toBe("kick");
  });
  it("reports late trades and chooses a kick only at close range", () => {
    expect(choose("interrupt",{distance:1,incomingMs:700})?.moveId).toBe("kick");
    expect(choose("interrupt",{distance:2,incomingMs:300})?.reason).toBe("trade risk");
    expect(choose("interrupt",{distance:1,facingError:150,incomingMs:700})?.reason).toBe("trade risk");
  });
  it("times a move by how this body performs it, not by the catalog",()=>{
    const strikes=(landsMs:number,reachM=2)=>Object.fromEntries(["rapid_slash","slash","thrust","kick","heavy_crush","feint"].map(id=>[id,{landsMs,reachM}]));
    const at=(landsMs:number)=>choose("interrupt",{distance:1.9,incomingMs:500,strikes:strikes(landsMs)});
    expect(at(400)).toMatchObject({contactMs:400});
    expect(at(400)?.reason).not.toBe("trade risk");
    expect(at(600)?.reason).toBe("trade risk");
    expect(choose("interrupt",{distance:1.9,incomingMs:500,strikes:strikes(400,1)})!.contactMs).toBeGreaterThan(400);
  });
  it("preserves aimed shots and supports urgent or tired archery", () => {
    expect(choose("attack",{},true)?.moveId).toBe("arrow");
    expect(choose("interrupt",{},true)?.moveId).toBe("quick_draw");
    expect(choose("attack",{stamina:.1},true)?.moveId).toBe("recover_shot");
    expect(choose("conserve")?.moveId).toBe("slash");
  });
  it("cannot invent a charged attack or start during recovery", () => {
    const s = new EncounterSession();
    s.equip("hero","sword");
    s.state = {...s.state,actors:{...s.state.actors,hero:{...s.state.actors.hero!,resource:0,readyAtTick:200}}};
    expect(s.legalAttacks("enemy",1,199)).toEqual([]);
    const legal=s.legalAttacks("enemy",1,200);
    expect(legal).toEqual(["slash"]);
    expect(resolveStrikeGoal("exploit",base,s.catalog,legal,id=>s.cost("hero",id))?.moveId).toBe("slash");
  });
});

describe("Phase C, Slice 4 tactical evaluation", () => {
  function decide(change: Partial<CombatRead>, energy=6) {
    const s=new EncounterSession();
    const state={...s.state,actors:{...s.state.actors,enemy:{...s.state.actors.enemy!,resource:energy}}};
    const brain=new EnemyCombatBrain({...ENEMY_PROFILES.capable,decisionNoise:0},42);
    const observation={...base,...change};
    const ctx={actorId:"enemy",targetId:"hero",state,catalog:s.catalog,tick:500,
      distanceMeters:observation.distance,observation};
    const result=brain.decide(ctx);
    if(result.kind==="attack") expect(getLegalAttackMoves(state,s.catalog,"hero",observation.distance,
      {attackerId:"enemy",tick:500})).toContain(result.moveId);
    return {result,detail:brain.trace?.scores[0]?.detail};
  }
  it("waits out late trades and attempts achievable interruptions",()=>{
    expect(decide({incomingMs:150}).result.kind).toBe("hold");
    expect(decide({incomingMs:1400}).detail).toContain("interrupt");
    expect(decide({openingMs:1100}).detail).toContain("exploit");
  });
  it("presses a winded archer: no rest beside it, no waiting out its arrows",()=>{
    const near={targetRanged:true,distance:1.7} as const;
    expect(decide({...near,stamina:.2}).result.kind).toBe("hold");
    expect(decide({...near,stamina:.2,targetWinded:true}).result.kind).toBe("attack");
    // Itself at its last breath, it still rests.
    expect(decide({...near,stamina:.02,targetWinded:true}).result.kind).toBe("hold");
    expect(decide({...near,incomingMs:150}).result.kind).toBe("attack");
    expect(decide({incomingMs:150}).result.kind).toBe("hold");
  });
  it("uses profile, fatigue and facing without bypassing cost",()=>{
    expect(tacticalGoal(base,.8,"brute")).toBe("exploit");
    expect(tacticalGoal(base,.8,"duelist")).toBe("attack");
    expect(decide({stamina:.1}).result.kind).toBe("hold");
    expect(decide({facingError:170}).result.kind).toBe("hold");
    expect(decide({},0).result).toEqual({kind:"attack",moveId:"overhead_slash"});
    expect(decide({targetRanged:true})).toEqual(decide({targetRanged:true}));
  });
});
