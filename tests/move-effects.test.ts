import {describe,expect,it} from "vitest";
import {COUNTER_WINDOW_TICKS,LEG_WOUND_SLOW,moveEffects,OPENING_CHAIN_LIMIT,queueAttack,queueOpeningAttack,resolveReaction,
  validateCombatCatalog,type EncounterState} from "../packages/combat/src/index";
import {createPreviewEncounter,PREVIEW_CATALOG} from "../apps/web/src/combat/preview-encounter";

/** C6.6 6c (C): secondary effects of moves, as data, with the openings. */
const C=PREVIEW_CATALOG;
function duel(hero:string,enemy:string):EncounterState{
  const s=createPreviewEncounter();
  return {...s,actors:{...s.actors,hero:{...s.actors.hero!,equippedId:hero},enemy:{...s.actors.enemy!,equippedId:enemy}}};
}
const land=(s:EncounterState,moveId:string,region:string|null,contact=true)=>{
  const q=queueAttack(s,{attackerId:"hero",defenderId:"enemy",moveId,distanceAtStartMeters:1.2,startedTick:1000},C);
  return resolveReaction(q,{defenderId:"enemy",defenseMoveId:null,reactionTick:null,resolvedTick:q.pending!.impactTick,
    distanceAtImpactMeters:1.2,contact,actualRegionId:region},C);
};

describe("C6.6 6c secondary effects",()=>{
  it("the catalog carries them and rejects a malformed one",()=>{
    expect(()=>validateCombatCatalog(C)).not.toThrow();
    expect(C.attacks.kick!.secondaryEffects).toEqual([{kind:"off_balance",ms:900}]);
    // Inherited by the opponent's own versions (same rules for both).
    expect(C.attacks.rakshasa_kick!.secondaryEffects).toEqual(C.attacks.kick!.secondaryEffects);
    expect(C.attacks.rakshasa_heavy!.secondaryEffects?.[0]?.kind).toBe("stagger");
    expect(()=>validateCombatCatalog({...C,attacks:{...C.attacks,kick:{...C.attacks.kick!,
      secondaryEffects:[{kind:"slow",ms:500}]}}})).toThrow(/secondary effect/);
  });
  it("only a landed blow has them, and a slow only on the regions it names",()=>{
    expect(moveEffects(C,"kick","torso",0)).toEqual([]);
    expect(moveEffects(C,"arrow","torso",18)).toEqual([]);
    expect(moveEffects(C,"arrow","left_leg",18)).toEqual([LEG_WOUND_SLOW]);
  });
  it("a kick that lands unbalances: the kicker may follow up with its quickest blow",()=>{
    const r=land(duel("sword","rakshasa_bow"),"kick","torso");
    expect(r.outcome.damage).toBeGreaterThan(0);
    expect(r.outcome.effects).toEqual([{kind:"off_balance",ms:900}]);
    const w=r.state.counterWindow!;
    expect(w).toMatchObject({actorId:"hero",againstId:"enemy",cause:"unbalanced",attackId:"rapid_slash",chain:1});
    expect(w.closesTick-w.opensTick).toBe(COUNTER_WINDOW_TICKS.unbalanced);
    // Taken, the follow-up is a real attack; its answer is the last.
    const t=queueOpeningAttack(r.state,C,{attackerId:"hero",distanceAtStartMeters:1.2,startedTick:w.opensTick+100});
    expect(t.pending).toMatchObject({moveId:"rapid_slash",opening:{cause:"unbalanced",chain:1}});
    const again=resolveReaction(t,{defenderId:"enemy",defenseMoveId:null,reactionTick:null,resolvedTick:t.pending!.impactTick,
      distanceAtImpactMeters:1.2,contact:true,actualRegionId:"torso"},C);
    expect(again.outcome.effects?.[0]?.kind).toBe("off_balance");
    expect(1+1).toBeGreaterThan(OPENING_CHAIN_LIMIT);
    expect(again.state.counterWindow??null).toBeNull();
  });
  it("a blow that misses leaves nothing",()=>{
    const r=land(duel("sword","rakshasa_bow"),"kick",null,false);
    expect(r.outcome.effects).toBeUndefined();
    expect(r.state.counterWindow?.cause).not.toBe("unbalanced");
  });
});
