import type {AnatomicalGraphV1,Quat} from "./schema";
import type {SampledJointV1} from "./animation";

/** Engine-independent C1 pose layers, evaluated on fresh sampled FK each frame.
 * Layer poses are local bind-relative rotations, never actor-root transforms. */
export interface CanonicalPoseLayerV1 {
  readonly mode:"override"|"additive";
  readonly weight:number;
  readonly joints:readonly string[];
  readonly pose:readonly SampledJointV1[];
  /** Source-local reference for additive clips; omitted means bind/rest identity. */
  readonly referencePose?:readonly SampledJointV1[];
  /** Smaller priorities compose first; equal priorities retain caller order. */
  readonly priority?:number;
}

export type CanonicalBodyMaskV1="upper-body"|"torso"|"left-arm"|"right-arm"|
  "both-arms"|"hands"|"neck-head"|"full-body";

/** Roles, not path fragments or a duplicated skeleton, define reusable masks.
 * C1 spine/chest is intentionally shared by both shoulders. */
export function canonicalBodyMask(graph:AnatomicalGraphV1,
  kind:CanonicalBodyMaskV1):readonly string[]{
  const selected=graph.joints.filter(j=>{
    const role=j.role;
    const left=j.id.includes("arm[left,")||role.endsWith("_left");
    const right=j.id.includes("arm[right,")||role.endsWith("_right");
    const arm=/^(clavicle|shoulder|elbow|wrist|palm)_(left|right)$/.test(role)||
      role.startsWith("finger_")&&(left||right);
    // C1 names the lower spine "spine_lower"; omitting it silently dropped
    // authored lower-torso twist from every upper-body overlay.
    const torso=role==="spine_lower"||role==="chest";
    const neckHead=["neck","head","jaw"].includes(role);
    switch(kind){
      case "upper-body":return torso||arm||neckHead;
      // Every non-root joint; the root/pelvis pose is applied separately.
      case "full-body":return j.parentId!==null;
      case "torso":return torso;
      case "left-arm":return arm&&left;
      case "right-arm":return arm&&right;
      case "both-arms":return arm;
      case "hands":return /^palm_/.test(role)||role.startsWith("finger_");
      case "neck-head":return neckHead;
    }
  }).map(j=>j.id);
  if(!selected.length)throw new Error("Missing C1 semantic joints for "+kind);
  return selected;
}

const identity:Quat=[0,0,0,1];
function normalized(q:readonly number[]):Quat {
  if(q.length!==4||!q.every(Number.isFinite))
    throw new Error("Invalid canonical layer quaternion");
  const length=Math.hypot(...q);
  if(length<1e-8||!Number.isFinite(length))
    throw new Error("Invalid canonical layer quaternion");
  return [q[0]!/length,q[1]!/length,q[2]!/length,q[3]!/length];
}
function dot(a:Quat,b:Quat):number {
  return a[0]*b[0]+a[1]*b[1]+a[2]*b[2]+a[3]*b[3];
}
function align(q:Quat,prior:Quat):Quat {
  return dot(q,prior)<0?[-q[0],-q[1],-q[2],-q[3]]:q;
}
function slerp(a:Quat,b:Quat,t:number):Quat {
  const end=align(b,a);
  const cosine=Math.min(1,Math.max(0,dot(a,end)));
  if(cosine>.9995)
    return normalized(a.map((v,i)=>v+(end[i]!-v)*t));
  const angle=Math.acos(cosine),sin=Math.sin(angle);
  const wa=Math.sin((1-t)*angle)/sin,wb=Math.sin(t*angle)/sin;
  return normalized(a.map((v,i)=>v*wa+end[i]!*wb));
}
function multiply(a:Quat,b:Quat):Quat {
  const [x,y,z,w]=a,[u,v,k,s]=b;
  return normalized([
    w*u+x*s+y*k-z*v,
    w*v-x*k+y*s+z*u,
    w*k+x*v-y*u+z*s,
    w*s-x*u-y*v-z*k,
  ]);
}
function inverse(q:Quat):Quat{return [-q[0],-q[1],-q[2],q[3]];}
function validBase(graph:AnatomicalGraphV1,pose:readonly SampledJointV1[]):Map<string,SampledJointV1>{
  const allowed=new Set(graph.joints.map(j=>j.id));
  const result=new Map<string,SampledJointV1>();
  for(const joint of pose){
    if(!allowed.has(joint.jointId)||result.has(joint.jointId))
      throw new Error("Invalid base pose joint");
    result.set(joint.jointId,{...joint,
      ...(joint.rotation?{rotation:normalized(joint.rotation)}:{})});
  }
  return result;
}
function checkedRotations(pose:readonly SampledJointV1[],mask:Set<string>,
  label:string):Map<string,Quat>{
  const result=new Map<string,Quat>();
  for(const j of pose){
    if(!mask.has(j.jointId)||result.has(j.jointId)||j.translation!==undefined)
      throw new Error(label+" attempted unauthorized joint or root displacement");
    result.set(j.jointId,normalized(j.rotation??identity));
  }
  return result;
}

/** Ordered semantic composition; no previous corrected render pose is read.
 * Reference deltas are inverse(reference)*sample in source-local coordinates.
 * Quaternion signs are kept continuous with the previously composed joint.
 * Never touches the world/actor root or any Three.js object. */
export function composeCanonicalPoseLayers(
  graph:AnatomicalGraphV1,base:readonly SampledJointV1[],
  layers:readonly CanonicalPoseLayerV1[],
):readonly SampledJointV1[]{
  const allowed=new Set(graph.joints.map(j=>j.id));
  const root=graph.joints.find(j=>j.parentId===null)?.id;
  const result=validBase(graph,base);
  const ordered=layers.map((layer,index)=>({layer,index})).sort((a,b)=>
    (a.layer.priority??0)-(b.layer.priority??0)||a.index-b.index);
  for(const {layer} of ordered){
    if(!Number.isFinite(layer.weight)||layer.weight<0||layer.weight>1)
      throw new Error("Invalid layer weight");
    if(layer.priority!==undefined&&(!Number.isSafeInteger(layer.priority)||
      Math.abs(layer.priority)>10000))
      throw new Error("Invalid layer priority");
    // Preserve the historic fail-closed displacement diagnostic for invalid
    // root translations, before reporting the independently invalid root mask.
    if(layer.pose.some(j=>j.translation!==undefined))
      throw new Error("Layer attempted unauthorized joint or root displacement");
    const mask=new Set(layer.joints);
    if(!mask.size||mask.size!==layer.joints.length||
      [...mask].some(id=>!allowed.has(id)||id===root))
      throw new Error("Invalid C1 layer mask (actor root forbidden)");
    if(layer.mode!=="override"&&layer.mode!=="additive")
      throw new Error("Invalid layer composition mode");
    const samples=checkedRotations(layer.pose,mask,"Layer");
    const references=layer.referencePose?
      checkedRotations(layer.referencePose,mask,"Additive reference"):new Map<string,Quat>();
    if(layer.mode==="override"&&layer.referencePose)
      throw new Error("Override layer cannot declare additive reference");
    if(![...references.keys()].every(id=>samples.has(id)))
      throw new Error("Reference pose without sample");
    if(layer.weight===0)continue;
    for(const [id,rotation] of samples){
      const prior=result.get(id);
      const from=normalized(prior?.rotation??identity);
      const delta=layer.mode==="additive"?
        multiply(inverse(references.get(id)??identity),rotation):rotation;
      const blended=layer.mode==="override"?
        slerp(from,rotation,layer.weight):
        multiply(from,slerp(identity,delta,layer.weight));
      result.set(id,{...prior,jointId:id,rotation:align(blended,from)});
    }
  }
  return [...result.values()];
}

/** Crossfade sampled local rotations (e.g. between clips or layer states).
 * Base/root translation is deliberately immutable; additive and equipment
 * transitions cannot introduce world-space movement. */
export function blendCanonicalSampledPoses(
  graph:AnatomicalGraphV1,
  from:readonly SampledJointV1[],to:readonly SampledJointV1[],
  alpha:number,
):readonly SampledJointV1[]{
  if(!Number.isFinite(alpha)||alpha<0||alpha>1)
    throw new Error("Invalid pose transition alpha");
  const lhs=validBase(graph,from),rhs=validBase(graph,to);
  const root=graph.joints.find(j=>j.parentId===null)?.id;
  const ids=new Set([...lhs.keys(),...rhs.keys()]);
  return [...ids].map(id=>{
    const a=lhs.get(id),b=rhs.get(id);
    if(id===root)return {...(a??{jointId:id})};
    if(b?.translation!==undefined||a?.translation!==undefined)
      throw new Error("Layer transition attempted joint displacement");
    const q=slerp(normalized(a?.rotation??identity),
      normalized(b?.rotation??identity),alpha);
    return {jointId:id,rotation:q};
  });
}
