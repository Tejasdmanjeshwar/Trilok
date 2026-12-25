import * as THREE from "three";

/**
 * C6.6 Phase 1: the pose pipeline's layers, as pure functions on rest-delta
 * poses (each joint's rotation relative to its rest; a missing joint is at
 * rest). The actor builds every frame from four layers:
 *
 *   1. locomotion  the legs (and the whole body when nothing else plays);
 *   2. action      a combat clip or the bow's draw, on the whole body or on
 *                  the upper body over the walking legs (a mask);
 *   3. additive    reactions (a flinch, a hit's recoil) and breathing, added
 *                  on top of whatever plays instead of replacing it;
 *   4. procedural  lean, look-at and a recoil kick (ProceduralPose).
 *
 * Every change of what plays is blended from the pose actually shown, with
 * its velocity (Inertializer): a new motion never restarts from a frozen
 * pose or from the idle.
 */
export type Q=readonly [number,number,number,number];
export interface JointSample {readonly jointId:string;readonly rotation?:Q}
const REST:Q=[0,0,0,1];

/** Tunable (Phase 1 review). */
export const POSE_LAYER_CONFIG={
  /** Inertial blend lengths (s): how long a change of motion takes to
   * settle from the pose shown. */
  inertia:{default:.22,player:.14,hit:.1,idle:.3,aim:.16,locomotion:.2,
    /** The legs and pelvis settle within this (s), whatever the transition:
     * planted feet glide for as long as the legs blend. Owner (19 Dec:
     * "transitions snap, legs shaky"): 0.06 s closed a leg's whole offset
     * in about 4 frames, a snap; planted feet are now held through the
     * blend by the foot locks (standing and clip), so the legs blend over a
     * believable time like the rest of the body. */
    legs:.18,
    /** A leg joint further off than this many rad per second of its blend
     * takes longer: a kick cut short by a hit came down 0.8 m in one frame. */
    legsRate:8,
    /** Into or out of a mirrored swing the feet trade places (about 0.65 m):
     * at `legs` they did it in under 0.1 s, a snap. */
    legsSwitch:.34,
    /** 6d stage C (owner: legs stopped dead): into the idle, where the
     * standing foot lock holds planted feet, the legs settle over this
     * instead of `legs`. */
    legsIntoIdle:.18,
    /** Owner (19 Dec, "animation flips in a frame"): a jump in the target
     * pose itself that no transition asked for (measured: the pelvis turned
     * 1.59 rad between two frames, the frame after a hit or aim transition
     * was captured, when the stance turn arrived) is inertialized on its own
     * frame: a joint whose target leaves its own motion's path by more than
     * `minRad` in one frame starts a blend of `seconds`. */
    auto:{minRad:.35,seconds:.16},
    /** The fastest a blend may carry on toward its target (rad/s). */
    maxApproachSpeed:8},
  /** The action's upper-body mask comes in over the walking legs with the
   * ground speed (weight per m/s); its jumps are blended inertially. */
  mask:{speedGain:1.5},
  /** Upper-body mask weights by joint role (others in the mask: 1). The
   * waist takes part of the action so the seam doesn't show. */
  maskFeather:{spine_lower:.7} as Record<string,number>,
  /** The bow's side-on hip turn over walking legs is shared along the
   * spine (true) instead of put in the waist joint alone (false). */
  hipTurnChain:true,
  /** Drawing on the move, the hips keep the draw's side-on stance and the
   * legs walk in the hips' own frame (strafing away from the draw hand is
   * a walk forward or back for the legs) instead of the walking hips
   * facing the target and the spine twisting ~180 deg back to the stance
   * (owner, 13 Dec: the waist collapsed strafing opposite the draw hand). */
  aimStanceLegs:true,
  /** Standing to walking and back: a change of the locomotion's weight
   * over the idle larger than this in one frame is blended inertially
   * (over `inertia.locomotion`). */
  locomotionJump:.12,
  /** A clip whose clock jumped ahead (the hit-stop held the body while the
   * combat's clock ran on) catches up at this many times real speed, not
   * in one frame; jumps longer than `catchUpMaxMs` are taken at once. */
  catchUpRate:2.5,catchUpMaxMs:1500,
  /** A solver's correction on top of the layers (the two-hand grip) may
   * change at most this fast (rad/s): a solve that gives up or finds a new
   * answer in one frame eases over a few. */
  correctionRate:14,
  /** The shortest an inertial blend is cut to (s) when the pose shown was
   * already moving toward the new one. */
  minInertiaSeconds:.12,
};

const qa=new THREE.Quaternion(),qb=new THREE.Quaternion(),qc=new THREE.Quaternion();
const tuple=(q:THREE.Quaternion):Q=>[q.x,q.y,q.z,q.w];

function byId(pose:readonly JointSample[]):Map<string,Q>{
  return new Map(pose.map(s=>[s.jointId,s.rotation??REST]));
}

/**
 * Layer 2: `overlay` on the joints of `mask` (each by its weight times
 * `weight`) over `base`; the others keep `base`. Joints only in the overlay
 * are blended from rest.
 */
export function maskedBlend(base:readonly JointSample[],overlay:readonly JointSample[],
  mask:ReadonlyMap<string,number>,weight:number):JointSample[]{
  if(weight<=0)return [...base];
  const top=byId(overlay);
  const out:JointSample[]=[];
  const seen=new Set<string>();
  for(const s of base){
    seen.add(s.jointId);
    const m=(mask.get(s.jointId)??0)*weight;
    const o=top.get(s.jointId);
    if(m<=0||!o){out.push(s);continue;}
    qa.set(...(s.rotation??REST));qb.set(...o);
    out.push({jointId:s.jointId,rotation:tuple(qa.slerp(qb,Math.min(1,m)))});
  }
  for(const [id,o] of top){
    if(seen.has(id))continue;
    const m=(mask.get(id)??0)*weight;
    if(m<=0)continue;
    qa.set(...REST);qb.set(...o);
    out.push({jointId:id,rotation:tuple(qa.slerp(qb,Math.min(1,m)))});
  }
  return out;
}

/**
 * An action masked over walking legs keeps the action's hip turn: the
 * yaw (about the up axis of the hips' parent, +Y) between the hips shown
 * and the action's own hips is put into the lower spine, so the upper body
 * faces where the action's does (an archer's side-on draw over a walk:
 * without it the bow arm, and the arrow, pointed ~90 deg off). `weight`
 * scales it (the mask's weight over the walk).
 */
export function carryHipTurn(pose:readonly JointSample[],action:readonly JointSample[],
  hipsId:string,spineId:string,weight:number):JointSample[]{
  if(weight<=0)return [...pose];
  const shown=byId(pose),own=byId(action);
  const pt=shown.get(hipsId),pc=own.get(hipsId),sp=shown.get(spineId);
  if(!pt||!pc||!sp)return [...pose];
  // In the hips' parent: D = Pc * Pt^-1; its twist about +Y.
  const t=new THREE.Quaternion(...pt),c=new THREE.Quaternion(...pc);
  const d=c.clone().multiply(t.clone().invert());
  const twist=new THREE.Quaternion(0,d.y,0,d.w);
  if(twist.lengthSq()<1e-12)return [...pose];
  twist.normalize();
  twist.slerp(new THREE.Quaternion(),1-Math.min(1,weight));
  // Spine' = Pt^-1 * T * Pt * Spine: the upper body turns by T about up.
  const out=t.clone().invert().multiply(twist).multiply(t).multiply(new THREE.Quaternion(...sp)).normalize();
  return pose.map(s=>s.jointId===spineId?{jointId:spineId,rotation:tuple(out)}:s);
}

/** The turn of `rotation` from `rest` about the parent's up axis (rad, -pi..pi). */
export function hipYaw(rotation:Readonly<Q>,rest:Readonly<Q>):number{
  const d=new THREE.Quaternion(...rotation).multiply(new THREE.Quaternion(...rest).invert());
  let a=2*Math.atan2(d.y,d.w);
  if(a>Math.PI)a-=2*Math.PI;else if(a<=-Math.PI)a+=2*Math.PI;
  return a;
}
/** The pose with its hips (and so the legs under them) turned `yaw` rad
 * about the parent's up axis. */
export function turnHips(pose:readonly JointSample[],hipsId:string,yaw:number):JointSample[]{
  if(!yaw)return [...pose];
  const r=new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),yaw);
  return pose.map(s=>s.jointId===hipsId&&s.rotation?{jointId:hipsId,rotation:tuple(r.clone().multiply(new THREE.Quaternion(...s.rotation)).normalize())}:s);
}
/** A ground velocity (forward, left) in the frame of hips turned `yaw` rad
 * to the left: what the legs walk, for the body to travel the same way. */
export function travelInTurnedHips(forward:number,left:number,yaw:number):{forward:number;left:number}{
  const c=Math.cos(yaw),s=Math.sin(yaw);
  return {forward:forward*c+left*s,left:left*c-forward*s};
}

/**
 * The same hip turn spread up the spine (owner, 13 Dec: the archer's hips
 * deformed while aiming on the move). carryHipTurn puts the whole turn of
 * the aiming stance (side-on, ~70-90 deg) into the one joint above the
 * pelvis, which crushes the skin at the waist. Here each joint of `chain`
 * (spine_lower up to the chest, in order) takes an equal share, turned
 * about the same up axis (the hips' parent frame), so the upper body ends
 * facing the same way and no single joint twists more than its share.
 */
export function carryHipTurnChain(pose:readonly JointSample[],action:readonly JointSample[],
  hipsId:string,chain:readonly string[],weight:number):JointSample[]{
  if(weight<=0||!chain.length)return [...pose];
  const shown=byId(pose),own=byId(action);
  const pt=shown.get(hipsId),pc=own.get(hipsId);
  if(!pt||!pc)return [...pose];
  const t=new THREE.Quaternion(...pt),c=new THREE.Quaternion(...pc);
  const d=c.clone().multiply(t.clone().invert());
  const twist=new THREE.Quaternion(0,d.y,0,d.w);
  if(twist.lengthSq()<1e-12)return [...pose];
  twist.normalize();
  twist.slerp(new THREE.Quaternion(),1-Math.min(1,weight));
  const share=new THREE.Quaternion().slerp(twist,1/chain.length);
  const out=new Map<string,Q>();
  // C: the hips' parent frame to the current joint's parent frame.
  const cum=t.clone();
  for(const id of chain){
    const j=shown.get(id);
    if(!j)return [...pose];
    const q=new THREE.Quaternion(...j);
    const turned=cum.clone().invert().multiply(share).multiply(cum).multiply(q).normalize();
    out.set(id,tuple(turned));
    cum.multiply(turned);
  }
  return pose.map(s=>out.has(s.jointId)?{jointId:s.jointId,rotation:out.get(s.jointId)!}:s);
}

/** Physics stage 2 (aim solve): the spine chain turned `yaw` rad about the
 * hips' up axis in all, shared evenly along it (the hips and legs stay). */
export function turnChain(pose:readonly JointSample[],hipsId:string,chain:readonly string[],
  /** About the vertical (rad), or any turn in the body's frame. */
  turn:number|THREE.Quaternion):JointSample[]{
  if(!turn||!chain.length)return [...pose];
  const shown=byId(pose),pt=shown.get(hipsId);
  if(!pt)return [...pose];
  const share=typeof turn==="number"?new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,1,0),turn/chain.length):
    new THREE.Quaternion().slerp(turn,1/chain.length);
  const out=new Map<string,Q>();
  const cum=new THREE.Quaternion(...pt);
  for(const id of chain){
    const j=shown.get(id);
    if(!j)return [...pose];
    const turned=cum.clone().invert().multiply(share).multiply(cum).multiply(new THREE.Quaternion(...j)).normalize();
    out.set(id,tuple(turned));
    cum.multiply(turned);
  }
  return pose.map(s=>out.has(s.jointId)?{jointId:s.jointId,rotation:out.get(s.jointId)!}:s);
}

/** The arms hang as `guard` holds them, however far the trunk under them is
 * bent: each of `limbs` (a joint, by the joints from the hips down to it)
 * keeps the direction it has there. (Kept on the trunk, a fighter folded over
 * its wound put its bow hand between its thighs.) */
export function hangAs(pose:readonly JointSample[],guard:readonly JointSample[],limbs:readonly (readonly string[])[]):JointSample[]{
  const shown=byId(pose),want=byId(guard),out=new Map<string,Q>();
  const along=(m:ReturnType<typeof byId>,chain:readonly string[])=>
    chain.reduce((q,id)=>q.multiply(new THREE.Quaternion(...(m.get(id)??REST))),new THREE.Quaternion());
  for(const chain of limbs)
    if(chain.length)out.set(chain.at(-1)!,tuple(along(shown,chain.slice(0,-1)).invert().multiply(along(want,chain)).normalize()));
  return pose.map(s=>out.has(s.jointId)?{jointId:s.jointId,rotation:out.get(s.jointId)!}:s);
}

/**
 * Layer 3: an additive pose. The clip's change from its own reference pose
 * (ref^-1 * clip, in each joint's frame) is added on top of `base`, scaled
 * by `weight` and by the joint's mask weight (all joints if no mask): a
 * flinch plays over an attack, a walk or a guard alike.
 */
export function additive(base:readonly JointSample[],clip:readonly JointSample[],ref:readonly JointSample[],
  weight:number,mask?:ReadonlyMap<string,number>):JointSample[]{
  if(weight<=0)return [...base];
  const c=byId(clip),r=byId(ref);
  const id=new THREE.Quaternion();
  return base.map(s=>{
    const m=(mask?mask.get(s.jointId)??0:1)*weight;
    const cq=c.get(s.jointId);
    if(m<=0||!cq)return s;
    qa.set(...(r.get(s.jointId)??REST)).invert();
    qb.set(...cq);
    qc.copy(qa).multiply(qb);                // delta = ref^-1 * clip
    id.set(0,0,0,1).slerp(qc,Math.min(1,m));
    qa.set(...(s.rotation??REST)).multiply(id); // base * delta
    return {jointId:s.jointId,rotation:tuple(qa.normalize())};
  });
}

/**
 * A swing (or a draw, a step) broken by a blow (owner, 25 Dec: struck while
 * kneeling into a cut, the next frame stood in the hurt pose). As fighters
 * in the big action games: it is not swapped for the reaction. What was
 * playing carries on under it with its momentum running out over
 * `runOutSeconds`, the blow is added on the torso from its first frame, and
 * the body comes round into the reaction no faster than a limb may turn:
 * the further it was from it (a kneel, a lunge), the longer it takes.
 */
export const BROKEN_OFF={runOutSeconds:.16,radPerSecond:4.5,legs:[.18,.65],upper:[.26,.65]} as const;
export interface BrokenOff{seconds:number;rate:number;age:number;
  /** The reaction's first pose; how long each part takes to come round (s). */
  first?:readonly JointSample[];over?:{legs:number;upper:number}}
/** One frame of it: `sample` is the broken motion at its own time. Null
 * once the reaction has the body. */
export function breakOff(b:BrokenOff,dt:number,sample:(seconds:number)=>readonly JointSample[],reaction:readonly JointSample[],
  legs:ReadonlySet<string>,torso:ReadonlyMap<string,number>):JointSample[]|null{
  const c=BROKEN_OFF;
  b.age+=dt;b.seconds+=dt*b.rate*Math.exp(-b.age/c.runOutSeconds);
  const from=sample(b.seconds);
  b.first??=reaction;
  if(!b.over){
    const to=byId(reaction),far={legs:0,upper:0};
    for(const {jointId,rotation} of from){
      const q=to.get(jointId),part=legs.has(jointId)?"legs":"upper";
      if(q)far[part]=Math.max(far[part],quatAngle4(rotation??REST,q));
    }
    const over=(rad:number,[min,max]:readonly [number,number])=>Math.min(max,Math.max(min,rad/c.radPerSecond));
    b.over={legs:over(far.legs,c.legs),upper:over(far.upper,c.upper)};
  }
  if(b.age>=Math.max(b.over.legs,b.over.upper))return null;
  const struck=additive(from,reaction,b.first,1,torso),k=(s:number)=>THREE.MathUtils.smoothstep(b.age/s,0,1);
  const [kl,ku]=[k(b.over.legs),k(b.over.upper)];
  return maskedBlend(struck,reaction,new Map([...from,...reaction].map(j=>[j.jointId,legs.has(j.jointId)?kl:ku])),1);
}

/** A feathered mask from joint ids and their roles. */
export function featheredMask(ids:Iterable<string>,roleOf:(id:string)=>string|undefined,
  feather:Readonly<Record<string,number>>=POSE_LAYER_CONFIG.maskFeather):Map<string,number>{
  const out=new Map<string,number>();
  for(const id of ids){const role=roleOf(id);out.set(id,role!==undefined&&feather[role]!==undefined?feather[role]!:1);}
  return out;
}

/**
 * Bollo's inertialization, per joint: at a transition, the difference
 * between the pose shown and the new target (an offset rotation) and how
 * fast the shown pose was moving are kept, and the offset decays to zero on
 * a quintic curve that starts at that velocity and ends at rest. The new
 * motion is visible from its first frame (the target moves under the
 * offset) and nothing snaps, even when a transition cuts another short.
 */
export function inertialDecay(x0:number,v0:number,blendSeconds:number,t:number):number{
  if(x0<=1e-6)return 0;
  // Never moving away faster than this (rad/s); toward the target, the
  // blend is shortened so the curve does not overshoot. Owner (19 Dec,
  // "animation flips in a frame"): toward the target it is bounded too. A
  // blend restarted inside another took that blend's own speed (measured
  // 30-60 rad/s on the pelvis as a hit cut an aim), and the curve, held to
  // its minimum length, ran past the target and back: a 56 deg pelvis jump
  // in one frame and the legs flapping.
  const v=Math.max(-POSE_LAYER_CONFIG.inertia.maxApproachSpeed,Math.min(v0,4));
  let t1=blendSeconds;
  // (Never under POSE_LAYER_CONFIG.minInertiaSeconds: a big offset closed
  // in two or three frames is itself a pop.)
  if(v<0)t1=Math.max(Math.min(blendSeconds,POSE_LAYER_CONFIG.minInertiaSeconds),Math.min(t1,-5*x0/v));
  if(t>=t1)return 0;
  const t2=t1*t1,t3=t2*t1,t4=t3*t1,t5=t4*t1;
  const a0=(-8*v*t1-20*x0)/t2;
  const A=-(a0*t2+6*v*t1+12*x0)/(2*t5);
  const B=(3*a0*t2+16*v*t1+30*x0)/(2*t4);
  const C=-(3*a0*t2+12*v*t1+20*x0)/(2*t3);
  return A*t**5+B*t**4+C*t**3+a0/2*t*t+v*t+x0;
}

interface Offset {axis:THREE.Vector3;x0:number;v0:number;length:number}
const quatAngle4=(a:Q,b:Q):number=>2*Math.acos(Math.min(1,Math.abs(a[0]*b[0]+a[1]*b[1]+a[2]*b[2]+a[3]*b[3])));
export class Inertializer {
  /** `frozen`: the pre-Phase 1 blend (from a still copy of the last pose,
   * linearly), kept for `?poseLayers=off` comparisons. */
  constructor(private readonly mode:"inertial"|"frozen"="inertial"){}
  private frozen:Map<string,Q>|null=null;
  private last=new Map<string,Q>();
  private before=new Map<string,Q>();
  private lastDt=0;
  private offsets=new Map<string,Offset>();
  private elapsed=0;
  private length=0;
  private pending:number|null=null;
  /** Joints that settle faster (the legs and pelvis: planted feet glide
   * while the legs blend), and over how long (s). */
  private fast:ReadonlySet<string>=new Set();
  private fastSeconds=0;
  setFastJoints(ids:Iterable<string>,seconds:number):void{this.fast=new Set(ids);this.fastSeconds=seconds;}
  /** The next frame starts a transition settling over `seconds`. (Legs
   * cut at once instead, tried: idle slide 2.6% but 2.6 pops an exchange.) */
  transition(seconds:number,legsSeconds?:number):void{
    this.pending=this.pending===null?seconds:Math.min(this.pending,seconds);
    if(legsSeconds!==undefined)this.pendingFast=Math.max(this.pendingFast??0,legsSeconds);
  }
  /** This transition's settle for the fast joints, if not the usual. */
  private pendingFast:number|null=null;
  /** Review: one-frame jumps over 1 rad in the output, with why. */
  debug:Record<string,unknown>[]|null=null;
  private lastTarget=new Map<string,Q>();
  private prevTarget=new Map<string,Q>();
  private justCaptured=false;
  /** Review: blends started by a target jump no transition announced. */
  autoCaptures=0;
  /** Forget the pose shown (a new body): the next frame is taken as is. */
  reset():void{this.last.clear();this.before.clear();this.offsets.clear();this.pending=null;this.pendingFast=null;
    this.lastTarget.clear();this.prevTarget.clear();}
  /** The pose shown was put there by something else (a ragdoll): the next
   * frame blends out of it, over `seconds`, from rest. */
  adopt(pose:readonly JointSample[],seconds:number):void{
    this.reset();
    for(const {jointId,rotation} of pose){const q=rotation??REST;this.last.set(jointId,q);this.before.set(jointId,q);}
    this.pending=seconds;
  }
  /** Is an offset still decaying? */
  get blending():boolean{return this.mode==="frozen"?this.frozen!==null:this.offsets.size>0&&this.elapsed<this.length;}
  /** Are the fast joints (the legs) still settling? */
  get legsBlending():boolean{
    if(this.mode==="frozen")return this.frozen!==null;
    for(const [id,o] of this.offsets)if(this.fast.has(id)&&this.elapsed<o.length)return true;
    return false;
  }
  /** The frame's target pose in, the pose to show out. */
  step(target:readonly JointSample[],dt:number):JointSample[]{
    // The transition's first frame is already one step along its curve:
    // the pose never holds still for a frame (that reads as a hitch).
    if(this.mode==="frozen")return this.stepFrozen(target,dt);
    // Auto: a jump in the target that no transition announced: the joint
    // leaves the path its own motion was on (the last frame's rotation
    // carried on) by more than `minRad` in one frame. A fast but steady
    // swing stays on its path and is left alone.
    if(this.pending===null&&this.mode==="inertial"&&this.last.size){
      const a=POSE_LAYER_CONFIG.inertia.auto;
      for(const {jointId,rotation} of target){
        const was=this.lastTarget.get(jointId);
        if(!was)continue;
        const before=this.prevTarget.get(jointId);
        let expected:Q=was;
        if(before){
          // step = was * before^-1; expected = step * was.
          qa.set(...was);qb.set(...before).invert();
          const step=qa.clone().multiply(qb);
          expected=tuple(step.multiply(qa).normalize());
        }
        // (The frame after a blend starts, a target that stays where the change
        // put it is no second jump: read as one, it cut the blend short.)
        if(quatAngle4(expected,rotation??REST)>a.minRad&&!(this.justCaptured&&quatAngle4(was,rotation??REST)<=a.minRad)){
          this.pending=Math.max(a.seconds,this.length-this.elapsed);
          this.autoCaptures++;
          break;
        }
      }
    }
    const captured=this.pending!==null;
    if(this.pending!==null){
      this.capture(target,this.pending,this.pendingFast??(this.fastSeconds>0?Math.min(this.pending,this.fastSeconds):this.pending));
      this.pending=null;this.pendingFast=null;
    }
    this.elapsed+=dt;
    let out:JointSample[]=[...target];
    if(this.offsets.size&&this.elapsed<this.length){
      const t=byId(target);
      const q=new THREE.Quaternion();
      const ids=new Set([...t.keys(),...this.offsets.keys()]);
      out=[...ids].map(id=>{
        const base=t.get(id)??REST;
        const o=this.offsets.get(id);
        if(!o)return {jointId:id,rotation:base};
        const angle=inertialDecay(o.x0,o.v0,o.length,this.elapsed);
        if(angle===0)return {jointId:id,rotation:base};
        q.setFromAxisAngle(o.axis,angle);
        qa.set(...base);
        return {jointId:id,rotation:tuple(q.multiply(qa).normalize())};
      });
    }else this.offsets.clear();
    const tNow=byId(target);
    if(this.debug){
      const o=byId(out);
      for(const [id,q] of o){
        const prev=this.last.get(id);if(!prev)continue;
        const jump=quatAngle4(prev,q);
        if(jump>.6){
          const off=this.offsets.get(id),pt=this.lastTarget.get(id);
          this.debug.push({id,jump:+jump.toFixed(2),captured,inTarget:tNow.has(id),targetJump:pt&&tNow.get(id)?+quatAngle4(pt,tNow.get(id)!).toFixed(2):-1,
            x0:off?+off.x0.toFixed(2):0,v0:off?+off.v0.toFixed(2):0,len:off?off.length:0,elapsed:+this.elapsed.toFixed(3)});
          if(this.debug.length>60)this.debug.shift();
        }
      }
    }
    this.prevTarget=this.lastTarget;this.justCaptured=captured;
    this.lastTarget=tNow;
    this.before=this.last;this.lastDt=dt;
    this.last=byId(out);
    return out;
  }
  private stepFrozen(target:readonly JointSample[],dt:number):JointSample[]{
    if(this.pending!==null){this.frozen=this.last.size?new Map(this.last):null;this.elapsed=0;this.length=this.pending;this.pending=null;}
    let out:JointSample[]=[...target];
    if(this.frozen&&this.elapsed<this.length){
      this.elapsed+=dt;
      const k=Math.min(1,this.elapsed/this.length);
      const t=byId(target);
      const ids=new Set([...t.keys(),...this.frozen.keys()]);
      out=[...ids].map(id=>{
        qa.set(...(this.frozen!.get(id)??REST));qb.set(...(t.get(id)??REST));
        return {jointId:id,rotation:tuple(qa.slerp(qb,k))};
      });
    }else this.frozen=null;
    this.last=byId(out);
    return out;
  }
  private capture(target:readonly JointSample[],seconds:number,fastSeconds:number):void{
    this.offsets.clear();this.elapsed=0;this.length=this.fast.size?Math.max(seconds,fastSeconds):seconds;
    // (step() advances `elapsed` by the frame right after this.)
    if(!this.last.size)return;
    const t=byId(target);
    const ids=new Set([...t.keys(),...this.last.keys()]);
    const off=new THREE.Quaternion(),vel=new THREE.Quaternion(),axis=new THREE.Vector3(),w=new THREE.Vector3();
    for(const id of ids){
      const shown=this.last.get(id)??REST;
      qa.set(...shown);qb.set(...(t.get(id)??REST)).invert();
      off.copy(qa).multiply(qb).normalize();   // shown = off * target
      if(off.w<0)off.set(-off.x,-off.y,-off.z,-off.w);
      const x0=2*Math.acos(Math.min(1,off.w));
      if(x0<1e-4)continue;
      const s=Math.sqrt(Math.max(0,1-off.w*off.w));
      axis.set(off.x/s,off.y/s,off.z/s);
      // The shown pose's own angular velocity (left delta, as the offset).
      let v0=0;
      const prev=this.before.get(id);
      if(prev&&this.lastDt>0){
        qb.set(...prev).invert();
        vel.copy(qa).multiply(qb).normalize();
        if(vel.w<0)vel.set(-vel.x,-vel.y,-vel.z,-vel.w);
        const angle=2*Math.acos(Math.min(1,vel.w));
        const vs=Math.sqrt(Math.max(0,1-vel.w*vel.w));
        if(vs>1e-6){w.set(vel.x/vs,vel.y/vs,vel.z/vs).multiplyScalar(angle/this.lastDt);v0=w.dot(axis);}
      }
      const length=this.fast.has(id)?Math.max(fastSeconds,x0/POSE_LAYER_CONFIG.inertia.legsRate):seconds;
      this.length=Math.max(this.length,length);
      this.offsets.set(id,{axis:axis.clone(),x0,v0,length});
    }
  }
}

/** A world-space rotation applied to a bone whose world rotation at its
 * rest delta is `frame` (parent world * rest): the rest-delta change that
 * gives it (frame^-1 * C * frame), applied before the joint's own delta. */
export function worldToDelta(delta:Q,frame:THREE.Quaternion,world:THREE.Quaternion,out=new THREE.Quaternion()):Q{
  qa.copy(frame).invert();
  out.copy(qa).multiply(world).multiply(frame);
  qb.set(...delta);
  out.multiply(qb).normalize();
  return tuple(out);
}

/**
 * A solver's correction (solved = correction * layered, per joint) whose
 * change is rate limited: a continuous solve passes through, one that snaps
 * (gives up, or jumps to another answer) eases over a few frames.
 */
export class CorrectionLimiter {
  private shown=new Map<string,THREE.Quaternion>();
  /** Frames stepped, and frames where the limit held a correction back
   * (the off hand lagged its solve). */
  frames=0;limitedFrames=0;
  reset():void{this.shown.clear();}
  /** A correction is still shown (easing out). */
  get active():boolean{return this.shown.size>0;}
  step(layered:readonly JointSample[],solved:readonly JointSample[]|undefined,dt:number,
    rate:number=POSE_LAYER_CONFIG.correctionRate):JointSample[]{
    const base=byId(layered);
    const want=new Map<string,THREE.Quaternion>();
    if(solved)for(const s of solved){
      const b=base.get(s.jointId)??REST;
      qa.set(...(s.rotation??REST));qb.set(...b).invert();
      const c=qa.clone().multiply(qb).normalize();
      if(c.w<0)c.set(-c.x,-c.y,-c.z,-c.w);
      if(c.w<1-1e-9)want.set(s.jointId,c);
    }
    const max=Math.max(0,rate*dt);
    const ids=new Set([...want.keys(),...this.shown.keys()]);
    const next=new Map<string,THREE.Quaternion>();
    let limited=false;
    for(const id of ids){
      const target=want.get(id)??new THREE.Quaternion();
      const prev=this.shown.get(id)??new THREE.Quaternion();
      const angle=prev.angleTo(target);
      const q=angle<=max||angle<1e-6?target.clone():prev.clone().slerp(target,max/angle);
      if(angle>max+1e-4)limited=true;
      if(q.w<1-1e-9)next.set(id,q);
    }
    this.shown=next;
    this.frames++;if(limited)this.limitedFrames++;
    if(!next.size)return [...layered];
    const out=layered.map(s=>{
      const c=next.get(s.jointId);
      if(!c)return s;
      qa.copy(c).multiply(qb.set(...(s.rotation??REST)));
      return {jointId:s.jointId,rotation:tuple(qa.normalize())};
    });
    for(const [id,c] of next)if(!base.has(id))out.push({jointId:id,rotation:tuple(c)});
    return out;
  }
}

/** A joint something outside the pose turned: `pose` as posed this frame
 * (null: it was not touched in it), `off` the turn off it still shown. */
export interface HeldOff{pose:THREE.Quaternion|null;off:THREE.Quaternion}
/** `seconds`: how long a joint let go takes to come back to its pose (one
 * e-fold); `rate`: how fast it is pushed beyond what stops it (rad/s). */
export const HELD_OFF={seconds:.05,rate:12};
/** What holds a joint can stop it dead (`turned`: its pose's own turn this frame) and
 * push it on at `rate`: a blade that had crossed the other body was put on
 * its far side in one frame (1 m at the wrist, measured). Let go, it eases
 * back. True once it is back on its pose. */
export function easeHeldOff(joint:THREE.Quaternion,h:HeldOff,seconds:number,turned:number):boolean{
  const posed=h.pose??joint.clone(),want=joint.clone().multiply(posed.clone().invert()).normalize();
  const turn=(q:THREE.Quaternion)=>2*Math.acos(Math.min(1,Math.abs(q.w)));
  const dt=Math.max(0,seconds),apart=h.off.angleTo(want);
  let share=turn(want)<turn(h.off)?1-Math.exp(-dt/HELD_OFF.seconds):1;
  if(apart>1e-6)share=Math.min(share,(turned+HELD_OFF.rate*dt)/apart);
  want.copy(h.off.clone().slerp(want,share));
  h.off.copy(want);
  joint.copy(want).multiply(posed).normalize();
  return !h.pose&&turn(want)<.002;
}

/**
 * Phase 1: source-clip jerks. Some retargeted clips have an isolated sample
 * where a joint jumps (one segment several times faster than the segments
 * either side: 8.6 rad/s between 3.2 and 2.6 in Dodge Back's hip, 1.6x at
 * play rate). Each such jump is spread over three segments (the two
 * samples around it moved along the path), so it plays as a fast move, not
 * a snap. Returns the repaired tracks' values and how many were repaired.
 */
export const CLIP_DESPIKE_CONFIG={minSpeed:6,ratio:2.5};
/** The rules the Lab repairs clips with, in turn: isolated jumps, and fast
 * ones that are 1.6x their neighbours (Dodge Back's elbow: 17 rad/s between
 * 9.8 and 6.7, a snap at 60 fps). 255 clips: 84 touched, 0.05% of samples. */
export const CLIP_DESPIKE_RULES=[CLIP_DESPIKE_CONFIG,{minSpeed:10,ratio:1.6}];
export function despikeRotations(times:readonly number[],values:readonly Q[],
  config=CLIP_DESPIKE_CONFIG):{values:Q[];repaired:number}{
  const out=values.map(v=>[...v] as unknown as Q);
  let repaired=0;
  const angle=(a:Q,b:Q)=>2*Math.acos(Math.min(1,Math.abs(a[0]*b[0]+a[1]*b[1]+a[2]*b[2]+a[3]*b[3])));
  const speed=(i:number)=>angle(out[i-1]!,out[i]!)/Math.max(1e-4,times[i]!-times[i-1]!);
  // Segment i runs from sample i-1 to i; it needs a segment on each side
  // and a sample before and after to spread into.
  for(let i=2;i<out.length-1;i++){
    const s=speed(i),before=speed(i-1),after=speed(i+1);
    if(s<config.minSpeed||s<config.ratio*Math.max(before,after))continue;
    const a=new THREE.Quaternion(...out[i-2]!),b=new THREE.Quaternion(...out[i+1]!);
    const t0=times[i-2]!,span=times[i+1]!-t0;
    if(!(span>0))continue;
    const p=a.clone().slerp(b,(times[i-1]!-t0)/span),q=a.clone().slerp(b,(times[i]!-t0)/span);
    out[i-1]=tuple(p);out[i]=tuple(q);
    repaired++;
  }
  return {values:out,repaired};
}

/**
 * Owner (19 Dec: "legs flapping, transitions snap"): the leg solvers that
 * run after the blend (the foot lock, the ground IK) wrote their answer
 * straight onto the bones. Their answer jumps whenever a decision changes
 * (a foot is anchored or let go, it pivots from heel to ball, a step
 * starts, a plant is detected), and the knee jumped with it. Measured over
 * 20 s: legs out of the blend 0.00% snapping joint-frames, as drawn 2.69%
 * (the foot lock 2.01 of it, the ground IK the rest).
 *
 * The usual answer (post-IK inertialization): a joint whose solved
 * rotation leaves its own constant-velocity path by more than `minRad` in
 * one frame keeps the path it was on, and the difference decays to the new
 * answer over `seconds` (the same quintic as the transitions). A smoothly
 * moving answer, a planted foot held while the body travels, passes as is,
 * so nothing slides that was held; a leg whose foot the lock holds is
 * never smoothed (smoothed, held feet slid: walking 0.20 -> 0.57 m/s).
 */
export const SOLVER_SMOOTHING={enabled:true,minRad:.15,seconds:.12,
  /** A held foot's leg finishes a correction still easing out within this (s). */
  heldSeconds:.05};
interface SmoothedJoint {inPrev:THREE.Quaternion;inLast:THREE.Quaternion;outPrev:THREE.Quaternion;outLast:THREE.Quaternion;
  axis:THREE.Vector3;x0:number;t:number;len:number}
export class SolverSmoother {
  private joints=new Map<string,SmoothedJoint>();
  /** Review: jumps taken over. */
  captures=0;
  reset():void{this.joints.clear();}
  /** The joint's solved rotation in, the rotation to show out (in place). */
  step(id:string,q:THREE.Quaternion,dt:number,c=SOLVER_SMOOTHING,
    /** The solver's answer is exact this frame (a held foot): shown as is. */
    exact=false):void{
    const s=this.joints.get(id);
    if(!s){this.joints.set(id,{inPrev:q.clone(),inLast:q.clone(),outPrev:q.clone(),outLast:q.clone(),
      axis:new THREE.Vector3(1,0,0),x0:0,t:0,len:c.seconds});return;}
    const input=q.clone();
    if(exact){
      // Held: no new jump is taken over (the foot must stay on its anchor),
      // but one still easing out finishes within `heldSeconds` instead of
      // being dropped (dropped, the knee jumped up to 16 deg in the frame a
      // walking foot was caught: measured in game).
      let out=input;
      if(s.x0>0){
        const left=s.len-s.t;
        if(left>c.heldSeconds){
          const a=inertialDecay(s.x0,0,s.len,s.t);
          s.x0=a;s.t=0;s.len=c.heldSeconds;
        }
        s.t+=dt;
        const a=s.t<s.len?inertialDecay(s.x0,0,s.len,s.t):0;
        if(a>0)out=new THREE.Quaternion().setFromAxisAngle(s.axis,a).multiply(input).normalize();
        else s.x0=0;
      }
      s.inPrev.copy(s.inLast);s.inLast.copy(input);s.outPrev.copy(s.outLast);s.outLast.copy(out);
      q.copy(out);return;
    }
    const expected=s.inLast.clone().multiply(s.inPrev.clone().invert()).multiply(s.inLast).normalize();
    if(expected.angleTo(input)>c.minRad){
      // Where the joint was going: its shown motion carried on.
      const path=s.outLast.clone().multiply(s.outPrev.clone().invert()).multiply(s.outLast).normalize();
      const off=path.multiply(input.clone().invert()).normalize();
      if(off.w<0)off.set(-off.x,-off.y,-off.z,-off.w);
      const angle=2*Math.acos(Math.min(1,off.w)),sin=Math.sqrt(Math.max(0,1-off.w*off.w));
      if(angle>1e-5&&sin>1e-6){s.axis.set(off.x/sin,off.y/sin,off.z/sin);s.x0=angle;s.t=0;s.len=c.seconds;this.captures++;}
      // The jump is not a speed: the answer starts from rest where it landed.
      s.inLast.copy(input);
    }
    let out=input;
    if(s.x0>0){
      s.t+=dt;
      const a=s.t<s.len?inertialDecay(s.x0,0,s.len,s.t):0;
      if(a>0)out=new THREE.Quaternion().setFromAxisAngle(s.axis,a).multiply(input).normalize();
      else s.x0=0;
    }
    s.inPrev.copy(s.inLast);s.inLast.copy(input);s.outPrev.copy(s.outLast);s.outLast.copy(out);
    q.copy(out);
  }
}
