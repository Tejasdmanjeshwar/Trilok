import {describe,expect,it} from "vitest";
import * as THREE from "three";
import {ESCAPE_ROOM_CONFIG,LAB_ARENA,escapePlan,escapeRoom} from "../apps/web/src/movement/CombatSpacing";
import {planDodge} from "../apps/web/src/actors/StrikeLine";

const v=(x:number,z:number)=>new THREE.Vector3(x,0,z);
/** Owner (12 Dec): a ranged fighter never gets cornered; where it lands
 * leaves room for the next dodge. */
describe("escape room for a ranged fighter",()=>{
  it("measures the open ground straight away from the threat",()=>{
    expect(escapeRoom(v(0,0),v(-1,0))).toBeCloseTo(LAB_ARENA.radius,6);
    expect(escapeRoom(v(LAB_ARENA.radius-.5,0),v(8,0))).toBeCloseTo(.5,6);
  });
  it("keeps its distance toward open ground, not into the edge (owner's log)",()=>{
    // The log: after a grazed dodge at (-7.58, 3.28) it backed 1.6 m to
    // 9.8 m from the centre, and the next knockback had no room.
    const actor=v(-7.58,3.28),threat=v(-6.2,2.9);
    const plan=escapePlan(actor,threat,1.6);
    const before=escapeRoom(actor.clone().add(actor.clone().sub(threat).setLength(1.6)),threat);
    expect(plan.to.length()).toBeLessThan(LAB_ARENA.radius-1);
    expect(escapeRoom(plan.to,threat)).toBeGreaterThan(before+1);
  });
  it("dodges an arrow to the roomier side, and a cornered sweep on a diagonal",()=>{
    const pos=v(7,2),attacker=v(4,2),toward=attacker.clone().sub(pos).normalize();
    const space=(away:THREE.Vector3)=>escapeRoom(pos.clone().addScaledVector(away,2),attacker);
    const open=()=>true;
    const arrow=planDodge("ranged",toward,null,open,undefined,space,ESCAPE_ROOM_CONFIG.needMeters);
    expect(space(arrow.away)).toBeGreaterThanOrEqual(space(arrow.away.clone().negate()));
    const sweep=planDodge("sweep",toward,null,open,undefined,space,ESCAPE_ROOM_CONFIG.needMeters);
    expect(sweep.way).not.toBe("back");
    expect(sweep.away.dot(toward)).toBeLessThan(0);
    // In the open, a sweep is still dodged straight back.
    const mid=planDodge("sweep",toward,null,open,undefined,()=>9,ESCAPE_ROOM_CONFIG.needMeters);
    expect(mid.way).toBe("back");
  });
});
