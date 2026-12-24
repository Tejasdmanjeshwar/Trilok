import type {FighterState} from "./FighterStates";
import {FIGHTER_STATE_RULES} from "./FighterStates";

/**
 * C6.6 state-machine rework, step 1: what must always hold, checked every
 * frame and reported (owner: "honest measured numbers"; a fighter glided
 * back to its mark in its idle pose at 8-11 m/s, a dodge drifted back to
 * where it started, a counter struck from 7 m).
 *
 * - Speed: a fighter's ground speed never exceeds its state's limit
 *   (FIGHTER_STATE_RULES: standing guard and circling is a walk, a closing
 *   run a sprint, a stagger barely moves). Faster is a glide or a snap.
 * - Agreement: the gameplay state and the animation shown agree (a
 *   staggered fighter shows its hit reaction; a defending one its defence).
 * - Reach: a melee strike that lands has its weapon at the body (a gap of
 *   more than PHANTOM_GAP_METERS is a hit through the air).
 * - Snaps: a fighter never moves back to a fixed mark on its own (the old
 *   "retreat home").
 *
 * Pure: no Three.js and no DOM, so the rules are unit tested.
 */
export const PHANTOM_GAP_METERS=.6;
/** Frames longer than this are skipped for speed (a stall, a hidden tab). */
const MAX_FRAME_SECONDS=.25;
/** Speeds over the limit by less than this are numerical noise (m/s). */
const SPEED_TOLERANCE=.15;

export type AnimationFamily="idle"|"attack"|"defence"|"hit"|"defeat";
export interface InvariantFrame {
  readonly x:number;readonly z:number;
  readonly state:FighterState;
  /** The animation state machine's state (LabActionStates). */
  readonly animation:AnimationFamily;
  /** A light hit while stepping plays on the upper body only. */
  readonly flinching?:boolean;
}
export interface SpeedStats {readonly seconds:number;readonly maxSpeed:number;
  readonly overSeconds:number;readonly limit:number}
export interface InvariantReport {
  readonly speed:Readonly<Record<string,SpeedStats>>;
  /** Seconds the gameplay and animation states disagreed. */
  readonly disagreeSeconds:number;
  readonly disagreements:Readonly<Record<string,number>>;
  readonly phantomHits:number;
  readonly snaps:number;
  /** Total of every kind of breach (0 is the goal). */
  readonly violations:number;
  readonly worst:readonly string[];
}

/** Which animations each gameplay state may show. */
const AGREES:Readonly<Record<FighterState,readonly AnimationFamily[]>>=Object.freeze({
  ready:["idle"],
  // A run shows the gait (idle base); an archer's escape is a back hop.
  moving:["idle","defence"],
  attacking:["attack","idle"],
  defending:["defence","idle"],
  staggered:["hit"],
  floored:["hit"],
  down:["defeat"],
});
/** An animation may trail its state change by this long (a cross-fade). */
const AGREEMENT_GRACE_SECONDS=.25;

export class CombatInvariants {
  private readonly last=new Map<string,{x:number;z:number;state?:FighterState}>();
  private readonly speed=new Map<string,{seconds:number;maxSpeed:number;overSeconds:number;limit:number}>();
  private readonly disagree=new Map<string,number>();
  private readonly disagreeSince=new Map<string,number>();
  private disagreeSeconds=0;
  private phantom=0;
  private snapCount=0;
  private readonly breaches:string[]=[];
  /** The newest breach (kept after the list of the first 40 is full). */
  private newest:string|null=null;
  private time=0;

  reset():void{
    this.last.clear();this.speed.clear();this.disagree.clear();this.disagreeSince.clear();
    this.disagreeSeconds=0;this.phantom=0;this.snapCount=0;this.breaches.length=0;this.newest=null;this.time=0;
  }
  /** A teleport on purpose (a restart, a new encounter): not a speed. */
  forget(who:string):void{this.last.delete(who);this.disagreeSince.delete(who);}

  /** One frame of one fighter. `dt` in seconds; the clock advances once per
   * frame (call `tick` first). */
  sample(who:string,f:InvariantFrame,dt:number):void{
    const prev=this.last.get(who);
    this.last.set(who,{x:f.x,z:f.z,state:f.state});
    if(!prev||!(dt>0)||dt>MAX_FRAME_SECONDS)return;
    const v=Math.hypot(f.x-prev.x,f.z-prev.z)/dt;
    // A frame's movement happened over the frame: on the frame a state
    // changes, part of it belongs to the state it left (a killing shove's
    // last metres were the stagger's, not the defeat's).
    const limit=Math.max(FIGHTER_STATE_RULES[f.state].maxSpeed,
      prev.state?FIGHTER_STATE_RULES[prev.state].maxSpeed:0);
    const key=who+":"+f.state;
    const s=this.speed.get(key)??{seconds:0,maxSpeed:0,overSeconds:0,limit};
    s.seconds+=dt;s.maxSpeed=Math.max(s.maxSpeed,v);
    if(v>limit+SPEED_TOLERANCE){
      s.overSeconds+=dt;
      this.note(`${who} ${f.state} at ${v.toFixed(1)} m/s (limit ${limit})`);
    }
    this.speed.set(key,s);
    const ok=AGREES[f.state].includes(f.animation)||(f.flinching===true&&f.state!=="down");
    if(ok){this.disagreeSince.delete(who);return;}
    const since=this.disagreeSince.get(who);
    if(since===undefined){this.disagreeSince.set(who,this.time);return;}
    if(this.time-since<AGREEMENT_GRACE_SECONDS)return;
    const k=who+":"+f.state+"/"+f.animation;
    this.disagree.set(k,(this.disagree.get(k)??0)+dt);
    this.disagreeSeconds+=dt;
    this.note(`${who} is ${f.state} but shows ${f.animation}`);
  }
  /** Advances the clock (once per frame, before the samples). */
  tick(dt:number):void{if(dt>0&&dt<=MAX_FRAME_SECONDS)this.time+=dt;}
  /** A melee strike landed (damage dealt) with this weapon-to-body gap. */
  strikeLanded(who:string,gapMeters:number|null,damage:number):void{
    if(gapMeters===null||damage<=0||gapMeters<=PHANTOM_GAP_METERS)return;
    this.phantom++;
    this.note(`${who} hit from ${gapMeters.toFixed(2)} m away`);
  }
  /** A fighter was sent back to a fixed mark. */
  snapped(who:string,meters:number):void{
    if(meters<.3)return;
    this.snapCount++;
    this.note(`${who} sent ${meters.toFixed(1)} m back to its mark`);
  }
  private note(text:string):void{
    this.newest=text;
    if(this.breaches.length<40)this.breaches.push(text);
  }
  /** The newest breach noted, if any. */
  get latest():string|null{return this.newest;}
  /** The violation count alone (per frame; `report` is the whole review).
   * Speed breaches count per 0.1 s over the limit, so one long glide
   * weighs more than a single fast frame. */
  get violations():number{
    let over=0;
    for(const s of this.speed.values())over+=s.overSeconds;
    return Math.ceil(over/.1)+Math.ceil(this.disagreeSeconds/.1)+this.phantom+this.snapCount;
  }
  report():InvariantReport{
    const speed:Record<string,SpeedStats>={};
    for(const [k,s] of this.speed)
      speed[k]={seconds:round(s.seconds),maxSpeed:round(s.maxSpeed),overSeconds:round(s.overSeconds),limit:s.limit};
    const disagreements:Record<string,number>={};
    for(const [k,v] of this.disagree)disagreements[k]=round(v);
    return {speed,disagreeSeconds:round(this.disagreeSeconds),disagreements,phantomHits:this.phantom,
      snaps:this.snapCount,violations:this.violations,worst:this.breaches.slice(0,12)};
  }
}
const round=(n:number)=>Math.round(n*1000)/1000;
