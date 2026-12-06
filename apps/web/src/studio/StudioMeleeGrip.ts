import * as THREE from "three";
import type {SampledJointV1} from "@trilok/character-core";
import type {AnatomicalMotion,JointFrame} from "../characters/geometry/AnatomicalFK";
import type {StudioHumanModel} from "./StudioHumanModel";
import {HAND_CONTACT_PROFILES} from "./StudioWeaponGrip";

/**
 * Melee hand socket (C6.6 batch 3b): where a handle of a given thickness
 * sits in one hand, and how that hand's fingers close around it, fitted once
 * against the hand's own skin. Everything is in the palm bone's frame:
 * fingers are children of the palm and the samples used are skinned to the
 * palm or the fingers, so the result holds in any arm pose and any clip.
 *
 * Socket frame: origin on the handle axis at the fist's centre; +Y along the
 * handle toward the index finger (the blade or head side of a hammer grip);
 * -X the knuckles' forward (an axe's edge leads with them).
 */
export type MeleeHand="right"|"left";
export type MeleeDigit="thumb"|"index"|"middle"|"ring"|"little";
export const MELEE_DIGITS:readonly MeleeDigit[]=["thumb","index","middle","ring","little"];

export interface MeleeContact {
  /** Closest skin to the handle surface (m): small means touching. */
  readonly gapMeters:number;
  /** Deepest skin inside the handle (m). */
  readonly penetrationMeters:number;
}
export interface MeleeHandSocket {
  readonly hand:MeleeHand;
  readonly radius:number;
  readonly palm:THREE.Bone;
  /** Socket frame in the palm bone's local space. */
  readonly local:THREE.Matrix4;
  /** Hand width (index to little knuckle), m: one fist's span on a handle. */
  readonly widthMeters:number;
  /** Finger rest deltas that close this hand on the handle. */
  readonly fingers:readonly SampledJointV1[];
  /** Fitted contact per digit and the palm. */
  readonly contact:Readonly<Record<MeleeDigit|"palm"|"thenar",MeleeContact>>;
}

/** Touch target: skin this far outside the handle surface (m). */
const TOUCH_METERS=.0008;
/** Skin inside the handle up to this depth is soft-tissue compression. */
const SOFT_METERS=.0015;
/** The handle crosses the palm this far behind the knuckles (hand widths). */
const CREASE_BEHIND_KNUCKLES=.18;
/** Hammer-grip lean of the handle from the knuckle line, toward the heel. */
const LEAN=THREE.MathUtils.degToRad(12);

type Group={readonly bones:ReadonlySet<number>;readonly vertices:readonly number[]};

function jointOf(model:StudioHumanModel,role:string,hand:MeleeHand){
  const j=model.human.spike.graph.joints.find(x=>x.role===role&&
    (role.startsWith("finger_")?x.id.includes("arm["+hand+",0]"):true));
  if(!j)throw new Error("Missing "+role+" ("+hand+") for the melee grip");
  return j;
}
function boneOf(model:StudioHumanModel,role:string,hand:MeleeHand):THREE.Bone{
  const bone=model.human.spike.bones.get(jointOf(model,role,hand).id);
  if(!bone)throw new Error("Unbound "+role+" ("+hand+")");
  return bone;
}

type Finger=Exclude<MeleeDigit,"thumb">;
/** Thumb angles: base opposition and flexion, distal flexion (rad). */
type ThumbAngles=readonly [number,number,number];
/** The C5 sword-handle fist bends, scaled per finger, and a thumb pose. */
function fingerCommands(model:StudioHumanModel,hand:MeleeHand,
  scale:Readonly<Record<Finger,number>>,thumb:ThumbAngles):[string,AnatomicalMotion,number][]{
  const profile=HAND_CONTACT_PROFILES["sword-handle"];
  const out:[string,AnatomicalMotion,number][]=[];
  for(const digit of ["index","middle","ring","little"] as const)
    profile.digits[digit].forEach((angle,i)=>
      out.push([jointOf(model,"finger_"+digit+"_"+i,hand).id,"flexion",angle*scale[digit]]));
  const t0=jointOf(model,"finger_thumb_0",hand).id,t1=jointOf(model,"finger_thumb_1",hand).id;
  out.push([t0,"opposition",thumb[0]]);
  out.push([t0,"flexion",thumb[1]]);
  out.push([t1,"flexion",thumb[2]]);
  return out;
}
/** Rest delta per joint from motion commands, inside each joint's limits. */
function deltas(commands:readonly [string,AnatomicalMotion,number][],
  frames:ReadonlyMap<string,JointFrame>):Map<string,THREE.Quaternion>{
  const byJoint=new Map<string,Map<AnatomicalMotion,number>>();
  for(const [id,motion,radians] of commands){
    const m=byJoint.get(id)??new Map<AnatomicalMotion,number>();
    m.set(motion,radians);byJoint.set(id,m);
  }
  const out=new Map<string,THREE.Quaternion>();
  for(const [id,motions] of byJoint){
    const frame=frames.get(id);
    if(!frame)continue;
    const q=new THREE.Quaternion();
    for(const motion of ["flexion","abduction","opposition","rotation"] as const){
      const radians=motions.get(motion),freedom=frame.freedoms.get(motion);
      if(radians===undefined||!freedom)continue;
      q.multiply(new THREE.Quaternion().setFromAxisAngle(freedom.axis,
        THREE.MathUtils.clamp(radians,freedom.min,freedom.max)));
    }
    out.set(id,q);
  }
  return out;
}

/**
 * Fit a hand to a handle of `radius`, as a hand takes hold: the handle is
 * laid across the open palm at the knuckle crease, then each finger closes
 * from open until its skin touches the handle (a bisection on the C5
 * hilt-fist bend) and the thumb takes the pose that wraps it (a bounded
 * grid). Runs once per prop and hand, never per frame.
 * The hand's bones are restored afterwards.
 */
export function fitMeleeHandSocket(model:StudioHumanModel,
  frames:ReadonlyMap<string,JointFrame>,hand:MeleeHand,radius:number):MeleeHandSocket{
  // Cached per body shape: the fit depends only on the hand's skin.
  const shape=model.human.mesh.geometry.getAttribute("position") as THREE.BufferAttribute;
  const key=hand+"|"+radius+"|"+shape.version;
  const cached=SOCKETS.get(model)?.get(key);
  if(cached)return cached;
  const fitted=fitSocket(model,frames,hand,radius);
  const forModel=SOCKETS.get(model)??new Map<string,MeleeHandSocket>();
  forModel.set(key,fitted);SOCKETS.set(model,forModel);
  return fitted;
}
const SOCKETS=new WeakMap<StudioHumanModel,Map<string,MeleeHandSocket>>();
function fitSocket(model:StudioHumanModel,
  frames:ReadonlyMap<string,JointFrame>,hand:MeleeHand,radius:number):MeleeHandSocket{
  const {mesh,spike}=model.human;
  spike.character.root.updateWorldMatrix(true,true);
  const palm=boneOf(model,"palm_"+hand,hand);
  const wrist=boneOf(model,"wrist_"+hand,hand);
  const digitBones=new Map<MeleeDigit,THREE.Bone[]>(MELEE_DIGITS.map(d=>[d,
    spike.graph.joints.filter(j=>j.role.startsWith("finger_"+d+"_")&&j.id.includes("arm["+hand+",0]"))
      .map(j=>spike.bones.get(j.id)!).filter(Boolean)]));
  const fingerBones=[...digitBones.values()].flat();
  const saved=fingerBones.map(b=>b.quaternion.clone());
  const index=(b:THREE.Bone)=>spike.skeleton.bones.indexOf(b);
  const skinIndex=mesh.geometry.getAttribute("skinIndex");
  const skinWeight=mesh.geometry.getAttribute("skinWeight");
  const group=(bones:readonly THREE.Bone[],min:number):Group=>{
    const set=new Set(bones.map(index));
    const vertices:number[]=[];
    for(let i=0;i<skinIndex.count;i++){
      let influence=0;
      for(let k=0;k<4;k++)if(set.has(skinIndex.getComponent(i,k)))influence+=skinWeight.getComponent(i,k);
      if(influence>=min)vertices.push(i);
    }
    return {bones:set,vertices};
  };
  // The thumb's metacarpal (thumb_0) is the thenar pad: palm, not a wrap.
  const thenar=boneOf(model,"finger_thumb_0",hand);
  const groups=new Map<MeleeDigit|"palm"|"thenar",Group>([
    ...MELEE_DIGITS.map(d=>[d,group(digitBones.get(d)!.filter(b=>b!==thenar),.45)] as const),
    ["palm",group([palm],.75)],["thenar",group([thenar],.35)]]);
  for(const [name,g] of groups)
    if(g.vertices.length<(name==="thenar"?5:20))throw new Error("Too little skin on the "+name+" ("+hand+") for the melee grip");
  const toPalm=new THREE.Matrix4();
  const p=new THREE.Vector3();
  /** Skin points of a group in palm space for the current finger pose. */
  const points=(name:MeleeDigit|"palm"|"thenar"):Float64Array=>{
    palm.updateMatrixWorld(true);
    toPalm.copy(palm.matrixWorld).invert().multiply(mesh.matrixWorld);
    const g=groups.get(name)!;
    const out=new Float64Array(g.vertices.length*3);
    g.vertices.forEach((v,i)=>{
      mesh.getVertexPosition(v,p).applyMatrix4(toPalm);
      out[i*3]=p.x;out[i*3+1]=p.y;out[i*3+2]=p.z;
    });
    return out;
  };
  const frameOf=(bone:THREE.Bone)=>[...frames.values()].find(f=>spike.bones.get(f.jointId)===bone);
  const pose=(scale:Readonly<Record<Finger,number>>,thumb:ThumbAngles)=>{
    const q=deltas(fingerCommands(model,hand,scale,thumb),frames);
    for(const bone of fingerBones){
      const frame=frameOf(bone);
      if(!frame)continue;
      bone.quaternion.copy(frame.rest).multiply(q.get(frame.jointId)??new THREE.Quaternion());
    }
    palm.updateMatrixWorld(true);
  };
  try{
    // Knuckle geometry in palm space with the hand open (rest fingers).
    const scale:Record<Finger,number>={index:0,middle:0,ring:0,little:0};
    let thumb:ThumbAngles=[0,0,0];
    pose(scale,thumb);
    const local=(b:THREE.Bone)=>b.getWorldPosition(new THREE.Vector3())
      .applyMatrix4(palm.matrixWorld.clone().invert());
    const w=local(wrist);
    const middle=local(boneOf(model,"finger_middle_0",hand));
    const indexK=local(boneOf(model,"finger_index_0",hand));
    const little=local(boneOf(model,"finger_little_0",hand));
    const forward=middle.clone().sub(w).normalize();
    const across=indexK.clone().sub(little);
    across.addScaledVector(forward,-across.dot(forward)).normalize();
    const width=indexK.distanceTo(little);
    if(!(width>.012&&width<.2))throw new Error("Unsupported hand for the melee grip");
    // Volar (palm-facing) side: the thumb side of the knuckle plane.
    const normal=across.clone().cross(forward).normalize();
    const thumbBase=local(boneOf(model,"finger_thumb_1",hand));
    if(thumbBase.clone().sub(w).dot(normal)<0)normal.negate();
    const halfSpan=Math.min(width*.75,.06);
    const sets=new Map<MeleeDigit|"palm"|"thenar",Float64Array>();
    const refresh=()=>{for(const name of groups.keys())sets.set(name,points(name));};
    refresh();
    // The handle lies on the palm just behind the knuckle line (the
    // metacarpophalangeal crease), leaning slightly toward the heel of the
    // hand on the little-finger side, as in a hammer grip.
    const knuckles=indexK.clone().add(little).multiplyScalar(.5);
    const crease=knuckles.clone().addScaledVector(forward,-CREASE_BEHIND_KNUCKLES*width);
    let surface=-Infinity;
    const palmPts=sets.get("palm")!;
    for(let i=0;i<palmPts.length;i+=3){
      p.set(palmPts[i]!,palmPts[i+1]!,palmPts[i+2]!).sub(crease);
      if(Math.abs(p.dot(forward))>.012||Math.abs(p.dot(across))>width*.5)continue;
      surface=Math.max(surface,p.dot(normal));
    }
    if(!Number.isFinite(surface))throw new Error("No palm skin under the melee handle ("+hand+")");
    const centre=crease.clone().addScaledVector(normal,surface+radius+TOUCH_METERS);
    const axis=across.clone().applyAxisAngle(normal,LEAN*(hand==="right"?1:-1)).normalize();
    if(axis.dot(across)<0)axis.negate();
    const contactOf=(pts:Float64Array,span:number=halfSpan):{gap:number;pen:number;near:number}=>{
      let gap=Infinity,pen=0,near=0;
      const c=centre,u=axis;
      for(let i=0;i<pts.length;i+=3){
        const dx=pts[i]!-c.x,dy=pts[i+1]!-c.y,dz=pts[i+2]!-c.z;
        const a=dx*u.x+dy*u.y+dz*u.z;
        if(Math.abs(a)>span)continue;
        const radial=Math.sqrt(Math.max(0,dx*dx+dy*dy+dz*dz-a*a));
        near++;
        gap=Math.min(gap,Math.abs(radial-radius));
        pen=Math.max(pen,radius-radial);
      }
      return {gap,pen,near};
    };
    /** Close one finger from open until its skin touches the handle. */
    const fitFinger=(digit:Finger)=>{
      const clearance=(k:number)=>{
        pose({...scale,[digit]:k},thumb);
        const c=contactOf(points(digit));
        if(c.near===0)return Infinity;
        return c.pen>0?-c.pen:c.gap;
      };
      let lo=0,hi=1.7;
      if(clearance(hi)>TOUCH_METERS){scale[digit]=hi;return;}
      if(clearance(lo)<=TOUCH_METERS){scale[digit]=lo;return;}
      for(let i=0;i<16;i++){
        const mid=(lo+hi)/2;
        if(clearance(mid)>TOUCH_METERS)lo=mid;else hi=mid;
      }
      scale[digit]=hi;
    };
    for(const digit of ["index","middle","ring","little"] as const)fitFinger(digit);
    // The thumb wraps the handle opposite the fingers: a bounded grid over
    // its three angles, scored on touching the handle within the fist's own
    // span without entering it or the closed fingers.
    const fingersClosed=["index","middle"].map(d=>points(d as Finger));
    const thumbCost=(t:ThumbAngles)=>{
      pose(scale,t);
      const pts=points("thumb");
      const c=contactOf(pts,Infinity);
      let outside=0;
      for(let i=0;i<pts.length;i+=3){
        const dx=pts[i]!-centre.x,dy=pts[i+1]!-centre.y,dz=pts[i+2]!-centre.z;
        outside=Math.max(outside,Math.abs(dx*axis.x+dy*axis.y+dz*axis.z)-halfSpan);
      }
      let crowd=0;
      for(const f of fingersClosed)for(let i=0;i<pts.length;i+=12)for(let j=0;j<f.length;j+=18){
        const d=Math.hypot(pts[i]!-f[j]!,pts[i+1]!-f[j+1]!,pts[i+2]!-f[j+2]!);
        if(d<.004)crowd=Math.max(crowd,.004-d);
      }
      const clip=Math.max(0,c.pen-SOFT_METERS);
      return (Math.max(0,c.gap-TOUCH_METERS)/.003)**2+30*(clip/.002)**2+
        (Math.max(0,outside)/.01)**2+10*(crowd/.002)**2;
    };
    const f0=frames.get(jointOf(model,"finger_thumb_0",hand).id)!;
    const f1=frames.get(jointOf(model,"finger_thumb_1",hand).id)!;
    const range=(f:JointFrame,m:AnatomicalMotion):[number,number]=>{
      const r=f.freedoms.get(m);return r?[r.min,r.max]:[0,0];
    };
    const ro=range(f0,"opposition"),rf0=range(f0,"flexion"),rf1=range(f1,"flexion");
    let bestThumb:ThumbAngles=thumb,bestCost=Infinity;
    const N=5;
    for(let a=0;a<=N;a++)for(let b=0;b<=N;b++)for(let c=0;c<=N;c++){
      const t:ThumbAngles=[ro[0]+(ro[1]-ro[0])*a/N,rf0[0]+(rf0[1]-rf0[0])*b/N,rf1[0]+(rf1[1]-rf1[0])*c/N];
      const cost=thumbCost(t);
      if(cost<bestCost){bestCost=cost;bestThumb=t;}
    }
    // Refine around the best cell.
    for(const step of [.5/N,.25/N]){
      const t0=bestThumb;
      for(let a=-1;a<=1;a++)for(let b=-1;b<=1;b++)for(let c=-1;c<=1;c++){
        const t:ThumbAngles=[
          THREE.MathUtils.clamp(t0[0]+a*step*(ro[1]-ro[0]),ro[0],ro[1]),
          THREE.MathUtils.clamp(t0[1]+b*step*(rf0[1]-rf0[0]),rf0[0],rf0[1]),
          THREE.MathUtils.clamp(t0[2]+c*step*(rf1[1]-rf1[0]),rf1[0],rf1[1])];
        const cost=thumbCost(t);
        if(cost<bestCost){bestCost=cost;bestThumb=t;}
      }
    }
    thumb=bestThumb;
    pose(scale,thumb);refresh();
    const contact=Object.fromEntries([...sets].map(([name,pts])=>{
      const c=contactOf(pts);
      return [name,{gapMeters:c.near?c.gap:Infinity,penetrationMeters:c.pen}];
    })) as Record<MeleeDigit|"palm"|"thenar",MeleeContact>;
    // Knuckles lead: -X is the hand's forward, square to the handle.
    const lead=forward.clone().addScaledVector(axis,-forward.dot(axis)).normalize();
    const x=lead.clone().negate(),z=x.clone().cross(axis).normalize();
    const frame=new THREE.Matrix4().makeBasis(x,axis,z).setPosition(centre);
    const q=deltas(fingerCommands(model,hand,scale,thumb),frames);
    const fingers:SampledJointV1[]=[...q].map(([jointId,d])=>({jointId,rotation:[d.x,d.y,d.z,d.w] as const}));
    return {hand,radius,palm,local:frame,widthMeters:width,fingers,contact};
  }finally{
    fingerBones.forEach((b,i)=>b.quaternion.copy(saved[i]!));
    palm.updateMatrixWorld(true);
  }
}
