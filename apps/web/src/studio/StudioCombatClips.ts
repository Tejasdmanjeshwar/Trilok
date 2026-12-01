import {createAnimationSampler,validateAnimationClip,
  type AnimationClipV1,type AnatomicalGraphV1} from "@trilok/character-core";
import {animationLabel,assetIdFor} from "./StudioAnimationCatalog";

/** Kevin's canonical combat clips are checked-in game assets, exactly like
 * Basic Motions. No player-side clip/model upload, original FBX distribution,
 * second skeleton, or standalone motion export is part of this runtime. */
const integratedClips=import.meta.glob<{default:AnimationClipV1}>(
  "../../../../assets/animations/library/combat/*.clip.json",{eager:true});
export const COMBAT_HOLD_PRESETS=Object.freeze([
  ["melee-combat-idle-1h",animationLabel("melee-combat-idle-1h"),"right"],
  ["melee-sword-shield-ready",animationLabel("melee-sword-shield-ready"),"sword-shield-right"],
  ["melee-combat-idle-2h",animationLabel("melee-combat-idle-2h"),"longsword-right"],
  ["melee-combat-idle-polearm",animationLabel("melee-combat-idle-polearm"),"staff-right"],
  ["melee-weapon-hold-2h",animationLabel("melee-weapon-hold-2h"),"longsword-right"],
  ["melee-weapon-hold-polearm",animationLabel("melee-weapon-hold-polearm"),"staff-right"],
  ["melee-shoulder-carry-01",animationLabel("melee-shoulder-carry-01"),"right"],
  ["melee-shoulder-carry-02",animationLabel("melee-shoulder-carry-02"),"right"],
  ["melee-combat-idle-1h-mirrored",animationLabel("melee-combat-idle-1h-mirrored"),"left"],
  ["melee-sword-shield-ready-mirrored",animationLabel("melee-sword-shield-ready-mirrored"),"sword-shield-left"],
  ["melee-combat-idle-2h-mirrored",animationLabel("melee-combat-idle-2h-mirrored"),"longsword-left"],
  ["melee-combat-idle-polearm-mirrored",animationLabel("melee-combat-idle-polearm-mirrored"),"staff-left"],
  ["melee-weapon-hold-2h-mirrored",animationLabel("melee-weapon-hold-2h-mirrored"),"longsword-left"],
  ["melee-weapon-hold-polearm-mirrored",animationLabel("melee-weapon-hold-polearm-mirrored"),"staff-left"],
  ["melee-shoulder-carry-01-mirrored",animationLabel("melee-shoulder-carry-01-mirrored"),"left"],
  ["melee-shoulder-carry-02-mirrored",animationLabel("melee-shoulder-carry-02-mirrored"),"left"],
  ["archer-bow-idle-01",animationLabel("archer-bow-idle-01"),"bow-left"],
  ["archer-bow-idle-02",animationLabel("archer-bow-idle-02"),"bow-left"],
  ["archer-bow-shot-hold",animationLabel("archer-bow-shot-hold"),"bow-left"],
  ["archer-bow-idle-01-mirrored",animationLabel("archer-bow-idle-01-mirrored"),"bow-right"],
  ["archer-bow-idle-02-mirrored",animationLabel("archer-bow-idle-02-mirrored"),"bow-right"],
  ["archer-bow-shot-hold-mirrored",animationLabel("archer-bow-shot-hold-mirrored"),"bow-right"],
  ["spellcasting-enter",animationLabel("spellcasting-enter"),"none"],
  ["spellcasting-idle",animationLabel("spellcasting-idle"),"none"],
  ["spellcasting-exit",animationLabel("spellcasting-exit"),"none"],
  ["spellcasting-book-right",animationLabel("spellcasting-book-right"),"none"],
  ["spellcasting-directional-right-load",animationLabel("spellcasting-directional-right-load"),"none"],
  ["spellcasting-two-hand-load",animationLabel("spellcasting-two-hand-load"),"none"],
  ["spellcasting-call-left-load",animationLabel("spellcasting-call-left-load"),"none"],
  ["spellcasting-omni-load",animationLabel("spellcasting-omni-load"),"none"],
  ["throwing-combat-idle",animationLabel("throwing-combat-idle"),"none"],
  ["throwing-spear-hold",animationLabel("throwing-spear-hold"),"none"],
  ["throwing-weapon-hold",animationLabel("throwing-weapon-hold"),"none"],
  ["throwing-boomerang-hold",animationLabel("throwing-boomerang-hold"),"none"],
  ["throwing-ball-hold",animationLabel("throwing-ball-hold"),"none"],
  ["throwing-spear-hold-mirrored",animationLabel("throwing-spear-hold-mirrored"),"none"],
  ["throwing-weapon-hold-mirrored",animationLabel("throwing-weapon-hold-mirrored"),"none"],
  ["throwing-boomerang-hold-mirrored",animationLabel("throwing-boomerang-hold-mirrored"),"none"],
  ["throwing-ball-hold-mirrored",animationLabel("throwing-ball-hold-mirrored"),"none"],
] as const);

/** Default authored holding choices. The source's own hand plays the original
 * clip; the other hand plays its baked mirror (model-space reflection on this
 * body, see animation-mirror.ts). The procedural weapon-ready pose remains a
 * separate alternative with its own left and right. */
export const COMBAT_DEFAULT_EQUIPMENT_CLIPS:Readonly<Record<string,string>>=Object.freeze({
  right:"melee-combat-idle-1h",
  "sword-shield-right":"melee-sword-shield-ready",
  "longsword-right":"melee-combat-idle-2h",
  "staff-right":"melee-combat-idle-polearm",
  // Kevin's archer holds the bow in the anatomical left hand (measured grip).
  "bow-left":"archer-bow-idle-01",
  left:"melee-combat-idle-1h-mirrored",
  "sword-shield-left":"melee-sword-shield-ready-mirrored",
  "longsword-left":"melee-combat-idle-2h-mirrored",
  "staff-left":"melee-combat-idle-polearm-mirrored",
  "bow-right":"archer-bow-idle-01-mirrored",
});
/** The C5 bow frame (socket offset, string and arrow) must match the stage of
 * the authored bow clip. Leaving the C5 bow at "rest" while Kevin raises the
 * bow arm to full draw attached the hanging-bow frame to an aiming hand, so the
 * bow lay flat with no arrow. Bow clips not listed here hold the bow at rest. */
export const COMBAT_ARCHERY_STATE:Readonly<Record<string,"rest"|"aim">>=Object.freeze({
  "archer-bow-idle-01":"rest",
  "archer-bow-idle-02":"rest",
  "archer-bow-shot-hold":"aim",
  "archer-bow-idle-01-mirrored":"rest",
  "archer-bow-idle-02-mirrored":"rest",
  "archer-bow-shot-hold-mirrored":"aim",
});
export function preferredCombatHoldPreset(equipment:string):
  (typeof COMBAT_HOLD_PRESETS)[number]|undefined {
  const id=COMBAT_DEFAULT_EQUIPMENT_CLIPS[equipment];
  return availableCombatHoldPresets.find(p=>p[0]===id);
}


const GAME_CLIP_DIR="../../../../assets/animations/library/combat/";
const gameClip=(id:string):AnimationClipV1|undefined=>
  integratedClips[GAME_CLIP_DIR+id+".clip.json"]?.default;
/** A presentation preset can reuse an existing genuine authored source clip.
 * This is not an additional Kevin motion or a duplicated baked resource. */
export const COMBAT_PRESET_SOURCE:Readonly<Record<string,string>>=Object.freeze({
  "melee-sword-shield-ready":"melee-combat-idle-1h",
  "melee-sword-shield-ready-mirrored":"melee-combat-idle-1h-mirrored",
});
export const resolveCombatPresetClip=(presetId:string):string=>{
  const id=assetIdFor(presetId);
  return COMBAT_PRESET_SOURCE[id]??id;
};
const permittedIds=new Set<string>(COMBAT_HOLD_PRESETS.map(p=>resolveCombatPresetClip(p[0])));
/** Kevin's pelvis track is a presentation-only offset on the Studio
 * character's visual root. The gameplay actor/root remains simulation-owned.
 * Rotation pose layers never include this channel; the base sampled pose does.
 */
export function validateVisualRootTranslation(clip:AnimationClipV1):void {
  const translations=clip.tracks.filter(t=>t.channel==="translation");
  if(clip.rootMotion==="locked"&&translations.length!==0)
    throw Error("Locked combat clip contains root translation");
  if(clip.rootMotion==="visual_only"&&translations.length!==1)
    throw Error("Visual-only combat clip requires exactly one root translation track");
  for(const track of translations){
    if(track.jointId!==clip.rig.rootJointId||
      track.values.some(value=>Math.hypot(...value)>.25+1e-8))
      throw Error("Combat clip visual pelvis translation exceeds the 25 cm presentation bound");
  }
}
function validatedCombatClip(clip:AnimationClipV1,graph:AnatomicalGraphV1):
  AnimationClipV1 {
  if(!permittedIds.has(clip.id)||clip.source.kind!=="external"||
    clip.source.creator!=="kevin-iglesias"||
    clip.source.revision!=="human-free-combat-holds-v1"||
    clip.source.license!=="Unity Asset Store EULA"||
    !/^[0-9a-f]{64}$/.test(clip.source.sha256??""))
    throw Error("Unrecognized combat clip provenance");
  validateAnimationClip(clip,graph);
  createAnimationSampler(clip,graph);
  validateVisualRootTranslation(clip);
  return clip;
}
/** All 23 gameplay-authored Kevin clips and their 14 baked mirrors are included at build time.
 * Equipment presets select these clips without external files or loading. */
export const availableCombatHoldPresets=Object.freeze(
  COMBAT_HOLD_PRESETS.filter(([id])=>!!gameClip(resolveCombatPresetClip(id))));
export function loadCombatHoldClip(id:string,graph:AnatomicalGraphV1):
  AnimationClipV1 {
  const resolved=resolveCombatPresetClip(id);
  if(!permittedIds.has(resolved))throw Error("Unknown combat hold clip");
  const clip=gameClip(resolved);
  if(!clip||clip.id!==resolved)throw Error("Bundled combat clip missing: "+resolved);
  return validatedCombatClip(clip,graph);
}
