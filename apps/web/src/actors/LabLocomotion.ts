import {FootSlideProbe} from "./LabFeelProbe";
/**
 * C6.6 walking (owner report: walking feels like friction, slides, jitters).
 *
 * Before: one forward walk/jog/sprint set turned to fake strafes and
 * backpedals, slowed to 45% for the 0.85 m/s circling and faded toward the
 * idle (a shuffle), with a foot lock pinning the result.
 *
 * Now a directional blend space per weapon, from the packs' own combat
 * locomotion (guarded walks forward, back, left and right at about 1 m/s;
 * runs, and strafe runs where the pack has them), the standard set-up:
 * - direction: the two clips either side of the travel direction, by angle;
 * - speed: walk to run by speed, then a playback rate that makes the blend's
 *   authored ground speed equal the real one (clamped; below the walk's
 *   pace the steps shorten by fading toward the guard idle instead);
 * - sync: every clip plays at one shared phase, aligned on its left foot's
 *   contact, so blended feet land together (sync markers).
 * Clip speeds come from each clip's own root path, scaled to the body.
 */
export type LocomotionDirection="forward"|"back"|"left"|"right";
export type LocomotionGait="walk"|"run";
export interface LocomotionClip{
  readonly id:string;
  readonly direction:LocomotionDirection;
  readonly gait:LocomotionGait;
  /** Authored ground speed on this body (m/s). */
  readonly speed:number;
  readonly durationSeconds:number;
  /** Where its left foot lands, as a fraction of its cycle (sync marker). */
  readonly leftContact:number;
}
export interface LocomotionSample{
  /** Clips to blend, with their time and weight (weights sum to 1). */
  readonly clips:readonly {readonly id:string;readonly seconds:number;readonly weight:number}[];
  /** How much of the locomotion shows over the idle (0..1). */
  readonly amount:number;
  readonly rate:number;
  /** The blend's authored speed at rate 1 (m/s). */
  readonly authored:number;
}
const ANGLE:Readonly<Record<LocomotionDirection,number>>={forward:0,left:Math.PI/2,back:Math.PI,right:-Math.PI/2};
export const LOCOMOTION_RATE={min:.35,max:1.45};
/** Below this speed the locomotion fades out (standing). */
export const LOCOMOTION_STOP=.06;

export class LabLocomotion{
  private phase=0;
  constructor(private readonly clips:readonly LocomotionClip[]){
    for(const d of ["forward","back","left","right"] as const)
      if(!clips.some(c=>c.direction===d&&c.gait==="walk"))throw new Error("Locomotion needs a "+d+" walk");
    if(clips.some(c=>!(c.speed>.2)||!(c.durationSeconds>0)))throw new Error("Invalid locomotion clip");
  }
  /** forward and left: the body's own ground velocity (m/s). */
  step(dt:number,forward:number,left:number):LocomotionSample{
    const speed=Math.hypot(forward,left);
    if(speed<LOCOMOTION_STOP){return {clips:[],amount:0,rate:1,authored:0};}
    const angle=Math.atan2(left,forward);
    // The two cardinal directions either side, by angle.
    const parts:{direction:LocomotionDirection;weight:number}[]=[];
    for(const d of ["forward","left","back","right"] as const){
      let diff=Math.abs(angle-ANGLE[d]);
      if(diff>Math.PI)diff=2*Math.PI-diff;
      const w=1-diff/(Math.PI/2);
      if(w>1e-4)parts.push({direction:d,weight:w});
    }
    const total=parts.reduce((n,p)=>n+p.weight,0);
    // Walk to run per direction.
    const chosen:{clip:LocomotionClip;weight:number}[]=[];
    for(const p of parts){
      const walk=this.clips.find(c=>c.direction===p.direction&&c.gait==="walk")!;
      const run=this.clips.find(c=>c.direction===p.direction&&c.gait==="run");
      const g=run&&run.speed>walk.speed?Math.min(1,Math.max(0,(speed-walk.speed)/(run.speed-walk.speed))):0;
      if(1-g>1e-4)chosen.push({clip:walk,weight:p.weight/total*(1-g)});
      if(run&&g>1e-4)chosen.push({clip:run,weight:p.weight/total*g});
    }
    const authored=chosen.reduce((n,c)=>n+c.weight*c.clip.speed,0);
    const cycle=chosen.reduce((n,c)=>n+c.weight*c.clip.durationSeconds,0);
    // Slower than the walk's pace: play at the slowest believable rate and
    // show less of the step (fading to the guard idle) rather than shuffle.
    const raw=speed/authored;
    const rate=Math.min(LOCOMOTION_RATE.max,Math.max(LOCOMOTION_RATE.min,raw));
    const amount=Math.min(1,raw/LOCOMOTION_RATE.min);
    this.phase=(this.phase+dt*rate/cycle)%1;
    return {
      clips:chosen.map(c=>({id:c.clip.id,weight:c.weight,
        seconds:((this.phase+c.clip.leftContact)%1)*c.clip.durationSeconds})),
      amount,rate,authored,
    };
  }
}

/** Poses sampled per cycle to measure a clip's foot sweep. */
export const LOCOMOTION_SWEEP_SAMPLES=48;
/** A foot within this of its lowest point is in stance (m). */
const STANCE_HEIGHT=.03;
type Track=readonly {y:number;x:number;z:number}[];
/** A foot's tracks: its ankle and its ball (toe), sampled together. */
export type FootTracks=readonly Track[];
const stance=(t:Track,low:number,i:number)=>t[i]!.y-low<=STANCE_HEIGHT&&t[(i+1)%t.length]!.y-low<=STANCE_HEIGHT;
/** Per foot and step: the speed of the point it pivots on (the slowest of
 * its points in stance), as offset from the hips; null when off the ground. */
function pivotSpeeds(feet:readonly FootTracks[],stepSeconds:number):{dx:number;dz:number;speed:number}[]{
  const out:{dx:number;dz:number;speed:number}[]=[];
  for(const foot of feet){
    const points=foot.filter(t=>t.length>=4);
    if(!points.length)continue;
    const lows=points.map(t=>Math.min(...t.map(p=>p.y)));
    const n=Math.min(...points.map(t=>t.length));
    for(let i=0;i<n;i++){
      let best:{dx:number;dz:number;speed:number}|null=null;
      points.forEach((t,k)=>{
        if(!stance(t,lows[k]!,i))return;
        const a=t[i]!,b=t[(i+1)%t.length]!;
        const dx=b.x-a.x,dz=b.z-a.z,speed=Math.hypot(dx,dz)/stepSeconds;
        if(!best||speed<best.speed)best={dx,dz,speed};
      });
      if(best)out.push(best);
    }
  }
  return out;
}
/**
 * A locomotion clip's ground speed from its feet: while a foot is planted
 * it slides back under the hips at exactly the speed the body must travel
 * for it to stay put. Measured on the point the foot pivots on (heel or
 * ball: the ankle alone rolls forward over the ball and read ~25% fast).
 * The median of the stance steps; 0 when no foot has a stance.
 */
export function footSweepSpeed(feet:readonly FootTracks[],stepSeconds:number):number{
  if(!(stepSeconds>0))return 0;
  const speeds=pivotSpeeds(feet,stepSeconds).map(s=>s.speed).sort((x,y)=>x-y);
  if(speeds.length<2)return 0;
  return speeds[Math.floor(speeds.length/2)]!;
}

/**
 * The slide the Lab's probe would report for this clip played perfectly:
 * the body carried at `speed` along the clip's own travel (opposite its
 * planted feet's sweep), three cycles at the sample step. Not zero for
 * clips whose stance feet skate in the source itself: those are the clip's
 * own, not the blend's or the rate's.
 */
export function idealClipSlide(feet:readonly FootTracks[],stepSeconds:number,speed:number):number{
  if(!(stepSeconds>0))return 0;
  let sx=0,sz=0;
  for(const p of pivotSpeeds(feet,stepSeconds)){sx+=p.dx;sz+=p.dz;}
  const len=Math.hypot(sx,sz);
  if(len<1e-6)return 0;
  const dx=-sx/len,dz=-sz/len;
  const probe=new FootSlideProbe();
  const n=Math.max(...feet.flatMap(f=>f.map(t=>t.length)));
  for(let k=0;k<n*3;k++){
    const time=k*stepSeconds;
    const points:Record<string,{x:number;y:number;z:number}>={};
    feet.forEach((f,i)=>f.forEach((t,j)=>{const p=t[k%t.length];
      if(p)points["f"+i+":"+j]={x:p.x+dx*speed*time,y:p.y,z:p.z+dz*speed*time};}));
    probe.sample(points,"clip",k===0?0:stepSeconds);
  }
  return probe.report().clip?.visibleShare??0;
}
