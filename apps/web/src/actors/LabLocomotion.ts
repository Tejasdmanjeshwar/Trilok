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
export const LOCOMOTION_RATE={min:.55,max:1.45};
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
