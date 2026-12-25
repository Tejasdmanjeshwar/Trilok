import type {DamageType} from "@trilok/combat";
import {EXCHANGE} from "../actors/WeaponCarry";
import {isBroken,WEAPON_WEAR} from "./WeaponWear";
import type {BODY_IMPACT} from "./BodyImpact";

/**
 * What a blow does to the body it lands on (owner, 26 Dec): the move sets
 * the damage of a sound sword in an average, fresh fighter's hand; the
 * weapon, whoever swings it and whoever it strikes make it more or less. The
 * rules then count the part struck, the armour on it and the timing. The
 * same for both fighters; tunable.
 */
export type Striker=keyof typeof BODY_IMPACT.weapons|"kick"|"arrow";
export const BLOW_POWER={
  /** Each weapon against the sword. */
  weapon:{sword:1,greatsword:1.2,"hand-axe":1.02,"battle-axe":1.2,mace:1,"war-hammer":1.18,gada:1.28,kick:1,arrow:1} as Readonly<Record<Striker,number>>,
  /** What a dulled edge or point loses by the worst wear. */
  dull:.25,
  /** From the weakest arms to the strongest; an arrow's force is its bow's draw. */
  strength:{from:.86,to:1.14},
  /** Out of breath, a blow has this share left; full from `freshAt`. */
  spent:.8,freshAt:.5,
  /** The speed it met the body with counts by this power (against its clip's). */
  speed:.75,
  /** A kick from the lightest body to the heaviest, and off a lame leg. */
  kick:{from:.88,to:1.12,lame:.3},
  /** What muscle and bulk take off a blow, from the least to the most. Bulk
   * stops no point. */
  hard:.12,bulk:.12,
  /** A target out of breath cannot ride a blow; a part already broken open
   * takes it worse. */
  loose:.08,open:.14,
  least:.3,most:1.9,
} as const;
/** Blunt: it crushes and does not cut. */
export const isBlunt=(w:Striker):boolean=>w==="kick"||w==="mace"||w==="war-hammer"||w==="gada";
/** How the weapon in hand hurts, whatever the move is called. */
export const blowType=(w:Striker,move:DamageType):DamageType=>isBlunt(w)?"blunt":move==="blunt"?"slash":move;

export interface BlowBy {readonly weapon:Striker;
  /** Its condition (1 sound), the arms' or leg's injury, all 0..1. */
  readonly condition:number;readonly muscle:number;readonly weight:number;readonly stamina:number;readonly injury:number;
  /** What the injury leaves of it (blowShare), and its speed against its clip's. */
  readonly injured:number;readonly drive:number;
  /** Swung with the hand it is less used to. */
  readonly weakerHand?:boolean}
export interface BlowOn {readonly muscle:number;readonly weight:number;readonly stamina:number;
  /** The part struck has nothing left to hold with. */
  readonly open:boolean}
export interface BlowPower {readonly share:number;readonly why:string}

const at=(x:number)=>Number.isFinite(x)?Math.max(0,Math.min(1,x)):.5;
const between=(from:number,to:number,x:number)=>from+(to-from)*at(x);
export function blowPower(by:BlowBy,on:BlowOn,c=BLOW_POWER):BlowPower{
  const kick=by.weapon==="kick",blunt=isBlunt(by.weapon),broken=!kick&&isBroken(by.condition);
  const parts:[string,number][]=[
    [by.weapon,c.weapon[by.weapon]],
    [broken?"broken":"wear",broken?WEAPON_WEAR.stubDamage:blunt?1:1-c.dull*at((1-by.condition)/(1-WEAPON_WEAR.worn))],
    kick?["weight",between(c.kick.from,c.kick.to,by.weight)*(1-c.kick.lame*at(by.injury))]:["strength",between(c.strength.from,c.strength.to,by.muscle)],
    ["wounds",kick?1:by.injured],
    ["weaker hand",by.weakerHand?EXCHANGE.weakerHand:1],
    ["breath",between(c.spent,1,by.stamina/c.freshAt)],
    ["swing",by.weapon==="arrow"?1:Math.max(.1,by.drive)**c.speed],
    ["its build",(1+c.hard*(.5-at(on.muscle)))*(1+(by.weapon==="arrow"?0:c.bulk)*(.5-at(on.weight)))],
    ["its state",(1+c.loose*(1-at(on.stamina)))*(on.open?1+c.open:1)],
  ];
  const share=Math.max(c.least,Math.min(c.most,parts.reduce((s,[,x])=>s*x,1)));
  return {share,why:parts.filter(([,x])=>Math.abs(x-1)>.004).map(([k,x])=>`${k} x${x.toFixed(2)}`).join(", ")};
}
