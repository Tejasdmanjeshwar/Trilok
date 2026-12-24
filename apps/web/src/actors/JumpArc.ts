import type {AnimationClipV1} from "@trilok/character-core";

/**
 * A jump is a throw of the body: between leaving the ground and landing
 * only gravity acts on it. The clips' recorded hips hang at the top or
 * sink slowly (a low running jump fell at half of gravity), which reads as
 * floating. The flight's height and length stay the clip's; its path
 * becomes the parabola between them, and it plays at the rate that makes
 * the fall `gravity`.
 */
export const JUMP_ARC={
  /** m/s^2. A little over the real 9.81: a fighter's jump reads heavy. */
  gravity:12.5,
  maxRate:1.6,
  /** A crouch before the push-off is kept to this (s). */
  crouchSeconds:.06,
  /** Hips above their start by this are in flight (m, source body). */
  offMeters:.02,
};
export interface JumpArc{
  /** Off the ground and back on it (clip s). */
  readonly from:number;readonly to:number;
  readonly heightMeters:number;readonly rate:number;readonly startSeconds:number;
}
export function jumpArc(clip:AnimationClipV1,c=JUMP_ARC):JumpArc|null{
  const r=clip.rootTrajectory;
  if(!r)return null;
  const t=r.timesSeconds,y=r.positionsMeters.map(p=>p[1]!);
  const peak=y.indexOf(Math.max(...y));
  let a=peak,b=peak;
  while(a>0&&y[a-1]!>c.offMeters)a--;
  while(b<y.length-1&&y[b+1]!>c.offMeters)b++;
  const from=t[Math.max(0,a-1)]!,to=t[Math.min(t.length-1,b+1)]!,heightMeters=y[peak]!;
  if(heightMeters<.1||to-from<.1)return null;
  const own=8*heightMeters/(to-from)**2;
  return {from,to,heightMeters,rate:Math.max(1,Math.min(c.maxRate,Math.sqrt(c.gravity/own))),
    startSeconds:Math.max(0,from-c.crouchSeconds)};
}
/** A jump thrown from where the body stands: it leaves the ground at the
 * speed its height takes, gravity alone moves it, and it lands where that
 * path meets the ground. */
export interface JumpFlight{
  /** From the press to off the ground, and to the landing (s). */
  readonly offSeconds:number;readonly landSeconds:number;
  /** The rate the clip plays at, so its feet land when the body does. */
  readonly rate:number;
  /** Where the clip's own ground is `t` s after the press, over where it
   * stood (m): the path less the rise the clip shows. */
  base(t:number):number;
  /** How high the body is thrown `t` s after the press, over where it
   * stood (m): what it clears. */
  height(t:number):number;
}
/** The longest fall followed (s). */
const MOST_FLIGHT_SECONDS=3;
/** `ground(t, y)`: the ground over where it stood (m), under where the body
 * is `t` s after the press and `y` m up. `scale`: the body's size to the clip's. */
export function jumpFlight(arc:JumpArc,scale:number,ground:(t:number,y:number)=>number):JumpFlight{
  const crouch=arc.from-arc.startSeconds,clipSeconds=arc.to-arc.from,offSeconds=crouch/arc.rate;
  const height=arc.heightMeters*scale,level=clipSeconds/arc.rate,g=8*height/level**2,v=g*level/2;
  const off=ground(offSeconds,0),path=(s:number)=>off+v*s-g*s*s/2;
  let air=level;
  for(let s=1/60,over=0;s<=MOST_FLIGHT_SECONDS;s+=1/60){
    const gap=path(s)-ground(offSeconds+s,path(s));
    // Falling onto it, or rising ground met on the way up.
    if(gap<=0){air=s-(over>0?gap/(gap-over):0)/60;break;}
    over=gap;
  }
  // (Never landed before the feet could come down.)
  air=Math.max(level/2,air);
  const land=ground(offSeconds+air,path(air));
  return {offSeconds,landSeconds:offSeconds+air,rate:clipSeconds/air,
    height:t=>t<=offSeconds?ground(t,0):path(Math.min(air,t-offSeconds)),
    base(t){
      const s=t-offSeconds;
      if(s<=0)return ground(t,0);
      if(s>=air)return land;
      const k=s/air;
      return path(s)-4*height*k*(1-k);
    }};
}
/** The clip with its flight on that parabola (`heightMeters`: as high as
 * this instead). */
export function ballisticJump(clip:AnimationClipV1,heightMeters?:number):AnimationClipV1{
  const arc=jumpArc(clip),r=clip.rootTrajectory;
  if(!arc||!r)return clip;
  const height=heightMeters??arc.heightMeters;
  const positionsMeters=r.positionsMeters.map((p,i)=>{
    const s=(r.timesSeconds[i]!-arc.from)/(arc.to-arc.from);
    return s<=0||s>=1?p:[p[0],4*height*s*(1-s),p[2]] as typeof p;
  });
  return {...clip,rootTrajectory:{...r,positionsMeters}};
}
