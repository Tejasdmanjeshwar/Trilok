import {describe,expect,it} from "vitest";
import {COUNTER_WINDOW_TICKS,defenseIdsOf,queueAttack,resolveReaction,validateCombatCatalog,
  type EncounterState} from "../packages/combat/src/index";
import {createPreviewEncounter,PREVIEW_CATALOG} from "../apps/web/src/combat/preview-encounter";

/** 7a: the guard and the parry are one defence along its timing (owner, 15 Dec). */
const C=PREVIEW_CATALOG;
function duel(enemyCarried?:readonly string[]):EncounterState{
  const s=createPreviewEncounter(undefined,undefined,enemyCarried?{enemy:enemyCarried}:undefined);
  return {...s,actors:{...s.actors,hero:{...s.actors.hero!,equippedId:"sword"},enemy:{...s.actors.enemy!,equippedId:"rakshasa_sword"}}};
}
/** The hero slashes; the enemy presses its parry `early` ms before the blow. */
function parried(early:number,carried?:readonly string[],moveId="slash"){
  const q=queueAttack(duel(carried),{attackerId:"hero",defenderId:"enemy",moveId,distanceAtStartMeters:1.2,startedTick:1000},C);
  const defense=carried?.length?carried[0]!:"blade_deflect";
  const impact=q.pending!.impactTick;
  return {before:q.actors.enemy!,r:resolveReaction(q,{defenderId:"enemy",defenseMoveId:defense,reactionTick:impact-early,
    resolvedTick:impact,distanceAtImpactMeters:1.2,contact:true,actualRegionId:"torso"},C)};
}
describe("7a: guard and parry",()=>{
  it("the catalog validates",()=>{expect(()=>validateCombatCatalog(C)).not.toThrow();});
  it("pressed early it blocks: a share gets through and nothing opens",()=>{
    const {r}=parried(400);
    expect(r.outcome.grade).toBe("partial");
    expect(r.outcome.damage).toBeGreaterThan(0);
    const q=queueAttack(duel(),{attackerId:"hero",defenderId:"enemy",moveId:"slash",distanceAtStartMeters:1.2,startedTick:1000},C);
    const full=resolveReaction(q,{defenderId:"enemy",defenseMoveId:null,reactionTick:null,resolvedTick:q.pending!.impactTick,
      distanceAtImpactMeters:1.2,contact:true,actualRegionId:"torso"},C).outcome.damage;
    expect(r.outcome.damage).toBeLessThan(full*.4);
    expect(r.state.counterWindow??null).toBeNull();
  });
  it("pressed close it deflects: nothing gets through and an opening at least a dodge's",()=>{
    const {r}=parried(70);
    expect(r.outcome.grade).toBe("good");
    expect(r.outcome.damage).toBe(0);
    expect(r.state.counterWindow?.cause).toBe("parry");
    expect(COUNTER_WINDOW_TICKS.parry).toBeGreaterThanOrEqual(COUNTER_WINDOW_TICKS.dodge);
  });
  it("a perfect parry gains Energy beyond what it cost",()=>{
    const {before,r}=parried(10);
    expect(r.outcome.grade).toBe("perfect");
    expect(r.state.actors.enemy!.resource).toBe(before.resource+1);
  });
  it("a shield's guard is offered first, lets less through a block, and is slung with the bow out",()=>{
    const s=duel(["shield_guard"]);
    expect(defenseIdsOf(C,s.actors.enemy!)[0]).toBe("shield_guard");
    expect(defenseIdsOf(C,{...s.actors.enemy!,equippedId:"rakshasa_bow"})).not.toContain("shield_guard");
    const shield=parried(400,["shield_guard"]).r.outcome.damage,blade=parried(400).r.outcome.damage;
    expect(shield).toBeGreaterThan(0);
    expect(shield).toBeLessThan(blade);
  });
});
