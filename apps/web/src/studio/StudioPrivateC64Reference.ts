import {createAnimationSampler,validateAnimationClip,
  type AnimationClipV1,type AnatomicalGraphV1} from "@trilok/character-core";

/** Developer-only Kevin authored C6.4 pose preview. The private source
 * bake must exist under gitignored .local/kevin-c64. No Kevin FBX, clip JSON,
 * source catalog or motion curve is committed/distributed by normal builds.
 * Private source evaluation is enabled ONLY in the Vite dev server, with
 * an explicit URL flag; this module never provides export/download APIs. */
export const PRIVATE_C64_REVIEW=import.meta.env.DEV && typeof location!=="undefined" &&
  new URLSearchParams(location.search).has("c64-private-review");
const privateClips=import.meta.glob<{default:AnimationClipV1}>(
  "../../../../.local/kevin-c64/*.clip.json",{eager:true});
export const C64_HOLDING_PRESETS=Object.freeze([
  ["melee-combat-idle-1h","Sword ready — Kevin","right"],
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
  "sword-shield-right":"melee-combat-idle-1h",
  "longsword-right":"melee-combat-idle-2h",
  "staff-right":"melee-combat-idle-polearm",
  "bow-right":"archer-bow-idle-01",
});
export function preferredPrivateC64HoldingPreset(equipment:string):
  (typeof C64_HOLDING_PRESETS)[number]|undefined {
  const id=C64_DEFAULT_EQUIPMENT_CLIPS[equipment];
  return availablePrivateC64HoldingPresets.find(p=>p[0]===id);
}

const CLIP_DIR="../../../../.local/kevin-c64/";
export const availablePrivateC64HoldingPresets=PRIVATE_C64_REVIEW?
  C64_HOLDING_PRESETS.filter(([id])=>!!privateClips[CLIP_DIR+id+".clip.json"]):[];
export function loadPrivateC64HoldingClip(id:string,graph:AnatomicalGraphV1):AnimationClipV1 {
  if(!PRIVATE_C64_REVIEW||!C64_HOLDING_PRESETS.some(entry=>entry[0]===id))
    throw Error("Private Kevin C6.4 review disabled");
  const clip=privateClips[CLIP_DIR+id+".clip.json"]?.default;
  if(!clip||clip.id!==id)throw Error("Missing authorized local Kevin clip "+id);
  validateAnimationClip(clip,graph);
  // Validate canonical channel mapping before connecting to playback state.
  createAnimationSampler(clip,graph);
  if(clip.rootMotion!=="locked"||clip.tracks.some(t=>t.channel==="translation"))
    throw Error("Private upper animation attempted root translation");
  return clip;
}
