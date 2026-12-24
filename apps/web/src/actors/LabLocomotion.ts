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
  /** F batch: which foot is down through the cycle, sampled evenly from the
   * clip's start (clipStance): the foot lock holds a foot exactly while
   * its clip has it planted. */
  readonly stance?:ClipStance;
}
export interface ClipStance{readonly left:readonly boolean[];readonly right:readonly boolean[]}
export interface LocomotionSample{
  /** Clips to blend, with their time and weight (weights sum to 1). */
  readonly clips:readonly {readonly id:string;readonly seconds:number;readonly weight:number}[];
  /** How much of the locomotion shows over the idle (0..1). */
  readonly amount:number;
  readonly rate:number;
  /** The blend's authored speed at rate 1 (m/s). */
  readonly authored:number;
  /** 6d stage C: the body has stopped and the legs are finishing their
   * step onto a foot contact (LOCOMOTION_SETTLE). */
  readonly settling?:boolean;
  /** F batch: how much of the blend has each foot down now (0..1), from the
   * clips' stance; absent when no clip of the blend has one. */
  readonly stance?:{readonly left:number;readonly right:number};
  /** Movement rework: the stride length shown, as a share of the clips'
   * own (stride warping, LOCOMOTION_STRIDE); 1 when absent. */
  readonly stride?:number;
}
const ANGLE:Readonly<Record<LocomotionDirection,number>>={forward:0,left:Math.PI/2,back:Math.PI,right:-Math.PI/2};
/** Playback rate limits. `runMax` (6d stage C): a run may quicken further
 * than a walk (a fast backpedal's cadence rises): the archer backs off at
 * up to 3.3 m/s on a back run authored at about 2 m/s, which at 1.45x left
 * its planted feet skating. The cap goes from `max` to `runMax` with the
 * blend's run share. */
export const LOCOMOTION_RATE={min:.35,max:1.45,runMax:1.75};
/**
 * Movement rework (owner, 18 Dec: real, natural movement without slide).
 * How a walk or run meets a speed it was not authored at, as people do:
 * part by cadence and part by stride length (stride warping, the legs
 * reaching further or shorter about the hips), each within believable
 * limits; what is left goes to cadence (LOCOMOTION_RATE), and only below
 * all of it does the step fade to the idle. `cadenceShare` of the speed
 * ratio (in log terms) goes to cadence, the rest to stride.
 */
export const LOCOMOTION_STRIDE={enabled:true,cadenceShare:.5,
  cadence:{min:.6,max:1.4},stride:{min:.6,max:1.3}};
/**
 * Movement rework: walk or run, never half of each. A person walks, then
 * switches to a run; blended across the whole range (as before), the run's
 * swinging foot dragged the walk's planted one forward (measured in game:
 * a planted foot pulled 2-3 cm a frame mid-blend). Each direction switches
 * at the geometric mean of its walk's and run's speeds (within
 * [walk*minOverWalk, run*maxOfRun]) over `bandMps`.
 */
export const GAIT_SWITCH={enabled:true,bandMps:.3,minOverWalk:1.15,maxOfRun:.85,
  /** Hysteresis (m/s): walking, it switches this much above the switch
   * speed; running, this much below (a pace near the switch flipped the
   * gait back and forth: most catch-up steps were at a switch). */
  holdMps:.25,
  /** The crossfade moves only within this of a foot contact (phase share)
   * and takes `blendSeconds` (a switch on a sync marker: the foot landing
   * is free, so the pose change moves no planted foot). */
  contactWindow:.1,blendSeconds:.15};
/** The run's share of a direction at `speed` (m/s) between a walk and a run;
 * `running`: the gait it is in (for the hysteresis). */
export function runShare(speed:number,walk:number,run:number,c=GAIT_SWITCH,running?:boolean):number{
  if(!(run>walk))return 0;
  if(!c.enabled)return Math.min(1,Math.max(0,(speed-walk)/(run-walk)));
  const mid=Math.min(run*c.maxOfRun,Math.max(walk*c.minOverWalk,Math.sqrt(walk*run)));
  const at=running===undefined?mid:mid+(running?-c.holdMps:c.holdMps);
  const x=Math.min(1,Math.max(0,(speed-(at-c.bandMps/2))/c.bandMps));
  return x*x*(3-2*x);
}
/** Cadence (playback rate) and stride share for a speed `ratio` (wanted over
 * authored speed), and how much of the step shows (amount). */
export function cadenceAndStride(ratio:number,runShare=0,c=LOCOMOTION_STRIDE):{rate:number;stride:number;amount:number}{
  const cap=LOCOMOTION_RATE.max+(LOCOMOTION_RATE.runMax-LOCOMOTION_RATE.max)*runShare;
  if(!c.enabled){
    const rate=Math.min(cap,Math.max(LOCOMOTION_RATE.min,ratio));
    return {rate,stride:1,amount:Math.min(1,ratio/LOCOMOTION_RATE.min)};
  }
  const r=Math.max(1e-3,ratio);
  // Split in log terms: cadence takes its share of the ratio, the stride
  // the rest, each clamped; the stride's excess returns to cadence.
  let rate=Math.min(c.cadence.max,Math.max(c.cadence.min,Math.pow(r,c.cadenceShare)));
  const stride=Math.min(c.stride.max,Math.max(c.stride.min,r/rate));
  rate=Math.min(cap,Math.max(LOCOMOTION_RATE.min,r/stride));
  // Slower than the shortest, slowest step: show less of it.
  const amount=Math.min(1,r/(LOCOMOTION_RATE.min*c.stride.min));
  return {rate,stride,amount};
}
/** Below this speed the locomotion fades out (standing). */
export const LOCOMOTION_STOP=.06;
/**
 * Owner (19 Dec: "animation flips and changes in a frame"): the blend
 * space's direction axis was read raw from the body's velocity each frame,
 * so velocity noise or a reversal swapped the leg clips (forward to back,
 * left to right) between two frames. As production blend spaces do (an
 * axis smoothing time), the direction now eases toward the travel over
 * `smoothSeconds`; below `holdBelowMps` it holds (a near-stop's velocity
 * has no meaningful direction); a reversal of more than `jumpAboveDeg`
 * while slower than `jumpBelowMps` goes straight over (the stride is near
 * zero then, so the swap does not show; easing it round would crab through
 * a strafe). Speed, cadence and stride stay unsmoothed (foot slide).
 */
export const LOCOMOTION_DIRECTION={
  /** Off (owner, 19 Dec, second flapping report): eased, the blend's feet
   * swept a direction the body was not travelling, so the planted feet were
   * dragged (hero, same 20 s duel: walking slide 0.39 m/s 31% visible eased
   * against 0.23 m/s 15% raw; leg snaps 0.33% against 0.07%). The clip
   * swaps a raw direction can make are taken over by the inertializer. */
  enabled:false,smoothSeconds:.12,holdBelowMps:.25,jumpAboveDeg:120,jumpBelowMps:.7};
// Review: `?loco-direction=on|off` tries the direction eased or raw.
if(typeof location!=="undefined"){const v=new URLSearchParams(location.search).get("loco-direction");if(v==="on"||v==="off")(LOCOMOTION_DIRECTION as {enabled:boolean}).enabled=v==="on";}
const wrapAngle=(a:number):number=>Math.atan2(Math.sin(a),Math.cos(a));
/** The blend direction eased toward the travel's (LOCOMOTION_DIRECTION). */
export function easeDirection(shown:number|null,travel:number,speed:number,dt:number,c=LOCOMOTION_DIRECTION):number{
  if(!c.enabled||shown===null)return travel;
  const delta=wrapAngle(travel-shown);
  if(speed<c.holdBelowMps)return shown;
  if(Math.abs(delta)>c.jumpAboveDeg*Math.PI/180&&speed<c.jumpBelowMps)return travel;
  return wrapAngle(shown+delta*(1-Math.exp(-Math.max(0,dt)/Math.max(1e-3,c.smoothSeconds))));
}
/**
 * 6d stage C (owner: legs stopped dead). When the body stops, the step in
 * progress is finished onto the next foot contact (the left foot's, or the
 * right's half a cycle on) while the walk eases out, instead of the walk
 * fading to the idle mid-stride (both feet gliding to the idle's stance).
 * The planted foot is held by the foot lock meanwhile. A step that would
 * take longer than `maxSeconds` at the pace it had is quickened to fit
 * (never past LOCOMOTION_RATE.max).
 */
export const LOCOMOTION_SETTLE={enabled:true,maxSeconds:.35,
  /** Contacts per cycle, as phases (the left foot at 0, the right at .5). */
  contacts:[0,.5] as readonly number[]};

export class LabLocomotion{
  private phase=0;
  /** The blend direction shown (rad; null: none yet). */
  private direction:number|null=null;
  /** Movement rework: each direction's gait (running or walking), for the switch's hysteresis. */
  private readonly running=new Map<LocomotionDirection,boolean>();
  /** The last moving frame's blend, for a settle. */
  private last:{chosen:{clip:LocomotionClip;weight:number}[];rate:number;cycle:number;amount:number;authored:number;stride:number}|null=null;
  private settle:{from:number;to:number;rate:number;elapsed:number;seconds:number;amount:number}|null=null;
  constructor(private readonly clips:readonly LocomotionClip[]){
    for(const d of ["forward","back","left","right"] as const)
      if(!clips.some(c=>c.direction===d&&c.gait==="walk"))throw new Error("Locomotion needs a "+d+" walk");
    if(clips.some(c=>!(c.speed>.2)||!(c.durationSeconds>0)))throw new Error("Invalid locomotion clip");
  }
  /** forward and left: the body's own ground velocity (m/s). */
  step(dt:number,forward:number,left:number):LocomotionSample{
    const speed=Math.hypot(forward,left);
    if(speed<LOCOMOTION_STOP)return this.settleStep(dt);
    this.settle=null;
    const angle=this.direction=easeDirection(this.direction,Math.atan2(left,forward),speed,dt);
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
      const want=run?runShare(speed,walk.speed,run.speed,GAIT_SWITCH,this.running.get(p.direction)??false):0;
      if(run){if(want>=1)this.running.set(p.direction,true);else if(want<=0)this.running.set(p.direction,false);}
      const g=this.switchToward(p.direction,want,dt);
      if(1-g>1e-4)chosen.push({clip:walk,weight:p.weight/total*(1-g)});
      if(run&&g>1e-4)chosen.push({clip:run,weight:p.weight/total*g});
    }
    // Movement rework: the blended feet sweep the ground as the vector sum
    // of the clips' travel, not the sum of their speeds: between two
    // cardinals at 45 deg they cover only ~71% of it. Played by the summed
    // speeds, the feet fell behind the body on every diagonal and planted
    // feet were dragged past their reach (catch-up steps about twice a
    // second, measured in game).
    let ax=0,az=0;
    for(const c of chosen){const a=ANGLE[c.clip.direction];ax+=c.weight*c.clip.speed*Math.cos(a);az+=c.weight*c.clip.speed*Math.sin(a);}
    const authored=Math.max(1e-3,Math.hypot(ax,az));
    const cycle=chosen.reduce((n,c)=>n+c.weight*c.clip.durationSeconds,0);
    // Slower than the walk's pace: play at the slowest believable rate and
    // show less of the step (fading to the guard idle) rather than shuffle.
    const raw=speed/authored;
    const runs=chosen.reduce((n,c)=>n+(c.clip.gait==="run"?c.weight:0),0);
    const {rate,stride,amount}=cadenceAndStride(raw,runs);
    this.phase=(this.phase+dt*rate/cycle)%1;
    this.last={chosen,rate,cycle,amount,authored,stride};
    return this.sample(chosen,amount,rate,authored,false,stride);
  }
  private sample(chosen:readonly {clip:LocomotionClip;weight:number}[],amount:number,rate:number,authored:number,settling:boolean,stride=1):LocomotionSample{
    let left=0,right=0,known=0;
    for(const c of chosen){
      const st=c.clip.stance;
      if(!st)continue;
      const u=(this.phase+c.clip.leftContact)%1;
      known+=c.weight;
      if(st.left[Math.floor(u*st.left.length)%st.left.length])left+=c.weight;
      if(st.right[Math.floor(u*st.right.length)%st.right.length])right+=c.weight;
    }
    // Movement rework: a blend of walks is never off the ground either (two
    // clips' handovers need not line up): the foot more of them have down
    // carries the body.
    if(known>0&&chosen.every(c=>c.clip.gait!=="run")&&left<.5*known&&right<.5*known){
      if(left>=right)left=.5*known;else right=.5*known;
    }
    return {
      clips:chosen.map(c=>({id:c.clip.id,weight:c.weight,
        seconds:((this.phase+c.clip.leftContact)%1)*c.clip.durationSeconds})),
      amount,rate,authored,settling,stride,
      ...(known>0?{stance:{left:left/known,right:right/known}}:{}),
    };
  }
  /** Standing: finish the step in progress (LOCOMOTION_SETTLE), then nothing. */
  private settleStep(dt:number):LocomotionSample{
    const c=LOCOMOTION_SETTLE,last=this.last;
    if(!c.enabled||!last||last.amount<=0){this.last=null;this.settle=null;return {clips:[],amount:0,rate:1,authored:0};}
    if(!this.settle){
      // The next contact ahead of the phase (a contact just passed counts
      // as reached: the feet are already down).
      let ahead=Infinity;
      for(const k of c.contacts){const d=((k-this.phase)%1+1)%1;ahead=Math.min(ahead,d<.04?0:d);}
      if(ahead<=0){this.last=null;return {clips:[],amount:0,rate:1,authored:0};}
      const rate=Math.min(Math.max(LOCOMOTION_RATE.max,last.rate),Math.max(last.rate,ahead*last.cycle/c.maxSeconds));
      this.settle={from:this.phase,to:this.phase+ahead,rate,elapsed:0,seconds:ahead*last.cycle/rate,amount:last.amount};
    }
    const s=this.settle;
    s.elapsed+=dt;
    const k=Math.min(1,s.elapsed/Math.max(1e-3,s.seconds));
    this.phase=(s.from+(s.to-s.from)*k)%1;
    if(k>=1){this.last=null;this.settle=null;return {clips:[],amount:0,rate:1,authored:0};}
    // The walk eases out as the foot comes down (smoothstep).
    const amount=s.amount*(1-k*k*(3-2*k));
    return this.sample(last.chosen,amount,s.rate,last.authored,true,last.stride);
  }
  /** Movement rework: each direction's run share shown (it moves only near a contact). */
  private readonly shown=new Map<LocomotionDirection,number>();
  private switchToward(direction:LocomotionDirection,want:number,dt:number):number{
    const c=GAIT_SWITCH;
    if(!c.enabled)return want;
    const had=this.shown.get(direction);
    // Starting from standing: the gait the speed asks, at once.
    if(had===undefined||!this.last){this.shown.set(direction,want);return want;}
    const nearContact=LOCOMOTION_SETTLE.contacts.some(k=>{const d=Math.abs(((this.phase-k)%1+1.5)%1-.5);return d<=c.contactWindow;});
    if(!nearContact)return had;
    const step=dt/Math.max(1e-3,c.blendSeconds);
    const next=had+Math.max(-step,Math.min(step,want-had));
    this.shown.set(direction,next);
    return next;
  }
  /** Movement rework: standing (no step under way or settling). */
  get standing():boolean{return !this.last&&!this.settle;}
  /** Where the cycle is (0-1): a gait taking over starts there, in step. */
  get cycle():number{return this.phase;}
  /** Movement rework: where the next walk starts (start phase matching). */
  setPhase(phase:number):void{if(Number.isFinite(phase))this.phase=((phase%1)+1)%1;}
  /** Forget any step in progress (a new body, a new fight). */
  reset():void{this.last=null;this.settle=null;this.running.clear();this.shown.clear();this.direction=null;}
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
 * The slide the Lab's probe would report for this clip played perfectly: its
 * sole contacts (`points`, in the body's own frame: x left, z forward, one
 * sample per step) carried by the clip's own hip path (`travel`, the same
 * frame, from the clip's start, over as many cycles as asked), against the
 * floor (the lowest contact). Not zero where the source's own planted feet
 * skate: that slide is the clip's, not the blend's or the playback's.
 * (F batch: before, the feet were carried at a steady speed and the probe
 * used its relative rule, so every clip read 100%.)
 */
export function idealClipSlide(points:Readonly<Record<string,Track>>,stepSeconds:number,
  travel:(seconds:number)=>{x:number;y:number;z:number}):number{
  if(!(stepSeconds>0))return 0;
  const tracks=Object.entries(points).filter(([,t])=>t.length>0);
  if(!tracks.length)return 0;
  const n=Math.min(...tracks.map(([,t])=>t.length));
  let floor=Infinity;
  for(let k=0;k<n;k++){const o=travel(k*stepSeconds);for(const [,t] of tracks)floor=Math.min(floor,t[k]!.y+o.y);}
  const probe=new FootSlideProbe();
  for(let k=0;k<n*3;k++){
    const o=travel(k*stepSeconds),at:Record<string,{x:number;y:number;z:number}>={};
    for(const [id,t] of tracks){const p=t[k%n]!;at[id]={x:p.x+o.x,y:p.y+o.y,z:p.z+o.z};}
    probe.sample(at,"clip",k===0?0:stepSeconds,floor);
  }
  return probe.report().clip?.visibleShare??0;
}

/** F batch: a foot is down while its lowest sole contact is within this of
 * its lowest point over the cycle (m) ... */
export const CLIP_STANCE={heightMeters:.04,
  /** ... and its slowest contact near that low moves less than this over
   * the ground on the clip's own hip path (m/s, plus `speedShare` of the
   * clip's travel speed: a run's planted foot in the source skates more). */
  slowMps:.25,speedShare:.25,
  /** Contacts within this of the foot's lowest count as near it (m). */
  nearMeters:.025,
  /** Movement rework: clips slower than this (m/s) are walks, never airborne. */
  flightAboveMps:2.6};
/**
 * F batch: which foot is down through a looping clip, from its sole
 * contacts (`points`, keyed "left:heel" etc., in the body's frame, one
 * sample per step from the clip's start) carried by its own hip path. The
 * stance the foot lock then follows, instead of guessing touchdown from
 * heights while the body moves (measured in a duel: the guess missed most
 * plants, and the lowest foot moved at 1-4 m/s with no lock).
 */
export function clipStance(points:Readonly<Record<string,Track>>,stepSeconds:number,
  travel:(seconds:number)=>{x:number;y:number;z:number},travelMps:number,c=CLIP_STANCE):ClipStance{
  const lows:Record<string,number[]>={};
  const foot=(side:"left"|"right"):boolean[]=>{
    const tracks=Object.entries(points).filter(([k,t])=>k.startsWith(side+":")&&t.length>0).map(([,t])=>t);
    if(!tracks.length||!(stepSeconds>0))return [];
    const n=Math.min(...tracks.map(t=>t.length));
    const world=(i:number)=>{const o=travel(i*stepSeconds),k=i%n;return tracks.map(t=>({x:t[k]!.x+o.x,y:t[k]!.y+o.y,z:t[k]!.z+o.z}));};
    const at=Array.from({length:n+1},(_,i)=>world(i));
    const low=at.map(ps=>Math.min(...ps.map(p=>p.y)));
    const floor=Math.min(...low.slice(0,n));
    lows[side]=low.slice(0,n).map(y=>y-floor);
    const slow=c.slowMps+c.speedShare*travelMps;
    const raw=Array.from({length:n},(_,i)=>{
      if(low[i]!-floor>c.heightMeters)return false;
      let best=Infinity;
      at[i]!.forEach((p,j)=>{
        if(p.y-low[i]!>c.nearMeters)return;
        const q=at[i+1]![j]!;best=Math.min(best,Math.hypot(q.x-p.x,q.z-p.z)/stepSeconds);
      });
      return best<slow;
    });
    // A lone flicker either way is noise (a sample of 1/48 of a cycle).
    return raw.map((v,i)=>{const a=raw[(i+n-1)%n]!,b=raw[(i+1)%n]!;return a===b?a:v;});
  };
  const left=foot("left"),right=foot("right");
  // Movement rework: a walk is never off the ground (only a run has a
  // flight). Where neither foot reads down (the handover from one foot to
  // the other: measured in game, the supporting foot went unheld and slid),
  // the lower foot carries the body.
  if(travelMps<c.flightAboveMps&&left.length&&left.length===right.length){
    for(let i=0;i<left.length;i++)if(!left[i]&&!right[i]){
      if((lows.left![i]??0)<=(lows.right![i]??0))left[i]=true;else right[i]=true;
    }
  }
  return {left,right};
}
