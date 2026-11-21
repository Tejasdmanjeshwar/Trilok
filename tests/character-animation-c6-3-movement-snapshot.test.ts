import {describe,expect,it} from "vitest";
import {
  locomotionIntentFromSnapshot,validateMovementSnapshot,
  type MovementSnapshotV1,
} from "../packages/character-core/src/index";

const snapshot=(changes:Partial<MovementSnapshotV1>={}):MovementSnapshotV1=>({
  schemaVersion:1,tick:0,timeSeconds:0,position:[0,0,0],
  orientation:[0,0,0,1],velocity:[0,0,3],
  yawRateRadiansPerSecond:0,grounded:true,mode:"walk",...changes,
});
describe("C6.3 portable simulation-owned movement snapshots",()=>{
  it("maps world velocity into local canonical axes",()=>{
    expect(locomotionIntentFromSnapshot(snapshot(),6,Math.PI)).toEqual({
      forward:.5,lateral:0,turn:0,grounded:true,
    });
    expect(locomotionIntentFromSnapshot(snapshot({
      orientation:[0,Math.SQRT1_2,0,Math.SQRT1_2],
      velocity:[3,0,0],
    }),6,Math.PI).forward).toBeCloseTo(.5,10);
    expect(locomotionIntentFromSnapshot(snapshot({
      velocity:[-20,2,0],yawRateRadiansPerSecond:-Math.PI*2,
    }),6,Math.PI)).toEqual({
      forward:0,lateral:-1,turn:-1,grounded:true,
    });
  });
  it("does not infer actor displacement or mutate the snapshot",()=>{
    const source=Object.freeze(snapshot({
      position:Object.freeze([4,2,-8] as const),
      velocity:Object.freeze([1,0,0] as const),
    }));
    const copy=JSON.stringify(source);
    expect(locomotionIntentFromSnapshot(source,6,Math.PI).lateral).toBeCloseTo(1/6);
    expect(JSON.stringify(source)).toEqual(copy);
  });
  it("rejects malformed and inconsistent movement state",()=>{
    expect(()=>validateMovementSnapshot(snapshot())).not.toThrow();
    expect(()=>validateMovementSnapshot(snapshot({tick:-1}))).toThrow();
    expect(()=>validateMovementSnapshot(snapshot({timeSeconds:NaN}))).toThrow();
    expect(()=>validateMovementSnapshot(snapshot({orientation:[0,0,0,2]}))).toThrow();
    expect(()=>validateMovementSnapshot(snapshot({position:[0,Infinity,0]}))).toThrow();
    expect(()=>validateMovementSnapshot(snapshot({
      mode:"airborne",grounded:true,
    }))).toThrow();
    expect(locomotionIntentFromSnapshot(snapshot({
      mode:"airborne",grounded:false,
    }),6,Math.PI).grounded).toBe(false);
    expect(()=>locomotionIntentFromSnapshot(snapshot(),0,1)).toThrow();
  });
});
