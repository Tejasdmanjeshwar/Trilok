/**
 * What a fight has done to a body, for the way it stands, walks and moves
 * (owner, 24 Dec: hurt, tired, limping, badly injured, by the part that is
 * injured). Wounds last the fight, summed per body region as shares of the
 * fighter's health. Pure; the same rules for both fighters. Damage and hit
 * rules are not touched: this reads what they decided.
 */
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
const ramp=(x:number,from:number,full:number)=>Math.min(1,Math.max(0,(x-from)/(full-from)));

export class BodyWounds{
  private lost:Record<string,number>={};
  hurt(share:number,region?:string|null):void{
    if(share>0&&region)this.lost[region]=(this.lost[region]??0)+share;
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
