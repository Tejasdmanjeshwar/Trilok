/**
 * What a fight has done to a body, for the way it stands, walks and moves
 * (owner, 24 Dec: hurt, tired, limping, badly injured, by the part that is
 * injured). Wounds last the fight, summed per body region as shares of the
 * fighter's health. Pure; the same rules for both fighters. Hit rules are
 * not touched: this reads what they decided. What a wound then costs is here
 * too (Phase 8, WOUND_COST), and all of it shows on the body.
 */
import {EXCHANGE} from "../actors/WeaponCarry";
export type Wounds=Readonly<Record<string,number>>;
export interface BodyCondition{
  /** 0..1 each. */
  readonly tired:number;
  readonly hurt:number;
  readonly limp:{readonly left:number;readonly right:number};
  readonly arm:{readonly left:number;readonly right:number};
  readonly torso:number;
  readonly head:number;
}
export const SOUND_BODY:BodyCondition={tired:0,hurt:0,limp:{left:0,right:0},arm:{left:0,right:0},torso:0,head:0};
export const BODY_CONDITION={
  /** Health lost at one region (share of the whole) before it shows, and
   * from which it shows fully. */
  wound:{from:.04,full:.22},
  /** Health left (share) at which the body starts to look hurt, and at
   * which it is badly hurt. */
  hurt:{from:.55,full:.15},
  /** Ground speed lost to a fully injured leg, and the injury from which
   * that leg can no longer sprint, jump high or dive. */
  legSpeedLoss:.35,lameFrom:.35,
};
/** What a full injury takes (Phase 8): an arm its strength and its blows'
 * weight, the head its nerve; either makes a shot stray (m). Legs above. */
export const WOUND_COST={armStrength:.35,armBlow:.25,nerve:.4,headStray:.12,armStray:.08};
export type Swinging="left"|"right"|"both";
/** The injury a blow is swung with: the worse of the arms on the weapon,
 * where one leads (`lead`) the other's for less. */
export const swingInjury=(c:BodyCondition,by:Swinging,lead?:"left"|"right"):number=>by!=="both"?c.arm[by]:
  Math.max(c.arm.left*(lead==="right"?EXCHANGE.second:1),c.arm.right*(lead==="left"?EXCHANGE.second:1));
/** The shares of its strength, a blow's weight and its nerve a body keeps. */
export const armStrength=(injury:number,c=WOUND_COST):number=>1-c.armStrength*injury;
export const blowShare=(injury:number,c=WOUND_COST):number=>1-c.armBlow*injury;
export const nerveLeft=(b:BodyCondition,c=WOUND_COST):number=>1-c.nerve*b.head;
/** How far off its mark a wounded archer's arrow may go (m). */
export const woundStray=(b:BodyCondition,c=WOUND_COST):number=>c.headStray*b.head+c.armStray*swingInjury(b,"both");
/**
 * Owner (25 Dec): what each part takes, summed as shares of a whole life,
 * before its guard of skin and muscle is broken. A light blow on a sound part
 * spills nothing; struck again and again it opens, and the same blow spills
 * more. `spill`: from and to how much of that toughness.
 */
export const DURABILITY={
  part:{head:.12,neck:.08,torso:.24,abdomen:.18,left_arm:.14,right_arm:.14,left_leg:.17,right_leg:.17} as Readonly<Record<string,number>>,
  other:.18,spill:{from:.5,full:1.5},
  /** A blow this share of the part's toughness spills all it can. */
  blow:.5,
  /** Where a blunt blow can split the skin over the bone, and the least a
   * critical one there spills. */
  splits:["head","neck"] as readonly string[],split:.45};
/** What a body gets its breath back with: lungs, gut and head whole (what is
 * lost of the rate at a full injury there), and its blood in it (lost at a
 * full flow, which slackens over `clotSeconds`). */
export const BREATH_COST={vital:.55,bleeding:.45,perSpill:.5,clotSeconds:25,
  /** How spent a body that cannot get its breath looks (share of the loss). */
  shows:.7};
const ramp=(x:number,from:number,full:number)=>Math.min(1,Math.max(0,(x-from)/(full-from)));

export class BodyWounds{
  private lost:Record<string,number>={};
  private flow={of:0,at:0};
  /** Nothing left of a part's toughness. */
  open(region:string|null|undefined,d=DURABILITY):boolean{
    return !!region&&(this.lost[region]??0)>=(d.part[region]??d.other);
  }
  /** A blow taken: the blood it spills (0-1), by what the part has left. A
   * blunt one breaks no skin over muscle (owner, 26 Dec): only the head's
   * and the neck's, once they have nothing left, or struck critically. */
  hurt(share:number,region:string|null|undefined,now:number,blow:{readonly blunt?:boolean;readonly critical?:boolean}={}):number{
    if(!(share>0)||!region)return 0;
    this.lost[region]=(this.lost[region]??0)+share;
    const d=DURABILITY,holds=d.part[region]??d.other;
    const splits=!blow.blunt||d.splits.includes(region)&&(!!blow.critical||this.open(region));
    const spill=!splits?0:Math.max(blow.blunt&&blow.critical?d.split:0,ramp(this.lost[region]!/holds,d.spill.from,d.spill.full)*Math.min(1,share/holds/d.blow));
    this.flow={of:Math.min(1,this.bleeding(now)+spill*BREATH_COST.perSpill),at:now};
    return spill;
  }
  /** How much blood it is losing now (0-1). */
  bleeding(now:number):number{
    return this.flow.of*Math.exp(-Math.max(0,now-this.flow.at)/1000/BREATH_COST.clotSeconds);
  }
  /** The share of its breath it still gets back. */
  breath(now:number,c=BREATH_COST):number{
    const b=this.condition(1,0);
    return (1-c.vital*Math.max(b.torso,b.head))*(1-c.bleeding*this.bleeding(now));
  }
  condition(healthShare:number,tired:number,c=BODY_CONDITION):BodyCondition{
    const at=(region:string)=>ramp(this.lost[region]??0,c.wound.from,c.wound.full);
    return {tired:Math.min(1,Math.max(0,tired)),hurt:ramp(healthShare,c.hurt.from,c.hurt.full),
      limp:{left:at("left_leg"),right:at("right_leg")},arm:{left:at("left_arm"),right:at("right_arm")},
      torso:Math.max(at("torso"),at("abdomen")),head:Math.max(at("head"),at("neck"))};
  }
  /** The worse leg's injury (0..1). */
  lameness(c=BODY_CONDITION):number{
    return Math.max(...["left_leg","right_leg"].map(r=>ramp(this.lost[r]??0,c.wound.from,c.wound.full)));
  }
}
/** The share of its ground speed a body keeps on an injured leg. */
export const lameSpeed=(lameness:number,c=BODY_CONDITION):number=>1-c.legSpeedLoss*lameness;
