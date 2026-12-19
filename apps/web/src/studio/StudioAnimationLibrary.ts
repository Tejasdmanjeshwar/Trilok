import {validateAnimationClip,type AnimationClipV1,type AnatomicalGraphV1} from "@trilok/character-core";
import idle from "../../../../assets/animations/library/locomotion/alt/human-idle.clip.json";
import walk from "../../../../assets/animations/library/locomotion/alt/human-walk.clip.json";
import jog from "../../../../assets/animations/library/locomotion/alt/human-run.clip.json";
import sprint from "../../../../assets/animations/library/locomotion/alt/human-sprint.clip.json";
import basicMotionsCatalog from "../../../../assets/animations/sources/kevin-basic-motions-v1.json";
import directionalMotionMap from "../../../../assets/animations/library/locomotion/directional/locomotion-map.json";
import actionManifest from "../../../../assets/animations/library/actions/manifest.json";
import traversalManifest from "../../../../assets/animations/library/locomotion/traversal/manifest.json";
import {ANIMATION_CATALOG,animationLabel,assetIdFor} from "./StudioAnimationCatalog";
import {matchClipStart} from "./StudioPoseMatch";
import {FEINT_ID,FEINT_SOURCE_ID,buildFeintClip,feintReturnWeight} from "./StudioFeint";
import swordReady from "../../../../assets/animations/library/combat/melee-combat-idle-1h.clip.json";
import type {LocomotionGait,TravelDirection,LocomotionPhaseReferenceV1} from "@trilok/character-core";
export const SHOW_ALL_DIRECTIONAL_CLIPS=typeof location!=="undefined" &&
  (new URLSearchParams(location.search).has("all-directional-clips")||
    new URLSearchParams(location.search).has("c63-kevin-review"));
const directionalClips=new Map<string,AnimationClipV1>();
/** Called by an opt-in, separately bundled Studio chunk; ordinary gameplay
 * and normal Studio do not import any unapproved directional clip. */
export function registerDirectionalLocomotion(entries:readonly {id:string;label:string;clip:AnimationClipV1}[]):void{
  if(directionalClips.size||entries.length!==24||
    new Set(entries.map(e=>e.id)).size!==24)
    throw new Error("Invalid C6.3 review registration");
  const selected=new Set(basicMotionsCatalog.c63ReviewClips.map(e=>e.id));
  for(const entry of entries)if(!selected.has(entry.id)||entry.clip.id!==entry.id)
    throw new Error("Unexpected directional clip "+entry.id);
  for(const entry of entries)directionalClips.set(entry.id,entry.clip);
  // Owner-approved 24 motion assets are always available to the movement
  // mixer after explicit lazy-loading, but ordinary Studio's solo selector
  // remains small. The separate review URL still exposes all 27 solos.
  if(SHOW_ALL_DIRECTIONAL_CLIPS)
    STUDIO_ANIMATIONS.splice(STUDIO_ANIMATIONS.length-1,0,
      ...entries.map(({id})=>({id,label:animationLabel(id)})));
}


/** Approved source-backed motions, independent of Studio controls or playback. */
const library = [
  {id:"human-idle",label:animationLabel("human-idle"),clip:idle},
  {id:"human-walk",label:animationLabel("human-walk"),clip:walk},
  {id:"human-jog",label:animationLabel("human-jog"),clip:jog},
  {id:"human-sprint",label:animationLabel("human-sprint"),clip:sprint},
] as const;

// Canonical game-integrated JSON resources are bundled at build time.
const baseLocomotionBakes = import.meta.glob<{default:AnimationClipV1}>(
  "../../../../assets/animations/library/locomotion/base/*.clip.json",{eager:true});
const baseLocomotionLibrary = basicMotionsCatalog.clips.flatMap(({id})=>{
  const label=animationLabel(id);
  const path="../../../../assets/animations/library/locomotion/base/"+id+".clip.json";
  const clip=baseLocomotionBakes[path]?.default;
  return clip?[{id,label,clip}]:[];
});

// C6.5 full-body actions and traversal: CC0 source, locked pelvis, hip path
// in a reference-only trajectory (shown by StudioRootTrajectory).
const actionBakes = import.meta.glob<{default:AnimationClipV1}>(
  "../../../../assets/animations/library/actions/*.clip.json",{eager:true});
const traversalBakes = import.meta.glob<{default:AnimationClipV1}>(
  "../../../../assets/animations/library/locomotion/traversal/*.clip.json",{eager:true});
// C6.5 Kevin action clips (strike, bash, bow draw/release, throws, cast):
// one-shot, whole body, hip path in a reference-only trajectory. Globbed so
// the Studio builds before the reviewed bake is committed.
const kevinActionBakes = import.meta.glob<{default:AnimationClipV1}>(
  "../../../../assets/animations/library/combat-actions/*.clip.json",{eager:true});
type KevinActionManifest={families:{entries:{id:string;events:{kind:string;at:number}[]}[];
  /** Baked other-hand copies (the throws), with the source clip's markers. */
  mirroredEntries?:{id:string;events?:{kind:string;at:number}[]}[]}[]};
/** Kevin's prop attachments for the archer clips (B-handProp.L/R relative to
 * the target hand and chest, baked by the Kevin source baker). */
export interface StudioClipProps {
  readonly clipId:string;
  readonly timesSeconds:readonly number[];
  readonly propHand:"L"|"R";
  readonly holders:{readonly handL:string;readonly handR:string;readonly chest:string};
  /** Rows of [x,y,z,qx,qy,qz,qw] per key. */
  readonly tracks:{readonly handL:readonly (readonly number[])[];readonly handR:readonly (readonly number[])[];
    readonly chestL:readonly (readonly number[])[];readonly chestR:readonly (readonly number[])[]};
}
const kevinActionProps=new Map(Object.values(import.meta.glob<{default:StudioClipProps}>(
  "../../../../assets/animations/library/combat-actions/*.props.json",{eager:true}))
  .map(m=>[m.default.clipId,m.default]));
/** Prop attachments for a clip (asset or product ID), if it has any. */
export function studioClipProps(id:string|null):StudioClipProps|undefined {
  return id?kevinActionProps.get(assetIdFor(id)):undefined;
}
const kevinActionManifest=Object.values(import.meta.glob<{default:KevinActionManifest}>(
  "../../../../assets/animations/library/combat-actions/manifest.json",{eager:true}))[0]?.default;
// C6.5 motion variety (more idles, strafe runs, talk, fall and a second
// motion style for idles and locomotion): whole body, looping or one-shot,
// hip path in a reference-only trajectory. Globbed like the actions above.
const variantBakes = import.meta.glob<{default:AnimationClipV1}>(
  "../../../../assets/animations/library/variants/*.clip.json",{eager:true});
const variantManifest=Object.values(import.meta.glob<{default:KevinActionManifest}>(
  "../../../../assets/animations/library/variants/manifest.json",{eager:true}))[0]?.default;
// C6.5 archery source clip (Bow · arrow from quiver: reach to the quiver,
// draw the arrow out overhead, nock, draw to the anchor), retargeted by the
// archery source baker. Globbed so the Studio builds before the bake lands.
const archeryActionBakes = import.meta.glob<{default:AnimationClipV1}>(
  "../../../../assets/animations/library/archery-actions/*.clip.json",{eager:true});
type ArcheryActionManifest={entries:{id:string;events:{kind:string;at:number}[];
  arrowInDrawHand:readonly [number,number,number]}[]};
const archeryActionManifest=Object.values(import.meta.glob<{default:ArcheryActionManifest}>(
  "../../../../assets/animations/library/archery-actions/manifest.json",{eager:true}))[0]?.default;
// C6.6 Mixamo packs (greatsword, sword and shield, axe, ...): whole body,
// looping or one-shot, hip path in a reference-only trajectory, baked by
// scripts/bake-c66-mixamo-packs.mjs. Manifests are bundled; the clips are
// fetched on demand (ensureStudioAnimation) so they don't weigh on startup.
type MixamoPackManifest={pack:string;label:string;rig?:string;
  grip?:{handleLeftToRightInWrist:{right:[number,number,number];left:[number,number,number]};
    rightHandUpperShare:number};
  entries:{id:string;playback:"loop"|"once";events:{kind:string;at:number}[];
    holder?:{bone:"chest"|"pelvis";direction:"take"|"put"}}[]};
const mixamoPackManifests=Object.values(import.meta.glob<{default:MixamoPackManifest}>(
  "../../../../assets/animations/library/mixamo-packs/*/manifest.json",{eager:true})).map(m=>m.default);
const mixamoPackLoaders=import.meta.glob<{default:AnimationClipV1}>(
  "../../../../assets/animations/library/mixamo-packs/*/*.clip.json");
/** How each source rig held its weapons: measured by the baker from that
 * rig's two-handed pack (Mixamo: greatsword; Explosive: the RPG two-hand
 * set), shared by every pack on the rig (a direction fixed to a source hand
 * stays fixed to the target wrist). Undefined for other clips: the grip
 * solver then uses the anatomical fist line. */
const rigOf=(m:MixamoPackManifest)=>m.rig??"mixamo";
const sourceGripByRig=new Map(mixamoPackManifests.filter(m=>m.grip).map(m=>[rigOf(m),m.grip!] as const));
const mixamoPackRig=new Map(mixamoPackManifests.map(m=>[m.pack,rigOf(m)] as const));
export function studioClipSourceGrip(id:string|null|undefined):
  {readonly handleLeftToRightInWrist:{readonly right:readonly [number,number,number];
    readonly left:readonly [number,number,number]};readonly rightHandUpperShare:number}|undefined{
  const pack=id?mixamoPackClipPack.get(assetIdFor(id)):undefined;
  return pack?sourceGripByRig.get(mixamoPackRig.get(pack)!):undefined;
}
/** Draw and sheathe clips (C6.6 batch 4): the bone that carries the weapon's
 * holder, whether the clip takes the weapon from it or puts it there, and
 * the swap marker (0..1) where it changes between body and hand. */
export function studioClipHolder(id:string|null|undefined):
  {readonly bone:"chest"|"pelvis";readonly direction:"take"|"put";readonly swapAt:number}|undefined{
  if(!id)return undefined;
  const asset=assetIdFor(id);
  for(const m of mixamoPackManifests){
    const e=m.entries.find(x=>x.id===asset);
    if(!e?.holder)continue;
    const swap=e.events.find(x=>x.kind==="swap");
    if(!swap)throw new Error("Holder clip without a swap marker: "+asset);
    return {bone:e.holder.bone,direction:e.holder.direction,swapAt:swap.at};
  }
  return undefined;
}
const mixamoPackClipPack=new Map(mixamoPackManifests.flatMap(m=>m.entries.map(e=>[e.id,m.pack] as const)));
/** The arrow in the draw hand from the grab to the nock: its direction in
 * the draw wrist's frame, as the clip's hand holds it at the nock. */
export function studioArrowInDrawHand(id:string|null):readonly [number,number,number]|undefined{
  return id?archeryActionManifest?.entries.find(e=>e.id===assetIdFor(id))?.arrowInDrawHand:undefined;
}
const catalogOrder=(id:string):number=>ANIMATION_CATALOG.findIndex(e=>e.assetId===id);
const FULL_BODY_SOURCES:readonly {creator:string;license:string;revisions:readonly string[]}[]=[
  {creator:"quaternius",license:"CC0-1.0",revisions:["ual1-standard-v1","ual2-standard-v1"]},
  {creator:"kevin-iglesias",license:"Unity Asset Store EULA",
    revisions:["human-free-combat-actions-v1","human-free-variants-v1"]},
  {creator:"mixamo",license:"Mixamo terms of use",revisions:["archery-source-actions-v1","mixamo-packs-v1"]},
  // Owner (20 Dec): Explosive's RPG Character pack, through the Mixamo pack baker.
  {creator:"explosive",license:"Unity Asset Store EULA",revisions:["mixamo-packs-v1"]},
];
function fullBodyClip(clip:AnimationClipV1):AnimationClipV1 {
  const known=FULL_BODY_SOURCES.some(s=>s.creator===clip.source.creator&&
    s.license===clip.source.license&&s.revisions.includes(clip.source.revision??""));
  if(clip.source.kind!=="external"||!known||
    !/^[0-9a-f]{64}$/.test(clip.source.sha256??"")||clip.rootMotion!=="locked"||
    clip.tracks.some(t=>t.channel==="translation")||!clip.rootTrajectory)
    throw new Error("Unrecognized full-body action clip "+clip.id);
  return clip;
}

/** Presentation timing markers (`at` is 0..1 of the clip). Hints for the
 * Studio timeline and effects only; they never decide hits or blocks. */
export type StudioClipEventKind="windup"|"strike"|"release"|"recover"|
  "guard-on"|"guard-off"|"takeoff"|"land"|"impact"|
  /** A carried prop changes holder: a bow between hand and back, a melee
   * weapon between hand and its scabbard or strap (draw and sheathe). */
  "swap"|
  /** The draw hand takes an arrow from the quiver; the arrow reaches the string. */
  "grab"|"nock";
export interface StudioClipEvent {readonly kind:StudioClipEventKind;readonly at:number}
const EVENT_KINDS=new Set<string>(["windup","strike","release","recover",
  "guard-on","guard-off","takeoff","land","impact","swap","grab","nock"]);
const clipEvents=new Map<string,readonly StudioClipEvent[]>(
  [...actionManifest.entries,...traversalManifest.entries,
    ...(kevinActionManifest?.families.flatMap(f=>f.entries)??[]),
    ...(kevinActionManifest?.families.flatMap(f=>(f.mirroredEntries??[])
      .map(e=>({id:e.id,events:e.events??[]})))??[]),
    ...(variantManifest?.families.flatMap(f=>f.entries)??[]),
    ...(archeryActionManifest?.entries??[]),
    ...mixamoPackManifests.flatMap(m=>m.entries)].map(entry=>{
    const events=(entry.events as {kind:string;at:number}[]).map(e=>{
      if(!EVENT_KINDS.has(e.kind)||!(e.at>=0&&e.at<=1))
        throw new Error("Invalid timing marker in "+entry.id);
      return Object.freeze({kind:e.kind as StudioClipEventKind,at:e.at});
    });
    return [entry.id,Object.freeze(events)];
  }));

const bakedFullBodySources=[...Object.values(actionBakes),...Object.values(traversalBakes),
  ...Object.values(kevinActionBakes),...Object.values(variantBakes),...Object.values(archeryActionBakes)]
  .map(module=>fullBodyClip(module.default));
// Bow · release starts where Bow · arrow from quiver ends (full draw) and
// eases into its own authored motion (see StudioPoseMatch): the two come
// from different sources and their full-draw poses differ.
export const RELEASE_ID="archer-bow-shot-release";
export const RELEASE_AFTER_ID="archer-draw-arrow-from-quiver";
export const RELEASE_MATCH_SECONDS=.25;
const releaseAfter=bakedFullBodySources.find(c=>c.id===RELEASE_AFTER_ID);
const bakedFullBody=bakedFullBodySources.map(clip=>clip.id===RELEASE_ID&&releaseAfter?
  matchClipStart(clip,releaseAfter,RELEASE_MATCH_SECONDS):clip);
// Runtime-built from an authored clip (see StudioFeint): same source, no new bake.
const feint=buildFeintClip(bakedFullBody.find(c=>c.id===FEINT_SOURCE_ID)!,
  clipEvents.get(FEINT_SOURCE_ID)??[],swordReady as unknown as AnimationClipV1);
/** How far the feint has returned to the ready stance (0..1); the Studio
 * grounds the feet by this much. 0 for every other clip. */
export function studioGroundingWeight(id:string|null,seconds:number):number {
  return id===FEINT_ID?feintReturnWeight(feint,seconds):0;
}
clipEvents.set(feint.clip.id,Object.freeze(feint.events.map(e=>Object.freeze({...e}))));
const fullBodyLibrary = [...bakedFullBody,fullBodyClip(feint.clip)]
  .map(clip=>({id:clip.id,label:animationLabel(clip.id),clip}))
  .sort((a,b)=>catalogOrder(a.id)-catalogOrder(b.id));
const FULL_BODY_IDS=new Set([...fullBodyLibrary.map(({id})=>id),...mixamoPackClipPack.keys()]);
/** Markers for a baked clip (asset or product ID); empty when it has none. */
export function studioClipEvents(id:string):readonly StudioClipEvent[] {
  return clipEvents.get(assetIdFor(id))??[];
}
/** Full-body clips own every joint: no stance or C5 arm layer goes on top. */
export const isFullBodyStudioAnimation=(id:string|null):boolean=>
  id!==null&&FULL_BODY_IDS.has(id);

export const STUDIO_ANIMATIONS = [
  ...library.map(({id,label})=>({id,label})),
  ...baseLocomotionLibrary.map(({id,label})=>({id,label})),
  ...fullBodyLibrary.map(({id,label})=>({id,label})),
  ...[...mixamoPackClipPack.keys()].sort((a,b)=>catalogOrder(a)-catalogOrder(b))
    .map(id=>({id,label:animationLabel(id)})),
  {id:"locomotion-preview",label:"Movement transitions"},
];

/** Immutable C6.2 assets are shared with the runtime mixer without rebaking. */
export function loadStudioLocomotionLibrary(graph:AnatomicalGraphV1){
  if(directionalClips.size===24){
    if(directionalMotionMap.schemaVersion!==1||directionalMotionMap.motions.length!==19||directionalMotionMap.turns.length!==2)
      throw new Error("Invalid C6.3 authored coverage metadata");
    return {
      idle:loadBakedStudioAnimation("human-kevin-idle",graph),
      walk:loadBakedStudioAnimation("human-kevin-walk",graph),
      jog:loadBakedStudioAnimation("human-kevin-run",graph),
      sprint:loadBakedStudioAnimation("human-kevin-sprint-forward",graph),
      phaseBaselines:directionalMotionMap.phaseBaselines as Record<LocomotionGait,LocomotionPhaseReferenceV1>,
      motions:directionalMotionMap.motions.map(entry=>({
        gait:entry.gait as LocomotionGait,
        direction:entry.direction as TravelDirection,
        phaseReference:entry.phaseReference as LocomotionPhaseReferenceV1,
        clip:loadBakedStudioAnimation(entry.id,graph),
      })),
      turns:directionalMotionMap.turns.map(entry=>({
        direction:entry.direction as "right"|"left",
        clip:loadBakedStudioAnimation(entry.id,graph),
      })),
    };
  }
  return {
    idle:loadBakedStudioAnimation("human-idle",graph),
    walk:loadBakedStudioAnimation("human-walk",graph),
    jog:loadBakedStudioAnimation("human-jog",graph),
    sprint:loadBakedStudioAnimation("human-sprint",graph),
  };
}
const clips: Record<string,unknown> =
  Object.fromEntries([...library,...baseLocomotionLibrary,...fullBodyLibrary]
    .map(({id,clip})=>[id,clip]));

/** Fetch an on-demand clip (the Mixamo packs) before it is selected; a no-op
 * for bundled clips and ids that aren't clips. */
export async function ensureStudioAnimation(id:string|null):Promise<void> {
  if(!id)return;
  const resolved=assetIdFor(id);
  const pack=mixamoPackClipPack.get(resolved);
  if(!pack||Object.hasOwn(clips,resolved))return;
  const load=mixamoPackLoaders["../../../../assets/animations/library/mixamo-packs/"+pack+"/"+resolved+".clip.json"];
  if(!load)throw new Error("Missing on-demand clip "+resolved);
  const clip=fullBodyClip((await load()).default);
  if(clip.id!==resolved)throw new Error("On-demand clip id mismatch "+resolved);
  clips[resolved]=clip;
}
/** True once a clip can be loaded synchronously (bundled, or fetched). */
export const isStudioAnimationReady=(id:string):boolean=>{
  const resolved=assetIdFor(id);
  return !mixamoPackClipPack.has(resolved)||Object.hasOwn(clips,resolved);
};

/** Product IDs and legacy names are input-only; they resolve to the baked
 * asset ID (see StudioAnimationCatalog). "human-run" still migrates to Jog. */
export function resolveStudioAnimationId(id:string):string {
  const resolved=assetIdFor(id);
  if(resolved!=="locomotion-preview"&&!Object.hasOwn(clips,resolved)&&
    !directionalClips.has(resolved)&&!mixamoPackClipPack.has(resolved))
    throw new Error("Unknown or unaccepted Studio animation");
  return resolved;
}

/** Asset bytes and calibration metadata are never rewritten at runtime.
 * Jog's historical baked identifier is normalized at this API boundary. */
export function loadBakedStudioAnimation(id:string,graph:AnatomicalGraphV1):AnimationClipV1 {
  const resolved=resolveStudioAnimationId(id);
  const clip=directionalClips.get(resolved)??clips[resolved];
  if(clip===undefined&&mixamoPackClipPack.has(resolved))
    throw new Error("Clip "+resolved+" is not loaded yet (ensureStudioAnimation)");
  validateAnimationClip(clip,graph);
  return clip.id===resolved?clip:{...clip,id:resolved};
}
