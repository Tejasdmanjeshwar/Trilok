import {describe,expect,it} from "vitest";
import {measureKevinSourceTargetResiduals} from "../scripts/lib/kevin-source-target-residuals.mjs";

const identity=[0,0,0,1];
const rotationZ=degrees=>{
  const half=degrees*Math.PI/360;
  return [0,0,Math.sin(half),Math.cos(half)];
};
const calibration=(targetId,targetAnatomicalFrameWorld=identity)=>({
  targetId,sourceRestWorldRotation:identity,
  sourceAnatomicalFrameWorld:identity,
  targetAnatomicalFrameWorld,
  targetRestWorldRotation:identity,
});

describe("Kevin matched-time source-to-target FK residuals",()=>{
  const targetRig={joints:[
    {id:"root",parentId:null,restWorldPosition:[0,0,0],restWorldRotation:identity},
    {id:"child",parentId:"root",restWorldPosition:[-.6,1.0392304845,0],restWorldRotation:identity},
  ]};
  const mappings=[{sourceId:"B-hips",targetId:"root"},
    {sourceId:"B-spine",targetId:"child"}];
  const sourceJoints=new Map([
    ["B-hips",{position:[0,0,0],rotation:identity}],
    ["B-spine",{position:[0,1,0],rotation:identity}],
  ]);
  const sourceParents=new Map([["B-hips",null],["B-spine","B-hips"]]);
  const samples=[
    {jointId:"root",rotation:rotationZ(-30)},
    {jointId:"child",rotation:rotationZ(30)},
  ];
  const calibrations=[
    calibration("root",rotationZ(30)),calibration("child"),
  ];
  it("reconstructs world rotations and compares segment axes independently",()=>{
    const result=measureKevinSourceTargetResiduals({
      sourceJoints,sourceParents,targetRig,mappings,calibrations,samples,
    });
    expect(result.mappedJointCount).toBe(2);
    expect(result.hierarchyMismatches).toEqual([]);
    expect(result.maxWorldOrientationResidualDegrees).toBeLessThan(1e-5);
    expect(result.maxSegmentAxisResidualDegrees).toBeLessThan(1e-5);
    expect(result.joints[1].sourceSegmentLengthMeters).toBeCloseTo(1,6);
    expect(result.joints[1].targetSegmentLengthMeters).toBeCloseTo(1.2,6);
    expect(result.joints[1].segmentLengthDeltaMeters).toBeCloseTo(.2,6);
  });
  it("reports rather than hides a source/target parent-mapping mismatch",()=>{
    const mismatchedParents=new Map([
      ["B-hips",null],["B-spine","B-spineProxy"],["B-spineProxy",null],
    ]);
    const result=measureKevinSourceTargetResiduals({
      sourceJoints,sourceParents:mismatchedParents,targetRig,mappings,
      calibrations,samples,
    });
    expect(result.hierarchyMismatches).toHaveLength(1);
    expect(result.hierarchyMismatches[0]).toMatchObject({
      sourceId:"B-spine",targetId:"child",
      sourceParentId:null,targetParentId:"root",
    });
  });
});
