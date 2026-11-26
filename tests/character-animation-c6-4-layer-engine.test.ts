import {describe,expect,it} from "vitest";
import {createAnatomyPreset,canonicalBodyMask,blendCanonicalSampledPoses,
  composeCanonicalPoseLayers,type SampledJointV1}
  from "../packages/character-core/src/index";

const graph=createAnatomyPreset({archetype:"human"});
const byRole=(role:string)=>graph.joints.find(j=>j.role===role)!.id;
const chest=byRole("chest"),elbow=byRole("elbow_right");
const leftAnkle=byRole("ankle_left"),rightAnkle=byRole("ankle_right");
const root=graph.joints.find(j=>j.parentId===null)!.id;
const q=(angle:number)=>[0,Math.sin(angle/2),0,Math.cos(angle/2)] as const;
const base:readonly SampledJointV1[]=[
  {jointId:root,translation:[0,0,0],rotation:q(0)},
  {jointId:chest,rotation:q(0)},
  {jointId:elbow,rotation:q(.1)},
  {jointId:leftAnkle,rotation:q(.2)},
  {jointId:rightAnkle,rotation:q(-.2)},
];
const joint=(pose:readonly SampledJointV1[],id:string)=>
  pose.find(j=>j.jointId===id)!;
describe("C6.4 portable semantic layer engine",()=>{
  it("selects complete C1 torso and arm hierarchy while isolating grounded FK feet",()=>{
    const upper=canonicalBodyMask(graph,"upper-body");
    expect(upper).toContain(chest);
    expect(upper).toContain(byRole("spine_lower"));
    // Stationary authored holds use Kevin's whole body; the root pose is
    // applied separately and is never a layer joint.
    const full=canonicalBodyMask(graph,"full-body");
    expect(full).toHaveLength(graph.joints.length-1);
    expect(full).not.toContain(graph.joints.find(j=>j.parentId===null)!.id);
    for(const role of ["knee_left","ankle_right","toe_left","spine_lower","head"])
      expect(full,role).toContain(byRole(role));
    expect(canonicalBodyMask(graph,"torso")).toEqual(
      expect.arrayContaining([byRole("spine_lower"),chest]));
    expect(upper).toContain(elbow);
    expect(upper).not.toContain(root);
    expect(upper).not.toContain(leftAnkle);
    expect(upper).not.toContain(rightAnkle);
    expect(canonicalBodyMask(graph,"hands").length>10).toBe(true);
    const arm=canonicalBodyMask(graph,"right-arm");
    expect(arm).toContain(elbow);
    expect(arm).not.toContain(byRole("elbow_left"));
  });
  it("applies ordered layer priorities and retains independent unmasked locomotion",()=>{
    const input=JSON.stringify(base);
    const output=composeCanonicalPoseLayers(graph,base,[
      {mode:"override",priority:20,weight:1,joints:[chest],
        pose:[{jointId:chest,rotation:q(.2)}]},
      {mode:"override",priority:10,weight:1,joints:[chest],
        pose:[{jointId:chest,rotation:q(.8)}]},
    ]);
    expect(joint(output,chest).rotation![1]).toBeCloseTo(q(.2)[1],12);
    expect(joint(output,leftAnkle)).toEqual(joint(base,leftAnkle));
    expect(joint(output,root)).toEqual(joint(base,root));
    expect(JSON.stringify(base)).toEqual(input);
  });
  it("computes additive delta relative to source reference rather than bind pose",()=>{
    const pose=composeCanonicalPoseLayers(graph,base,[{
      mode:"additive",weight:1,joints:[chest],
      referencePose:[{jointId:chest,rotation:q(.5)}],
      pose:[{jointId:chest,rotation:q(.8)}],
    }]);
    expect(joint(pose,chest).rotation![1]).toBeCloseTo(q(.3)[1],12);
    expect(joint(pose,chest).rotation![3]).toBeCloseTo(q(.3)[3],12);
  });
  it("keeps sign hemisphere continuous and normalized on paired opposing layers",()=>{
    const neg=q(.4).map(x=>-x) as unknown as readonly [number,number,number,number];
    const result=composeCanonicalPoseLayers(graph,base,[
      {mode:"override",weight:1,joints:[chest],
        pose:[{jointId:chest,rotation:neg}]},
      {mode:"additive",weight:.5,joints:[chest],
        pose:[{jointId:chest,rotation:q(.2)}]},
    ]);
    const rotated=joint(result,chest).rotation!;
    expect(Math.hypot(...rotated)).toBeCloseTo(1,12);
    expect(rotated[3]).toBeGreaterThan(0);
  });
  it("crossfades without changing root, respects bounds, and is repeatable",()=>{
    const to=[...base.filter(j=>j.jointId!==chest),{jointId:chest,rotation:q(1)}];
    const half=blendCanonicalSampledPoses(graph,base,to,.5);
    expect(joint(half,chest).rotation![1]).toBeCloseTo(q(.5)[1],12);
    expect(joint(half,root)).toEqual(joint(base,root));
    expect(blendCanonicalSampledPoses(graph,base,to,.5)).toEqual(half);
    expect(()=>blendCanonicalSampledPoses(graph,base,to,1.1)).toThrow(/alpha/);
  });
  it("keeps authored shoulders and elbows until a physical C5 fallback is required",()=>{
    const shoulder=byRole("shoulder_right");
    const wrist=byRole("wrist_right");
    const authored=composeCanonicalPoseLayers(graph,base,[{
      mode:"override",priority:10,weight:1,
      joints:[shoulder,elbow,wrist],
      pose:[{jointId:shoulder,rotation:q(.5)},
        {jointId:elbow,rotation:q(.65)},
        {jointId:wrist,rotation:q(.1)}],
    },{
      mode:"override",priority:30,weight:1,joints:[wrist],
      pose:[{jointId:wrist,rotation:q(.25)}],
    }]);
    expect(joint(authored,shoulder).rotation![1]).toBeCloseTo(q(.5)[1],12);
    expect(joint(authored,elbow).rotation![1]).toBeCloseTo(q(.65)[1],12);
    expect(joint(authored,wrist).rotation![1]).toBeCloseTo(q(.25)[1],12);
    const fallback=composeCanonicalPoseLayers(graph,authored,[{
      mode:"override",priority:100,weight:1,joints:[shoulder,elbow,wrist],
      pose:[{jointId:shoulder,rotation:q(.15)},
        {jointId:elbow,rotation:q(.35)},
        {jointId:wrist,rotation:q(.25)}],
    }]);
    expect(joint(fallback,shoulder).rotation![1]).toBeCloseTo(q(.15)[1],12);
    expect(joint(fallback,elbow).rotation![1]).toBeCloseTo(q(.35)[1],12);
    expect(joint(fallback,leftAnkle)).toEqual(joint(base,leftAnkle));
    expect(joint(fallback,root)).toEqual(joint(base,root));
  });
  it("preserves Kevin sword shoulder while the independent C5 shield arm guards",()=>{
    const swordShoulder=byRole("shoulder_right");
    const shieldShoulder=byRole("shoulder_left");
    const swordArm=canonicalBodyMask(graph,"right-arm");
    const shieldArm=canonicalBodyMask(graph,"left-arm");
    expect(swordArm).not.toContain(shieldShoulder);
    expect(shieldArm).not.toContain(swordShoulder);
    const result=composeCanonicalPoseLayers(graph,base,[{
      mode:"override",priority:10,weight:1,
      joints:[swordShoulder,shieldShoulder],
      pose:[{jointId:swordShoulder,rotation:q(.65)},
        {jointId:shieldShoulder,rotation:q(.28)}],
    },{
      mode:"override",priority:35,weight:1,joints:shieldArm,
      pose:[{jointId:shieldShoulder,rotation:q(.9)}],
    }]);
    expect(joint(result,swordShoulder).rotation![1]).toBeCloseTo(q(.65)[1],12);
    expect(joint(result,shieldShoulder).rotation![1]).toBeCloseTo(q(.9)[1],12);
    expect(joint(result,root)).toEqual(joint(base,root));
    expect(joint(result,leftAnkle)).toEqual(joint(base,leftAnkle));
  });
  it("rejects any root mask, invalid priority, unauthorized translation and references",()=>{
    expect(()=>composeCanonicalPoseLayers(graph,base,[{
      mode:"override",weight:1,joints:[root],
      pose:[{jointId:root,rotation:q(1)}]}])).toThrow(/root/);
    expect(()=>composeCanonicalPoseLayers(graph,base,[{
      mode:"override",weight:1,joints:[chest],priority:NaN,
      pose:[{jointId:chest,rotation:q(1)}]}])).toThrow(/priority/);
    expect(()=>composeCanonicalPoseLayers(graph,base,[{
      mode:"override",weight:1,joints:[chest],
      pose:[{jointId:chest,translation:[1,0,0]}]}])).toThrow(/displacement/);
    expect(()=>composeCanonicalPoseLayers(graph,base,[{
      mode:"additive",weight:1,joints:[chest],pose:[],
      referencePose:[{jointId:chest,rotation:q(0)}]}])).toThrow(/reference|Reference/);
  });
});
