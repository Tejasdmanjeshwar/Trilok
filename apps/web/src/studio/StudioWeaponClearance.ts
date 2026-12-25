import * as THREE from "three";
import type {AnatomicalMotion,JointFrame} from "../characters/geometry/AnatomicalFK";
import type {StudioHumanModel} from "./StudioHumanModel";
import {fitConstrainedIK,type IKFreedom} from "./ConstrainedIK";

/**
 * Body-aware held weapon (presentation only). Full-body clips are mostly
 * authored unarmed, so a rigidly held blade can pass through the body.
 * Each frame the blade segment is tested against capsules fitted once to this
 * body's own skin; on overlap a small bounded solve on the holding arm (wrist
 * flexion/abduction, forearm twist, elbow bend, shoulder rotation) moves the blade clear,
 * staying as close to the clip as it can. Corrections warm-start from the
 * previous frame and are rate-limited so the weapon never snaps.
 * Weapon-specific clips remain the real fix; this is the safety net.
 */
interface Anchor {readonly bone:THREE.Bone;readonly local:THREE.Vector3;}
/** A held-object segment to keep off the body. `ignore` lists capsule names it
 * may touch (a bowstring at the face anchor, the draw forearm); `radius`
 * defaults to the blade's. */
export interface ClearanceSegment {
  readonly p:THREE.Vector3;readonly q:THREE.Vector3;
  readonly radius?:number;readonly ignore?:readonly string[];
}
type SegmentSource=()=>[THREE.Vector3,THREE.Vector3]|readonly ClearanceSegment[];
const asSegments=(value:ReturnType<SegmentSource>):readonly ClearanceSegment[]=>
  value.length===2&&value[0] instanceof THREE.Vector3?
    [{p:value[0] as THREE.Vector3,q:value[1] as THREE.Vector3}]:value as readonly ClearanceSegment[];
interface Capsule {readonly name:string;readonly a:Anchor;readonly b:Anchor;readonly radius:number;}
export interface WeaponClearanceStats {
  frames:number;
  framesPenetrating:number;
  framesCorrected:number;
  maxPenetrationBeforeMeters:number;
  maxPenetrationAfterMeters:number;
  /** The most recent frame only (a paused, seeked frame in reviews). */
  lastPenetrationBeforeMeters:number;
  lastPenetrationAfterMeters:number;
  totalMilliseconds:number;
  maxFrameMilliseconds:number;
}
const BLADE_RADIUS=.012;
const MARGIN=.008;
/** Largest change of any correction angle per frame (radians). */
const RATE=.12;
const DOFS:readonly (readonly [string,AnatomicalMotion,number])[]=[
  ["wrist","flexion",.9],["wrist","abduction",.5],
  ["elbow","rotation",1.0],["elbow","flexion",.6],["shoulder","rotation",.7],
];

const D1=new THREE.Vector3(),D2=new THREE.Vector3(),R=new THREE.Vector3();
export const segmentDistance=(p1:THREE.Vector3,q1:THREE.Vector3,p2:THREE.Vector3,q2:THREE.Vector3,
  d1=D1,d2=D2,r=R,closest?:THREE.Vector3)=>{
  d1.subVectors(q1,p1);d2.subVectors(q2,p2);r.subVectors(p1,p2);
  const a=d1.dot(d1),e=d2.dot(d2),f=d2.dot(r);
  let s=0,t=0;
  if(a<=1e-12&&e<=1e-12){closest?.copy(p1);return p1.distanceTo(p2);}
  if(a<=1e-12){t=THREE.MathUtils.clamp(f/e,0,1);}
  else{
    const c=d1.dot(r);
    if(e<=1e-12){s=THREE.MathUtils.clamp(-c/a,0,1);}
    else{
      const b=d1.dot(d2),denom=a*e-b*b;
      s=denom>1e-12?THREE.MathUtils.clamp((b*f-c*e)/denom,0,1):0;
      t=(b*s+f)/e;
      if(t<0){t=0;s=THREE.MathUtils.clamp(-c/a,0,1);}
      else if(t>1){t=1;s=THREE.MathUtils.clamp((b-c)/a,0,1);}
    }
  }
  closest?.copy(p1).addScaledVector(d1,s);
  return r.addScaledVector(d1,s).addScaledVector(d2,-t).length();
};

export class StudioWeaponClearance {
  readonly stats:WeaponClearanceStats={frames:0,framesPenetrating:0,framesCorrected:0,
    maxPenetrationBeforeMeters:0,maxPenetrationAfterMeters:0,
    lastPenetrationBeforeMeters:0,lastPenetrationAfterMeters:0,
    totalMilliseconds:0,maxFrameMilliseconds:0};
  private readonly capsules:readonly Capsule[];
  private readonly dofs:readonly {bone:THREE.Bone;rest:THREE.Quaternion;axis:THREE.Vector3;
    limit:number}[];
  private readonly shoulder:THREE.Bone;
  private angles:number[];
  /** No history to smooth from yet: the first corrected frame may snap. */
  private warm=false;
  constructor(model:StudioHumanModel,hand:"left"|"right",
    frames:ReadonlyMap<string,JointFrame>){
    const {graph,bones,skeleton}=model.human.spike;
    const role=(r:string,side?:string)=>{
      const j=graph.joints.find(j=>j.role===r&&(!side||j.id.includes("arm["+side+",0]")||
        j.id.includes("leg["+side+",0]")||!/\[(left|right),/.test(j.id)));
      const bone=j&&bones.get(j.id);
      if(!j||!bone)throw new Error("Missing clearance joint "+r);
      return {id:j.id,bone};
    };
    this.dofs=DOFS.map(([part,motion,limit])=>{
      const j=role(part+"_"+hand);
      const frame=frames.get(j.id);
      const freedom=frame?.freedoms.get(motion);
      if(!frame||!freedom)throw new Error("Missing clearance freedom "+part+"/"+motion);
      return {bone:j.bone,rest:frame.rest.clone(),axis:freedom.axis.clone(),limit};
    });
    this.shoulder=role("shoulder_"+hand).bone;
    this.angles=DOFS.map(()=>0);
    // Capsules ride on bone origins; radii come from THIS body's skin.
    model.human.spike.character.root.updateMatrixWorld(true);
    const other=hand==="left"?"right":"left";
    const at=(bone:THREE.Bone):Anchor=>({bone,local:new THREE.Vector3()});
    const head=role("head");
    const specs:{name:string;roles:readonly string[];a:Anchor;b:Anchor}[]=[
      {name:"neck",roles:["neck"],a:at(role("neck").bone),b:at(head.bone)},
      {name:"chest",roles:["chest"],a:at(role("chest").bone),b:at(role("neck").bone)},
      {name:"abdomen",roles:["spine_lower"],a:at(role("spine_lower").bone),b:at(role("chest").bone)},
      {name:"pelvis",roles:["pelvis"],a:at(role("pelvis").bone),b:at(role("spine_lower").bone)},
    ];
    for(const side of ["left","right"] as const){
      specs.push({name:"upper-arm-"+side,roles:["shoulder_"+side],
        a:at(role("shoulder_"+side,side).bone),b:at(role("elbow_"+side,side).bone)});
      specs.push({name:"thigh-"+side,roles:["hip_"+side],
        a:at(role("hip_"+side,side).bone),b:at(role("knee_"+side,side).bone)});
      specs.push({name:"shin-"+side,roles:["knee_"+side],
        a:at(role("knee_"+side,side).bone),b:at(role("ankle_"+side,side).bone)});
    }
    specs.push({name:"forearm-"+other,roles:["elbow_"+other],
      a:at(role("elbow_"+other,other).bone),b:at(role("wrist_"+other,other).bone)});
    const {mesh}=model.human;
    const indices=mesh.geometry.getAttribute("skinIndex");
    const weights=mesh.geometry.getAttribute("skinWeight");
    const boneRole=new Map<number,string>();
    skeleton.bones.forEach((bone,i)=>{
      for(const [id,b] of bones)if(b===bone){
        const j=graph.joints.find(j=>j.id===id);
        if(j)boneRole.set(i,j.id);
      }
    });
    const roleOf=(jointId:string)=>graph.joints.find(j=>j.id===jointId)?.role??"";
    const buckets=new Map<string,THREE.Vector3[]>();
    const p=new THREE.Vector3();
    for(let i=0;i<indices.count;i+=3){
      let best=-1,w=0;
      for(let k=0;k<4;k++){const wk=weights.getComponent(i,k);if(wk>w){w=wk;best=indices.getComponent(i,k);}}
      if(w<.5)continue;
      const jointId=boneRole.get(best);
      if(!jointId)continue;
      const r=roleOf(jointId);
      const key=r==="jaw"?"head":r;
      mesh.getVertexPosition(i,p).applyMatrix4(mesh.matrixWorld);
      let list=buckets.get(key);
      if(!list){list=[];buckets.set(key,list);}
      list.push(p.clone());
    }
    const world=(a:Anchor)=>a.local.clone().applyMatrix4(a.bone.matrixWorld);
    const percentile=(values:number[],q:number)=>{
      values.sort((x,y)=>x-y);
      return values[Math.min(values.length-1,Math.floor(values.length*q))]??0;
    };
    const capsules:Capsule[]=[];
    for(const s of specs){
      const a=world(s.a),b=world(s.b);
      const d:number[]=[];
      for(const r of s.roles)for(const v of buckets.get(r)??[])
        d.push(segmentDistance(v,v,a,b));
      if(d.length<12)continue;
      capsules.push({name:s.name,a:s.a,b:s.b,radius:percentile(d,.7)});
    }
    const headPoints=buckets.get("head")??[];
    if(headPoints.length>=12){
      const centroid=headPoints.reduce((c,v)=>c.add(v),new THREE.Vector3())
        .multiplyScalar(1/headPoints.length);
      const local=centroid.clone().applyMatrix4(head.bone.matrixWorld.clone().invert());
      capsules.push({name:"head",a:{bone:head.bone,local},b:{bone:head.bone,local},
        radius:percentile(headPoints.map(v=>v.distanceTo(centroid)),.75)});
    }
    this.capsules=capsules;
  }
  /** Capsule names and radii, for diagnostics. */
  get capsuleSummary():readonly {name:string;radius:number}[]{
    return this.capsules.map(c=>({name:c.name,radius:c.radius}));
  }
  private pose(angles:readonly number[],base:readonly THREE.Quaternion[]):void{
    const grouped=new Map<THREE.Bone,THREE.Quaternion>();
    this.dofs.forEach((d,i)=>{
      const r=new THREE.Quaternion().setFromAxisAngle(d.axis,angles[i]!);
      grouped.set(d.bone,(grouped.get(d.bone)??new THREE.Quaternion()).multiply(r));
    });
    const seen=new Set<THREE.Bone>();
    this.dofs.forEach((d,i)=>{
      if(seen.has(d.bone))return;seen.add(d.bone);
      const r=grouped.get(d.bone)!;
      // local = rest * R * rest^-1 * clipLocal : R about the rest-local axis.
      d.bone.quaternion.copy(d.rest).multiply(r).multiply(d.rest.clone().invert())
        .multiply(base[i]!);
    });
    this.shoulder.updateMatrixWorld(true);
  }
  /** World height of the floor; segments are kept above it too (null: off). */
  floorY:number|null=null;
  private penetrations(blade:SegmentSource):number[]{
    const segments=asSegments(blade());
    const floor=this.floorY===null?[]:[Math.max(0,...segments.map(s=>
      (s.radius??BLADE_RADIUS)+MARGIN-(Math.min(s.p.y,s.q.y)-this.floorY!)))];
    return [...floor,...this.capsules.map(c=>{
      const a=c.a.local.clone().applyMatrix4(c.a.bone.matrixWorld);
      const b=c.b.local.clone().applyMatrix4(c.b.bone.matrixWorld);
      let worst=0;
      for(const s of segments){
        if(s.ignore?.includes(c.name))continue;
        worst=Math.max(worst,(s.radius??BLADE_RADIUS)+c.radius+MARGIN-segmentDistance(s.p,s.q,a,b));
      }
      return worst;
    })];
  }
  /** Worst overlap of these segments with the body, without posing anything. */
  worstPenetration(segments:readonly ClearanceSegment[]):number{
    return Math.max(0,...this.penetrations(()=>segments));
  }
  /** A seek or frame step jumps the clip: let the next frame solve fully
   * instead of easing from the previous correction at the per-frame rate. */
  reset():void{this.warm=false;}
  /** Call after the clip pose is applied and before the weapon is updated. */
  apply(blade:SegmentSource):void{
    const started=performance.now();
    const base=this.dofs.map(d=>d.bone.quaternion.clone());
    const sum=(v:readonly number[])=>v.reduce((s,x)=>s+x,0);
    const worst=(v:readonly number[])=>Math.max(0,...v);
    const free=this.penetrations(blade);
    let target=this.angles.map(()=>0);
    this.stats.frames++;
    if(sum(free)>0){
      this.stats.framesPenetrating++;
      this.stats.maxPenetrationBeforeMeters=Math.max(this.stats.maxPenetrationBeforeMeters,worst(free));
      const limits:IKFreedom[]=this.dofs.map(d=>({min:-d.limit,max:d.limit}));
      const start=this.angles.map((a,i)=>THREE.MathUtils.clamp(a,-this.dofs[i]!.limit,this.dofs[i]!.limit));
      const fit=fitConstrainedIK(start,limits,values=>{
        this.pose(values,base);
        return [...this.penetrations(blade).map(x=>x*30),...values.map(v=>v*.04)];
      },14,.25);
      target=[...fit.values];
    }
    const rate=this.warm?RATE:Infinity;
    this.warm=true;
    this.angles=this.angles.map((a,i)=>a+THREE.MathUtils.clamp(target[i]!-a,-rate,rate));
    if(this.angles.some(a=>Math.abs(a)>1e-6)){
      this.pose(this.angles,base);
      if(sum(free)>0)this.stats.framesCorrected++;
    }else this.pose(this.angles,base);
    const after=worst(this.penetrations(blade));
    this.stats.maxPenetrationAfterMeters=Math.max(this.stats.maxPenetrationAfterMeters,after);
    this.stats.lastPenetrationBeforeMeters=worst(free);
    this.stats.lastPenetrationAfterMeters=after;
    const ms=performance.now()-started;
    this.stats.totalMilliseconds+=ms;
    this.stats.maxFrameMilliseconds=Math.max(this.stats.maxFrameMilliseconds,ms);
  }
}
