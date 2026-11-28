import {
  blendCanonicalSampledPoses,
  type AnatomicalGraphV1,type SampledJointV1,
} from "@trilok/character-core";
import {MAX_PRESENTATION_PELVIS_OFFSET_METERS} from "../characters/geometry/AnatomicalFK";

/** Crossfade the Studio preview's presentation-only root offset separately
 * from pose layers. Canonical layer composition intentionally forbids actor
 * root movement; this helper is only for the preview FK base pose.
 */
export function blendStudioVisualRootPose(
  graph:AnatomicalGraphV1,
  from:readonly SampledJointV1[],
  to:readonly SampledJointV1[],
  alpha:number,
):readonly SampledJointV1[]{
  if(!Number.isFinite(alpha)||alpha<0||alpha>1)
    throw new Error("Invalid Studio root-pose blend alpha");
  const root=graph.joints.find(j=>j.parentId===null)?.id;
  if(!root)throw new Error("Studio graph has no presentation root");
  const strip=(pose:readonly SampledJointV1[])=>
    pose.map(({translation:_translation,...joint})=>joint);
  const blended=blendCanonicalSampledPoses(graph,strip(from),strip(to),alpha);
  const a=from.find(j=>j.jointId===root)?.translation;
  const b=to.find(j=>j.jointId===root)?.translation;
  if(!a&&!b)return blended;
  if((!b&&alpha===1)||(!a&&alpha===0))return blended;
  const start=a??[0,0,0] as const,end=b??[0,0,0] as const;
  const translation:[number,number,number]=[
    start[0]+(end[0]-start[0])*alpha,
    start[1]+(end[1]-start[1])*alpha,
    start[2]+(end[2]-start[2])*alpha,
  ];
  return blended.map(j=>j.jointId===root?{...j,translation}:j);
}


/** Largest presentation-only pelvis offset per axis, in metres. Shared with
 * the FK layer so both enforce the same 0.35 m owner-approved limit. */
export const STUDIO_VISUAL_ROOT_BOUND_METERS=MAX_PRESENTATION_PELVIS_OFFSET_METERS;

/** Compose the authored source pelvis offset after canonical layer blending.
 * Root translation is forbidden inside upper-body pose layers; this applies it
 * only to the preview FK root while keeping the actor/world root untouched.
 */
export function withStudioVisualRootOffset(
  graph:AnatomicalGraphV1,
  pose:readonly SampledJointV1[],
  offset:readonly [number,number,number],
):readonly SampledJointV1[]{
  if(offset.length!==3||!offset.every(Number.isFinite))
    throw new Error("Invalid Studio visual-root offset");
  const root=graph.joints.find(j=>j.parentId===null)?.id;
  if(!root)throw new Error("Studio graph has no presentation root");
  const current=pose.find(j=>j.jointId===root);
  const base=current?.translation??[0,0,0] as const;
  const translation:[number,number,number]=[
    base[0]+offset[0],base[1]+offset[1],base[2]+offset[2],
  ];
  if(translation.some(value=>Math.abs(value)>STUDIO_VISUAL_ROOT_BOUND_METERS))
    throw new Error("Studio visual-root offset exceeds canonical "+
      STUDIO_VISUAL_ROOT_BOUND_METERS+"m bound");
  if(!translation.some(value=>Math.abs(value)>1e-12))return pose;
  if(current)return pose.map(j=>j.jointId===root?{...j,translation}:j);
  return [...pose,{jointId:root,translation}];
}


/** Preserve the complete authored pelvis/root FK sample outside pose layers.
 * Translation remains visual-only and bounded; rotation is applied to the
 * preview pelvis bone, never to the authoritative actor/world transform.
 */
export function withStudioVisualRootPose(
  graph:AnatomicalGraphV1,
  pose:readonly SampledJointV1[],
  sourceRoot:SampledJointV1|undefined,
  preserveRootRotation=true,
):readonly SampledJointV1[]{
  if(!sourceRoot)return pose;
  const root=graph.joints.find(j=>j.parentId===null)?.id;
  if(!root)throw new Error("Studio graph has no presentation root");
  // The C1 humanoid pelvis is also the FK hierarchy root. Applying an
  // authored Kevin B-hips orientation here rotates every descendant and
  // changes the character's world-facing/body-up axes. Throwing holds are
  // upper-body overlays, so preserve their local articulation and visual
  // pelvis translation without allowing that source root basis to reorient
  // the complete Trilok character.
  const base=preserveRootRotation?pose:pose.map(j=>{
    if(j.jointId!==root||!j.rotation)return j;
    const {rotation:_rotation,...withoutRotation}=j;
    return withoutRotation;
  });
  const offset=sourceRoot.translation??[0,0,0] as const;
  const translated=withStudioVisualRootOffset(graph,base,offset);
  if(!preserveRootRotation||!sourceRoot.rotation)return translated;
  const current=translated.find(j=>j.jointId===root);
  if(current)return translated.map(j=>j.jointId===root
    ?{...j,rotation:sourceRoot.rotation}:j);
  return [...translated,{jointId:root,rotation:sourceRoot.rotation}];
}
