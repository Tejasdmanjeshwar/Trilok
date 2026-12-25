import {Vector3} from "three";
import type {GuardResult,SwingResult} from "@trilok/combat";
import type {PropContact} from "../studio/PropCollisionShapes";

export interface WeaponReaction {
  direction:Vector3;
  travel:number;
  torso:number;
  duration:number; // seconds
  catchBlade:boolean;
}
type Outcome=GuardResult|SwingResult;
const unit=(n:number)=>Math.min(1,Math.max(0,n));
const smooth=(n:number)=>{const x=unit(n);return x*x*(3-2*x);};

/** A is the incident weapon. The normal points from A to B. A sliding
 * parry carries the incident blade along the guard, away from its owner. */
export function exchangeReaction(hit:Pick<PropContact,"normal"|"relativeMps">,line:Vector3,
  result:Outcome,force:number,resistance:number):[WeaponReaction,WeaponReaction]{
  const approach=hit.relativeMps?.clone()??new Vector3();
  const axis=hit.normal?.clone()??new Vector3();
  if(axis.lengthSq()<1e-8)axis.copy(approach);
  if(axis.lengthSq()<1e-8)axis.copy(line);
  if(axis.lengthSq()<1e-8)axis.set(0,0,1);
  axis.normalize();
  const first=axis.clone().negate();
  if(result==="deflected"){
    const tangent=approach.projectOnPlane(axis);
    if(tangent.lengthSq()<1e-6)tangent.crossVectors(axis,new Vector3(0,1,0));
    if(tangent.lengthSq()<1e-6)tangent.set(1,0,0);
    first.addScaledVector(tangent.normalize(),1.35).normalize();
  }
  const pair=result==="clashed"||result==="driving"||result==="repelled";
  const load=unit((pair?Math.max(force,resistance):force)/80);
  const pressure=unit(force/Math.max(1,resistance));
  function side(direction:Vector3,share:number,duration:number,catchBlade=true):WeaponReaction{
    const strength=share*(.45+.55*load);
    return {direction,travel:.32*strength,torso:.55*strength,duration,catchBlade};
  }
  // A driving blade keeps sampling its authored path. Only the stopped
  // weapon is drawn back to the swept point of first contact.
  switch(result){
    case "clashed":return [side(first,.8,.26),side(axis,.8,.26)];
    case "repelled":return [side(first,1,.35),side(axis,.13,.14,false)];
    case "driving":return [side(first,.13,.14,false),side(axis,1,.35)];
    case "deflected":return [side(first,1,.29),side(axis,.12+.18*pressure,.16,false)];
    case "blocked":return [side(first,.72,.24),side(axis,.22+.4*pressure,.25,false)];
    case "knocked_aside":return [side(first,.25,.16,false),side(axis,.8,.35)];
    case "broken_through":return [side(first,.15,.15,false),side(axis,1,.48)];
    case "staggered":return [side(first,.1,.13,false),side(axis,1.18,.60)];
  }
}

/** Phase 8: a blow stops in the body it lands on. An edge is caught where it
 * bit and drawn out the way it was going, an axe sticks, a head rebounds.
 * `normal` into the body, `untilNext` (s) to the same swing's next blow. */
const BITE={cut:{travel:.07,torso:.14,duration:.32},chop:{travel:.09,torso:.2,duration:.42},
  stab:{travel:.12,torso:.12,duration:.36},bruise:{travel:.2,torso:.32,duration:.32}};
export function biteReaction(kind:keyof typeof BITE,normal:Vector3,closing:Vector3,untilNext=Infinity):WeaponReaction|null{
  const b=BITE[kind],duration=Math.min(b.duration,untilNext-.08);
  if(duration<.12)return null;
  const out=normal.clone().normalize().negate(),along=closing.clone().projectOnPlane(out);
  if(kind==="cut"&&along.lengthSq()>1e-6)out.addScaledVector(along.normalize(),.7).normalize();
  return {direction:out,travel:b.travel,torso:b.torso,duration,catchBlade:true};
}

/** Evaluate from elapsed time, never integrate against last frame's pose.
 * The catch releases as the impulse travels from the hand to the chest. */
export function recoilPose(r:WeaponReaction,age:number){
  const t=age/r.duration;
  const release=1-smooth((t-.32)/.68);
  const wave=(delay:number)=>smooth((age-delay)/Math.min(.065,r.duration*.32))*release;
  return {catchWeight:r.catchBlade?1-smooth(t/.55):0,
    travel:r.travel*wave(0),wrist:release,elbow:wave(.012),shoulder:wave(.024),torso:r.torso*wave(.036)};
}

export function recoilTarget(at:Vector3,contact:Vector3,r:WeaponReaction,pose:ReturnType<typeof recoilPose>){
  return contact.clone().sub(at).clampLength(0,.26).multiplyScalar(pose.catchWeight)
    .add(at).addScaledVector(r.direction,pose.travel);
}
