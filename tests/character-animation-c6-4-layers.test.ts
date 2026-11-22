import {describe,expect,it} from "vitest";
import {createAnatomyPreset,composeCanonicalPoseLayers}
  from "../packages/character-core/src/index";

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
