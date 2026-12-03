import type { AnatomicalGraphV1, RetargetJointMappingV1, Vec3 } from "@trilok/character-core";

/**
 * Standard 65-bone humanoid source rig (names like "mixamorig:LeftForeArm";
 * the prefix is stripped before mapping). Y-up, +Z forward, centimetres;
 * the character's left is +X, as in C1. Measured from the bind pose of the
 * archery source FBX; never inferred from a clip.
 *
 * Three spine bones map onto C1's two: the lower spine to Spine, the chest
 * to Spine2 (Spine1's turn is carried in Spine2's world rotation, which is
 * what the world-delta retarget uses). Finger ends, HeadTop_End and
 * Toe_End are end markers with no C1 counterpart. The third thumb phalanx
 * is blended into C1's distal thumb segment by the baker, as for Kevin.
 *
 * This file contains no animation keys. It is a source-family mapping, NOT
 * a separate retargeter.
 */
const BODY: Readonly<Record<string,string>> = {
  pelvis:"Hips", spine_lower:"Spine", chest:"Spine2", neck:"Neck", head:"Head",
};
const LIMBS = [
  ["clavicle","Shoulder"], ["shoulder","Arm"], ["elbow","ForeArm"], ["wrist","Hand"],
  ["hip","UpLeg"], ["knee","Leg"], ["ankle","Foot"], ["toe","ToeBase"],
] as const;
const DIGITS = ["thumb","index","middle","ring","little"] as const;
const SOURCE_DIGIT: Readonly<Record<string,string>> = {
  thumb:"HandThumb", index:"HandIndex", middle:"HandMiddle", ring:"HandRing", little:"HandPinky",
};
/** Source bones with no C1 joint of their own. */
export const MIXAMO_SOURCE_ONLY_BONES: readonly string[] = Object.freeze([
  "Spine1","HeadTop_End",
  ...["Left","Right"].flatMap(side=>[
    side+"HandThumb3",side+"HandThumb4",side+"HandIndex4",side+"HandMiddle4",
    side+"HandRing4",side+"HandPinky4",side+"Toe_End",
  ]),
]);
export const MIXAMO_SOURCE_BONE_COUNT = 65;

/** "mixamorig:LeftArm", "mixamorig1:LeftArm" or the loader's sanitized
 * "mixamorigLeftArm" → "LeftArm". */
export function mixamoBoneName(name: string): string {
  const match=/^mixamorig\d*:?(.+)$/.exec(name);
  if(!match)throw new Error("Unexpected source bone name "+name);
  return match[1]!;
}

function mappingTable(): ReadonlyMap<string,string> {
  const map=new Map<string,string>(Object.entries(BODY));
  for(const side of ["right","left"] as const){
    const prefix=side==="right"?"Right":"Left";
    for(const [role,source] of LIMBS)map.set(role+"_"+side,prefix+source);
    for(const digit of DIGITS)
      for(let index=0;index<(digit==="thumb"?2:3);index++)
        map.set(`finger_${digit}_${index}_${side}`,prefix+SOURCE_DIGIT[digit]+(index+1));
  }
  return map;
}
const correspondence=mappingTable();

/** Exact source-to-C1 map (49 joints), by stripped source bone name. */
export function mapMixamoHumanoidJoints(
  graph: AnatomicalGraphV1, sourceNames: readonly string[],
): readonly RetargetJointMappingV1[] {
  const names=new Set(sourceNames);
  const expected=new Set([...correspondence.values(),...MIXAMO_SOURCE_ONLY_BONES]);
  if(names.size!==sourceNames.length||names.size!==MIXAMO_SOURCE_BONE_COUNT||
    expected.size!==MIXAMO_SOURCE_BONE_COUNT||[...expected].some(n=>!names.has(n)))
    throw new Error("Source FBX topology differs from the 65-bone humanoid rig: "+
      [...expected].filter(n=>!names.has(n)).concat([...names].filter(n=>!expected.has(n))).join(","));
  const mapped:RetargetJointMappingV1[]=[];
  const used=new Set<string>();
  for(const joint of graph.joints){
    const finger=/^finger_(thumb|index|middle|ring|little)_([0-2])$/.test(joint.role);
    const side=finger?/arm\[(left|right),0\]/.exec(joint.id)?.[1]:/_(left|right)$/.exec(joint.role)?.[1];
    if(joint.id.includes("arm[")&&!/arm\[(left|right),0\]/.test(joint.id))continue;
    const sourceId=correspondence.get(finger?joint.role+"_"+side:joint.role);
    if(!sourceId)continue;
    if(used.has(sourceId))throw new Error("Ambiguous source correspondence "+sourceId);
    used.add(sourceId);
    mapped.push({sourceId,targetId:joint.id});
  }
  if(mapped.length!==49||[...correspondence.values()].some(id=>!used.has(id)))
    throw new Error("Missing C1 humanoid correspondence");
  return mapped;
}

/** Left is +X in the source rest pose (after the centimetre-to-metre scale). */
export function validateMixamoRestLaterality(
  samples: readonly {readonly id:string;readonly worldPosition:Vec3}[],
): void {
  const byId=new Map(samples.map(s=>[s.id,s.worldPosition]));
  for(const part of ["Hand","UpLeg","Foot","HandIndex1","HandPinky1"]){
    const right=byId.get("Right"+part),left=byId.get("Left"+part);
    if(!right||!left||!(right[0]<-1e-3&&left[0]>1e-3)||
      Math.abs(right[0]+left[0])>.2*Math.max(Math.abs(right[0]),Math.abs(left[0])))
      throw new Error("Source right/left orientation not measured: "+part);
  }
}
