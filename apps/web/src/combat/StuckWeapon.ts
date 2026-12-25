/**
 * Owner (26 Dec): now and then a blade that cuts deep stays in the wound. The
 * hands keep hold of it, a foot goes against the body for support, and it is
 * pulled out by force; one in the head is the end. The same for
 * both fighters. Pure rules here; the fight (main) plays them, the body
 * (SkinnedWarrior.catchWeapon) holds the weapon in the wound.
 */
export const STUCK={
  /** Deep: this share of a whole life in one blow, spilling this much. */
  share:.2,spill:.75,
  /** How often one that deep stays in, by how it went in; in the head, where
   * only the last blow does. */
  chance:{chop:.2,stab:.2,cut:.1},headChance:.45,
  /** In the head it ends a life that has no more than this left of it. */
  headLife:.3,
  /** Times a fighter's weapon sticks in one fight. */
  perFight:1,
  /** Where it holds: the trunk, and what kills. */
  holds:["torso","abdomen"] as readonly string[],kills:["head","neck"] as readonly string[],
  /** How far in it goes past the skin (m), and the most it is moved for it. */
  depth:{chop:.05,stab:.13,cut:.035},shift:.3,
  /** Its other end comes with the hand: toward this far below the shoulder
   * (share of the height), by at most so much (rad). */
  pull:{below:.12,maxRad:.7},
  /** The one who pulls is up to it within this (ms). */
  stepMs:180,
  /** The pull that does not free it, and the foot on the body (ms after the
   * blow); from there the pull that does, and the rest once it is out. */
  tugMs:300,kickMs:820,pullMs:360,afterMs:560,
  /** The foot: led onto the body over this (ms), at least so far from the
   * wound (m), its middle so far off the skin (m). The leg's motion goes on at
   * this pace while it pushes. */
  brace:{leadMs:200,clear:.16,sole:.035,pace:.12},
  /** Pulled out, its point is this far clear of the skin (m). */
  clear:.1,
  /** Torn out, it takes this much more of a whole life, and spills this. */
  tears:.03,tearSpill:.8,
  /** How hard the foot sends off a body it has killed (m/s). */
  sends:1.5,
} as const;
export type Edge=keyof typeof STUCK.chance;
export interface DeepBlow{
  readonly edge:Edge;readonly region:string|null|undefined;
  /** Of a whole life: what the blow took, what it leaves; and its blood. */
  readonly share:number;readonly left:number;readonly spill:number;
  /** Times this fighter's weapon has stuck already. */
  readonly before:number;
}
/** The pull with the foot on the body, `ms` after the blow: how far the foot
 * has come onto it (0-1), how far the weapon is out (0-1: it holds, then gives)
 * and the leg's own time (ms), which nearly stands while it pushes. */
export function pulling(ms:number,c=STUCK):{readonly foot:number;readonly out:number;readonly legMs:number}{
  const on=Math.min(1,Math.max(0,(ms-c.kickMs+c.brace.leadMs)/c.brace.leadMs)),k=Math.min(1,Math.max(0,(ms-c.kickMs)/c.pullMs));
  return {foot:on*on*(3-2*on),out:k**3,legMs:ms-Math.min(c.pullMs,Math.max(0,ms-c.kickMs))*(1-c.brace.pace)};
}
/** How often a blow like this stays in the wound (0: never), and whether
 * that is the end. */
export function sticking(b:DeepBlow,c=STUCK):{readonly chance:number;readonly kills:boolean}{
  const none={chance:0,kills:false};
  if(!b.region||b.before>=c.perFight||b.share<c.share||b.spill<c.spill)return none;
  if(c.kills.includes(b.region))return b.left<=c.headLife?{chance:c.headChance,kills:true}:none;
  // (A body blow that kills lets go: the body falls off it.)
  return c.holds.includes(b.region)&&b.left>0?{chance:c.chance[b.edge],kills:false}:none;
}
