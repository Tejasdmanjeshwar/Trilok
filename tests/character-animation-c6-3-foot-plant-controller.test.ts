import {describe,expect,it} from "vitest";
import {
  AnimationFootPlantController,solveTwoBoneKnee,validateFootContactMetadata,
  type AnimationFootContactMetadataV1,type FootPlantInput,
} from "../packages/character-core/src/foot-planting";

const identity="a".repeat(64);
const metadata:AnimationFootContactMetadataV1={
  schemaVersion:1,clipId:"validated-test-clip",rigId:"test-rig",
  sourceSha256:identity,validation:"source-reviewed",
  left:{touchdown:.1,toeOff:.65,region:"heel"},
  right:{touchdown:.6,toeOff:.05,region:"toe"},
};
const input=(phase:number,changes:Partial<FootPlantInput>={}):FootPlantInput=>({
  dtSeconds:1/60,phase,clipId:metadata.clipId,rigId:metadata.rigId,
  grounded:true,idle:false,rootPosition:[0,0,0],
  metadata,
  samples:[
    {side:"left",point:[0,0,0],region:"heel",skinned:true,terrainY:0,reachMeters:.9},
    {side:"right",point:[.3,0,0],region:"toe",skinned:true,terrainY:0,reachMeters:.9},
  ],
  ...changes,
});
describe("C6.3 portable animation contact state",()=>{
  it("validates metadata identity and forbids empty intervals",()=>{
    expect(()=>validateFootContactMetadata(metadata)).not.toThrow();
    expect(()=>validateFootContactMetadata({
      ...metadata,left:{touchdown:.4,toeOff:.4,region:"heel"},
    })).toThrow();
  });
  it("never invents contacts without verified markers, including idle",()=>{
    const c=new AnimationFootPlantController();
    for(let n=0;n<100;n++){
      const command=c.update(input((n%60)/60,{metadata:undefined,idle:true}));
      expect(command.every(f=>f.state==="Swing"&&f.weight===0)).toBe(true);
    }
    expect(c.metrics.acquisitions).toBe(0);
    c.dispose();
    expect(()=>c.update(input(.2))).toThrow(/disposed/);
  });
  it("touchdown creates one persistent anchor; toe-off releases",()=>{
    const c=new AnimationFootPlantController();
    c.update(input(.08));
    let left=c.update(input(.11))[0]!;
    expect(left.state).toBe("Planting");
    expect(left.anchor).toEqual([0,0,0]);
    for(let i=0;i<45;i++){
      left=c.update(input(.11+(i+1)*.01,{samples:[
        {side:"left",point:[.02,0,0],region:"toe",skinned:true,terrainY:0,reachMeters:.9},
        {side:"right",point:[.3,0,0],region:"toe",skinned:true,terrainY:0,reachMeters:.9},
      ]}))[0]!;
      expect(left.anchor).toEqual([0,0,0]);
      expect(left.region).toBe("heel");
    }
    expect(c.metrics.acquisitions).toBe(1);
    expect(c.metrics.supportRegionSwitches).toBe(0);
    left=c.update(input(.66))[0]!;
    expect(left.state).toBe("Releasing");
    for(let i=0;i<50;i++)left=c.update(input(.66))[0]!;
    expect(left.state).toBe("Swing");
    expect(left.anchor).toBeUndefined();
    expect(c.metrics.releases).toBe(1);
  });
  it("replays exactly and never changes simulation-owned root position",()=>{
    const first=new AnimationFootPlantController(),second=new AnimationFootPlantController();
    const root:[number,number,number]=[3,2,1];
    const frames=[.04,.09,.11,.2,.4,.66,.8,.95,.03,.11];
    for(const phase of frames){
      const frame=input(phase,{rootPosition:root});
      expect(first.update(frame)).toEqual(second.update(frame));
      expect(root).toEqual([3,2,1]);
    }
    expect(first.metrics).toEqual(second.metrics);
  });
  it("aborts unreachable and airborne support instead of dragging the actor",()=>{
    const c=new AnimationFootPlantController();
    c.update(input(.08));
    expect(c.update(input(.11))[0]?.anchor).toBeDefined();
    expect(c.update(input(.2,{samples:[
      {side:"left",point:[2,0,0],region:"heel",skinned:true,terrainY:0,reachMeters:.9},
      {side:"right",point:[.3,0,0],region:"toe",skinned:true,terrainY:0,reachMeters:.9},
    ]}))[0]?.state).toBe("Releasing");
    c.reset();
    c.update(input(.08));
    c.update(input(.11));
    expect(c.update(input(.2,{grounded:false}))[0]?.state).toBe("Releasing");
  });
  it("keeps planted anchor fixed across variable frame durations",()=>{
    const c=new AnimationFootPlantController();
    c.update(input(.09,{dtSeconds:1/120}));
    c.update(input(.11,{dtSeconds:1/24}));
    const anchor=c.commands[0]!.anchor;
    expect(anchor).toEqual([0,0,0]);
    const deltas=[1/120,1/30,1/60,1/24,1/90];
    let phase=.11;
    for(let i=0;i<20;i++){
      phase+=.02;
      const frame=input(phase,{dtSeconds:deltas[i%deltas.length],
        samples:[
          {side:"left",point:[.005*i,0,0],region:"toe",skinned:true,
            terrainY:0,reachMeters:1},
          {side:"right",point:[.3,0,0],region:"toe",skinned:true,
            terrainY:0,reachMeters:1},
        ]});
      expect(c.update(frame)[0]!.anchor).toEqual(anchor);
    }
    expect(c.metrics.acquisitions).toBe(1);
  });
  it("rejects untrusted clip, rig, terrain, and touchdown source",()=>{
    const c=new AnimationFootPlantController();
    c.update(input(.09,{clipId:"different-clip"}));
    expect(c.update(input(.11,{clipId:"different-clip"}))[0]!.state).toBe("Swing");
    c.update(input(.09,{rigId:"different-rig"}));
    expect(c.update(input(.11,{rigId:"different-rig"}))[0]!.state).toBe("Swing");
    c.update(input(.09,{samples:[]}));
    expect(c.update(input(.11,{samples:[]}))[0]!.state).toBe("Swing");
    c.update(input(.09,{samples:[
      {side:"left",point:[0,0,0],region:"heel",skinned:true,
        terrainY:undefined,reachMeters:1},
    ]}));
    expect(c.update(input(.11,{samples:[
      {side:"left",point:[0,0,0],region:"heel",skinned:true,
        terrainY:undefined,reachMeters:1},
    ]}))[0]!.state).toBe("Swing");
    expect(c.metrics.acquisitions).toBe(0);
  });
  it("analytic knee preserves both segment lengths and refuses unreachable targets",()=>{
    const result=solveTwoBoneKnee([0,0,0],[0,-1.5,0],1,1,[0,0,1]);
    expect(result?.reachable).toBe(true);
    const k=result!.knee;
    expect(Math.hypot(...k)).toBeCloseTo(1,8);
    expect(Math.hypot(k[0],k[1]+1.5,k[2])).toBeCloseTo(1,8);
    expect(k[2]).toBeGreaterThan(0);
    expect(solveTwoBoneKnee([0,0,0],[0,-3,0],1,1,[0,0,1])?.reachable).toBe(false);
    expect(solveTwoBoneKnee([0,0,0],[0,-1,0],1,1,[0,1,0])).toBeUndefined();
  });
});
