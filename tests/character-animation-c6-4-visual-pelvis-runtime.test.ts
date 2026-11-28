import {describe,expect,it} from "vitest";
import type {AnimationClipV1} from "../packages/character-core/src/animation";
import {validateVisualRootTranslation} from "../apps/web/src/studio/StudioCombatClips";

const clip=(rootMotion:"locked"|"visual_only",values?:number[][])=>
  ({rootMotion,rig:{rootJointId:"root"},
    tracks:values?[
      {jointId:"root",channel:"translation",timesSeconds:[0,1],values},
    ]:[]} as unknown as AnimationClipV1);

describe("C6.4 Studio visual-only pelvis runtime contract",()=>{
  it("keeps locked clips free of root translation",()=>{
    expect(()=>validateVisualRootTranslation(clip("locked"))).not.toThrow();
    expect(()=>validateVisualRootTranslation(clip("locked",[[0,0,0],[0,.01,0]])))
      .toThrow(/Locked combat clip/);
  });
  it("accepts bounded root translation only as visual_only",()=>{
    expect(()=>validateVisualRootTranslation(
      clip("visual_only",[[0,0,0],[0,.25,0]]))).not.toThrow();
  });
  it("rejects missing or out-of-bound visual-only root tracks",()=>{
    expect(()=>validateVisualRootTranslation(clip("visual_only")))
      .toThrow(/requires exactly one/);
    expect(()=>validateVisualRootTranslation(
      clip("visual_only",[[0,0,0],[0,.2501,0]])))
      .toThrow(/25 cm presentation bound/);
  });
});
