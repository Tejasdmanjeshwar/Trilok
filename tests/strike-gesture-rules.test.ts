import {describe,expect,it} from "vitest";
import {captureOffensiveTiming,queueAttack,resolveReaction,type CombatCatalog} from "../packages/combat/src/index";
import {equipCombatant} from "../packages/combat/src/index";
import {createPreviewEncounter,PREVIEW_CATALOG} from "../apps/web/src/combat/preview-encounter";

/** C6.6 strike gesture (owner, 13 Dec): hold, let go on the tell; the release is the beat. */
const C=PREVIEW_CATALOG;
const shotAt=(beat:number,input:number)=>queueAttack(createPreviewEncounter(),{attackerId:"hero",defenderId:"enemy",
  moveId:"arrow",distanceAtStartMeters:7,startedTick:5000,hitOffsetsTicks:[400],offenseBeatOffsetTicks:beat,offenseInputTick:input},C)
  .pending!.offense!;

describe("C6.6 strike gesture: a held draw let go",()=>{
  it("is graded as it queues the shot, against the draw's beat before it",()=>{
    // Full draw settled 0 ms before the release: perfect.
    expect(shotAt(0,5000).grade).toBe("perfect");
    // Held 200 ms past the settle: good (the bow's window is wide).
    expect(shotAt(-200,5000).grade).toBe("good");
    // Held far too long, or let go before the draw settled: a plain shot.
    expect(shotAt(-900,5000).grade).toBe("miss");
    expect(shotAt(400 - 1,5000).grade).toBe("miss");
    // Let go 487 ms before the draw settled, though the arrow lands sooner
    // than that (a scripted run graded it good): still early.
    expect(shotAt(487,5000).grade).toBe("miss");
  });
  it("cannot be let go after the attack it queues starts",()=>{
    expect(()=>shotAt(0,5001)).toThrow(/no later than/);
  });
});

describe("C6.6 strike gesture: a swing let go",()=>{
  const sword=()=>equipCombatant(createPreviewEncounter(),"hero","sword",C);
  const swing=()=>queueAttack(sword(),{attackerId:"hero",defenderId:"enemy",moveId:"slash",
    distanceAtStartMeters:1.5,startedTick:0},C);
  it("a release is the one chance: too early is a miss, not refused",()=>{
    expect(()=>captureOffensiveTiming(swing(),"hero",100)).toThrow(/too early/);
    expect(captureOffensiveTiming(swing(),"hero",100,{final:true}).grade).toBe("miss");
    expect(captureOffensiveTiming(swing(),"hero",1240,{final:true}).grade).toBe("perfect");
  });
  it("each hit of a combo has its own beat, the same lead before it",()=>{
    const catalog:CombatCatalog={...C,attacks:{...C.attacks,slash:{...C.attacks.slash!,
      hits:[{id:"a",offsetTicks:1450},{id:"b",offsetTicks:2200}]}}};
    let s=queueAttack(equipCombatant(createPreviewEncounter(),"hero","sword",catalog),{attackerId:"hero",defenderId:"enemy",moveId:"slash",
      distanceAtStartMeters:1.5,startedTick:0},catalog);
    s=captureOffensiveTiming(s,"hero",1240,{final:true}).state;
    const r=resolveReaction(s,{defenderId:"enemy",defenseMoveId:null,reactionTick:null,resolvedTick:1450,
      distanceAtImpactMeters:1.5,contact:true,actualRegionId:"torso"},catalog);
    const next=r.state.pending!.offense!;
    expect(next.grade).toBeNull();
    expect(next.policy.targetOffsetTicks).toBe(2200-(1450-1240));
    expect(captureOffensiveTiming(r.state,"hero",1990,{final:true}).grade).toBe("perfect");
  });
});
