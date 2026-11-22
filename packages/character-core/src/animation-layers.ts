import type {AnatomicalGraphV1,Quat} from "./schema";
import type {SampledJointV1} from "./animation";

/** C6.4 portable semantic mask: one authoritative C1 rig, no Three.js objects. */
export interface CanonicalPoseLayerV1 {
  readonly mode:"override"|"additive";
  readonly weight:number;
  readonly joints:readonly string[];
  readonly pose:readonly SampledJointV1[];
}

const identity:Quat=[0,0,0,1];
function normalized(q:readonly number[]):Quat {
  const length=Math.hypot(...q);
  if(length<1e-8||!Number.isFinite(length))
    throw new Error("Invalid canonical layer quaternion");
  return [q[0]!/length,q[1]!/length,q[2]!/length,q[3]!/length];
}
function slerp(a:Quat,b:Quat,t:number):Quat {
  let dot=a[0]*b[0]+a[1]*b[1]+a[2]*b[2]+a[3]*b[3];
  const end=dot<0?([-b[0],-b[1],-b[2],-b[3]] as Quat):b;
  dot=Math.min(1,Math.abs(dot));
  if(dot>.9995)
    return normalized(a.map((v,i)=>v+(end[i]!-v)*t));
  const angle=Math.acos(dot),sin=Math.sin(angle);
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
/** Layer only local rest-delta rotations; actor/root translation is immutable.
 * Inputs are never mutated. Explicit semantic masks reject unknown C1 joints.
 * Additive deltas are relative to the canonical rest pose (identity). */
export function composeCanonicalPoseLayers(
  graph:AnatomicalGraphV1,
  base:readonly SampledJointV1[],
  layers:readonly CanonicalPoseLayerV1[],
):readonly SampledJointV1[] {
  const allowed=new Set(graph.joints.map(j=>j.id));
  const result=new Map<string,SampledJointV1>();
  for(const joint of base){
    if(!allowed.has(joint.jointId)||result.has(joint.jointId))
      throw new Error("Invalid base pose joint");
    result.set(joint.jointId,{...joint});
  }
  for(const layer of layers){
    if(!Number.isFinite(layer.weight)||layer.weight<0||layer.weight>1)
      throw new Error("Invalid layer weight");
    const mask=new Set(layer.joints);
    if(mask.size!==layer.joints.length||mask.size===0||
      [...mask].some(id=>!allowed.has(id)))
      throw new Error("Invalid C1 layer mask");
    if(layer.mode!=="override"&&layer.mode!=="additive")
      throw new Error("Invalid layer composition mode");
    const seen=new Set<string>();
    for(const joint of layer.pose){
      if(!mask.has(joint.jointId)||seen.has(joint.jointId)||
        joint.translation!==undefined)
        throw new Error("Layer attempted unauthorized joint or root displacement");
      seen.add(joint.jointId);
      if(!joint.rotation||layer.weight===0)continue;
      const prior=result.get(joint.jointId);
      const from=normalized(prior?.rotation??identity);
      const rotation=normalized(joint.rotation);
      const blended=layer.mode==="override"?
        slerp(from,rotation,layer.weight):
        multiply(from,slerp(identity,rotation,layer.weight));
      result.set(joint.jointId,{...prior,jointId:joint.jointId,rotation:blended});
    }
  }
  return [...result.values()];
}
