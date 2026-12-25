import type {JumpTier} from "../actors/Evasion";
import {BODY_CONDITION} from "../combat/BodyCondition";

/**
 * Owner (24 Dec): jumping and dodging go the way the body is already
 * going, with the speed it has. Pure rules (ground plane, m and m/s); the
 * clips that show them are LAB_TRAVERSAL.
 */
export interface Flat{readonly x:number;readonly z:number}
export const TRAVERSAL={
  /** A push-off can change the ground velocity by this much (m/s). */
  pushMps:1.2,
  /** From this speed a jump is a running one, a dodge a dive. */
  runMps:2.2,rollMps:2.9,
  /** Room kept to the opponent's middle, and how wide of it counts (m). */
  clearMeters:.8,laneMeters:.6,
};
/** The ground velocity a body leaves the ground with: what it has, bent
 * toward where it wants to go by one push, never past `topMps`. */
export function takeoff(velocity:Flat,desired:Flat,topMps:number,c=TRAVERSAL):Flat{
  const wants=Math.hypot(desired.x,desired.z)>.1;
  const dx=wants?desired.x-velocity.x:0,dz=wants?desired.z-velocity.z:0,d=Math.hypot(dx,dz);
  const push=d>c.pushMps?c.pushMps/d:1;
  const x=velocity.x+dx*push,z=velocity.z+dz*push,v=Math.hypot(x,z),k=v>topMps?topMps/v:1;
  return {x:x*k,z:z*k};
}
/** How far a move along `dir` (unit) can go before the opponent (m): it
 * stops short of a body in its way, it is never refused. */
export function roomBefore(dir:Flat,toOther:Flat,meters:number,c=TRAVERSAL):number{
  const along=toOther.x*dir.x+toOther.z*dir.z,side=Math.abs(toOther.x*dir.z-toOther.z*dir.x);
  return along<=0||side>=c.laneMeters?meters:Math.max(0,Math.min(meters,along-c.clearMeters));
}
/** How this body dodges on the run: by its jump tier (weight, muscle and
 * stamina), and never a dive on an injured leg. */
export const runDodgeKind=(tier:JumpTier|null,lameness:number):"athletic"|"ordinary"|"heavy"=>
  !tier||lameness>=BODY_CONDITION.lameFrom?"heavy":tier==="athletic"?"athletic":"ordinary";
export const runJumpKind=(tier:JumpTier|null,lameness:number):"athletic"|"low"|"lame"=>
  lameness>=BODY_CONDITION.lameFrom?"lame":tier==="athletic"?"athletic":"low";
