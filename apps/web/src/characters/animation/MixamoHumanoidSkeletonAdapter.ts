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

/**
 * Owner (20 Dec): the RPG Character pack (Explosive, Unity Asset Store) is
 * the same humanoid with other names and no end markers: 52 bones, each the
 * counterpart of one standard bone (its "Motion" root and "Exporter" node
 * are not bones). Its names are translated to the standard ones, so the one
 * retarget and map serve both.
 */
const EXPLOSIVE_DIGIT: Readonly<Record<string,string>> = {
  "0":"HandThumb","1":"HandIndex","2":"HandMiddle","3":"HandRing","4":"HandPinky",
};
const EXPLOSIVE_LIMB: Readonly<Record<string,string>> = {
  Clavicle:"Shoulder", UpperArm:"Arm", Forearm:"ForeArm", Hand:"Hand",
  Thigh:"UpLeg", Calf:"Leg", Foot:"Foot", Toe0:"ToeBase",
};
const EXPLOSIVE_BODY: Readonly<Record<string,string>> = {
  B_Pelvis:"Hips", B_Spine:"Spine", B_Spine1:"Spine1", B_Spine2:"Spine2", B_Neck:"Neck", B_Head:"Head",
};
/** The end markers the 65-bone rig has and the RPG Character rig lacks. */
const END_MARKERS: readonly string[] = Object.freeze(["HeadTop_End",
  ...["Left","Right"].flatMap(side=>[side+"HandThumb4",side+"HandIndex4",side+"HandMiddle4",
    side+"HandRing4",side+"HandPinky4",side+"Toe_End"])]);
export const EXPLOSIVE_SOURCE_BONE_COUNT = MIXAMO_SOURCE_BONE_COUNT-END_MARKERS.length;
/** Nodes of the RPG Character rig that are not bones. */
export const EXPLOSIVE_NON_BONES: readonly string[] = Object.freeze(["Motion","Exporter"]);
/** "B_L_Forearm" → "LeftForeArm", "B_R_Finger12" → "RightHandIndex3". */
export function explosiveBoneName(name: string): string {
  const body=EXPLOSIVE_BODY[name];
  if(body)return body;
  const m=/^B_([LR])_(.+)$/.exec(name);
  if(m){
    const side=m[1]==="L"?"Left":"Right";
    const limb=EXPLOSIVE_LIMB[m[2]!];
    if(limb)return side+limb;
    const f=/^Finger([0-4])([0-2]?)$/.exec(m[2]!);
    if(f)return side+EXPLOSIVE_DIGIT[f[1]!]!+(f[2]===""?1:Number(f[2])+1);
  }
  throw new Error("Unexpected source bone name "+name);
}

/** Exact source-to-C1 map (49 joints), by stripped source bone name.
 * `endMarkers` false: a rig without the end markers (RPG Character). */
export function mapMixamoHumanoidJoints(
  graph: AnatomicalGraphV1, sourceNames: readonly string[], endMarkers=true,
): readonly RetargetJointMappingV1[] {
  const names=new Set(sourceNames);
  const expected=new Set([...correspondence.values(),
    ...MIXAMO_SOURCE_ONLY_BONES.filter(n=>endMarkers||!END_MARKERS.includes(n))]);
  const count=endMarkers?MIXAMO_SOURCE_BONE_COUNT:EXPLOSIVE_SOURCE_BONE_COUNT;
  if(names.size!==sourceNames.length||names.size!==count||
    expected.size!==count||[...expected].some(n=>!names.has(n)))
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
