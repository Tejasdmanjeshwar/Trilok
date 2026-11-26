import type {AnimationClipV1} from "@trilok/character-core";
import {registerDirectionalLocomotion} from "./StudioAnimationLibrary";
import catalog from "../../../../assets/animations/sources/kevin-basic-motions-v1.json";
import manifest from "../../../../assets/animations/library/locomotion/directional/manifest.json";

/** Separate code-split review chunk, never requested by normal Studio. */
const bakes=import.meta.glob<{default:AnimationClipV1}>(
  "../../../../assets/animations/library/locomotion/directional/*.clip.json",{eager:true});
let installed=false;
/** Idempotent lazy installation: the review route and normal movement
 * selector may both request this same code-split source library. */
export function installDirectionalLocomotion():void{
  if(installed)return;
  if(manifest.schemaVersion!==1||manifest.selection!=="c63-directional-review"||
    manifest.entries.length!==24||
    manifest.entries.some((entry,i)=>entry.id!==catalog.directionalClips[i]?.id))
    throw new Error("Invalid directional locomotion manifest");
  registerDirectionalLocomotion(catalog.directionalClips.map(({id,label})=>{
    const path="../../../../assets/animations/library/locomotion/directional/"+id+".clip.json";
    const clip=bakes[path]?.default;
    if(!clip||clip.id!==id||clip.tracks.length!==49)
      throw new Error("Directional locomotion clip missing: "+id);
    return {id,label,clip};
  }));
  installed=true;
}
