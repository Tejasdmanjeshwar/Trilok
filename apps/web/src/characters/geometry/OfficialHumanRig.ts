import * as THREE from "three";
import type { AnatomicalGraphV1 } from "@trilok/character-core";
import type { AnatomicalTemplate } from "./AnatomicalTemplate";
import { compactMotionCompatibleInfluences } from "./SkinInfluenceCompaction";

/**
 * Adapter for the official CC0 MakeHuman default rig/weights DATA, not its
 * AGPL/GPL application code. Source numbers are original OBJ 'v' indices.
 * Calibrated positions belong to this geometry adapter, never the C1 schema.
 */
export interface SourceRig {
  readonly bones: Readonly<Record<string, { readonly parent: string | null;
    readonly head: string; readonly tail: string }>>;
  readonly joints: Readonly<Record<string, readonly number[]>>;
  readonly license: string;
}
export interface SourceWeights {
  readonly weights: Readonly<Record<string, readonly (readonly [number, number])[]>>;
  readonly license: string;
}
export interface RigDiagnostics {
  readonly mappedBones: number;
  readonly unmappedBones: readonly string[];
  readonly unweightedVertices: number;
  readonly usedSourceVertices: number;
  readonly maxBindDisplacementMeters: number;
}
const digits = ["thumb", "index", "middle", "ring", "little"] as const;
type Side = "left" | "right";
const suffix = (side: Side) => side === "right" ? ".L" : ".R";
const sideNames: readonly Side[] = ["left", "right"];

/** Roles are a human-template mapping, not a fixed requirement of C1 anatomy. */
export function sourceBoneForRole(role: string, jointId = ""): string | undefined {
  const bases: Record<string,string> = {
    pelvis:"spine05", spine_lower:"spine03", chest:"spine01", neck:"neck01",
    head:"head", jaw:"jaw",
  };
  if (bases[role]) return bases[role];
  for (const side of sideNames) {
    const s=suffix(side);
    const named: Record<string,string> = {
      ["clavicle_"+side]:"clavicle"+s,
      ["shoulder_"+side]:"upperarm01"+s,
      ["elbow_"+side]:"lowerarm01"+s,
      ["wrist_"+side]:"wrist"+s,
      ["palm_"+side]:"metacarpal1"+s,
      ["hip_"+side]:"upperleg01"+s,
      ["knee_"+side]:"lowerleg01"+s,
      ["ankle_"+side]:"foot"+s,
      ["foot_"+side]:"toe1-1"+s,
      ["toe_"+side]:"toe1-2"+s,
    };
    if (named[role]) return named[role];
    for(let d=0;d<digits.length;d++)for(let n=0;n<(d===0?2:3);n++){
      if(role==="finger_"+digits[d]+"_"+n && jointId.includes("arm["+side+","))
        return "finger"+(d+1)+"-"+(n+1)+s;
    }
  }
  return undefined;
}
function average(source:SourceRig, positions:THREE.BufferAttribute,
  ids:readonly number[]):THREE.Vector3 {
  if(!ids.length)throw new Error("Empty MakeHuman landmark");
  const p=new THREE.Vector3();
  for(const id of ids){
    if(!Number.isSafeInteger(id)||id<0||id>=positions.count)
      throw new Error("Invalid source landmark vertex "+id);
    p.add(new THREE.Vector3().fromBufferAttribute(positions,id));
  }
  return p.multiplyScalar(1/ids.length);
}
/**
 * Landmark coordinates come from the source rig's documented vertex index
 * lists and the same normalization used by the mesh importer. No root scale.
 */
export function makeSourceLandmarks(source:SourceRig, template:AnatomicalTemplate,
  sourcePositions:THREE.BufferAttribute):ReadonlyMap<string,THREE.Vector3> {
  if(source.license!=="CC0")throw new Error("Source skeleton is not CC0");
  const origin=template.sourceOrigin;
  const result=new Map<string,THREE.Vector3>();
  for(const [name,bone] of Object.entries(source.bones)){
    const ids=source.joints[bone.head];
    if(!ids)throw new Error("Missing source landmark "+bone.head);
    const v=average(source,sourcePositions,ids);
    result.set(name,v.sub(new THREE.Vector3(...origin))
      .multiplyScalar(template.conversionMetersPerSourceUnit));
  }
  // Keep the jaw's distal surface landmark for direction-aware opening.
  // The calibrated joint translation uses the hinge (bone head), while
  // the bone tail identifies actual mandibular movement in source space.
  const jaw = source.bones.jaw;
  if (jaw) {
    const tipIds = source.joints[jaw.tail];
    if (!tipIds) throw new Error("Missing CC0 jaw tip landmark");
    result.set("jaw:tail", average(source, sourcePositions, tipIds)
      .sub(new THREE.Vector3(...origin))
      .multiplyScalar(template.conversionMetersPerSourceUnit));
  }
  return result;
}
/**
 * Repositions the C1 runtime bones from measured MakeHuman landmarks. Every
 * joint ID and parent link remains unchanged. Bone inverses are recalculated
 * after calibration and before any poses are applied.
 */
export function calibrateHumanBones(
  graph:AnatomicalGraphV1, bones:ReadonlyMap<string,THREE.Bone>,
  skeleton:THREE.Skeleton, root:THREE.Object3D,
  landmarks:ReadonlyMap<string,THREE.Vector3>,
  forearmSkinBones?:ReadonlyMap<Side,THREE.Bone>,
  shoulderSkinBones?:ReadonlyMap<Side,THREE.Bone>,
):number {
  let largest=0;
  root.updateMatrixWorld(true);
  for(const joint of graph.joints){
    const bone=bones.get(joint.id);
    const sourceName=sourceBoneForRole(joint.role,joint.id);
    const world=sourceName?landmarks.get(sourceName):undefined;
    if(!bone||!world)continue;
    const before=bone.getWorldPosition(new THREE.Vector3());
    largest=Math.max(largest,before.distanceTo(world));
    const parent=bone.parent;
    if(!parent)throw new Error("Unparented C1 bone");
    parent.updateWorldMatrix(true,false);
    bone.position.copy(parent.worldToLocal(world.clone()));
    bone.updateMatrixWorld(true);
  }
  // Helpers share the elbow's parent and calibrated origin. Copy AFTER
  // semantic landmark retargeting, before the inverse bind matrices are saved.
  for(const side of sideNames){
    const helper=forearmSkinBones?.get(side);
    if(!helper)continue;
    const joint=graph.joints.find(j=>j.role==="elbow_"+side);
    const elbow=joint?bones.get(joint.id):undefined;
    if(!elbow||helper.parent!==elbow.parent)
      throw new Error("Invalid C2 forearm skin helper hierarchy");
    helper.position.copy(elbow.position);
    helper.quaternion.copy(elbow.quaternion);
  }
  // Preserve the original CC0 shoulder01 intermediate landmark: the
  // connector is proximal to upperarm01 and distal to the clavicle. It is
  // presentation-only, with no C1 joint identity or parent-chain changes.
  for(const side of sideNames){
    const helper=shoulderSkinBones?.get(side);
    if(!helper)continue;
    const joint=graph.joints.find(j=>j.role==="shoulder_"+side);
    const shoulder=joint?bones.get(joint.id):undefined;
    const source=landmarks.get("shoulder01"+suffix(side));
    const parent=helper.parent;
    if(!shoulder||!parent||parent!==shoulder.parent||!source)
      throw new Error("Invalid CC0 shoulder connector landmark");
    parent.updateWorldMatrix(true,false);
    helper.position.copy(parent.worldToLocal(source.clone()));
    helper.quaternion.copy(shoulder.quaternion);
  }
  root.updateMatrixWorld(true);
  skeleton.calculateInverses();
  return largest;
}
function semanticRoles(graph:AnatomicalGraphV1):Map<string,number> {
  const roles=new Map<string,number>();
  for(let i=0;i<graph.joints.length;i++){
    const role=graph.joints[i]!.role;
    if(role.startsWith("finger_")){
      const side=/arm\[(left|right),/.exec(graph.joints[i]!.id)?.[1];
      if(side)roles.set(role+"_"+side,i);
    }else if(!roles.has(role))roles.set(role,i);
  }
  return roles;
}
/** Retarget source segment weights to the C1 joint at that segment's
 * proximal articulation (the same landmarks used by sourceBoneForRole).
 * The official rig has intermediate shoulder and shin helpers: do not assign
 * those helpers to a distal joint simply because the names look similar.
 * Full independent twist bones remain outside this C2.4 ownership repair. */
export function sourceWeightRole(sourceName:string):string|undefined {
  const center:Record<string,string>={
    root:"pelvis","spine05":"pelvis","spine04":"spine_lower",
    "spine03":"spine_lower","spine02":"chest","spine01":"chest",
    neck01:"neck",neck02:"neck",neck03:"neck",head:"head",jaw:"jaw",
  };
  if(center[sourceName])return center[sourceName];
  const match=/^(.*)\.(L|R)$/.exec(sourceName);
  if(!match)return undefined;
  const part=match[1]!,side=match[2]==="L"?"right":"left";
  if(part==="pelvis")return "pelvis";
  if(part==="breast")return "chest";
  const basic:Record<string,string>={
    clavicle:"clavicle",shoulder01:"clavicle",upperarm01:"shoulder",
    upperarm02:"shoulder",lowerarm01:"elbow",lowerarm02:"elbow",
    wrist:"wrist",upperleg01:"hip",upperleg02:"hip",
    lowerleg01:"knee",lowerleg02:"knee",foot:"ankle",
  };
  if(basic[part])return basic[part]+"_"+side;
  if(/^metacarpal[1-4]$/.test(part))return "palm_"+side;
  const finger=/^finger([1-5])-([1-3])$/.exec(part);
  if(finger){
    const digit=Number(finger[1])-1;
    // C1 thumb has two phalanges; its distal third shares the second.
    const n=Math.min(Number(finger[2])-1,digit===0?1:2);
    return "finger_"+digits[digit]+"_"+n+"_"+side;
  }
  // C1 foot is calibrated at source toe1-1; its toe hinge is toe1-2.
  // All five source toes share those simplified joints until a later
  // anatomical extension supplies independent toe chains.
  const toe=/^toe[1-5]-([1-3])$/.exec(part);
  if(toe)return (toe[1]==="1"?"foot_":"toe_")+side;
  return undefined;
}
/** Opt-in shoulder-cap smoothing of the imported CC0 SOURCE weights. It runs
 * before GPU influence fitting and before the source-fidelity correction
 * captures its targets, so every downstream stage agrees on the smoothed
 * shoulder (smoothing only the GPU weights would be undone by that correction
 * for overloaded shoulder vertices). */
export interface ShoulderWeightSmoothing {
  /** Jacobi passes over the patch; each pass widens the blend by one ring. */
  readonly iterations:number;
  /** 0..1 share of the neighbour average blended in per pass. */
  readonly strength:number;
}
export const STUDIO_SHOULDER_WEIGHT_SMOOTHING:ShoulderWeightSmoothing=
  Object.freeze({iterations:6,strength:.5});

/** Source-vertex neighbours (via triangles) for the given source ids. UV seam
 * duplicates collapse onto one source id, so seams cannot split the result. */
export function sourceAdjacency(index:THREE.BufferAttribute|THREE.InterleavedBufferAttribute,
  sourceIds:Uint32Array,within:ReadonlySet<number>):Map<number,Set<number>>{
  const adjacency=new Map<number,Set<number>>();
  for(let i=0;i+2<index.count;i+=3){
    const corners=[sourceIds[index.getX(i)]!,sourceIds[index.getX(i+1)]!,
      sourceIds[index.getX(i+2)]!];
    for(const a of corners){
      if(!within.has(a))continue;
      let set=adjacency.get(a);
      if(!set){set=new Set();adjacency.set(a,set);}
      for(const b of corners)if(b!==a)set.add(b);
    }
  }
  return adjacency;
}

/**
 * Laplacian smoothing of how each patch vertex SHARES its weight among the
 * shoulder group (clavicle, upper arm, shoulder connector, chest). Each
 * vertex keeps its total group mass and every non-group influence exactly,
 * so weights still sum to 1 and neck/spine/arm ownership is untouched.
 * Vertices outside the patch are fixed boundary values, so the edge of the
 * smoothed region blends without a seam. Deterministic: Jacobi updates in
 * sorted id order. Group shares under 1% are dropped and renormalised.
 */
export function smoothShoulderSourceWeights(
  perSource:Map<number,Map<number,number>>,
  adjacency:ReadonlyMap<number,ReadonlySet<number>>,
  patch:ReadonlySet<number>,group:readonly number[],
  options:ShoulderWeightSmoothing):void{
  const {iterations,strength}=options;
  if(!Number.isSafeInteger(iterations)||iterations<0||iterations>32||
    !Number.isFinite(strength)||strength<0||strength>1)
    throw new Error("Invalid shoulder weight smoothing");
  if(!iterations||!strength||group.length<2)return;
  const share=(id:number):number[]|undefined=>{
    const bucket=perSource.get(id);
    if(!bucket)return undefined;
    const values=group.map(g=>bucket.get(g)??0);
    const mass=values.reduce((a,b)=>a+b,0);
    return mass>0?values.map(v=>v/mass):undefined;
  };
  const ids=[...patch].filter(id=>perSource.has(id)).sort((a,b)=>a-b);
  for(let pass=0;pass<iterations;pass++){
    const next=new Map<number,number[]>();
    for(const id of ids){
      const own=share(id);
      if(!own)continue;
      const sum=own.slice();let count=1;
      for(const neighbour of adjacency.get(id)??[]){
        const other=share(neighbour);
        if(!other)continue;
        other.forEach((v,k)=>{sum[k]!+=v;});count++;
      }
      next.set(id,own.map((v,k)=>(1-strength)*v+strength*sum[k]!/count));
    }
    for(const [id,shares] of next){
      const bucket=perSource.get(id)!;
      const mass=group.reduce((total,g)=>total+(bucket.get(g)??0),0);
      const kept=shares.map(v=>v<.01?0:v);
      const keptTotal=kept.reduce((a,b)=>a+b,0);
      group.forEach((g,k)=>{
        const weight=keptTotal>0?mass*kept[k]!/keptTotal:0;
        if(weight>0)bucket.set(g,weight);else bucket.delete(g);
      });
    }
  }
}

export function applyOfficialSkinWeights(template:AnatomicalTemplate,
  graph:AnatomicalGraphV1, rig:SourceRig, data:SourceWeights,
  /** Optional indices of C2 presentation-only proximal skin references. */
  proximalForearmIndices?:ReadonlyMap<Side,number>,
  /** Indices for the imported CC0 shoulder01 skin-only connectors. */
  shoulderConnectorIndices?:ReadonlyMap<Side,number>,
  /** Calibrated FK samples for source-weight fidelity in CC0 shoulder patches. */
  motionSamples?:readonly (readonly THREE.Matrix4[])[],
  onOverloadedShoulderSource?:(sourceId:number,weights:ReadonlyMap<number,number>)=>void,
  /** Opt-in C6.5 shoulder-cap source-weight smoothing (issue #121). */
  shoulderSmoothing?:ShoulderWeightSmoothing,
):RigDiagnostics {
  if(rig.license!=="CC0"||data.license!=="CC0")
    throw new Error("Source skin data must be CC0");
  const roles=semanticRoles(graph);
  const resolved=new Map<string,number>();
  const unmapped:string[]=[];
  for(const name of Object.keys(data.weights).sort()){
    let current:string|null=name;
    const seen=new Set<string>();
    let target:number|undefined;
    while(current&&!seen.has(current)){
      seen.add(current);
      const role=sourceWeightRole(current);
      if(role!==undefined)target=roles.get(role);
      if(target!==undefined)break;
      current=rig.bones[current]?.parent??null;
    }
    if(target===undefined){unmapped.push(name);continue;}
    // Official lowerarm01 is the proximal weighted forearm segment. Its
    // reference bone follows elbow flexion but not axial pronation; lowerarm02
    // stays on the full C1 elbow transform toward the wrist. Preserve source
    // indices, topology, and all four normalized GPU influences.
    const lowerarm=/^lowerarm01\.(L|R)$/.exec(name);
    if(lowerarm&&proximalForearmIndices){
      const side:Side=lowerarm[1]==="L"?"right":"left";
      const helper=proximalForearmIndices.get(side);
      if(helper===undefined||!Number.isSafeInteger(helper)||
        helper<graph.joints.length||helper>=graph.joints.length+2)
        throw new Error("Invalid C2 proximal forearm skin index");
      target=helper;
    }
    const shoulderConnector=/^shoulder01\.(L|R)$/.exec(name);
    if(shoulderConnector&&shoulderConnectorIndices){
      const side:Side=shoulderConnector[1]==="L"?"right":"left";
      const helper=shoulderConnectorIndices.get(side);
      if(helper===undefined||!Number.isSafeInteger(helper)||
        helper<graph.joints.length+(proximalForearmIndices?.size??0)||
        helper>=graph.joints.length+(proximalForearmIndices?.size??0)+2)
        throw new Error("Invalid C2 shoulder connector skin index");
      target=helper;
    }
    resolved.set(name,target);
  }
  // Exact source-index lookup guarantees UV duplicates and future morph deltas
  // have identical weights. No global nearest-segment cross-limb assignment.
  const perSource=new Map<number,Map<number,number>>();
  for(const [name,entries] of Object.entries(data.weights)){
    const index=resolved.get(name);
    if(index===undefined)continue;
    for(const [id,weight] of entries){
      if(!Number.isSafeInteger(id)||id<0||id>=template.sourceVertexCount||
        !Number.isFinite(weight)||weight<0||weight>1)
        throw new Error("Invalid official MakeHuman skin weight");
      if(weight===0)continue;
      let bucket=perSource.get(id);
      if(!bucket){bucket=new Map();perSource.set(id,bucket);}
      bucket.set(index,(bucket.get(index)??0)+weight);
    }
  }
  if(shoulderSmoothing){
    const index=template.geometry.getIndex();
    if(!index)throw new Error("Shoulder smoothing needs indexed geometry");
    for(const [suffix,side] of [["L","right"],["R","left"]] as const){
      const patch=new Set<number>();
      for(const bone of ["shoulder01","clavicle"])
        for(const [id,weight] of data.weights[bone+"."+suffix]??[])
          if(weight>.01)patch.add(id);
      const group=[roles.get("clavicle_"+side),roles.get("shoulder_"+side),
        shoulderConnectorIndices?.get(side),roles.get("chest")]
        .filter((value):value is number=>value!==undefined);
      smoothShoulderSourceWeights(perSource,
        sourceAdjacency(index,template.sourceVertexIds,patch),patch,group,
        shoulderSmoothing);
    }
  }
  // The C1 palm joint is a passive, rigid child of the wrist (no independent
  // pose DOF in C2.3). Their skin matrices are consequently identical for
  // every supported pose. Some CC0 thumb-web vertices have five or more
  // distinct mapped influences: dropping a small thumb influence would erase
  // actual opposition while spending separate slots on equivalent wrist and
  // palm matrices. Compress ONLY overloaded wrist+palm buckets, retaining the
  // palm slot and all source weight mass; other ownership stays unchanged.
  // Revisit this rule if the C1 palm gains independent articulation.
  const passivePalmPairs = (["left","right"] as const).map(side => {
    const wrist = roles.get("wrist_"+side), palm = roles.get("palm_"+side);
    if(wrist===undefined||palm===undefined)
      throw new Error("Missing semantic wrist/palm skin roles");
    const palmJoint = graph.joints[palm];
    if(palmJoint?.parentId!==graph.joints[wrist]?.id)
      throw new Error("Passive palm must be wrist child");
    return {wrist,palm};
  });
  // Only the pinned shoulder01 patch currently has source-measured severe
  // four-influence loss (up to 15.7mm under raised-arm stress); retain all
  // other regions' previous weight policy, including the repaired thumb web.
  const shoulderSourceIds=new Set<number>();
  for(const side of ["L","R"] as const)
    for(const [id,weight] of data.weights["shoulder01."+side]??[])
      if(weight>0)shoulderSourceIds.add(id);
  const renderForSource=new Map<number,number>();
  template.sourceVertexIds.forEach((sourceId,renderId)=>{
    if(!renderForSource.has(sourceId))renderForSource.set(sourceId,renderId);
  });
  const selected=new Map<number,ReadonlyMap<number,number>>();
  const positions=template.geometry.getAttribute("position");
  const indices:number[]=[],weights:number[]=[];
  let unweighted=0;
  const fallback=roles.get("pelvis");
  if(fallback===undefined)throw new Error("Missing pelvis role");
  for(const sourceId of template.sourceVertexIds){
    const influences=perSource.get(sourceId);
    const compact = new Map(influences);
    // Retain the original source ownership for a bounded render-time LBS
    // fidelity correction; GPU slots and weapon/contact ownership do not change.
    if(compact.size>4&&shoulderSourceIds.has(sourceId))
      onOverloadedShoulderSource?.(sourceId,compact);
    if(compact.size>4){
      for(const {wrist,palm} of passivePalmPairs){
        const wristWeight=compact.get(wrist),palmWeight=compact.get(palm);
        if(wristWeight===undefined||palmWeight===undefined)continue;
        compact.set(palm,palmWeight+wristWeight);
        compact.delete(wrist);
        if(compact.size<=4)break;
      }
    }
    if(compact.size>4&&motionSamples?.length&&shoulderSourceIds.has(sourceId)){
      const previous=selected.get(sourceId);
      if(previous){compact.clear();for(const [index,weight] of previous)compact.set(index,weight);}
      else{
        const render=renderForSource.get(sourceId);
        if(render===undefined)throw new Error("Missing original shoulder render vertex");
        const chosen=compactMotionCompatibleInfluences(compact,
          new THREE.Vector3().fromBufferAttribute(positions,render),motionSamples);
        selected.set(sourceId,chosen);
        compact.clear();for(const [index,weight] of chosen)compact.set(index,weight);
      }
    }
    const ordered=[...compact]
      .sort((a,b)=>b[1]-a[1]||a[0]-b[0]).slice(0,4);
    if(!ordered.length){unweighted++;ordered.push([fallback,1]);}
    const total=ordered.reduce((sum,item)=>sum+item[1],0);
    if(!Number.isFinite(total)||total<=0)throw new Error("Invalid summed skin weights");
    let used=0;
    for(let k=0;k<4;k++){
      indices.push(ordered[k]?.[0]??fallback);
      const w=k===ordered.length-1?Math.max(0,1-used):
        (ordered[k]?.[1]??0)/total;
      weights.push(w);used+=w;
    }
  }
  template.geometry.setAttribute("skinIndex",new THREE.Uint16BufferAttribute(indices,4));
  template.geometry.setAttribute("skinWeight",new THREE.Float32BufferAttribute(weights,4));
  return {mappedBones:resolved.size,unmappedBones:unmapped,unweightedVertices:unweighted,
    usedSourceVertices:perSource.size,maxBindDisplacementMeters:0};
}
