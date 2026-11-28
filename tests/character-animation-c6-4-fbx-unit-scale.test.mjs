import {describe,expect,it} from "vitest";
import * as THREE from "three";
import {stripKevinUnitScaleWrapperTrack} from "../scripts/lib/kevin-fbx-source.mjs";

describe("Kevin FBX unit-scale wrapper compatibility",()=>{
  it("preserves the imported centimeter wrapper scale instead of applying a constant unit-scale curve",()=>{
    const scene=new THREE.Group();
    const rig=new THREE.Group();
    rig.name="Rig";
    rig.scale.setScalar(.01);
    scene.add(rig);
    const scale=new THREE.VectorKeyframeTrack("Rig.scale",[0,1],[1,1,1,1,1,1]);
    const hips=new THREE.VectorKeyframeTrack("B-hips.position",[0,1],[0,90,0,0,88,0]);
    const clip=new THREE.AnimationClip("idle",1,[scale,hips]);
    const result=stripKevinUnitScaleWrapperTrack(clip,scene);
    expect(result.removed).toHaveLength(1);
    expect(result.removed[0].keyCount).toBe(2);
    expect(result.animation.tracks.map(track=>track.name)).toEqual(["B-hips.position"]);
    expect(rig.scale.toArray()).toEqual([.01,.01,.01]);
  });

  it("rejects a non-constant wrapper scale curve instead of silently deleting authored scaling",()=>{
    const scene=new THREE.Group();
    const rig=new THREE.Group();
    rig.name="Rig";
    rig.scale.setScalar(.01);
    scene.add(rig);
    const scale=new THREE.VectorKeyframeTrack("Rig.scale",[0,1],[1,1,1,2,1,1]);
    const clip=new THREE.AnimationClip("scaled",1,[scale]);
    expect(()=>stripKevinUnitScaleWrapperTrack(clip,scene))
      .toThrow(/not a constant unit-scale wrapper/);
  });

  it("does not modify unrelated or already-normalized rigs",()=>{
    const scene=new THREE.Group();
    const rig=new THREE.Group();
    rig.name="Rig";
    scene.add(rig);
    const scale=new THREE.VectorKeyframeTrack("Rig.scale",[0,1],[1,1,1,1,1,1]);
    const clip=new THREE.AnimationClip("idle",1,[scale]);
    const result=stripKevinUnitScaleWrapperTrack(clip,scene);
    expect(result.animation).toBe(clip);
    expect(result.removed).toHaveLength(0);
  });
});
