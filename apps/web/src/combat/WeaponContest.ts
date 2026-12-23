import type {GuardResult,ReactionGradeV2,SwingResult} from "@trilok/combat";
import {BODY_IMPACT,blowImpulse} from "./BodyImpact";
import {sweepProps,type PropContact,type PropFrame} from "../studio/PropCollisionShapes";

export interface WeaponSide {
  weapon:keyof typeof BODY_IMPACT.weapons;
  muscle:number;
  stamina:number;
  condition:number;
  heavy:boolean;
}
const share=(v:number)=>Number.isFinite(v)?Math.max(0,Math.min(1,v)):0;
const strength=(s:WeaponSide)=>.75+.5*share(s.muscle);
const grip=(s:WeaponSide)=>strength(s)*(.36+.64*share(s.stamina))*share(s.condition);

/** Impulse in N s. Use the same authored weapon and coupled arm mass as
 * body hits. Stamina and grip affect how much of the swing can be delivered. */
export function swingImpulse(s:WeaponSide):number{
  return blowImpulse(BODY_IMPACT.weapons[s.weapon],s.heavy?"heavy":"light")*
    strength(s)*(.7+.3*share(s.stamina))*(.6+.4*share(s.condition));
}

export function contestGuard(attack:WeaponSide,guard:WeaponSide,grade:Exclude<ReactionGradeV2,"miss">,
  shield:boolean,along:number|null){
  const force=swingImpulse(attack);
  // A guard close to the hilt has more leverage. A perfect beat redirects
  // the blow, so it needs less resistance than absorbing the full impulse.
  const leverage=shield?1.55:1.25-.5*share(along??.5);
  const resistance=(22+5*BODY_IMPACT.weapons[guard.weapon].massKg)*grip(guard)*leverage*
    ({partial:1,good:1.65,perfect:4.6}[grade]);
  const result:GuardResult=force>resistance*2.5?"staggered":force>resistance*1.45?"broken_through":
    force>resistance?"knocked_aside":grade==="partial"?"blocked":"deflected";
  return {force,resistance,result};
}

export function contestSwings(a:WeaponSide,b:WeaponSide):[SwingResult,SwingResult]{
  const left=swingImpulse(a),right=swingImpulse(b);
  if(left>right*1.35)return ["driving","repelled"];
  if(right>left*1.35)return ["repelled","driving"];
  return ["clashed","clashed"];
}

export interface SwingFrame {now:number;blade:PropFrame;bodyAt:number|null}
/** Both samples must be from the same pair of active blow windows. The
 * first body contact takes priority over a later crossing (a possible trade). */
export function meetSwings(a:SwingFrame,b:SwingFrame,priorA?:SwingFrame,priorB?:SwingFrame):PropContact|null{
  if(a.now!==b.now)return null;
  const prior=priorA&&priorB&&priorA.now===priorB.now&&priorA.now<a.now&&a.now-priorA.now<=50;
  const hit=sweepProps(prior?priorA.blade:a.blade,prior?priorB.blade:b.blade,a.blade,b.blade,
    prior?priorA.now:a.now,a.now,true);
  if(!hit||hit.timeMs>=(a.bodyAt??Infinity)||hit.timeMs>=(b.bodyAt??Infinity))return null;
  return hit;
}
