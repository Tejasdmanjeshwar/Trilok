import * as THREE from "three";
import type {AnatomicalGraphV1} from "@trilok/character-core";
import type {AnatomicalFK,AnatomicalMotion,JointTarget} from "../characters/geometry/AnatomicalFK";
import {fitConstrainedIK,type IKFreedom} from "./ConstrainedIK";
import {ARM_CONTACT_CHANNELS,mirrorContactDifferenceSign} from "./StudioContactIK";

/**
 * C6.6 7b.0 (owner, 18 Dec): a Blender-style rig check, so every system
 * built on the rig (7b's guards steered by IK first) can be checked by hand.
 * Posing goes through the SAME anatomical FK and its calibrated limits
 * (AnatomicalFK) and the SAME bounded solver the grips use (fitConstrainedIK
 * over ARM_CONTACT_CHANNELS); nothing here is a second rig. Presentation
 * only: nothing is written to recipes, history or combat.
 */
export const RIG_CHECK_CONFIG={
  ik:{
    /** Solver iterations per drag step (warm-started from the last pose). */
    iterations:28,
    /** A pull back toward the pose before the drag (per radian): the limb
     * moves the least it must, as a hand placed by hand would. */
    stayWeight:.02,
    /** Reached within this (m). */
    reachedMeters:.005,
  },
  /** A freedom within this of a limit (rad) counts as pinned against it. */
  pinnedRadians:.01,
  /** Deformation colours: full red at this stretch, full blue at this
   * compression (edge length against the rest pose). */
  deformScale:.25,
  /** Skin health: weights summing this far from 1 are reported. */
  weightSumTolerance:.002,
};

export type RigLimb="hand_left"|"hand_right"|"foot_left"|"foot_right";
export const RIG_LIMBS:readonly RigLimb[]=["hand_left","hand_right","foot_left","foot_right"];
const LEG_CHANNELS:readonly (readonly [string,readonly AnatomicalMotion[]])[]=[
  ["hip",["flexion","abduction","rotation"]],
  ["knee",["flexion"]],
  ["ankle",["flexion"]],
];
export interface RigFreedomView{readonly motion:AnatomicalMotion;readonly radians:number;readonly min:number;readonly max:number;readonly pinned:boolean}
export interface RigSolve{
  readonly limb:RigLimb;
  /** Distance left between the hand or ankle and its target (m). */
  readonly reachMeters:number;
  readonly reached:boolean;
  readonly iterations:number;
  /** Freedoms held at a limit ("elbow_left flexion max"). */
  readonly pinned:readonly string[];
}

const key=(jointId:string,motion:AnatomicalMotion)=>jointId+"/"+motion;

/** The rig check's pose: one value per anatomical freedom, applied through
 * the shared FK (which clamps to the calibrated limits). */
export class RigCheckPose{
  private readonly values=new Map<string,number>();
  constructor(readonly graph:AnatomicalGraphV1,readonly fk:AnatomicalFK,
    readonly bones:ReadonlyMap<string,THREE.Bone>,
    /** Applies FK targets to the shown body (the Studio adds its correctives). */
    private readonly show:(targets:readonly JointTarget[])=>void=t=>fk.apply(t)){}
  joint(role:string):string|undefined{
    const side=role.endsWith("_left")?"left":role.endsWith("_right")?"right":undefined;
    const matching=this.graph.joints.filter(j=>j.role===role);
    return (side&&matching.find(j=>j.id.includes("arm["+side+",0]"))||matching[0])?.id;
  }
  roleOf(jointId:string):string{return this.graph.joints.find(j=>j.id===jointId)?.role??jointId;}
  /** A joint's freedoms with their values and limits. */
  freedoms(jointId:string):RigFreedomView[]{
    const frame=this.fk.frames.get(jointId);
    if(!frame)return [];
    return [...frame.freedoms].map(([motion,f])=>{
      const radians=this.values.get(key(jointId,motion))??0;
      return {motion,radians,min:f.min,max:f.max,
        pinned:radians<=f.min+RIG_CHECK_CONFIG.pinnedRadians||radians>=f.max-RIG_CHECK_CONFIG.pinnedRadians};
    });
  }
  /** Sets one freedom (clamped to its limit) and shows the pose. Returns the value used. */
  set(jointId:string,motion:AnatomicalMotion,radians:number):number{
    const f=this.fk.frames.get(jointId)?.freedoms.get(motion);
    if(!f||!Number.isFinite(radians))throw new Error("No rig freedom "+jointId+"/"+motion);
    const v=THREE.MathUtils.clamp(radians,f.min,f.max);
    this.values.set(key(jointId,motion),v);
    this.apply();
    return v;
  }
  targets():JointTarget[]{
    return [...this.values].filter(([,v])=>v!==0).map(([k,radians])=>{
      const i=k.lastIndexOf("/");
      return {jointId:k.slice(0,i),motion:k.slice(i+1) as AnatomicalMotion,radians};
    });
  }
  apply():void{this.show(this.targets());}
  reset(jointId?:string):void{
    for(const k of [...this.values.keys()])if(!jointId||k.startsWith(jointId+"/"))this.values.delete(k);
    this.apply();
  }
  /** The freedoms an IK drag of this limb moves (the grips' arm channels;
   * hip, knee and ankle for a leg), with their calibrated limits. */
  limbFreedoms(limb:RigLimb):(IKFreedom&{jointId:string;motion:AnatomicalMotion})[]{
    const side=limb.endsWith("_left")?"left":"right";
    const channels=limb.startsWith("hand")?ARM_CONTACT_CHANNELS:LEG_CHANNELS;
    const out:(IKFreedom&{jointId:string;motion:AnatomicalMotion})[]=[];
    for(const [part,motions] of channels){
      const jointId=this.joint(part+"_"+side);
      if(!jointId)throw new Error("Missing rig joint "+part+"_"+side);
      for(const motion of motions){
        const f=this.fk.frames.get(jointId)?.freedoms.get(motion);
        if(!f)continue;
        const differenceSign=limb.startsWith("hand")?mirrorContactDifferenceSign(this.graph,this.fk,jointId,motion,side):undefined;
        out.push({jointId,motion,min:f.min,max:f.max,...(differenceSign?{differenceSign}:{})});
      }
    }
    return out;
  }
  /** The joint the limb is placed by: the wrist or the ankle. */
  effectorJoint(limb:RigLimb):string|undefined{
    const side=limb.endsWith("_left")?"left":"right";
    return this.joint((limb.startsWith("hand")?"wrist_":"ankle_")+side);
  }
  /** The limb a wrist or ankle joint places, if it is one. */
  limbOf(jointId:string):RigLimb|undefined{
    return RIG_LIMBS.find(l=>this.effectorJoint(l)===jointId);
  }
  /** The point the limb is placed by: the wrist or the ankle bone. */
  effector(limb:RigLimb):THREE.Bone{
    const id=this.effectorJoint(limb);
    const bone=id?this.bones.get(id):undefined;
    if(!bone)throw new Error("Missing rig effector "+limb);
    return bone;
  }
  /** Drags a hand (wrist) or foot (ankle) toward `target` (world), through
   * the shared bounded solver, and shows the result. */
  solve(limb:RigLimb,target:THREE.Vector3):RigSolve{
    const c=RIG_CHECK_CONFIG.ik,free=this.limbFreedoms(limb);
    const start=free.map(f=>this.values.get(key(f.jointId,f.motion))??0);
    const effector=this.effector(limb),at=new THREE.Vector3();
    const others=this.targets().filter(t=>!free.some(f=>f.jointId===t.jointId&&f.motion===t.motion));
    const pose=(v:readonly number[])=>{
      this.fk.apply([...others,...free.map((f,i)=>({jointId:f.jointId,motion:f.motion,radians:v[i]!})).filter(t=>t.radians!==0)]);
      return effector.getWorldPosition(at);
    };
    // Two passes: the first keeps the limb near where it was (the least
    // movement that gets there), the second places it exactly (the pull alone
    // left the hand 1.1-1.3 cm short of a reachable target).
    const near=fitConstrainedIK(start,free,v=>{
      const p=pose(v);
      return [p.x-target.x,p.y-target.y,p.z-target.z,...v.map((x,i)=>(x-start[i]!)*c.stayWeight)];
    },c.iterations);
    const fit=fitConstrainedIK(near.values,free,v=>{
      const p=pose(v);
      return [p.x-target.x,p.y-target.y,p.z-target.z];
    },c.iterations);
    free.forEach((f,i)=>this.values.set(key(f.jointId,f.motion),fit.values[i]!));
    this.apply();
    const reach=effector.getWorldPosition(new THREE.Vector3()).distanceTo(target);
    const pinned=free.flatMap((f,i)=>{
      const v=fit.values[i]!,e=RIG_CHECK_CONFIG.pinnedRadians;
      return v<=f.min+e?[this.roleOf(f.jointId)+" "+f.motion+" min"]:v>=f.max-e?[this.roleOf(f.jointId)+" "+f.motion+" max"]:[];
    });
    return {limb,reachMeters:reach,reached:reach<=c.reachedMeters,iterations:near.iterations+fit.iterations,pinned};
  }
}

type RGB=readonly [number,number,number];
/** Colour stops (sRGB 0..1) for the weight view: viridis. */
export const VIRIDIS:readonly RGB[]=[[.267,.005,.329],[.230,.322,.546],[.128,.567,.551],[.369,.789,.383],[.993,.906,.144]];
/** Colour stops for the deformation view: blue, light grey, orange. */
export const DIVERGING:readonly RGB[]=[[.13,.40,.80],[.55,.70,.90],[.86,.86,.86],[.98,.70,.40],[.90,.42,.05]];
const NONE:RGB=[.22,.23,.26];
/** A colour along stops, t in 0..1. */
export function ramp(stops:readonly RGB[],t:number):RGB{
  const x=Math.max(0,Math.min(1,t))*(stops.length-1),i=Math.min(stops.length-2,Math.floor(x)),f=x-i;
  const a=stops[i]!,b=stops[i+1]!;
  return [a[0]+(b[0]-a[0])*f,a[1]+(b[1]-a[1])*f,a[2]+(b[2]-a[2])*f];
}

/** The skeleton bone a joint drives, by index in the mesh's skeleton. */
export function skeletonIndex(mesh:THREE.SkinnedMesh,bone:THREE.Bone):number{
  return mesh.skeleton.bones.indexOf(bone);
}

/** One bone's skin weights as colours (VIRIDIS; dark slate: none), with
 * how many vertices it moves. */
export function weightColors(geometry:THREE.BufferGeometry,boneIndex:number):{colors:Float32Array;influenced:number;maxWeight:number}{
  const index=geometry.getAttribute("skinIndex"),weight=geometry.getAttribute("skinWeight");
  const n=index.count,colors=new Float32Array(n*3);
  let influenced=0,maxWeight=0;
  for(let i=0;i<n;i++){
    let w=0;
    for(let k=0;k<index.itemSize;k++)if(index.getComponent(i,k)===boneIndex)w+=weight.getComponent(i,k);
    if(w>1e-4)influenced++;
    maxWeight=Math.max(maxWeight,w);
    // Viridis-style ramp (colour-blind safe, ordered in lightness): no
    // weight is a dark slate, then purple (low) through teal to yellow (full).
    const c=w<1e-4?NONE:ramp(VIRIDIS,w);
    colors[i*3]=c[0];colors[i*3+1]=c[1];colors[i*3+2]=c[2];
  }
  return {colors,influenced,maxWeight};
}

/** Skin health: vertices no bone moves, and vertices whose weights do not
 * sum to 1 (they shrink toward or swell away from the origin when posed). */
export function skinHealth(geometry:THREE.BufferGeometry):{vertices:number;unweighted:number;badSum:number;worstSum:number}{
  const weight=geometry.getAttribute("skinWeight");
  let unweighted=0,badSum=0,worst=1;
  for(let i=0;i<weight.count;i++){
    let s=0;
    for(let k=0;k<weight.itemSize;k++)s+=weight.getComponent(i,k);
    if(s<1e-4)unweighted++;
    else if(Math.abs(s-1)>RIG_CHECK_CONFIG.weightSumTolerance){badSum++;if(Math.abs(s-1)>Math.abs(worst-1))worst=s;}
  }
  return {vertices:weight.count,unweighted,badSum,worstSum:worst};
}

/** Every vertex's posed (morphed and skinned) position, in the mesh's frame. */
export function posedPositions(mesh:THREE.SkinnedMesh):Float32Array{
  const n=mesh.geometry.getAttribute("position").count,out=new Float32Array(n*3),v=new THREE.Vector3();
  for(let i=0;i<n;i++){mesh.getVertexPosition(i,v);out[i*3]=v.x;out[i*3+1]=v.y;out[i*3+2]=v.z;}
  return out;
}

/** How much the skin stretches (orange) or compresses (blue) at each vertex
 * against the rest pose: its edges' mean length ratio. */
export function deformationColors(geometry:THREE.BufferGeometry,rest:Float32Array,posed:Float32Array):
  {colors:Float32Array;maxStretch:number;maxCompress:number;over10:number}{
  const n=rest.length/3,sum=new Float64Array(n),count=new Uint32Array(n);
  const idx=geometry.getIndex();
  const tri=idx?idx.count/3:n/3;
  const len=(p:Float32Array,a:number,b:number)=>Math.hypot(p[a*3]!-p[b*3]!,p[a*3+1]!-p[b*3+1]!,p[a*3+2]!-p[b*3+2]!);
  for(let t=0;t<tri;t++){
    const v=[0,1,2].map(k=>idx?idx.getX(t*3+k):t*3+k) as [number,number,number];
    for(const [a,b] of [[v[0],v[1]],[v[1],v[2]],[v[2],v[0]]] as const){
      const r0=len(rest,a,b);
      if(r0<1e-7)continue;
      const ratio=len(posed,a,b)/r0;
      sum[a]=sum[a]!+ratio;sum[b]=sum[b]!+ratio;count[a]=count[a]!+1;count[b]=count[b]!+1;
    }
  }
  const colors=new Float32Array(n*3),s=RIG_CHECK_CONFIG.deformScale;
  let maxStretch=1,maxCompress=1,over10=0;
  for(let i=0;i<n;i++){
    const r=count[i]?sum[i]!/count[i]!:1;
    maxStretch=Math.max(maxStretch,r);maxCompress=Math.min(maxCompress,r);
    if(Math.abs(r-1)>.1)over10++;
    const k=Math.max(-1,Math.min(1,(r-1)/s));
    // Diverging blue (compressed) - light grey (as at rest) - orange
    // (stretched): colour-blind safe, unlike red against green.
    const c=ramp(DIVERGING,(k+1)/2);
    colors[i*3]=c[0];colors[i*3+1]=c[1];colors[i*3+2]=c[2];
  }
  return {colors,maxStretch,maxCompress,over10};
}
