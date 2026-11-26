/**
 * Product names for every bundled animation.
 *
 * Two identities exist on purpose:
 * - **Asset ID** (e.g. `throwing-spear-hold`): the stable baked identity. It is
 *   the clip file name and the `id` inside the clip, and it is covered by the
 *   manifest SHA-256 records. Never rename it without a rebake.
 * - **Product ID** (e.g. `throw.spear.ready`): what the Studio, game code, docs
 *   and diagnostics should use. Format: `category.subject[.variant]`.
 *
 * Labels never name an asset vendor or a roadmap phase; credits live in
 * THIRD_PARTY_NOTICES.md. See docs/animation-glossary.md.
 */
export type AnimationCategory="idle"|"move"|"turn"|"melee"|"bow"|"spell"|"throw";
export type AnimationLibraryName="primary"|"alt";
export interface AnimationCatalogEntry {
  readonly productId:string;
  readonly assetId:string;
  readonly label:string;
  readonly category:AnimationCategory;
  readonly library:AnimationLibraryName;
}

const entry=(productId:string,assetId:string,label:string,
  category:AnimationCategory,library:AnimationLibraryName="primary"):AnimationCatalogEntry=>
  Object.freeze({productId,assetId,label,category,library});

const directions=[
  ["forward","forward","forward"],["backward","backward","backward"],
  ["forward-left","forward-left","forward-left"],["forward-right","forward-right","forward-right"],
  ["backward-left","backward-left","backward-left"],["backward-right","backward-right","backward-right"],
  ["left","left","strafe left"],["right","right","strafe right"],
] as const;
const gait=(name:"walk"|"run"|"sprint",label:string,
  available:readonly string[]):AnimationCatalogEntry[]=>
  directions.filter(([dir])=>available.includes(dir)).map(([dir,suffix,words])=>entry(
    "move."+name+"."+dir,
    // The forward walk/run bases are the original loop names.
    dir==="forward"&&name!=="sprint"?"human-kevin-"+name:"human-kevin-"+name+"-"+suffix,
    label+" · "+words,"move"));

export const ANIMATION_CATALOG:readonly AnimationCatalogEntry[]=Object.freeze([
  // Primary locomotion
  entry("idle.stand","human-kevin-idle","Idle","idle"),
  entry("idle.stand-2","human-kevin-idle-02","Idle 2","idle"),
  entry("idle.shift-1-2","human-kevin-idle-01-to-02","Idle · shift 1 → 2","idle"),
  entry("idle.shift-2-1","human-kevin-idle-02-to-01","Idle · shift 2 → 1","idle"),
  ...gait("walk","Walk",directions.map(d=>d[0])),
  ...gait("run","Run",directions.map(d=>d[0])),
  ...gait("sprint","Sprint",["forward","forward-left","forward-right","left","right"]),
  entry("turn.left","human-kevin-turn-left","Turn left","turn"),
  entry("turn.right","human-kevin-turn-right","Turn right","turn"),
  // Alternate locomotion library
  entry("idle.stand.alt","human-idle","Idle (alt)","idle","alt"),
  entry("move.walk.alt","human-walk","Walk (alt)","move","alt"),
  entry("move.jog.alt","human-jog","Jog (alt)","move","alt"),
  entry("move.sprint.alt","human-sprint","Sprint (alt)","move","alt"),
  // Melee
  entry("melee.ready.one-hand","melee-combat-idle-1h","Sword · ready","melee"),
  entry("melee.ready.sword-shield","melee-sword-shield-ready","Sword and shield · ready","melee"),
  entry("melee.ready.two-hand","melee-combat-idle-2h","Two-hand sword · ready","melee"),
  entry("melee.ready.polearm","melee-combat-idle-polearm","Polearm · ready","melee"),
  entry("melee.hold.two-hand","melee-weapon-hold-2h","Two-hand weapon · hold","melee"),
  entry("melee.hold.polearm","melee-weapon-hold-polearm","Polearm · hold","melee"),
  entry("melee.carry.shoulder","melee-shoulder-carry-01","Shoulder carry","melee"),
  entry("melee.carry.shoulder-2","melee-shoulder-carry-02","Shoulder carry 2","melee"),
  // Bow
  entry("bow.ready","archer-bow-idle-01","Bow · ready","bow"),
  entry("bow.ready-2","archer-bow-idle-02","Bow · ready 2","bow"),
  entry("bow.draw.hold","archer-bow-shot-hold","Bow · full draw hold","bow"),
  // Spellcasting
  entry("spell.stance.enter","spellcasting-enter","Spell stance · enter","spell"),
  entry("spell.stance.idle","spellcasting-idle","Spell stance · idle","spell"),
  entry("spell.stance.exit","spellcasting-exit","Spell stance · exit","spell"),
  entry("spell.book.hold","spellcasting-book-right","Spell book · hold","spell"),
  entry("spell.charge.one-hand","spellcasting-directional-right-load","Spell · one-hand charge","spell"),
  entry("spell.charge.two-hand","spellcasting-two-hand-load","Spell · two-hand charge","spell"),
  entry("spell.charge.call","spellcasting-call-left-load","Spell · call charge","spell"),
  entry("spell.charge.area","spellcasting-omni-load","Spell · area charge","spell"),
  // Throwing
  entry("throw.ready","throwing-combat-idle","Throw · ready","throw"),
  entry("throw.spear.ready","throwing-spear-hold","Spear · ready to throw","throw"),
  entry("throw.axe.ready","throwing-weapon-hold","Axe · ready to throw","throw"),
  entry("throw.boomerang.ready","throwing-boomerang-hold","Boomerang · ready to throw","throw"),
  entry("throw.stone.ready","throwing-ball-hold","Stone · ready to throw","throw"),
]);

const byAsset=new Map(ANIMATION_CATALOG.map(e=>[e.assetId,e]));
const byProduct=new Map(ANIMATION_CATALOG.map(e=>[e.productId,e]));
if(byAsset.size!==ANIMATION_CATALOG.length||byProduct.size!==ANIMATION_CATALOG.length)
  throw new Error("Animation catalog has duplicate IDs");

/** Older IDs still accepted as input (saved selections, URLs, scripts). */
export const ANIMATION_ID_ALIASES:Readonly<Record<string,string>>=Object.freeze({
  "human-run":"move.jog.alt",
  "human-idle-calibrated":"idle.stand.alt",
  "human-walk-calibrated":"move.walk.alt",
  "human-run-calibrated":"move.jog.alt",
  "human-sprint-calibrated":"move.sprint.alt",
});

export function catalogEntry(id:string):AnimationCatalogEntry|undefined {
  const aliased=ANIMATION_ID_ALIASES[id]??id;
  return byProduct.get(aliased)??byAsset.get(aliased);
}
/** Accepts a product ID, asset ID or alias; returns the baked asset ID. */
export function assetIdFor(id:string):string {return catalogEntry(id)?.assetId??id;}
export function productIdFor(id:string):string {return catalogEntry(id)?.productId??id;}
export function animationLabel(id:string):string {
  const found=catalogEntry(id);
  if(!found)throw new Error("Animation missing from catalog: "+id);
  return found.label;
}
