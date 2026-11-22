import {createAnimationSampler,validateAnimationClip,
  type AnimationClipV1,type AnatomicalGraphV1} from "@trilok/character-core";

/** Kevin gameplay-integrated C6.4 motion, using the same canonical baked-asset
 * delivery model as approved Kevin Basic Motions. Original FBX archives and
 * publisher asset packs must never be shipped or offered for standalone export.
 * Optional .local inputs are development-only, not production dependencies. */
export const PRIVATE_C64_REVIEW=import.meta.env.DEV && typeof location!=="undefined" &&
  new URLSearchParams(location.search).has("c64-private-review");
const privateClips=import.meta.glob<{default:AnimationClipV1}>(
  "../../../../.local/kevin-c64/*.clip.json",{eager:true});
const integratedClips=import.meta.glob<{default:AnimationClipV1}>(
  "../../../../assets/animations/studio-v1/kevin/c64/*.clip.json",{eager:true});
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
const GAME_CLIP_DIR="../../../../assets/animations/studio-v1/kevin/c64/";
const gameClip=(id:string):AnimationClipV1|undefined=>
  integratedClips[GAME_CLIP_DIR+id+".clip.json"]?.default;
const ownerClips=new Map<string,AnimationClipV1>();
const permittedIds=new Set<string>(C64_HOLDING_PRESETS.map(p=>p[0]));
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
  if(clip.rootMotion!=="locked"||clip.tracks.some(t=>t.channel==="translation"))
    throw Error("Kevin upper-body clip attempted root displacement");
  return clip;
}
/** Game-integrated Kevin clips are the default, like Kevin Basic Motions.
 * Owner-local or private development clips are optional fallback inputs. */
export let availablePrivateC64HoldingPresets=Object.freeze(
  C64_HOLDING_PRESETS.filter(([id])=>!!gameClip(id)||PRIVATE_C64_REVIEW&&
    !!privateClips[CLIP_DIR+id+".clip.json"]));
/** Browser-local owner review of private canonical bake output.
 * Nothing is uploaded, stored persistently, or exported by the site.
 * Every selected file must pass canonical C1 validation before registration. */
export async function importOwnerC64Clips(files:readonly File[],
  graph:AnatomicalGraphV1):Promise<number> {
  if(files.length<1||files.length>23)throw Error("Choose 1–23 Kevin C6.4 clips");
  const staged=new Map<string,AnimationClipV1>();
  for(const file of files){
    if(!file.name.endsWith(".clip.json")||file.size<=0||file.size>2_000_000)
      throw Error("Unexpected Kevin private clip file");
    const clip=JSON.parse(await file.text()) as AnimationClipV1;
    if(file.name!==clip.id+".clip.json"||staged.has(clip.id))
      throw Error("Unexpected or duplicate Kevin C6.4 filename");
    staged.set(clip.id,validatedC64Clip(clip,graph));
  }
  for(const [id,clip] of staged)ownerClips.set(id,clip);
  availablePrivateC64HoldingPresets=Object.freeze(C64_HOLDING_PRESETS.filter(
    ([id])=>!!gameClip(id)||ownerClips.has(id)||PRIVATE_C64_REVIEW&&
      !!privateClips[CLIP_DIR+id+".clip.json"]));
  return staged.size;
}
export function loadPrivateC64HoldingClip(id:string,graph:AnatomicalGraphV1):
  AnimationClipV1 {
  if(!permittedIds.has(id))throw Error("Unknown Kevin C6.4 holding clip");
  const clip=gameClip(id)??ownerClips.get(id)??(PRIVATE_C64_REVIEW?
    privateClips[CLIP_DIR+id+".clip.json"]?.default:undefined);
  if(!clip||clip.id!==id)throw Error("Kevin combat clip not available in game or owner inputs");
  return validatedC64Clip(clip,graph);
}
