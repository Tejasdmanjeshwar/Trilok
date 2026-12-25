import {Matrix4,Quaternion,Vector3 as V,type Object3D} from "three";
import {measureProps,sweepProps,type PropContact,type PropFrame} from "../studio/PropCollisionShapes";

/** Predict only the last part of the approach. A reversal on the next
 * simulation tick replaces the estimate. No future animation or input reads. */
export function predictBlade(before:PropFrame,current:PropFrame,dt:number,remaining:number):PropFrame{
  if(dt<=0||dt>50||remaining<=0||before.shapes!==current.shapes)return current;
  const lead=Math.min(65,remaining)/dt;
  const q=new Quaternion().setFromRotationMatrix(current.matrix);
  const prior=new Quaternion().setFromRotationMatrix(before.matrix);
  const angle=prior.angleTo(q);
  const origin=new V().setFromMatrixPosition(current.matrix);
  const velocity=origin.clone().sub(new V().setFromMatrixPosition(before.matrix));
  origin.add(velocity.multiplyScalar(lead).clampLength(0,.25));
  if(angle>1e-6){
    const delta=prior.invert().multiply(q);
    const axis=new V(delta.x,delta.y,delta.z).normalize();
    q.multiply(new Quaternion().setFromAxisAngle(axis,(delta.w<0?-1:1)*Math.min(angle*lead,.85)));
  }
  return {...current,matrix:new Matrix4().makeRotationFromQuaternion(q).setPosition(origin)};
}

export interface GuardArm {
  shoulder:Object3D;
  wrist:Object3D;
  elbow?:Object3D;
  support?:{shoulder:Object3D;wrist:Object3D;elbow?:Object3D};
}

/** Short CCD correction on top of this tick's authored pose. With two
 * hands, each pair of pivots defines a common axis. Both sockets receive the
 * same rigid transform about it, preserving the support grip exactly. */
export function steerGuard(arm:GuardArm,point:V,target:V,weight:number,recoil?:{wrist:number;elbow:number;shoulder:number;catchWeight:number}):void{
  const at=point.clone();
  const position=(joint:Object3D)=>joint.getWorldPosition(new V());
  const turn=(joint:Object3D,q:Quaternion)=>{
    const parent=joint.parent?.getWorldQuaternion(new Quaternion())??new Quaternion();
    joint.quaternion.premultiply(parent.clone().invert().multiply(q).multiply(parent)).normalize();
    joint.updateWorldMatrix(false,true);
  };
  if(arm.support){
    const other=arm.support;
    const pair=(lead:Object3D,support:Object3D,limit:number)=>{
      const pivot=position(lead),axis=position(support).sub(pivot).normalize();
      const radial=(p:V)=>p.clone().sub(pivot).projectOnPlane(axis);
      const a=radial(at),b=radial(target);
      if(a.lengthSq()<1e-8||b.lengthSq()<1e-8)return;
      const angle=Math.atan2(axis.dot(a.clone().cross(b)),a.dot(b));
      const q=new Quaternion().setFromAxisAngle(axis,Math.max(-limit,Math.min(limit,angle))*weight);
      turn(lead,q);
      turn(support,q);
      at.sub(pivot).applyQuaternion(q).add(pivot);
    };
    if(recoil){
      pair(arm.wrist,other.wrist,.16*recoil.wrist);
      if(arm.elbow&&other.elbow)pair(arm.elbow,other.elbow,.14*recoil.elbow);
      pair(arm.shoulder,other.shoulder,.21*Math.max(recoil.shoulder,recoil.catchWeight));
      pair(arm.wrist,other.shoulder,.12*recoil.shoulder);
      return;
    }
    pair(arm.shoulder,other.shoulder,.28);
    pair(arm.wrist,other.shoulder,.2);
    pair(arm.shoulder,other.wrist,.2);
    return;
  }
  const joints=recoil&&arm.elbow?[arm.wrist,arm.elbow,arm.shoulder]:[arm.wrist,arm.shoulder];
  for(const joint of joints){
    const origin=position(joint);
    const a=at.clone().sub(origin),b=target.clone().sub(origin);
    if(a.lengthSq()<1e-8||b.lengthSq()<1e-8)continue;
    const rotation=new Quaternion().setFromUnitVectors(a.normalize(),b.normalize());
    const limit=joint===arm.wrist ? .32 : .48;
    const q=new Quaternion();
    if(recoil){
      const portion=joint===arm.wrist ? .42*recoil.wrist : joint===arm.elbow ? .55*recoil.elbow : recoil.shoulder;
      q.rotateTowards(rotation,Math.min(limit,q.angleTo(rotation))*Math.max(portion,recoil.catchWeight)*weight);
    }else q.rotateTowards(rotation,limit*weight);
    turn(joint,q);
    at.sub(origin).applyQuaternion(q).add(origin);
  }
}

/** How a timed guard goes to the blade: from this long before the blow (ms),
 * all the way by `fromMs - overMs`, in so many corrections of the arm, each
 * within its joints' limits (steerGuard). */
export const GUARD_REACH={fromMs:185,overMs:120,passes:3};
type Sample={at:number;blade:PropFrame;guard:PropFrame};
/** Owned by one hit, including when its strike is parked behind another. */
export class GuardInterception{
  private previous?:Sample;
  contact:PropContact|null=null;
  step(now:number,impact:number,blade:PropFrame,guard:PropFrame,
    steer:(goal:PropContact,weight:number)=>PropFrame):void{
    const last=this.previous;
    if(last&&now<=last.at)return;
    if(last&&(last.blade.shapes!==blade.shapes||last.guard.shapes!==guard.shapes))this.contact=null;
    const continuous=last&&now-last.at<=50&&last.blade.shapes===blade.shapes&&last.guard.shapes===guard.shapes;
    const remaining=Math.max(0,impact-now);
    const lead=continuous?predictBlade(last.blade,blade,now-last.at,remaining):blade;
    const until=now+Math.min(65,remaining);
    // A fast swing may already be on course to meet the guard *before*
    // the horizon: it is left to. Else the guard goes to the blade where it
    // passes nearest on its way. (Aimed at the horizon, where a swing is
    // already past the body, the guard chased a point it could not reach
    // and most timed guards missed: owner, 25 Dec.)
    const crossing=lead!==blade?sweepProps(blade,guard,lead,guard,now,until,true):null;
    if(!crossing){
      const nearest=()=>lead!==blade?sweepProps(blade,guard,lead,guard,now,until):measureProps(blade,guard,until);
      const weight=Math.min(1,Math.max(0,(GUARD_REACH.fromMs-remaining)/GUARD_REACH.overMs))*GUARD_REACH.passes;
      let gap=Infinity;
      for(let i=0;i<GUARD_REACH.passes&&weight>i;i++){
        const goal=nearest();
        // Aim 1 mm inside the surface to accommodate the curved arm path.
        // Only measured overlap, never the requested aim, counts below.
        if(!goal||goal.touching||goal.gapMeters>=gap)break;
        gap=goal.gapMeters;
        goal.moveB.setLength(gap+.001);
        guard=steer(goal,Math.min(1,weight-i));
      }
    }
    if(!this.contact){
      const hit=continuous?sweepProps(last.blade,last.guard,blade,guard,last.at,now,true):measureProps(blade,guard,now);
      if(hit?.touching)this.contact=hit;
    }
    this.previous={at:now,blade,guard};
  }
}
