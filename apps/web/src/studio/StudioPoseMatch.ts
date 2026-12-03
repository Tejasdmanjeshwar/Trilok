import {sampleAnimationRootTrajectory,sampleAnimationTrack,slerpAnimationQuaternion,
  type AnimationClipV1,type AnimationTrackV1,type Quat,type Vec3} from "@trilok/character-core";

/**
 * Pose-matched start: `clip` begins exactly at the last frame of `from` and
 * eases back into its own authored motion over `seconds`. Every joint keeps
 * its authored movement throughout; only a per-joint offset (from's end pose
 * relative to clip's first pose) is added, fading from full to none. The hip
 * path is matched the same way, in the clip's source units, so the body
 * doesn't jump when the two clips come from different sources (Bow · release
 * after Bow · arrow from quiver). Built once, when the library loads; nothing
 * is steered during play.
 */
export const POSE_MATCH_KEYS_PER_SECOND=60;

const smooth=(x:number):number=>x<=0?0:x>=1?1:x*x*(3-2*x);
const dot=(a:Quat,b:Quat):number=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2]+a[3]*b[3];
const near=(q:Quat,previous:Quat):Quat=>dot(q,previous)<0?[-q[0],-q[1],-q[2],-q[3]]:q;
const IDENTITY:Quat=[0,0,0,1];
const inverse=(q:Quat):Quat=>[-q[0],-q[1],-q[2],q[3]];
function multiply(a:Quat,b:Quat):Quat{
  const [ax,ay,az,aw]=a,[bx,by,bz,bw]=b;
  return [aw*bx+ax*bw+ay*bz-az*by, aw*by-ax*bz+ay*bw+az*bx,
    aw*bz+ax*by-ay*bx+az*bw, aw*bw-ax*bx-ay*by-az*bz];
}
function normalize(q:Quat):Quat{
  const n=Math.hypot(...q)||1;
  return [q[0]/n,q[1]/n,q[2]/n,q[3]/n];
}

/** Weight of the authored motion at `seconds` (0 at the start, 1 once matched). */
export function poseMatchWeight(seconds:number,matchSeconds:number):number{
  return smooth(seconds/matchSeconds);
}

/** Keys: the clip's own, plus a dense run over the fade so it stays smooth. */
function matchTimes(own:readonly number[],seconds:number,duration:number):number[]{
  const dense=Array.from({length:Math.ceil(seconds*POSE_MATCH_KEYS_PER_SECOND)+1},
    (_,i)=>Math.min(duration,i/POSE_MATCH_KEYS_PER_SECOND));
  const all=[...own,...dense.filter(t=>t<duration)].filter(t=>t>=0&&t<=duration).sort((a,b)=>a-b);
  // Keep the clip's own keys (they include 0 and the end) over a dense key
  // within a microsecond of one.
  const keep=new Set(own);
  return all.filter((t,i)=>keep.has(t)||!all.some((u,j)=>j!==i&&keep.has(u)&&Math.abs(u-t)<1e-6))
    .filter((t,i,a)=>i===0||t-a[i-1]!>1e-9);
}

export function matchClipStart(clip:AnimationClipV1,from:AnimationClipV1,
  seconds:number,id:string=clip.id):AnimationClipV1{
  if(!(seconds>0)||!(seconds<clip.durationSeconds))throw new Error("Invalid pose-match time");
  const end=from.durationSeconds;
  const fromTracks=new Map(from.tracks.filter(t=>t.channel==="rotation").map(t=>[t.jointId,t]));
  const tracks=clip.tracks.map((track):AnimationTrackV1=>{
    const source=fromTracks.get(track.jointId);
    if(track.channel!=="rotation"||!source)return track;
    const delta=normalize(multiply(sampleAnimationTrack(source,end) as Quat,
      inverse(sampleAnimationTrack(track,0) as Quat)));
    const times=matchTimes(track.timesSeconds,seconds,clip.durationSeconds);
    const values:Quat[]=[];
    for(const t of times){
      const offset=slerpAnimationQuaternion(delta,IDENTITY,poseMatchWeight(t,seconds));
      const q=normalize(multiply(offset,sampleAnimationTrack(track,t) as Quat));
      values.push(values.length?near(q,values[values.length-1]!):q);
    }
    return {...track,timesSeconds:times,values};
  });
  const trajectory=clip.rootTrajectory,fromTrajectory=from.rootTrajectory;
  let rootTrajectory=trajectory;
  if(trajectory?.restOffsetMeters&&trajectory.sourceHipHeightMeters&&
    fromTrajectory?.restOffsetMeters&&fromTrajectory.sourceHipHeightMeters){
    // Both offsets are drawn scaled by target hip / source hip: express
    // from's end offset in this clip's source units, then fade the gap.
    const ratio=trajectory.sourceHipHeightMeters/fromTrajectory.sourceHipHeightMeters;
    const fromEnd=sampleAnimationRootTrajectory(from,end)!.positionMeters;
    const start=sampleAnimationRootTrajectory(clip,0)!.positionMeters;
    const gap=[0,1,2].map(i=>(fromTrajectory.restOffsetMeters![i]!+fromEnd[i]!)*ratio-
      (trajectory.restOffsetMeters![i]!+start[i]!)) as unknown as Vec3;
    // The path must start at the origin, so the gap goes into the rest
    // offset and the positions take it back out as the match completes.
    const times=matchTimes(trajectory.timesSeconds,seconds,clip.durationSeconds);
    rootTrajectory={...trajectory,timesSeconds:times,
      restOffsetMeters:[0,1,2].map(i=>trajectory.restOffsetMeters![i]!+gap[i]!) as unknown as Vec3,
      positionsMeters:times.map(t=>{
        const p=sampleAnimationRootTrajectory(clip,t)!.positionMeters,w=poseMatchWeight(t,seconds);
        return [p[0]-gap[0]*w,p[1]-gap[1]*w,p[2]-gap[2]*w] as Vec3;
      }),
      rotations:times.map(t=>sampleAnimationRootTrajectory(clip,t)!.rotation as Quat)};
    for(let i=1;i<rootTrajectory.rotations!.length;i++)
      (rootTrajectory.rotations as Quat[])[i]=near(rootTrajectory.rotations![i] as Quat,rootTrajectory.rotations![i-1] as Quat);
  }
  return {...clip,id,tracks,...(rootTrajectory?{rootTrajectory}:{})};
}
