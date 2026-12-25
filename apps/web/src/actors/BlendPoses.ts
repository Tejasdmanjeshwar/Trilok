import {poseProbe} from "./BlendWorkerProbe";
import * as THREE from "three";
import type {SampledJointV1} from "@trilok/character-core";

/** Per-joint blend of two poses (missing joints count as rest). */
export function blendPoses(from:readonly SampledJointV1[],to:readonly SampledJointV1[],k:number):SampledJointV1[]{
  if(k>=1)return [...to];
  if(k<=0)return [...from];
  type Q=readonly [number,number,number,number];
  const rest:Q=[0,0,0,1];
  // Canonical clips share a unique joint order. Avoid per-blend maps,
  // sets and temporary pairs when the two layouts already match.
  const q=new THREE.Quaternion(),r=new THREE.Quaternion();
  if(from.length===to.length && from.every((s,i)=>s.jointId===to[i]!.jointId)){
    const started=poseProbe.armed?performance.now():0;
    const result=from.map<SampledJointV1>((s,i)=>{
      q.set(...(s.rotation??rest)).slerp(r.set(...(to[i]!.rotation??rest)),k);
      return {jointId:s.jointId,rotation:[q.x,q.y,q.z,q.w]};
    });
    if(poseProbe.armed)poseProbe.capture(from,to,k,result,started);
    return result;
  }
  const a=new Map<string,Q>(from.map(s=>[s.jointId,s.rotation??rest]));
  const b=new Map<string,Q>(to.map(s=>[s.jointId,s.rotation??rest]));
  const ids=new Set([...a.keys(),...b.keys()]);
  return [...ids].map(id=>{
    q.set(...(a.get(id)??rest));r.set(...(b.get(id)??rest));
    q.slerp(r,k);
    return {jointId:id,rotation:[q.x,q.y,q.z,q.w] as [number,number,number,number]};
  });
}
