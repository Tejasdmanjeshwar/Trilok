import {describe,expect,it} from "vitest";
import {locomotionIntentFromSnapshot,validateMovementSnapshot,
  type MovementSnapshotV1} from "../packages/character-core/src/index";

const reference:MovementSnapshotV1={
  schemaVersion:1,tick:30,timeSeconds:.5,
  position:[4,0,-2],orientation:[0,0,0,1],
  velocity:[1,0,3],yawRateRadiansPerSecond:0,
  grounded:true,mode:"walk",
};
describe("C6.3 retained authoritative MovementSnapshotV1 boundary",()=>{
  it("maps simulation world velocity without moving root or mutating input",()=>{
    const immutable=JSON.stringify(reference);
    const intent=locomotionIntentFromSnapshot(reference,5,2);
    expect(intent.forward).toBeCloseTo(.6,12);
    expect(intent.lateral).toBeCloseTo(.2,12);
    expect(intent.turn).toBe(0);
    expect(intent.grounded).toBe(true);
    expect(JSON.stringify(reference)).toBe(immutable);
  });
  it("bounds visual intent and preserves simulation-owned position",()=>{
    const intent=locomotionIntentFromSnapshot({
      ...reference,velocity:[100,0,100],yawRateRadiansPerSecond:10,
    },5,2);
    expect(Math.hypot(intent.forward,intent.lateral)).toBeCloseTo(1,12);
    expect(intent.turn).toBe(1);
    expect(reference.position).toEqual([4,0,-2]);
  });
  it("rejects non-normalized or contradictory authoritative snapshots",()=>{
    expect(()=>validateMovementSnapshot({
      ...reference,orientation:[0,0,0,2],
    })).toThrow(/normalized/);
    expect(()=>validateMovementSnapshot({
      ...reference,mode:"airborne",grounded:true,
    })).toThrow(/Airborne/);
    expect(()=>locomotionIntentFromSnapshot(reference,0,2))
      .toThrow(/calibration/);
  });
});
