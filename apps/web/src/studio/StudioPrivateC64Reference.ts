import {createAnimationSampler,validateAnimationClip,
  type AnimationClipV1,type AnatomicalGraphV1} from "@trilok/character-core";

/** Kevin's canonical combat clips are checked-in game assets, exactly like
 * Basic Motions. No player-side clip/model upload, original FBX distribution,
 * second skeleton, or standalone motion export is part of this runtime. */
const integratedClips=import.meta.glob<{default:AnimationClipV1}>(
  "../../../../assets/animations/studio-v1/kevin/c64/*.clip.json",{eager:true});
export const C64_HOLDING_PRESETS=Object.freeze([
  ["melee-combat-idle-1h","Sword ready — Kevin","right"],
  ["melee-sword-shield-ready","Sword and shield ready — Kevin 1H + C5 shield","sword-shield-right"],
  ["melee-combat-idle-2h","Two-hand sword ready — Kevin","longsword-right"],
  ["melee-combat-idle-polearm","Polearm ready — Kevin","staff-right"],
  ["melee-weapon-hold-2h","Two-hand weapon hold — Kevin","longsword-right"],
  ["melee-weapon-hold-polearm","Polearm hold — Kevin","staff-right"],
  ["melee-shoulder-carry-01","Shoulder carry — Kevin","right"],
  ["melee-shoulder-carry-02","Shoulder carry alternate — Kevin","right"],
  ["archer-bow-idle-01","Bow ready — Kevin","bow-right"],
  ["archer-bow-idle-02","Bow ready alternate — Kevin","bow-right"],
  ["archer-bow-shot-hold","Drawn bow hold — Kevin","bow-right"],
  ["spellcasting-enter","Enter spell stance — Kevin","none"],
  ["spellcasting-idle","Spell-ready idle — Kevin","none"],
  ["spellcasting-exit","Exit spell stance — Kevin","none"],
  ["spellcasting-book-right","Held book — Kevin","none"],
  ["spellcasting-directional-right-load","One-hand charge — Kevin","none"],
  ["spellcasting-two-hand-load","Two-hand charge — Kevin","none"],
  ["spellcasting-call-left-load","Call-spell preparation — Kevin","none"],
  ["spellcasting-omni-load","Area spell preparation — Kevin","none"],
  ["throwing-combat-idle","Throw-ready idle — Kevin","none"],
  ["throwing-spear-hold","Spear prethrow hold — Kevin","none"],
  ["throwing-weapon-hold","Weapon prethrow hold — Kevin","none"],
  ["throwing-boomerang-hold","Boomerang prethrow hold — Kevin","none"],
  ["throwing-ball-hold","Stone/ball prethrow hold — Kevin","none"],
] as const);

/** Default source-authored holding choices. A left-hand clip is never silently
 * mirrored from a right-handed Kevin source: use the explicit C5 fallback
 * until that handedness has its own validated calibration. */
export const C64_DEFAULT_EQUIPMENT_CLIPS:Readonly<Record<string,string>>=Object.freeze({
  right:"melee-combat-idle-1h",
  "sword-shield-right":"melee-sword-shield-ready",
  "longsword-right":"melee-combat-idle-2h",
  "staff-right":"melee-combat-idle-polearm",
  "bow-right":"archer-bow-idle-01",
});
export function preferredPrivateC64HoldingPreset(equipment:string):
  (typeof C64_HOLDING_PRESETS)[number]|undefined {
  const id=C64_DEFAULT_EQUIPMENT_CLIPS[equipment];
  return availablePrivateC64HoldingPresets.find(p=>p[0]===id);
}


const GAME_CLIP_DIR="../../../../assets/animations/studio-v1/kevin/c64/";
const gameClip=(id:string):AnimationClipV1|undefined=>
  integratedClips[GAME_CLIP_DIR+id+".clip.json"]?.default;
/** A presentation preset can reuse an existing genuine authored source clip.
 * This is not an additional Kevin motion or a duplicated baked resource. */
export const C64_PRESET_SOURCE:Readonly<Record<string,string>>=Object.freeze({
  "melee-sword-shield-ready":"melee-combat-idle-1h",
});
export const resolveC64PresetClip=(presetId:string):string=>
  C64_PRESET_SOURCE[presetId]??presetId;
const permittedIds=new Set<string>(C64_HOLDING_PRESETS.map(p=>resolveC64PresetClip(p[0])));
/** Kevin's pelvis track is a presentation-only offset on the Studio
 * character's visual root. The gameplay actor/root remains simulation-owned.
 * Rotation pose layers never include this channel; the base sampled pose does.
 */
export function validateC64VisualRootTranslation(clip:AnimationClipV1):void {
  const translations=clip.tracks.filter(t=>t.channel==="translation");
  if(clip.rootMotion==="locked"&&translations.length!==0)
    throw Error("Locked Kevin clip contains root translation");
  if(clip.rootMotion==="visual_only"&&translations.length!==1)
    throw Error("Visual-only Kevin clip requires exactly one root translation track");
  for(const track of translations){
    if(track.jointId!==clip.rig.rootJointId||
      track.values.some(value=>Math.hypot(...value)>.25+1e-8))
      throw Error("Kevin visual pelvis translation exceeds the 25 cm presentation bound");
  }
}
function validatedC64Clip(clip:AnimationClipV1,graph:AnatomicalGraphV1):
  AnimationClipV1 {
  if(!permittedIds.has(clip.id)||clip.source.kind!=="external"||
    clip.source.creator!=="kevin-iglesias"||
    clip.source.revision!=="human-free-combat-holds-v1"||
    clip.source.license!=="Unity Asset Store EULA"||
    !/^[0-9a-f]{64}$/.test(clip.source.sha256??""))
    throw Error("Unrecognized Kevin C6.4 clip provenance");
  validateAnimationClip(clip,graph);
  createAnimationSampler(clip,graph);
  validateC64VisualRootTranslation(clip);
  return clip;
}
/** All 23 gameplay-authored Kevin clips are included at build time.
 * Equipment presets select these clips without external files or loading. */
export const availablePrivateC64HoldingPresets=Object.freeze(
  C64_HOLDING_PRESETS.filter(([id])=>!!gameClip(resolveC64PresetClip(id))));
export function loadPrivateC64HoldingClip(id:string,graph:AnatomicalGraphV1):
  AnimationClipV1 {
  const resolved=resolveC64PresetClip(id);
  if(!permittedIds.has(resolved))throw Error("Unknown Kevin combat holding clip");
  const clip=gameClip(resolved);
  if(!clip||clip.id!==resolved)throw Error("Bundled Kevin combat clip missing: "+resolved);
  return validatedC64Clip(clip,graph);
}
