import {describe,expect,it} from "vitest";
import {roomBefore,runDodgeKind,runJumpKind,takeoff,TRAVERSAL} from "../apps/web/src/movement/Traversal";
import {BodyWounds,BODY_CONDITION,lameSpeed} from "../apps/web/src/combat/BodyCondition";
import {jumpTier} from "../apps/web/src/actors/Evasion";
import {FighterStamina,WINDED} from "../apps/web/src/combat/FighterStamina";
import {CombatMovementController} from "../apps/web/src/movement/CombatMovementController";
import {LAB_CLIPS,LAB_INJURED,LAB_INJURED_CLIPS,LAB_TRAVERSAL} from "../apps/web/src/actors/SkinnedWarriorMotions";
import {bodyLimits} from "../apps/web/src/movement/FighterBody";
import * as THREE from "three";

/** Owner (24 Dec): jumps and dodges on the run, breath, and injuries. */
describe("jumping and dodging the way the body goes",()=>{
  it("a jump keeps the run's velocity, whatever the stick does",()=>{
    expect(takeoff({x:4,z:0},{x:4,z:0},5)).toEqual({x:4,z:0});
    expect(takeoff({x:4,z:0},{x:0,z:0},5)).toEqual({x:4,z:0});
    const turned=takeoff({x:4,z:0},{x:-4,z:0},5);
    expect(turned.x).toBeCloseTo(4-TRAVERSAL.pushMps);
    expect(Math.hypot(...Object.values(takeoff({x:5,z:0},{x:5,z:3},5)))).toBeLessThanOrEqual(5+1e-9);
  });
  it("from a stand it is one push toward the stick",()=>{
    expect(takeoff({x:0,z:0},{x:0,z:4},5).z).toBeCloseTo(TRAVERSAL.pushMps);
  });
  it("stops short of a body in the way and is free past it",()=>{
    expect(roomBefore({x:1,z:0},{x:2,z:0},3)).toBeCloseTo(2-TRAVERSAL.clearMeters);
    expect(roomBefore({x:1,z:0},{x:.4,z:0},3)).toBe(0);
    expect(roomBefore({x:1,z:0},{x:2,z:1},3)).toBe(3);
    expect(roomBefore({x:1,z:0},{x:-1,z:0},3)).toBe(3);
  });
  it("build, breath and a hurt leg choose the dodge and the jump",()=>{
    expect(runDodgeKind(jumpTier(.3,.8,1),0)).toBe("athletic");
    expect(runDodgeKind(jumpTier(.3,.8,.3),0)).toBe("ordinary");
    expect(runDodgeKind(jumpTier(.9,.3,1),0)).toBe("heavy");
    expect(runDodgeKind(jumpTier(.3,.8,1),1)).toBe("heavy");
    expect([runJumpKind("athletic",0),runJumpKind("hop",0),runJumpKind("athletic",1)]).toEqual(["athletic","low","lame"]);
  });
  it("a running jump lands with its speed, a dodge stops",()=>{
    for(const keeps of [true,false]){
      const m=new CombatMovementController("fixed"),a=new THREE.Object3D();
      m.register(a);m.physicsBody=true;m.setLimits(a,bodyLimits({weight:.5,muscle:.5},1));
      m.update(0);m.dodgeAway(a,new THREE.Vector3(0,0,1),0,500,2,t=>t,keeps);
      for(let t=1;t<=31;t++)m.update(t*1000/60);
      expect(a.position.z).toBeGreaterThan(1.99);
      if(keeps)expect(m.speedOf(a,520)).toBeGreaterThan(3);else expect(m.speedOf(a,520)).toBeLessThan(.5);
    }
  });
  it("every clip these name is registered",()=>{
    for(const id of [...LAB_INJURED_CLIPS,...Object.values(LAB_TRAVERSAL.jump),...Object.values(LAB_TRAVERSAL.dodge).map(d=>d.id)])
      expect(LAB_CLIPS[id],id).toBeDefined();
    expect(LAB_CLIPS[LAB_INJURED.gait.SIDE_B.forward.walk]!.mirrorOf).toBe(LAB_INJURED.gait.SIDE_A.forward.walk);
  });
});
describe("what a fight does to the body",()=>{
  it("wounds add up on the part that was hit, on its own side",()=>{
    const w=new BodyWounds();
    w.hurt(.1,"left_leg");const once=w.condition(.9,0).limp.left;w.hurt(.1,"left_leg");
    const c=w.condition(.8,0);
    expect(c.limp.left).toBeGreaterThan(once);
    expect(c.limp.right).toBe(0);
    expect(c.arm).toEqual({left:0,right:0});
    expect(w.lameness()).toBe(c.limp.left);
    expect(lameSpeed(1)).toBeCloseTo(1-BODY_CONDITION.legSpeedLoss);
  });
  it("a graze does not show; low health does",()=>{
    const w=new BodyWounds();w.hurt(.03,"torso");
    expect(w.condition(.97,0)).toMatchObject({torso:0,hurt:0});
    expect(w.condition(.1,0).hurt).toBe(1);
  });
});
describe("out of breath",()=>{
  it("a sprint empties it, it stays spent until some is back, walking returns less than standing",()=>{
    const nature={endurance:.5,build:"balanced" as const,discipline:"melee" as const};
    const run=(strolling:boolean)=>{
      const s=new FighterStamina({hero:nature,enemy:nature},()=>{});
      const f=(standing:boolean,walk=false)=>({drawHeld:false,standing,strolling:walk});
      let t=0;
      while(!s.winded("hero")&&t<60_000){t+=100;s.travel("hero","step",.535,5.35,t);s.frame(t,{hero:f(false),enemy:f(true)});}
      const spentAt=t;
      while(s.winded("hero")&&t<300_000){t+=100;s.frame(t,{hero:f(!strolling,strolling),enemy:f(true)});}
      expect(s.share("hero")).toBeGreaterThan(WINDED.untilShare-.01);
      return {spentAt,rest:t-spentAt};
    };
    const stood=run(false),walked=run(true);
    expect(stood.spentAt).toBeLessThan(20_000);
    expect(walked.rest).toBeGreaterThan(stood.rest);
  });
});
