import type {EquipmentChoice} from "./StudioTwoHandGrip";
import type {ShieldType} from "./StudioShieldGrip";
import type {MeleePropId} from "./StudioMeleeProps";

/**
 * One weapon system per kind of motion (C6.6 batch 4c).
 *
 * The Studio offers the same sword, greatsword and sword and shield twice:
 * as a "Weapon and grip" choice (the C5 grips) and as a melee loadout. They
 * must look and behave the same, so the choice is resolved by what plays:
 * - full-body clips use the melee pipeline (props on fitted hand sockets,
 *   draw and sheathe holders, the grip solver, clearance in the hand and
 *   the shield arm kept off the body);
 * - static poses and the base motions with upper-body layers use the C5
 *   grips (guard poses, two-hand IK, shield guard).
 * A choice with no counterpart stays as it is (staff, bow and throwing
 * weapons are C5 only; axes, mace, war hammer and gada are melee only).
 */
export interface HeldLoadout {
  readonly weapon:MeleePropId|"none";
  readonly hand:"right"|"left";
  readonly shield:"none"|"heater"|"round";
}
export interface ResolvedHeld {
  readonly equipment:EquipmentChoice;
  readonly loadout:HeldLoadout|undefined;
  /** Shield type for a C5 sword and shield. */
  readonly shieldType:ShieldType;
}

/** The melee loadout a C5 weapon choice is in full-body clips, if any. */
export function loadoutForEquipment(equipment:EquipmentChoice,shieldType:ShieldType):HeldLoadout|undefined{
  switch(equipment){
    case "right":case "left":return {weapon:"sword",hand:equipment,shield:"none"};
    case "longsword-right":return {weapon:"greatsword",hand:"right",shield:"none"};
    case "longsword-left":return {weapon:"greatsword",hand:"left",shield:"none"};
    case "sword-shield-right":return {weapon:"sword",hand:"right",shield:shieldType==="round"?"round":"heater"};
    case "sword-shield-left":return {weapon:"sword",hand:"left",shield:shieldType==="round"?"round":"heater"};
    default:return undefined;
  }
}
/** The C5 choice a melee loadout is in poses and base motions, if any. */
export function equipmentForLoadout(loadout:HeldLoadout):{equipment:EquipmentChoice;shieldType:ShieldType}|undefined{
  const {weapon,hand,shield}=loadout;
  if(weapon==="sword"&&shield==="none")return {equipment:hand,shieldType:"round"};
  if(weapon==="sword")return {equipment:hand==="right"?"sword-shield-right":"sword-shield-left",
    shieldType:shield==="round"?"round":"strapped"};
  if(weapon==="greatsword"&&shield==="none")
    return {equipment:hand==="right"?"longsword-right":"longsword-left",shieldType:"round"};
  return undefined;
}
/** What is held for the chosen weapon (a C5 choice or a loadout). */
export function resolveHeld(picked:{equipment:EquipmentChoice;loadout:HeldLoadout|undefined;shieldType:ShieldType},
  fullBodyClip:boolean):ResolvedHeld{
  if(picked.loadout){
    const c5=fullBodyClip?undefined:equipmentForLoadout(picked.loadout);
    return c5?{equipment:c5.equipment,loadout:undefined,shieldType:c5.shieldType}:
      {equipment:"none",loadout:picked.loadout,shieldType:picked.shieldType};
  }
  const loadout=fullBodyClip?loadoutForEquipment(picked.equipment,picked.shieldType):undefined;
  return loadout?{equipment:"none",loadout,shieldType:picked.shieldType}:
    {equipment:picked.equipment,loadout:undefined,shieldType:picked.shieldType};
}
