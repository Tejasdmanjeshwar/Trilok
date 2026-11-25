import {
  blendCanonicalSampledPoses,
  type AnatomicalGraphV1,type SampledJointV1,
} from "@trilok/character-core";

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
