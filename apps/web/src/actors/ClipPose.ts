import * as THREE from "three";
import type {AnimationClipV1,SampledJointV1} from "@trilok/character-core";

/** Rotation samples of a clip at t (s), clamped; the root trajectory is
 * not used (the combat moves the actor). */
type RotationTrack=Extract<AnimationClipV1["tracks"][number],{channel:"rotation"}>;
const rotationTracks=new WeakMap<AnimationClipV1,{tracks:RotationTrack[];shared:boolean}>();
export function clipPose(clip:AnimationClipV1,t:number):SampledJointV1[]{
  const s=Math.max(0,Math.min(clip.durationSeconds,t));
  let layout=rotationTracks.get(clip);
  if(!layout){
    const tracks=clip.tracks.filter((track):track is RotationTrack=>track.channel==="rotation");
    const base=tracks[0]?.timesSeconds;
    const shared=!!base && tracks.every(({timesSeconds:a})=>a===base ||
      (a.length===base.length && a.every((v,i)=>v===base[i])));
    layout={tracks,shared};
    rotationTracks.set(clip,layout);
  }
  const {tracks,shared}=layout;
  const a=new THREE.Quaternion(),b=new THREE.Quaternion();
  let i=0,j=0,k=0;
  return tracks.map(({timesSeconds:times,values,jointId},index)=>{
    // Uniformly sampled clips share one search even when JSON decoding
    // produced separate arrays. Sparse tracks keep their own key times.
    if(index===0||!shared){
      i=0;
      let hi=times.length;
      while(hi-i>1){
        const mid=(i+hi)>>>1;
        if(times[mid]!<s)i=mid;else hi=mid;
      }
      j=Math.min(times.length-1,i+1);
      const span=times[j]!-times[i]!;
      k=span>0?Math.max(0,Math.min(1,(s-times[i]!)/span)):0;
    }
    a.fromArray(values[i]!);
    if(j!==i)a.slerp(b.fromArray(values[j]!),k);
    return {jointId,rotation:[a.x,a.y,a.z,a.w] as [number,number,number,number]};
  });
}
