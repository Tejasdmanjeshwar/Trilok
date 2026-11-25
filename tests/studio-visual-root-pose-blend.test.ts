import {describe,expect,it} from "vitest";
import {createAnatomyPreset} from "../packages/character-core/src/presets";
import type {SampledJointV1} from "../packages/character-core/src/animation";
import {blendStudioVisualRootPose} from "../apps/web/src/studio/StudioVisualRootPose";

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
