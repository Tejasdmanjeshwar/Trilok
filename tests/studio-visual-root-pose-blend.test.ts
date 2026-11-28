import {describe,expect,it} from "vitest";
import {createAnatomyPreset} from "../packages/character-core/src/presets";
import type {SampledJointV1} from "../packages/character-core/src/animation";
import {STUDIO_VISUAL_ROOT_BOUND_METERS,blendStudioVisualRootPose,withStudioVisualRootOffset,withStudioVisualRootPose} from "../apps/web/src/studio/StudioVisualRootPose";
import {MAX_PRESENTATION_PELVIS_OFFSET_METERS} from "../apps/web/src/characters/geometry/AnatomicalFK";

describe("Studio visual-root pose transitions",()=>{
  const graph=createAnatomyPreset({archetype:"human"});
  const root=graph.joints.find(j=>j.parentId===null)!.id;
  const torso=graph.joints.find(j=>j.parentId!==null)!.id;
  const identity=[0,0,0,1] as const;
  it("crossfades presentation root translation separately from canonical pose layers",()=>{
    const from:SampledJointV1[]=[
      {jointId:root,rotation:identity,translation:[0,0,0]},
      {jointId:torso,rotation:identity},
    ];
    const to:SampledJointV1[]=[
      {jointId:root,rotation:identity,translation:[0,.07,0]},
      {jointId:torso,rotation:[0,Math.sin(Math.PI/4),0,Math.cos(Math.PI/4)]},
    ];
    const blended=blendStudioVisualRootPose(graph,from,to,.5);
    expect(blended.find(j=>j.jointId===root)?.translation).toEqual([0,.035,0]);
    expect(blended.find(j=>j.jointId===torso)?.rotation?.[1])
      .toBeCloseTo(Math.sin(Math.PI/8),6);
    expect(from[0]!.translation).toEqual([0,0,0]);
    expect(to[0]!.translation).toEqual([0,.07,0]);
  });
  it("fades to and from a clip without pelvis translation",()=>{
    const from:SampledJointV1[]=[{jointId:root,rotation:identity,
      translation:[0,.06,0]}];
    const to:SampledJointV1[]=[{jointId:root,rotation:identity}];
    expect(blendStudioVisualRootPose(graph,from,to,.5)[0]!.translation)
      .toEqual([0,.03,0]);
    expect(blendStudioVisualRootPose(graph,from,to,1)[0]!.translation)
      .toBeUndefined();
  });
});


describe("Studio visual-root offset composition",()=>{
  const graph=createAnatomyPreset({archetype:"human"});
  const root=graph.joints.find(j=>j.parentId===null)!.id;
  const torso=graph.joints.find(j=>j.parentId!==null)!.id;
  it("adds the authored pelvis offset after upper-body layer composition",()=>{
    const pose:SampledJointV1[]=[
      {jointId:root,rotation:[0,0,0,1],translation:[.01,0,0]},
      {jointId:torso,rotation:[0,0,0,1]},
    ];
    const result=withStudioVisualRootOffset(graph,pose,[0,.035,-.01]);
    expect(result.find(j=>j.jointId===root)?.translation).toEqual([.01,.035,-.01]);
    expect(result.find(j=>j.jointId===torso)).toEqual(pose[1]);
    expect(pose[0]!.translation).toEqual([.01,0,0]);
  });
  it("adds a root sample when the base animation has none",()=>{
    const pose:SampledJointV1[]=[{jointId:torso,rotation:[0,0,0,1]}];
    expect(withStudioVisualRootOffset(graph,pose,[0,.02,0])).toContainEqual({
      jointId:root,translation:[0,.02,0],
    });
  });
  it("rejects a composed offset outside the canonical visual bound",()=>{
    const pose:SampledJointV1[]=[{jointId:root,translation:[0,.3,0]}];
    expect(()=>withStudioVisualRootOffset(graph,pose,[0,.06,0]))
      .toThrow(/0.35m bound/);
    // The FK layer enforces the same limit (it once kept a separate 0.25 m cap).
    expect(STUDIO_VISUAL_ROOT_BOUND_METERS).toBe(MAX_PRESENTATION_PELVIS_OFFSET_METERS);
    // 0.25-0.35 m is now allowed so tall bodies can ground deep stances.
    expect(()=>withStudioVisualRootOffset(graph,pose,[0,.04,0])).not.toThrow();
  });
});


describe("Studio authored visual-root sample",()=>{
  const graph=createAnatomyPreset({archetype:"human"});
  const root=graph.joints.find(j=>j.parentId===null)!.id;
  const torso=graph.joints.find(j=>j.parentId!==null)!.id;
  it("preserves authored pelvis rotation and translation outside pose layers",()=>{
    const rotation=[0,Math.sin(.31),0,Math.cos(.31)] as const;
    const sourceRoot:SampledJointV1={jointId:root,rotation,translation:[.01,.04,-.02]};
    const base:SampledJointV1[]=[
      {jointId:root,rotation:[0,0,0,1],translation:[0,0,0]},
      {jointId:torso,rotation:[0,0,0,1]},
    ];
    const result=withStudioVisualRootPose(graph,base,sourceRoot);
    expect(result.find(j=>j.jointId===root)?.rotation).toEqual(rotation);
    expect(result.find(j=>j.jointId===root)?.translation).toEqual([.01,.04,-.02]);
    expect(result.find(j=>j.jointId===torso)).toEqual(base[1]);
    expect(base[0]?.rotation).toEqual([0,0,0,1]);
  });

  it("keeps Kevin throwing root orientation out of the full-character FK root",()=>{
    const identity=[0,0,0,1] as const;
    const sourceRotation=[Math.sin(Math.PI/4),0,0,Math.cos(Math.PI/4)] as const;
    const authoredChild=[0,Math.sin(.2),0,Math.cos(.2)] as const;
    const base:SampledJointV1[]=[
      {jointId:root,rotation:identity,translation:[0,0,0]},
      {jointId:torso,rotation:identity},
    ];
    const sourceRoot:SampledJointV1={
      jointId:root,rotation:sourceRotation,translation:[.01,.04,-.02],
    };
    const authoredPose:SampledJointV1[]=[
      {jointId:root,rotation:sourceRotation},
      {jointId:torso,rotation:authoredChild},
    ];
    const result=withStudioVisualRootPose(graph,authoredPose,sourceRoot,false);
    expect(result.find(j=>j.jointId===root)?.rotation).toBeUndefined();
    expect(result.find(j=>j.jointId===root)?.translation).toEqual([.01,.04,-.02]);
    expect(result.find(j=>j.jointId===torso)?.rotation).toEqual(authoredChild);
    expect(authoredPose.find(j=>j.jointId===root)?.rotation).toEqual(sourceRotation);
  });

});
