/**
 * C6.6 state-machine rework: hit-stun and super-armour as data (owner: a
 * plan with hit-stun and super-armour rules; industry practice: a light hit
 * flinches, a heavy one staggers, armoured fighters keep their footing).
 *
 * A hit's weight comes from what landed:
 *   heavy  a critical, a committed heavy move, or a quarter of the
 *          defender's health in one blow: a full stagger
 *   light  anything else: a hit reaction
 *   flinch a light hit on a fighter stepping (the legs keep going) or on an
 *          armoured one: the upper body only, a short beat
 * Super-armour lowers the weight by its level: a boss from its second
 * phase (armour 1) flinches at light hits and takes heavy ones as light;
 * regular opponents and the hero have none. The stun is how long the
 * fighter may not act after the hit (its recovery point).
 */
export type HitWeight="flinch"|"light"|"heavy";
export const HIT_STUN_MS:Readonly<Record<HitWeight,number>>=Object.freeze({flinch:300,light:560,heavy:1050});
/** How fast a body reacts: the packs' reactions and deaths at their own
 * speed read hurried beside the attacks (owner). A share of it. */
export const REACTION_PACE={light:.9,heavy:.82,death:.9} as const;
/** A single blow of this share of the defender's health or more is heavy. */
export const HEAVY_DAMAGE_SHARE=.25;
/** A move costing this much energy is a committed heavy move. */
export const HEAVY_MOVE_COST=4;

export interface HitInput {
  readonly damage:number;
  readonly defenderMaxHp:number;
  readonly critical:boolean;
  readonly moveCost:number;
  /** Super-armour level of the defender (0: none). */
  readonly armour:number;
  /** The defender is stepping (circling) when hit. */
  readonly moving:boolean;
}
const ORDER:readonly HitWeight[]=["flinch","light","heavy"];

export function hitWeight(input:HitInput):HitWeight{
  let w:HitWeight=input.critical||input.moveCost>=HEAVY_MOVE_COST||
    (input.defenderMaxHp>0&&input.damage>=input.defenderMaxHp*HEAVY_DAMAGE_SHARE)?"heavy":"light";
  if(w==="light"&&input.moving)w="flinch";
  const armoured=Math.max(0,Math.floor(input.armour));
  return ORDER[Math.max(0,ORDER.indexOf(w)-armoured)]!;
}

/** A fighter's super-armour: bosses from their second phase. */
export function superArmour(fighter:{readonly boss:boolean;readonly phase:number}):number{
  return fighter.boss&&fighter.phase>=2?1:0;
}

/** Only an absorbed blow can layer over an attack. A balanced fighter
 * committed to melee can carry through a small hit even without armour. */
export function strikeHitWeight(input:HitInput, weight:HitWeight,
  impact:import("./BodyImpact").BodyImpactResult["kind"], committed:boolean, offBalance:boolean):HitWeight{
  if(impact==="down"||weight==="heavy")return "heavy";
  if(impact==="step"||offBalance)return "light";
  if(weight==="flinch")return "flinch";
  return committed&&!input.critical&&input.moveCost<HEAVY_MOVE_COST&&
    input.damage<=input.defenderMaxHp*.10?"flinch":"light";
}
