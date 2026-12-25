import type {ReactionGradeV2} from "@trilok/combat";
import type {MeleePropId} from "../studio/StudioMeleeProps";

/**
 * 7c (owner): weapons and shields wear with what they take, a little within
 * one fight; the wear goes with them into the next (EncounterActor.
 * weaponCondition). One breaks only under a blow far past what it can take
 * in its condition: sound, nothing does. Nothing is rolled: the force that
 * decided the guard or the clash (WeaponContest, N s) decides this too. The
 * same for both fighters. Tunable.
 */
export const WEAPON_WEAR={
  /** The impulse (N s) that breaks a sound one. */
  toughness:{sword:170,greatsword:210,"hand-axe":150,mace:220,"battle-axe":175,"war-hammer":200,gada:330,shield:185} as
    Readonly<Record<MeleePropId|"shield",number>>,
  /** Condition lost to a blow that would just break it; far less to a lesser one. */
  rate:.08,power:1.5,
  /** The share of the blow the guard's own material takes, by its timing: a
   * perfect parry turns it. */
  taken:{partial:1,good:.6,perfect:.35},
  /** What the weapon that struck takes of it. */
  striker:.6,
  /** An arrow driven into a shield, as a blow (N s). */
  arrow:25,
  /** Condition never wears under `worn`; a broken weapon's is `broken`, and
   * what is left of it does this share of the damage. */
  worn:.3,broken:.2,stubDamage:.5,
} as const;
/** What a fighter carries that wears and can break. */
export type HeldItem="main"|"offhand"|"shield";
export type WearItem=keyof typeof WEAPON_WEAR.toughness;
/** Snapped (or a shield in pieces), not just worn. */
export const isBroken=(condition:number):boolean=>condition<=WEAPON_WEAR.broken;
/** The condition after a blow of `force` on its material, and whether it broke. */
export function wear(item:WearItem,condition:number,force:number):{readonly condition:number;readonly broke:boolean}{
  if(isBroken(condition)||!(force>0))return {condition,broke:false};
  const w=WEAPON_WEAR,load=force/w.toughness[item];
  if(load>condition)return {condition:w.broken,broke:true};
  return {condition:Math.max(Math.min(condition,w.worn),condition-w.rate*load**w.power),broke:false};
}
/** What a guard's material takes of a blow it met with this timing. */
export const guardShare=(grade:Exclude<ReactionGradeV2,"miss">):number=>WEAPON_WEAR.taken[grade];
