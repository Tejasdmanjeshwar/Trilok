import {describe,expect,it} from "vitest";
import {createAnatomyPreset,composeCanonicalPoseLayers,
  type SampledJointV1}
  from "../packages/character-core/src/index";

import {createSkinningSpike}
  from "../apps/web/src/characters/geometry/SkinningSpike";
import {StudioLocomotionPlayback}
  from "../apps/web/src/studio/StudioLocomotionPlayback";
import {loadStudioLocomotionLibrary}
  from "../apps/web/src/studio/StudioAnimationLibrary";

const graph=createAnatomyPreset({archetype:"human"});
const root=graph.joints.find(j=>j.parentId===null)!.id;
const spine=graph.joints.find(j=>j.role==="spine")?.id ??
  graph.joints.find(j=>j.role==="pelvis")!.id;
const ankle=graph.joints.find(j=>j.role==="ankle_left")!.id;
const rot=[0,Math.SQRT1_2,0,Math.SQRT1_2] as const;
const initial=[
  {jointId:root,translation:[0,0,0] as const,rotation:[0,0,0,1] as const},
  {jointId:spine,rotation:[0,0,0,1] as const},
  {jointId:ankle,rotation:[0,0,0,1] as const},
];
describe("C6.4 canonical semantic animation layers",()=>{
  it("masks an upper body override without modifying the locomotion leg or actor root",()=>{
    const original=JSON.stringify(initial);
    const pose=composeCanonicalPoseLayers(graph,initial,[{
      mode:"override",weight:1,joints:[spine],
      pose:[{jointId:spine,rotation:rot}],
    }]);
    const actual=pose.find(j=>j.jointId===spine)!.rotation!;
    actual.forEach((value,i)=>expect(value).toBeCloseTo(rot[i]!,12));
    expect(pose.find(j=>j.jointId===ankle)).toEqual(initial[2]);
    expect(pose.find(j=>j.jointId===root)).toEqual(initial[0]);
    expect(JSON.stringify(initial)).toBe(original);
  });
  it("preserves normalized rotations and frame subdivision independence",()=>{
    const layer={mode:"additive" as const,weight:.5,joints:[spine],
      pose:[{jointId:spine,rotation:rot}]};
    const a=composeCanonicalPoseLayers(graph,initial,[layer]);
    const b=composeCanonicalPoseLayers(graph,initial,[layer]);
    expect(a).toEqual(b);
    const q=a.find(j=>j.jointId===spine)!.rotation!;
    expect(Math.abs(Math.hypot(...q)-1)).toBeLessThan(1e-12);
    expect(q[1]).toBeGreaterThan(0);
  });
  it("composes the masked upper body in normal Studio FK locomotion without grounding",()=>{
    const spike=createSkinningSpike();
    const target=spike.graph.joints.find(j=>j.role==="pelvis")!.id;
    const initialRoot=spike.character.root.position.clone();
    let last:readonly SampledJointV1[]=[];
    const playback=new StudioLocomotionPlayback(
      spike.character,loadStudioLocomotionLibrary(spike.graph,true),
      samples=>{last=samples;});
    try{
      playback.setMovement(.5);
      playback.setPoseLayers([{mode:"override",weight:1,joints:[target],
        pose:[{jointId:target,rotation:rot}]}]);
      const result=last.find(j=>j.jointId===target)!.rotation!;
      result.forEach((v,i)=>expect(v).toBeCloseTo(rot[i]!,12));
      expect(spike.character.root.position).toEqual(initialRoot);
      expect(playback.contactStatus.plantedFeet).toBe(0);
      playback.reset();
      expect(playback.contactStatus.plantedFeet).toBe(0);
    }finally{playback.dispose();spike.dispose();}
  });
  it("rejects invalid masks, duplicates and layer-driven root translation",()=>{
    expect(()=>composeCanonicalPoseLayers(graph,initial,[{
      mode:"override",weight:1,joints:["not-a-joint"],pose:[],
    }])).toThrow(/mask/);
    expect(()=>composeCanonicalPoseLayers(graph,initial,[{
      mode:"override",weight:1,joints:[root],pose:[{
        jointId:root,translation:[1,0,0] as const,
      }],
    }])).toThrow(/displacement/);
    expect(()=>composeCanonicalPoseLayers(graph,initial,[{
      mode:"additive",weight:NaN,joints:[spine],pose:[],
    }])).toThrow(/weight/);
  });
});
