import {GuardInterception} from "./GuardInterception";
import {Matrix4,Quaternion,Vector3} from "three";
import type {BodySphere,PendingCounter,SweepSample} from "@trilok/combat";
import {sampleTrajectory,sweepContact,type ProjectileTrajectory} from "@trilok/combat";
import {capsule,sweepProps,type PropFrame,type PropContact} from "../studio/PropCollisionShapes";
import {strikeContact,type StrikeFrame,type StrikeHit,type StrikeWindow} from "./WeaponSurfaces";

/** Each automatic riposte or accepted opening owns a fresh sweep. The
 * authored 140 ms active phase starts 80 ms before the impact cue. */
export class CounterSweep {
  private previous?:StrikeFrame;
  hit?:StrikeHit;
  constructor(readonly counter:PendingCounter){}
  get prop(){return this.previous?.prop;}
  get deadline(){return this.counter.impactTick+60;}
  sample(now:number,prop:PropFrame|null,body:readonly BodySphere[]){
    if(this.hit||now<this.counter.impactTick-80||now>this.deadline)return;
    if(!prop){delete this.previous;return;}
    const frame={tick:now,prop,body};
    const hit=strikeContact(this.previous,frame,this.counter.damageType==="pierce");
    if(hit)this.hit=hit;
    this.previous=frame;
  }
}

/** Replay the same trajectory against the pose at dodge input. A swing
 * already going wide grants no evade bonus even if the timing was perfect. */
export class DodgeThreat {
  private previous?:StrikeFrame;
  private foot?:SweepSample;
  constructor(private readonly pose:readonly BodySphere[],public threatened=false){}
  sample(frame:StrikeFrame,thrust:boolean,window?:StrikeWindow){
    if(this.threatened)return;
    const still={...frame,body:this.pose};
    this.threatened=!!strikeContact(this.previous,still,thrust,window);
    this.previous=still;
  }
  kick(frame:SweepSample){
    if(this.threatened)return;
    const still={...frame,body:this.pose};
    this.threatened=sweepContact(this.foot?[this.foot,still]:[still]).contact;
    this.foot=still;
  }
}

const point=[capsule("head",.005,0,0,0,0)];
/** 7c: a timed guard is brought to the last part of the arrow's own line,
 * from this long before it lands (ms), as it is to a blade: only a real
 * meeting of the two still counts (ArrowGuard). */
export const ARROW_LINE_MS=45;
export function arrowLine(path:ProjectileTrajectory,landsAt:number):PropFrame{
  const at=(t:number)=>{const p=sampleTrajectory(path,t).position;return new Vector3(p.x,p.y,p.z);};
  const from=at(landsAt-ARROW_LINE_MS),dir=at(landsAt).sub(from);
  return {id:"arrow",shapes:[capsule("head",.004,0,0,0,dir.length())],
    matrix:new Matrix4().makeRotationFromQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0,1,0),dir.normalize())).setPosition(from)};
}
/** Sweep the arrow tip against the moving equipped guard, never the
 * defender's chest. A later guard cannot erase an earlier body impact. */
export class ArrowGuard {
  private previous?:{tick:number;prop:PropFrame};
  contact:PropContact|null=null;
  /** The guard's way to the arrow's line, and that line. */
  readonly steer=new GuardInterception();
  line?:PropFrame;
  sample(path:ProjectileTrajectory,prop:PropFrame|null,now:number,pressed:number){
    if(this.contact)return;
    if(!prop){delete this.previous;return;}
    const release=path.kind==="ballistic"?path.startTick:path.segments[0]!.startTick;
    if(now<Math.max(pressed,release))return;
    const tip=(tick:number)=>{
      const p=sampleTrajectory(path,tick).position;
      return {id:"arrow",shapes:point,matrix:new Matrix4().makeTranslation(p.x,p.y,p.z)};
    };
    const prev=this.previous;
    const last=prev&&prev.prop.shapes===prop.shapes&&now-prev.tick<=50?prev:{tick:now,prop};
    this.contact=sweepProps(tip(last.tick),last.prop,tip(now),prop,last.tick,now,true);
    this.previous={tick:now,prop};
  }
  before(bodyAt:number|undefined){
    return !!this.contact&&this.contact.timeMs<=(bodyAt??Infinity);
  }
}

/** A kick meets the guard with the same foot that can score the hit.
 * Keep the local capsule stable within a kick for swept interception. */
export class KickFrame {
  private shape?:PropFrame["shapes"];
  frame(foot:{base:Vector3;tip:Vector3}):PropFrame{
    const dir=foot.tip.clone().sub(foot.base);
    this.shape??=[capsule("head",.06,0,0,0,dir.length())];
    const rotation=new Quaternion().setFromUnitVectors(new Vector3(0,1,0),dir.normalize());
    return {id:"kick",shapes:this.shape,matrix:new Matrix4().makeRotationFromQuaternion(rotation).setPosition(foot.base)};
  }
}
