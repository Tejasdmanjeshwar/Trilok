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
export type AnimationCategory="idle"|"move"|"turn"|"melee"|"bow"|"spell"|"throw"|
  "attack"|"defend"|"dodge"|"react";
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
  // Motion variety (library/variants): more idles, strafe runs, talk and
  // fall, and a second motion style ("style 2") for idles and locomotion.
  entry("idle.stand-3","human-kevin-idle-03","Idle 3","idle"),
  entry("idle.stand-4","human-kevin-idle-04","Idle 4","idle"),
  entry("idle.shift-1-3","human-kevin-idle-01-to-03","Idle · shift 1 → 3","idle"),
  entry("idle.shift-3-1","human-kevin-idle-03-to-01","Idle · shift 3 → 1","idle"),
  entry("idle.shift-1-4","human-kevin-idle-01-to-04","Idle · shift 1 → 4","idle"),
  entry("idle.shift-4-1","human-kevin-idle-04-to-01","Idle · shift 4 → 1","idle"),
  entry("move.strafe-run.left","human-kevin-strafe-run-left","Strafe run · left","move"),
  entry("move.strafe-run.right","human-kevin-strafe-run-right","Strafe run · right","move"),
  entry("move.strafe-run.forward-left","human-kevin-strafe-run-forward-left","Strafe run · forward left","move"),
  entry("move.strafe-run.forward-right","human-kevin-strafe-run-forward-right","Strafe run · forward right","move"),
  entry("move.strafe-run.backward-left","human-kevin-strafe-run-backward-left","Strafe run · back left","move"),
  entry("move.strafe-run.backward-right","human-kevin-strafe-run-backward-right","Strafe run · back right","move"),
  entry("idle.talk","human-kevin-talk","Talk","idle"),
  entry("move.fall","human-kevin-fall","Fall","move"),
  entry("idle.stand.style2","human-kevin-style2-idle","Idle · style 2","idle"),
  entry("idle.stand-2.style2","human-kevin-style2-idle-02","Idle 2 · style 2","idle"),
  entry("idle.shift-1-2.style2","human-kevin-style2-idle-01-to-02","Idle · shift 1 → 2 · style 2","idle"),
  entry("idle.shift-2-1.style2","human-kevin-style2-idle-02-to-01","Idle · shift 2 → 1 · style 2","idle"),
  entry("idle.talk.style2","human-kevin-style2-talk","Talk · style 2","idle"),
  entry("move.fall.style2","human-kevin-style2-fall","Fall · style 2","move"),
  entry("move.jump.start.style2","human-kevin-style2-jump-start","Jump · take-off · style 2","move"),
  entry("move.jump.air.style2","human-kevin-style2-jump","Jump · style 2","move"),
  entry("move.jump.land.style2","human-kevin-style2-jump-land","Jump · land · style 2","move"),
  entry("turn.left.style2","human-kevin-style2-turn-left","Turn left · style 2","turn"),
  entry("turn.right.style2","human-kevin-style2-turn-right","Turn right · style 2","turn"),
  entry("move.walk.forward.style2","human-kevin-style2-walk-forward","Walk · forward · style 2","move"),
  entry("move.walk.forward-left.style2","human-kevin-style2-walk-forward-left","Walk · forward left · style 2","move"),
  entry("move.walk.forward-right.style2","human-kevin-style2-walk-forward-right","Walk · forward right · style 2","move"),
  entry("move.walk.left.style2","human-kevin-style2-walk-left","Walk · left · style 2","move"),
  entry("move.walk.right.style2","human-kevin-style2-walk-right","Walk · right · style 2","move"),
  entry("move.walk.backward.style2","human-kevin-style2-walk-backward","Walk · back · style 2","move"),
  entry("move.walk.backward-left.style2","human-kevin-style2-walk-backward-left","Walk · back left · style 2","move"),
  entry("move.walk.backward-right.style2","human-kevin-style2-walk-backward-right","Walk · back right · style 2","move"),
  entry("move.run.forward.style2","human-kevin-style2-run-forward","Run · forward · style 2","move"),
  entry("move.run.forward-left.style2","human-kevin-style2-run-forward-left","Run · forward left · style 2","move"),
  entry("move.run.forward-right.style2","human-kevin-style2-run-forward-right","Run · forward right · style 2","move"),
  entry("move.run.left.style2","human-kevin-style2-run-left","Run · left · style 2","move"),
  entry("move.run.right.style2","human-kevin-style2-run-right","Run · right · style 2","move"),
  entry("move.run.backward.style2","human-kevin-style2-run-backward","Run · back · style 2","move"),
  entry("move.run.backward-left.style2","human-kevin-style2-run-backward-left","Run · back left · style 2","move"),
  entry("move.run.backward-right.style2","human-kevin-style2-run-backward-right","Run · back right · style 2","move"),
  entry("move.sprint.forward.style2","human-kevin-style2-sprint-forward","Sprint · forward · style 2","move"),
  entry("move.sprint.forward-left.style2","human-kevin-style2-sprint-forward-left","Sprint · forward left · style 2","move"),
  entry("move.sprint.forward-right.style2","human-kevin-style2-sprint-forward-right","Sprint · forward right · style 2","move"),
  entry("move.sprint.left.style2","human-kevin-style2-sprint-left","Sprint · left · style 2","move"),
  entry("move.sprint.right.style2","human-kevin-style2-sprint-right","Sprint · right · style 2","move"),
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
  // Opposite-hand copies of the one-sided authored stances (mirrored at bake).
  entry("melee.ready.one-hand.left","melee-combat-idle-1h-mirrored","Sword · ready · left hand","melee"),
  entry("melee.ready.sword-shield.left","melee-sword-shield-ready-mirrored","Sword and shield · ready · left hand","melee"),
  entry("melee.ready.two-hand.left","melee-combat-idle-2h-mirrored","Two-hand sword · ready · left lead","melee"),
  entry("melee.ready.polearm.left","melee-combat-idle-polearm-mirrored","Polearm · ready · left lead","melee"),
  entry("melee.hold.two-hand.left","melee-weapon-hold-2h-mirrored","Two-hand weapon · hold · left lead","melee"),
  entry("melee.hold.polearm.left","melee-weapon-hold-polearm-mirrored","Polearm · hold · left lead","melee"),
  entry("melee.carry.shoulder.left","melee-shoulder-carry-01-mirrored","Shoulder carry · left hand","melee"),
  entry("melee.carry.shoulder-2.left","melee-shoulder-carry-02-mirrored","Shoulder carry 2 · left hand","melee"),
  // Bow
  entry("bow.ready","archer-bow-idle-01","Bow · ready","bow"),
  entry("bow.ready-2","archer-bow-idle-02","Bow · ready 2","bow"),
  entry("bow.draw.hold","archer-bow-shot-hold","Bow · full draw hold","bow"),
  entry("bow.ready.right","archer-bow-idle-01-mirrored","Bow · ready · bow in right hand","bow"),
  entry("bow.ready-2.right","archer-bow-idle-02-mirrored","Bow · ready 2 · bow in right hand","bow"),
  entry("bow.draw.hold.right","archer-bow-shot-hold-mirrored","Bow · full draw hold · bow in right hand","bow"),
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
  entry("throw.spear.ready.left","throwing-spear-hold-mirrored","Spear · ready to throw · left hand","throw"),
  entry("throw.axe.ready.left","throwing-weapon-hold-mirrored","Axe · ready to throw · left hand","throw"),
  entry("throw.boomerang.ready.left","throwing-boomerang-hold-mirrored","Boomerang · ready to throw · left hand","throw"),
  entry("throw.stone.ready.left","throwing-ball-hold-mirrored","Stone · ready to throw · left hand","throw"),
  // Full-body actions (library/actions). One-shots unless marked loop; the
  // hip path is shown as a visual body offset only (see StudioRootTrajectory).
  entry("attack.sword.slash","ual1-sword-attack","Sword · slash","attack"),
  entry("attack.sword.light-a","ual2-sword-regular-a","Sword · light 1","attack"),
  entry("attack.sword.light-a.recover","ual2-sword-regular-a-rec","Sword · light 1 recover","attack"),
  entry("attack.sword.light-b","ual2-sword-regular-b","Sword · light 2","attack"),
  entry("attack.sword.light-b.recover","ual2-sword-regular-b-rec","Sword · light 2 recover","attack"),
  entry("attack.sword.light-c","ual2-sword-regular-c","Sword · light 3","attack"),
  entry("attack.sword.rapid","ual2-sword-regular-combo","Sword · rapid combo","attack"),
  entry("attack.sword.heavy","ual2-sword-heavy-combo","Sword · heavy combo","attack"),
  // Whole-body action clips from the stance packs (library/combat-actions).
  entry("attack.sword.strike","melee-attack-1h-right","Sword · strike","attack"),
  entry("attack.shield.bash","melee-attack-shield","Shield · bash","attack"),
  // Archery source clip (library/archery-actions): reach to the quiver,
  // draw the arrow out overhead, nock and draw to the anchor; ends at full
  // draw, where Bow · release starts.
  entry("bow.nock.quiver","archer-draw-arrow-from-quiver","Bow · arrow from quiver","bow"),
  entry("bow.release","archer-bow-shot-release","Bow · release","bow"),
  entry("bow.unsheathe","archer-unsheathe-back-01-l","Bow · take from back","bow"),
  entry("bow.unsheathe.right-hand","archer-unsheathe-back-01-r","Bow · take from back (right hand)","bow"),
  entry("bow.sheathe","archer-sheathe-back-01-l","Bow · put on back","bow"),
  entry("bow.sheathe.right-hand","archer-sheathe-back-01-r","Bow · put on back (right hand)","bow"),
  entry("throw.spear.release","throwing-spear-release","Spear · throw","throw"),
  entry("throw.axe.release","throwing-weapon-release","Axe · throw","throw"),
  // Baked mirrors (the other hand), with the source throw's markers.
  entry("throw.spear.release.left","throwing-spear-release-mirrored","Spear · throw · left hand","throw"),
  entry("throw.axe.release.left","throwing-weapon-release-mirrored","Axe · throw · left hand","throw"),
  entry("spell.cast.one-hand","spellcasting-directional-right-cast","Spell · one-hand cast","spell"),
  // Built at runtime from Sword · light 1's wind-up (StudioFeint); no baked file.
  entry("attack.sword.feint","ual2-sword-regular-a-feint","Sword · feint","attack"),
  entry("attack.shield.strike","ual2-shield-oneshot","Shield · strike","attack"),
  entry("attack.unarmed.jab","ual1-punch-jab","Unarmed · jab","attack"),
  entry("attack.unarmed.cross","ual1-punch-cross","Unarmed · cross","attack"),
  entry("attack.unarmed.hook","ual2-melee-hook","Unarmed · hook","attack"),
  entry("attack.unarmed.hook.recover","ual2-melee-hook-rec","Unarmed · hook recover","attack"),
  entry("defend.sword.block","ual2-sword-block","Sword · block","defend"),
  entry("defend.shield.guard","ual2-idle-shield-loop","Shield · guard","defend"),
  entry("defend.shield.break","ual2-idle-shield-break","Shield · guard broken","defend"),
  entry("react.hit.chest","ual1-hit-chest","Hit · chest","react"),
  entry("react.hit.head","ual1-hit-head","Hit · head","react"),
  entry("react.hit.knockback","ual2-hit-knockback","Hit · knockback","react"),
  entry("react.recover.get-up","ual2-laytoidle","Get up","react"),
  entry("react.death","ual1-death01","Death","react"),
  entry("throw.overhand","ual2-overhandthrow","Throw · overhand","throw"),
  entry("spell.simple.enter","ual1-spell-simple-enter","Simple spell · raise","spell"),
  entry("spell.simple.hold","ual1-spell-simple-idle-loop","Simple spell · hold","spell"),
  entry("spell.simple.cast","ual1-spell-simple-shoot","Simple spell · cast","spell"),
  entry("spell.simple.exit","ual1-spell-simple-exit","Simple spell · lower","spell"),
  // Dodges and traversal (library/locomotion/traversal).
  entry("dodge.roll.forward","ual1-roll","Roll · forward","dodge"),
  entry("dodge.dash.sword","ual2-sword-dash","Dash · sword","dodge"),
  entry("dodge.dash.shield","ual2-shield-dash","Dash · shield","dodge"),
  entry("move.jump.start","ual1-jump-start","Jump · take-off","move"),
  entry("move.jump.air","ual1-jump-loop","Jump · in air","move"),
  entry("move.jump.land","ual1-jump-land","Jump · land","move"),
  entry("move.jump.athletic.start","ual2-ninjajump-start","Athletic jump · take-off","move"),
  entry("move.jump.athletic.air","ual2-ninjajump-idle-loop","Athletic jump · in air","move"),
  entry("move.jump.athletic.land","ual2-ninjajump-land","Athletic jump · land","move"),
  entry("move.slide.start","ual2-slide-start","Slide · start","move"),
  entry("move.slide.loop","ual2-slide-loop","Slide","move"),
  entry("move.slide.exit","ual2-slide-exit","Slide · exit","move"),
  entry("move.crouch.idle","ual1-crouch-idle-loop","Crouch","move"),
  entry("move.crouch.forward","ual1-crouch-fwd-loop","Crouch · move","move"),
  entry("move.climb.ledge","ual2-climbup-1m","Climb · 1 m ledge","move"),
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
