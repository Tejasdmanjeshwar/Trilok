import {describe,expect,it} from "vitest";
import * as THREE from "three";
import {CARRY,planCarry,reachAt,restPose,restRotation,tornOut,type Places} from "../apps/web/src/actors/WeaponCarry";
import {createEncounter,DEFAULT_COMBAT_CATALOG,STANDARD_ENCOUNTER_RULES,getLegalAttackMoves,getLegalEquipmentSwitches,queueAttack,rearm,
  type EncounterActor} from "../packages/combat/src/index";

/** Weapons are carried, not swapped (owner, 25 Dec). */
describe("weapon carrying",()=>{
  const armed:Places={bow:"hand",main:"body"};
  it("a hand puts one weapon away before it can fight with the other",()=>{
    const p=planCarry({to:"melee",places:armed,prop:"sword"})!;
    expect(p.steps.map(s=>[s.item,s.kind,s.hand])).toEqual([["bow","put","left"],["main","take","right"]]);
    expect(p.readyAt).toBeGreaterThan(p.steps[1]!.swapAt);
    expect(p.readyAt).toBeGreaterThan(.4);expect(p.doneAt).toBeLessThan(2);
  });
  it("one hand does one thing at a time: a shield waits for the bow to leave it",()=>{
    const p=planCarry({to:"melee",places:{bow:"hand",main:"body",shield:"body"},prop:"sword"})!;
    const put=p.steps.find(s=>s.item==="bow")!,shield=p.steps.find(s=>s.item==="shield")!;
    expect(shield.from).toBeGreaterThanOrEqual(put.swapAt);
  });
  it("letting it fall is quicker than putting it away; a hurt arm is slower",()=>{
    const ask={to:"bow",places:{bow:"body",main:"hand"} as Places,prop:"sword"} as const;
    const put=planCarry(ask)!,drop=planCarry({...ask,drop:true})!,hurt=planCarry({...ask,hurt:{left:1,right:1}})!;
    expect(drop.steps[0]!.kind).toBe("drop");
    expect(drop.readyAt).toBeLessThan(put.readyAt);
    expect(hurt.readyAt).toBeGreaterThan(put.readyAt);
  });
  it("it is not ready while a hurt arm still has the other weapon in it",()=>{
    const p=planCarry({to:"melee",places:armed,prop:"sword",hurt:{left:1,right:0}})!;
    expect(p.steps[0]!.swapAt).toBeGreaterThan(p.steps[1]!.swapAt);
    expect(p.readyAt).toBeGreaterThan(p.steps[0]!.swapAt);
  });
  it("what lies on the ground cannot be drawn, and nothing is done for what is in hand",()=>{
    expect(planCarry({to:"melee",places:{bow:"hand",main:"ground"},prop:"sword"})).toBeNull();
    expect(planCarry({to:"bow",places:armed,prop:"sword"})).toBeNull();
  });
  it("an arm comes into its clip and out of it without a jump",()=>{
    const step=planCarry({to:"melee",places:armed,prop:"greatsword"})!.steps[1]!;
    let last=0;
    for(let t=step.from;t<=step.until+.02;t+=1/120){
      const w=reachAt(step,t)?.weight??0;
      expect(Math.abs(w-last)).toBeLessThan(2/120/CARRY.blendIn);last=w;
    }
    expect(last).toBe(0);
  });
  it("only a blow far past the hand's hold tears a weapon out, and two hands hold more",()=>{
    const one={twoHands:false,swing:false},two={twoHands:true,swing:false};
    expect(tornOut(2,1,one)).toBe(false);
    expect(tornOut(3.2,1,one)).toBe(true);expect(tornOut(3.2,1,two)).toBe(false);
  });
  it("a weapon at rest lies along its place, its flat off the body",()=>{
    const pose=restPose("main","hip"),q=restRotation(pose,new THREE.Vector3(0,1,0),new THREE.Vector3(0,0,1));
    expect(new THREE.Vector3(0,1,0).applyQuaternion(q).angleTo(new THREE.Vector3(...pose.along))).toBeLessThan(1e-3);
    expect(new THREE.Vector3(0,0,1).applyQuaternion(q).x).toBeGreaterThan(.9);
  });
});
describe("weapons lost in the fight's rules",()=>{
  const actor=(id:string,equippedId:string):EncounterActor=>({id,hp:100,maxHp:100,resource:6,maxResource:8,equippedId,
    loadoutIds:["bow","sword"],status:"ready",cooldownUntilTurn:{},switchedOnTurn:null});
  const start=()=>createEncounter([actor("hero","sword"),actor("enemy","sword")],DEFAULT_COMBAT_CATALOG,"hero",STANDARD_ENCOUNTER_RULES);
  it("empty-handed it can only kick, and cannot switch to what it lost",()=>{
    const s=rearm(start(),DEFAULT_COMBAT_CATALOG,"hero","fists",["sword"]);
    expect(getLegalAttackMoves(s,DEFAULT_COMBAT_CATALOG,"enemy",1.2)).toEqual(["kick"]);
    expect(getLegalEquipmentSwitches(s,DEFAULT_COMBAT_CATALOG,"hero")).not.toContain("sword");
    expect(()=>rearm(s,DEFAULT_COMBAT_CATALOG,"hero","spear")).toThrow();
  });
  it("disarmed while a blow is on its way, it can still dodge that blow",()=>{
    const queued=queueAttack(start(),{attackerId:"hero",defenderId:"enemy",moveId:"slash",distanceAtStartMeters:1.6,startedTick:0},DEFAULT_COMBAT_CATALOG);
    const evade=DEFAULT_COMBAT_CATALOG.equipment.fists!.defenseMoveIds;
    for(const id of evade)expect(queued.pending!.hits![0]!.timingByDefenseId).toHaveProperty(id);
  });
});
