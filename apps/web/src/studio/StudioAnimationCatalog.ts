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
/** "alt" is the older UAL set; the pack names are the Mixamo packs. */
export type AnimationLibraryName="primary"|"alt"|"greatsword"|"sword-shield"|"axe";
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
  // Mixamo packs (library/mixamo-packs/<pack>, fetched on demand). Generated
  // from assets/animations/sources/mixamo-packs-v1.json; each pack has its
  // own chip (library), so these stay out of the primary category chips.
  entry("melee.greatsword.draw-1","greatsword-draw-1","Greatsword · draw 1","melee","greatsword"),
  entry("melee.greatsword.draw-2","greatsword-draw-2","Greatsword · draw 2","melee","greatsword"),
  entry("turn.greatsword.180-turn-2","greatsword-180-turn-2","Greatsword · 180 turn 2","turn","greatsword"),
  entry("turn.greatsword.180-turn-1","greatsword-180-turn-1","Greatsword · 180 turn 1","turn","greatsword"),
  entry("attack.greatsword.attack","greatsword-attack","Greatsword · attack","attack","greatsword"),
  entry("defend.greatsword.blocking-2","greatsword-blocking-2","Greatsword · blocking 2","defend","greatsword"),
  entry("defend.greatsword.blocking-3","greatsword-blocking-3","Greatsword · blocking 3","defend","greatsword"),
  entry("defend.greatsword.blocking-1","greatsword-blocking-1","Greatsword · blocking 1","defend","greatsword"),
  entry("spell.greatsword.casting","greatsword-casting","Greatsword · casting","spell","greatsword"),
  entry("move.greatsword.crouching-2","greatsword-crouching-2","Greatsword · crouching 2","move","greatsword"),
  entry("move.greatsword.crouching-3","greatsword-crouching-3","Greatsword · crouching 3","move","greatsword"),
  entry("move.greatsword.crouching-4","greatsword-crouching-4","Greatsword · crouching 4","move","greatsword"),
  entry("move.greatsword.crouching-5","greatsword-crouching-5","Greatsword · crouching 5","move","greatsword"),
  entry("move.greatsword.crouching-6","greatsword-crouching-6","Greatsword · crouching 6","move","greatsword"),
  entry("move.greatsword.crouching-1","greatsword-crouching-1","Greatsword · crouching 1","move","greatsword"),
  entry("attack.greatsword.high-spin-attack","greatsword-high-spin-attack","Greatsword · high spin attack","attack","greatsword"),
  entry("idle.greatsword.idle-2","greatsword-idle-2","Greatsword · idle 2","idle","greatsword"),
  entry("idle.greatsword.idle-3","greatsword-idle-3","Greatsword · idle 3","idle","greatsword"),
  entry("idle.greatsword.idle-4","greatsword-idle-4","Greatsword · idle 4","idle","greatsword"),
  entry("idle.greatsword.idle-5","greatsword-idle-5","Greatsword · idle 5","idle","greatsword"),
  entry("idle.greatsword.idle-1","greatsword-idle-1","Greatsword · idle 1","idle","greatsword"),
  entry("react.greatsword.impact-2","greatsword-impact-2","Greatsword · impact 2","react","greatsword"),
  entry("react.greatsword.impact-3","greatsword-impact-3","Greatsword · impact 3","react","greatsword"),
  entry("react.greatsword.impact-4","greatsword-impact-4","Greatsword · impact 4","react","greatsword"),
  entry("react.greatsword.impact-5","greatsword-impact-5","Greatsword · impact 5","react","greatsword"),
  entry("react.greatsword.impact-1","greatsword-impact-1","Greatsword · impact 1","react","greatsword"),
  entry("move.greatsword.jump-2","greatsword-jump-2","Greatsword · jump 2","move","greatsword"),
  entry("attack.greatsword.jump-attack","greatsword-jump-attack","Greatsword · jump attack","attack","greatsword"),
  entry("move.greatsword.jump-1","greatsword-jump-1","Greatsword · jump 1","move","greatsword"),
  entry("attack.greatsword.kick-2","greatsword-kick-2","Greatsword · kick 2","attack","greatsword"),
  entry("attack.greatsword.kick-1","greatsword-kick-1","Greatsword · kick 1","attack","greatsword"),
  entry("spell.greatsword.power-up","greatsword-power-up","Greatsword · power up","spell","greatsword"),
  entry("move.greatsword.run-2","greatsword-run-2","Greatsword · run 2","move","greatsword"),
  entry("move.greatsword.run-1","greatsword-run-1","Greatsword · run 1","move","greatsword"),
  entry("attack.greatsword.slash-2","greatsword-slash-2","Greatsword · slash 2","attack","greatsword"),
  entry("attack.greatsword.slash-3","greatsword-slash-3","Greatsword · slash 3","attack","greatsword"),
  entry("attack.greatsword.slash-4","greatsword-slash-4","Greatsword · slash 4","attack","greatsword"),
  entry("attack.greatsword.slash-5","greatsword-slash-5","Greatsword · slash 5","attack","greatsword"),
  entry("attack.greatsword.slash-1","greatsword-slash-1","Greatsword · slash 1","attack","greatsword"),
  entry("attack.greatsword.slide-attack","greatsword-slide-attack","Greatsword · slide attack","attack","greatsword"),
  entry("move.greatsword.strafe-2","greatsword-strafe-2","Greatsword · strafe 2","move","greatsword"),
  entry("move.greatsword.strafe-3","greatsword-strafe-3","Greatsword · strafe 3","move","greatsword"),
  entry("move.greatsword.strafe-4","greatsword-strafe-4","Greatsword · strafe 4","move","greatsword"),
  entry("move.greatsword.strafe-1","greatsword-strafe-1","Greatsword · strafe 1","move","greatsword"),
  entry("turn.greatsword.turn-2","greatsword-turn-2","Greatsword · turn 2","turn","greatsword"),
  entry("turn.greatsword.turn-1","greatsword-turn-1","Greatsword · turn 1","turn","greatsword"),
  entry("move.greatsword.walk-2","greatsword-walk-2","Greatsword · walk 2","move","greatsword"),
  entry("move.greatsword.walk-1","greatsword-walk-1","Greatsword · walk 1","move","greatsword"),
  entry("spell.greatsword.spell-cast","greatsword-spell-cast","Greatsword · spell cast","spell","greatsword"),
  entry("react.greatsword.death-2","greatsword-death-2","Greatsword · death 2","react","greatsword"),
  entry("react.greatsword.death-1","greatsword-death-1","Greatsword · death 1","react","greatsword"),
  entry("melee.sword-shield.draw-1","sword-shield-draw-1","Sword & shield · draw 1","melee","sword-shield"),
  entry("melee.sword-shield.draw-2","sword-shield-draw-2","Sword & shield · draw 2","melee","sword-shield"),
  entry("melee.sword-shield.sheathe-1","sword-shield-sheathe-1","Sword & shield · sheathe 1","melee","sword-shield"),
  entry("melee.sword-shield.sheathe-2","sword-shield-sheathe-2","Sword & shield · sheathe 2","melee","sword-shield"),
  entry("turn.sword-shield.180-turn-2","sword-shield-180-turn-2","Sword & shield · 180 turn 2","turn","sword-shield"),
  entry("turn.sword-shield.180-turn-1","sword-shield-180-turn-1","Sword & shield · 180 turn 1","turn","sword-shield"),
  entry("attack.sword-shield.attack-2","sword-shield-attack-2","Sword & shield · attack 2","attack","sword-shield"),
  entry("attack.sword-shield.attack-3","sword-shield-attack-3","Sword & shield · attack 3","attack","sword-shield"),
  entry("attack.sword-shield.attack-4","sword-shield-attack-4","Sword & shield · attack 4","attack","sword-shield"),
  entry("attack.sword-shield.attack-1","sword-shield-attack-1","Sword & shield · attack 1","attack","sword-shield"),
  entry("defend.sword-shield.block-2","sword-shield-block-2","Sword & shield · block 2","defend","sword-shield"),
  entry("defend.sword-shield.block-idle","sword-shield-block-idle","Sword & shield · block idle","defend","sword-shield"),
  entry("defend.sword-shield.block-1","sword-shield-block-1","Sword & shield · block 1","defend","sword-shield"),
  entry("spell.sword-shield.casting-2","sword-shield-casting-2","Sword & shield · casting 2","spell","sword-shield"),
  entry("spell.sword-shield.casting-1","sword-shield-casting-1","Sword & shield · casting 1","spell","sword-shield"),
  entry("defend.sword-shield.crouch-block-2","sword-shield-crouch-block-2","Sword & shield · crouch block 2","defend","sword-shield"),
  entry("defend.sword-shield.crouch-block-idle","sword-shield-crouch-block-idle","Sword & shield · crouch block idle","defend","sword-shield"),
  entry("defend.sword-shield.crouch-block-1","sword-shield-crouch-block-1","Sword & shield · crouch block 1","defend","sword-shield"),
  entry("move.sword-shield.crouch-idle","sword-shield-crouch-idle","Sword & shield · crouch idle","move","sword-shield"),
  entry("move.sword-shield.crouch","sword-shield-crouch","Sword & shield · crouch","move","sword-shield"),
  entry("move.sword-shield.crouching-2","sword-shield-crouching-2","Sword & shield · crouching 2","move","sword-shield"),
  entry("move.sword-shield.crouching-3","sword-shield-crouching-3","Sword & shield · crouching 3","move","sword-shield"),
  entry("move.sword-shield.crouching-1","sword-shield-crouching-1","Sword & shield · crouching 1","move","sword-shield"),
  entry("react.sword-shield.death-2","sword-shield-death-2","Sword & shield · death 2","react","sword-shield"),
  entry("react.sword-shield.death-1","sword-shield-death-1","Sword & shield · death 1","react","sword-shield"),
  entry("idle.sword-shield.idle-2","sword-shield-idle-2","Sword & shield · idle 2","idle","sword-shield"),
  entry("idle.sword-shield.idle-3","sword-shield-idle-3","Sword & shield · idle 3","idle","sword-shield"),
  entry("idle.sword-shield.idle-4","sword-shield-idle-4","Sword & shield · idle 4","idle","sword-shield"),
  entry("idle.sword-shield.idle-1","sword-shield-idle-1","Sword & shield · idle 1","idle","sword-shield"),
  entry("react.sword-shield.impact-2","sword-shield-impact-2","Sword & shield · impact 2","react","sword-shield"),
  entry("react.sword-shield.impact-3","sword-shield-impact-3","Sword & shield · impact 3","react","sword-shield"),
  entry("react.sword-shield.impact-1","sword-shield-impact-1","Sword & shield · impact 1","react","sword-shield"),
  entry("move.sword-shield.jump-2","sword-shield-jump-2","Sword & shield · jump 2","move","sword-shield"),
  entry("move.sword-shield.jump-1","sword-shield-jump-1","Sword & shield · jump 1","move","sword-shield"),
  entry("attack.sword-shield.kick","sword-shield-kick","Sword & shield · kick","attack","sword-shield"),
  entry("spell.sword-shield.power-up","sword-shield-power-up","Sword & shield · power up","spell","sword-shield"),
  entry("move.sword-shield.run-2","sword-shield-run-2","Sword & shield · run 2","move","sword-shield"),
  entry("move.sword-shield.run-1","sword-shield-run-1","Sword & shield · run 1","move","sword-shield"),
  entry("attack.sword-shield.slash-2","sword-shield-slash-2","Sword & shield · slash 2","attack","sword-shield"),
  entry("attack.sword-shield.slash-3","sword-shield-slash-3","Sword & shield · slash 3","attack","sword-shield"),
  entry("attack.sword-shield.slash-4","sword-shield-slash-4","Sword & shield · slash 4","attack","sword-shield"),
  entry("attack.sword-shield.slash-5","sword-shield-slash-5","Sword & shield · slash 5","attack","sword-shield"),
  entry("attack.sword-shield.slash-1","sword-shield-slash-1","Sword & shield · slash 1","attack","sword-shield"),
  entry("move.sword-shield.strafe-2","sword-shield-strafe-2","Sword & shield · strafe 2","move","sword-shield"),
  entry("move.sword-shield.strafe-3","sword-shield-strafe-3","Sword & shield · strafe 3","move","sword-shield"),
  entry("move.sword-shield.strafe-4","sword-shield-strafe-4","Sword & shield · strafe 4","move","sword-shield"),
  entry("move.sword-shield.strafe-1","sword-shield-strafe-1","Sword & shield · strafe 1","move","sword-shield"),
  entry("turn.sword-shield.turn-2","sword-shield-turn-2","Sword & shield · turn 2","turn","sword-shield"),
  entry("turn.sword-shield.turn-1","sword-shield-turn-1","Sword & shield · turn 1","turn","sword-shield"),
  entry("move.sword-shield.walk-2","sword-shield-walk-2","Sword & shield · walk 2","move","sword-shield"),
  entry("move.sword-shield.walk-1","sword-shield-walk-1","Sword & shield · walk 1","move","sword-shield"),
  entry("move.axe.crouch-idle","axe-crouch-idle","Axe · crouch idle","move","axe"),
  entry("move.axe.crouch-to-standing-idle","axe-crouch-to-standing-idle","Axe · crouch to standing idle","move","axe"),
  entry("defend.axe.block-idle","axe-block-idle","Axe · block idle","defend","axe"),
  entry("react.axe.block-react-large","axe-block-react-large","Axe · block react large","react","axe"),
  entry("melee.axe.disarm-over-shoulder","axe-disarm-over-shoulder","Axe · disarm over shoulder","melee","axe"),
  entry("melee.axe.disarm-underarm","axe-disarm-underarm","Axe · disarm underarm","melee","axe"),
  entry("idle.axe.idle-looking-1","axe-idle-looking-1","Axe · idle looking 1","idle","axe"),
  entry("idle.axe.idle-looking-2","axe-idle-looking-2","Axe · idle looking 2","idle","axe"),
  entry("idle.axe.idle","axe-idle","Axe · idle","idle","axe"),
  entry("move.axe.jump","axe-jump","Axe · jump","move","axe"),
  entry("attack.axe.360-high","axe-360-high","Axe · 360 high","attack","axe"),
  entry("attack.axe.360-low","axe-360-low","Axe · 360 low","attack","axe"),
  entry("attack.axe.backhand","axe-backhand","Axe · backhand","attack","axe"),
  entry("attack.axe.downward","axe-downward","Axe · downward","attack","axe"),
  entry("attack.axe.horizontal","axe-horizontal","Axe · horizontal","attack","axe"),
  entry("attack.axe.kick-1","axe-kick-1","Axe · kick 1","attack","axe"),
  entry("attack.axe.kick-2","axe-kick-2","Axe · kick 2","attack","axe"),
  entry("attack.axe.combo-attack-1","axe-combo-attack-1","Axe · combo attack 1","attack","axe"),
  entry("attack.axe.combo-attack-2","axe-combo-attack-2","Axe · combo attack 2","attack","axe"),
  entry("attack.axe.combo-attack-3","axe-combo-attack-3","Axe · combo attack 3","attack","axe"),
  entry("attack.axe.run-jump-attack","axe-run-jump-attack","Axe · run jump attack","attack","axe"),
  entry("react.axe.react-large-from-left","axe-react-large-from-left","Axe · react large from left","react","axe"),
  entry("react.axe.react-large-from-right","axe-react-large-from-right","Axe · react large from right","react","axe"),
  entry("react.axe.react-large-gut","axe-react-large-gut","Axe · react large gut","react","axe"),
  entry("move.axe.run-back","axe-run-back","Axe · run back","move","axe"),
  entry("move.axe.run-forward","axe-run-forward","Axe · run forward","move","axe"),
  entry("idle.axe.taunt-battlecry","axe-taunt-battlecry","Axe · taunt battlecry","idle","axe"),
  entry("idle.axe.taunt-chest-thump","axe-taunt-chest-thump","Axe · taunt chest thump","idle","axe"),
  entry("turn.axe.turn-left-90","axe-turn-left-90","Axe · turn left 90","turn","axe"),
  entry("turn.axe.turn-right-90","axe-turn-right-90","Axe · turn right 90","turn","axe"),
  entry("move.axe.walk-back","axe-walk-back","Axe · walk back","move","axe"),
  entry("move.axe.walk-forward","axe-walk-forward","Axe · walk forward","move","axe"),
  entry("move.axe.walk-left","axe-walk-left","Axe · walk left","move","axe"),
  entry("move.axe.walk-right","axe-walk-right","Axe · walk right","move","axe"),
  entry("melee.axe.equip-over-shoulder","axe-equip-over-shoulder","Axe · equip over shoulder","melee","axe"),
  entry("melee.axe.equip-underarm","axe-equip-underarm","Axe · equip underarm","melee","axe"),
  entry("idle.axe.unarmed-idle-looking-1","axe-unarmed-idle-looking-1","Axe · unarmed idle looking 1","idle","axe"),
  entry("idle.axe.unarmed-idle-looking-2","axe-unarmed-idle-looking-2","Axe · unarmed idle looking 2","idle","axe"),
  entry("idle.axe.unarmed-idle","axe-unarmed-idle","Axe · unarmed idle","idle","axe"),
  entry("move.axe.unarmed-jump-running","axe-unarmed-jump-running","Axe · unarmed jump running","move","axe"),
  entry("move.axe.unarmed-jump","axe-unarmed-jump","Axe · unarmed jump","move","axe"),
  entry("move.axe.unarmed-run-back","axe-unarmed-run-back","Axe · unarmed run back","move","axe"),
  entry("move.axe.unarmed-run-forward","axe-unarmed-run-forward","Axe · unarmed run forward","move","axe"),
  entry("turn.axe.unarmed-turn-left-90","axe-unarmed-turn-left-90","Axe · unarmed turn left 90","turn","axe"),
  entry("turn.axe.unarmed-turn-right-90","axe-unarmed-turn-right-90","Axe · unarmed turn right 90","turn","axe"),
  entry("move.axe.unarmed-walk-back","axe-unarmed-walk-back","Axe · unarmed walk back","move","axe"),
  entry("move.axe.unarmed-walk-forward","axe-unarmed-walk-forward","Axe · unarmed walk forward","move","axe"),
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
