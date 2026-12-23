import {describe,it,expect,vi} from "vitest";
import * as THREE from "three";
import {configureLabClock,labNow,labFrame,setLiveControlsClock} from "../apps/web/src/core/LabClock";
import {loadOptionalClips} from "../apps/web/src/core/ClipQueue";
import {batchMeleeParts} from "../apps/web/src/actors/BatchQuiver";
import {createMeleePropMesh,MELEE_PROP_IDS} from "../apps/web/src/studio/StudioMeleeProps";

describe("D15 live gameplay",()=>{
  it("bounds input and simulation together through hitch bursts without carrying debt",()=>{
    const wall=vi.spyOn(performance,"now").mockReturnValue(1000);
    try {
      configureLabClock("");
      setLiveControlsClock(true);
      let real=1000,game=1000;
      for(const ms of [16,34,141,174,190,207,513,16]){
        real+=ms;
        game+=Math.min(ms,50);
        wall.mockReturnValue(real);
        expect(labNow()).toBeCloseTo(game);
        expect(labFrame(real)).toBeCloseTo(game);
      }
      configureLabClock("?lab-step=10");
      setLiveControlsClock(true);
      expect(labFrame(real)-real).toBeCloseTo(100);
    } finally {wall.mockRestore();configureLabClock("");}
  });
  it("limits optional work, survives failures and stops on reset",async()=>{
    vi.useFakeTimers();
    try {
      let active=true;
      const seen:string[]=[],warn=vi.fn();
      const queued=loadOptionalClips(["a","b","c","d"],()=>active,async id=>{
        seen.push(id);
        if(id==="a")throw Error("optional");
      },warn);
      expect(seen).toEqual([]);
      await vi.advanceTimersByTimeAsync(0);
      expect(seen).toEqual(["a","b"]);
      expect(warn).toHaveBeenCalledTimes(1);
      active=false;
      await vi.runAllTimersAsync();
      await queued;
      expect(seen).toHaveLength(2);
    } finally {vi.useRealTimers();}
  });
  it("reduces sword submissions in both passes while keeping every prop's geometry",()=>{
    for(const id of MELEE_PROP_IDS){
      const root=createMeleePropMesh(id);
      root.traverse(o=>o.castShadow=true);
      function measure(){
        let calls=0,vertices=0;
        root.traverse(o=>{
          if(o instanceof THREE.Mesh){
            expect(o.castShadow).toBe(true);
            calls++;
            vertices+=o.geometry.attributes.position.count;
          }
        });
        return {calls,vertices,box:new THREE.Box3().setFromObject(root,true)};
      }
      const before=measure();
      batchMeleeParts(root);
      const after=measure();
      expect(after.vertices).toBe(before.vertices);
      expect(after.box.min.distanceTo(before.box.min)).toBeLessThan(1e-6);
      expect(after.box.max.distanceTo(before.box.max)).toBeLessThan(1e-6);
      if(id==="sword")expect([before.calls,after.calls]).toEqual([6,4]);
    }
  });
});
