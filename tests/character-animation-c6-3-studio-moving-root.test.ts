import {describe,expect,it} from "vitest";
import {createSkinningSpike} from "../apps/web/src/characters/geometry/SkinningSpike";
import {StudioLocomotionPlayback} from "../apps/web/src/studio/StudioLocomotionPlayback";
import {loadStudioLocomotionLibrary} from "../apps/web/src/studio/StudioAnimationLibrary";
import type {MovementSnapshotV1} from "../packages/character-core/src/index";

/** The runner directly translates the existing semantic character root;
 * locomotion is never allowed to create or override simulation displacement.
 * Source-backed WebGL/MakeHuman skin verification remains separate.
 */
describe("C6.3 standalone translated-root Studio movement harness",()=>{
  it("preserves caller-owned world translation across deterministic gait frames",()=>{
    const spike=createSkinningSpike();
    const root=spike.character.root;
    const initial=root.position.clone();
    const playback=new StudioLocomotionPlayback(spike.character,
      loadStudioLocomotionLibrary(spike.graph),()=>{});
    try{
      for(let tick=0;tick<=60;tick++){
        const seconds=tick/60;
        const position:[number,number,number]=[.25,0,seconds*2];
        const snapshot:MovementSnapshotV1={
          schemaVersion:1,tick,timeSeconds:seconds,
          position,orientation:[0,0,0,1],velocity:[0,0,2],
          yawRateRadiansPerSecond:0,grounded:true,mode:"walk",
        };
        playback.applyMovementSnapshot(snapshot);
        expect(root.position.toArray()).toEqual(position);
        expect(playback.contactStatus.plantedFeet).toBe(0);
        expect(playback.contactStatus.pelvisOffsetMeters).toBe(0);
      }
      expect(()=>playback.applyMovementSnapshot({
        schemaVersion:1,tick:60,timeSeconds:1,position:[0,0,2],
        orientation:[0,0,0,1],velocity:[0,0,2],
        yawRateRadiansPerSecond:0,grounded:true,mode:"walk",
      })).toThrow(/strictly/);
      playback.reset();
      expect(root.position).toEqual(initial);
    }finally{
      playback.dispose();spike.dispose();
    }
  });
  it("does not move roots on airborne state, and rejects impossible time jumps",()=>{
    const spike=createSkinningSpike();
    const playback=new StudioLocomotionPlayback(spike.character,
      loadStudioLocomotionLibrary(spike.graph),()=>{});
    try{
      const base:MovementSnapshotV1={
        schemaVersion:1,tick:0,timeSeconds:0,position:[0,1,0],
        orientation:[0,0,0,1],velocity:[0,0,0],
        yawRateRadiansPerSecond:0,grounded:false,mode:"airborne",
      };
      playback.applyMovementSnapshot(base);
      expect(spike.character.root.position.y).toBe(1);
      expect(playback.contactStatus.plantedFeet).toBe(0);
      expect(()=>playback.applyMovementSnapshot({
        ...base,tick:1,timeSeconds:2,
      })).toThrow(/exceeds/);
      expect(spike.character.root.position.y).toBe(1);
    }finally{playback.dispose();spike.dispose();}
  });
});
