import * as THREE from "three";

/**
 * Ground IK batch (owner: feet levitating in some states; uneven ground).
 *
 * The usual production foot placement, in three parts, after the pose:
 * 1. Each foot's target height is the ground under it plus the lift the
 *    animation itself gives that foot (`footLift`): 0 on a planted foot,
 *    the swing or the jump otherwise. Lift is kept relative to the ground,
 *    never as an absolute height.
 * 2. The pelvis (LabGrounding) drops so the foot that hangs most reaches its
 *    target (while walking: the planted foot), within limits; it never
 *    stretches a leg up to a low foot.
 * 3. A two-bone leg IK puts each foot on its target and turns a planted
 *    foot to the ground's slope, clamped (LabFootLock.placeFeet).
 * The ground is a query (height under a point), flat by default; the same
 * path takes uneven ground.
 */
export interface GroundQuery {
  /** The ground's height (world y) under a point. */
  height(x:number,z:number):number;
}
export const GROUND_IK={
  enabled:true,
  /** A foot is moved at most this far up or down by the leg IK (m); past
   * it the pose is left (a ledge, not a bump). */
  maxUp:.3,maxDown:.3,
  /** A foot with less lift than this counts as planted: it is turned to the
   * ground's slope (m). */
  plantedBelow:.02,
  /** A clip's foot is held only once the foot shown is this near the body's
   * own ground too (m). */
  shownBelow:.15,
  /** The slope turn's limits (deg) and the span the normal is taken over (m). */
  maxPitchDeg:30,maxRollDeg:20,normalSpan:.15,
  /** The IK comes in and goes out over this (s): no pops when a state
   * turns it on or off. */
  blendSeconds:.15,
  /** A clip's planted feet (its own lift under `plantedBelow`) are held
   * by the foot lock, its steps let go. */
  clipFootLock:true,
};
export type Side="left"|"right";
/** The ground's normal under a point, from the heights around it (central
 * differences over `span`). */
export function groundNormal(q:GroundQuery,x:number,z:number,span=GROUND_IK.normalSpan):THREE.Vector3{
  const h=span/2;
  // (Beside a wall or an edge: the side that is still ground.)
  const sheer=1.4,at=q.height(x,z);
  const grade=(after:number,before:number)=>{
    const a=(after-at)/h,b=(at-before)/h;
    return Math.abs(a)<sheer===Math.abs(b)<sheer?(a+b)/2:Math.abs(a)<sheer?a:b;
  };
  const dx=grade(q.height(x+h,z),q.height(x-h,z)),dz=grade(q.height(x,z+h),q.height(x,z-h));
  return new THREE.Vector3(-dx,1,-dz).normalize();
}
/** The turn that lays a flat sole on ground of normal `n`, clamped to the
 * pitch and roll limits about the foot's own forward (`forward`, world,
 * level). Identity on flat ground. */
export function slopeTurn(n:THREE.Vector3,forward:THREE.Vector3,c=GROUND_IK):THREE.Quaternion{
  const f=forward.clone().setY(0);
  if(f.lengthSq()<1e-8)f.set(0,0,1);
  f.normalize();
  const side=new THREE.Vector3(0,1,0).cross(f).normalize();
  // Pitch: the normal's lean along the foot; roll: across it.
  const pitch=THREE.MathUtils.clamp(Math.atan2(-n.dot(f),n.y),-THREE.MathUtils.degToRad(c.maxPitchDeg),THREE.MathUtils.degToRad(c.maxPitchDeg));
  const roll=THREE.MathUtils.clamp(Math.atan2(n.dot(side),n.y),-THREE.MathUtils.degToRad(c.maxRollDeg),THREE.MathUtils.degToRad(c.maxRollDeg));
  // Positive pitch about `side` raises the toe (ground rising ahead).
  return new THREE.Quaternion().setFromAxisAngle(side,-pitch).multiply(new THREE.Quaternion().setFromAxisAngle(f,-roll));
}
/** How much each foot hangs above its target (m; negative: below it). */
export function footErrors(gap:Readonly<Record<Side,number>>,lift:Readonly<Record<Side,number>>):Record<Side,number>{
  return {left:gap.left-lift.left,right:gap.right-lift.right};
}
/** The pelvis's error (m): the foot that hangs most decides (it must reach;
 * the other bends), or the planted foot alone while walking. */
export function pelvisError(err:Readonly<Record<Side,number>>,planted:Side|null):number{
  return planted?err[planted]:Math.max(err.left,err.right);
}

/** How far a foot in the air rises with the ground under it and with the
 * leg it stands on: when the ground step lifts a planted foot that hung
 * low, the other leg's swing goes up by as much, or it scrapes the floor. */
export function swingRise(slope:number,plantedTarget:number,plantedSole:number):number{
  return slope+Math.max(0,plantedTarget-plantedSole);
}

/** A corrective step already has a lift from the leg solver. Even a
 * planted frame in the source animation must let that foot clear the
 * ground until it lands, by the `clearance` its step or swing asks for
 * (LabFootLock). A walk can settle a held foot by up to 25 mm. */
export function soleTarget(kind:"clip"|"walk"|"stand",floor:number,sole:number,
  lift:number,rise:number,held:boolean,stepping:boolean,clearance=0):number{
  if(kind==="clip"&&!stepping)return floor+Math.max(lift,clearance);
  if(stepping||clearance>0)return Math.max(floor+clearance,sole+rise);
  if(kind==="stand")return floor;
  return Math.max(floor,sole+rise-(held ? .025 : 0));
}
