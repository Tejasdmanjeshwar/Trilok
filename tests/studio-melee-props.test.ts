import {describe,expect,it} from "vitest";
import * as THREE from "three";
import {MELEE_PROPS,MELEE_PROP_IDS,MELEE_PROP_LABELS,createMeleePropMesh}
  from "../apps/web/src/studio/StudioMeleeProps";
import {studioTrajectoryOffset} from "../apps/web/src/studio/StudioRootTrajectory";
import type {AnimationClipV1} from "../packages/character-core/src/index";

describe("Melee props for any clip",()=>{
  it("builds every prop in its handle frame: grip at the origin, head up +Y",()=>{
    for(const id of MELEE_PROP_IDS){
      const spec=MELEE_PROPS[id];
      expect(MELEE_PROP_LABELS[id]).toMatch(/^[A-Z][a-z]+( [a-z]+)?$/);
      expect(spec.handle[0]).toBeLessThan(0);
      expect(spec.handle[1]).toBeGreaterThan(0);
      // Two-handed props leave room for the second fist below the first.
      if(spec.twoHanded)expect(-spec.handle[0]).toBeGreaterThan(.18);
      const mesh=createMeleePropMesh(id);
      const box=new THREE.Box3().setFromObject(mesh);
      expect(box.max.y,id).toBeGreaterThan(.25);
      expect(box.min.y,id).toBeLessThanOrEqual(spec.handle[0]);
      // The grip axis passes through the origin (handle centred on Y).
      expect(Math.abs(box.getCenter(new THREE.Vector3()).z),id).toBeLessThan(.03);
    }
    expect(MELEE_PROP_IDS).toEqual(["sword","greatsword","hand-axe","battle-axe","mace","war-hammer"]);
  });
  it("puts axe bits and the hammer face on the leading (-X) side",()=>{
    for(const id of ["hand-axe","battle-axe","war-hammer"] as const){
      const box=new THREE.Box3().setFromObject(createMeleePropMesh(id));
      expect(-box.min.x,id).toBeGreaterThan(box.max.x);
    }
  });
});

describe("Looping hip path",()=>{
  const clip=(behavior:"loop"|"one_shot"):AnimationClipV1=>({
    schemaVersion:1,id:"strafe",durationSeconds:1,rootMotion:"locked",
    rigIdentity:{} as AnimationClipV1["rigIdentity"],tracks:[],contacts:[],
    rootTrajectory:{orientation:"reference-only",behavior,timesSeconds:[0,.5,1],
      positionsMeters:[[0,0,0],[.25,.02,0],[.6,0,0]],
      rotations:[[0,0,0,1],[0,0,0,1],[0,0,0,1]],
      restOffsetMeters:[0,-.05,0],sourceHipHeightMeters:1},
  } as unknown as AnimationClipV1);
  it("drops a loop's steady sideways drift and keeps its sway",()=>{
    const loop=clip("loop");
    expect(studioTrajectoryOffset(loop,0,1).offset[0]).toBeCloseTo(0,9);
    expect(studioTrajectoryOffset(loop,1,1).offset[0]).toBeCloseTo(0,9);
    expect(studioTrajectoryOffset(loop,.5,1).offset[0]).toBeCloseTo(.25-.3,9);
    expect(studioTrajectoryOffset(loop,.5,1).offset[1]).toBeCloseTo(-.05+.02,9);
  });
  it("keeps a one-shot's sideways travel",()=>{
    expect(studioTrajectoryOffset(clip("one_shot"),1,1).offset[0]).toBeCloseTo(.6,9);
  });
});
