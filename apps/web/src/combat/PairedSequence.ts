import {validateSequence,type Cue,type Sequence} from "@trilok/choreography";
import type {Motion} from "../actors/AnimatedWarrior";
import type {WoundKind} from "../effects/SkinWounds";

/**
 * A sequence two fighters play together, as data: a deep blow starts it, one
 * of them (`by`) acts on the other (`foe`) step by step, and a last part ends
 * it, also when it is broken off. A new sequence is a new description
 * (combat/PairedSequences); what a kind of step does is one entry of the
 * table in fight/PairedPlay. The same for both fighters. Pure rules and timing.
 */
export type Who="by"|"foe";

/** What a step can do. */
export type Act=
  /** Plays an attack of its own that reaches the other `landsMs` on, stepping
   * up to it within `stepMs`; the rest of the clip lasts `restMs`. */
  |{readonly type:"strike";readonly motion:Motion;readonly move:Readonly<Record<"hero"|"enemy",string>>;
    readonly reachMeters:number;readonly landsMs:number;readonly stepMs:number;readonly restMs:number}
  /** Jolts a body (deg): `on` the way from the one who acts to the other, or `back`. */
  |{readonly type:"jolt";readonly who:Who;readonly way:"on"|"back";readonly deg:number}
  /** What a hard contact of the bracing limb shows and sounds like. */
  |{readonly type:"contact";readonly power:number}
  /** Said in the combat log. */
  |{readonly type:"note";readonly text:string}
  /** The weapon comes loose from the wound, back in the hands. */
  |{readonly type:"let_go"}
  /** The wound bleeds, away from the body. */
  |{readonly type:"bleed";readonly spill:number}
  /** The camera: how hard it is shaken, how far it kicks. */
  |{readonly type:"shake";readonly shake:number;readonly kick:number}
  /** Harms the other: a share of its whole life, or all that is left. */
  |{readonly type:"harm";readonly share:number|"all"}
  /** The other takes it: dead, it falls the way it is sent (m/s); alive, it
   * reacts to a heavy blow, and steps back if there is room. */
  |{readonly type:"reel";readonly sendsMps:number;readonly how:string};
export type Step=Cue<Act["type"]>&Act;

/** What the blow that starts it must be. Shares are of a whole life. */
export interface Start{
  readonly regions:readonly string[];
  readonly minShare:number;readonly minSpill:number;
  /** The life the blow leaves. */
  readonly left:{readonly above?:number;readonly atMost?:number};
  /** How often, by how the weapon struck; never by one not named. */
  readonly chance:Readonly<Partial<Record<WoundKind,number>>>;
}
/** The timed part's steps are its cues; `durationMs` is when the last part comes. */
export interface PairedSequence extends Sequence<Act["type"],Step>{
  /** Counted together: how often one of the kind is played by a fighter in a fight. */
  readonly kind:string;readonly perFight:number;
  readonly start:Start;
  /** The weapon stays in the wound: how far past the skin (m), and the most
   * it is moved for it. It comes out slowly and then all at once, `clear` (m)
   * of the skin; the body's own clip goes on at `pace` meanwhile. */
  readonly grip?:{readonly depth:Readonly<Partial<Record<WoundKind,number>>>;readonly shift:number;readonly clear:number;
    readonly fromMs:number;readonly outMs:number;readonly pace:number};
  /** The foot that struck last goes onto the body (`onto`) and stays there. */
  readonly brace?:{readonly onto:readonly string[];readonly fromMs:number;readonly onMs:number};
  /** The last part: after the timed one, or at once when it is broken off. */
  readonly ends:readonly Act[];
  /** Both are still held for this long after it. */
  readonly afterMs:number;
  /** What is said: to the player, for either side; on the controls; in the log. */
  readonly says:{readonly by:string;readonly foe:string;readonly label:string;readonly why:string;
    readonly starts:string;readonly done:string;readonly broken:string};
}
export interface DeepBlow{
  readonly edge:WoundKind;readonly region:string|null|undefined;
  /** Of a whole life: what the blow took, what it leaves; and its blood. */
  readonly share:number;readonly left:number;readonly spill:number;
}
/** The sequence a blow like this may start, if any. `played`: how many of a
 * kind this fighter has had. */
export function startedBy(all:readonly PairedSequence[],b:DeepBlow,played:(kind:string)=>number):PairedSequence|null{
  return all.find(({kind,perFight,start:s})=>!!b.region&&s.regions.includes(b.region)&&played(kind)<perFight&&
    !!s.chance[b.edge]&&b.share>=s.minShare&&b.spill>=s.minSpill&&b.left>(s.left.above??-Infinity)&&b.left<=(s.left.atMost??Infinity))??null;
}
/** `ms` in: how far the foot is on the body (0-1), how far the weapon is out
 * (0-1: it holds, then gives), and the acting body's own clip time (ms),
 * which nearly stands while it pulls. */
export function momentOf({brace,grip}:PairedSequence,ms:number):{readonly braced:number;readonly out:number;readonly clipMs:number}{
  const share=(from:number,to:number)=>Math.min(1,Math.max(0,(ms-from)/(to-from)));
  const on=brace?share(brace.fromMs,brace.onMs):0,k=grip?share(grip.fromMs,grip.outMs):0;
  return {braced:on*on*(3-2*on),out:k**3,clipMs:ms-(grip?k*(grip.outMs-grip.fromMs)*(1-grip.pace):0)};
}

/** Refuses a description that cannot be played. */
export function validatePaired(s:PairedSequence):void{
  validateSequence(s);
  const {brace,grip,durationMs,start}=s,refuse=(why:string)=>{throw new Error("Paired sequence "+s.id+": "+why);};
  const within=(from:number,to:number)=>0<=from&&from<to&&to<=durationMs;
  if(brace&&!(within(brace.fromMs,brace.onMs)&&brace.onto.length))refuse("its brace is not on a body within it.");
  if(grip&&!(within(grip.fromMs,grip.outMs)&&grip.pace>0&&grip.pace<=1))refuse("its pull is not within it.");
  if(s.cues.some(c=>c.type==="let_go")||!!grip!==(s.ends[0]?.type==="let_go"))refuse("a weapon held in the wound is let go first thing at the end.");
  const chances=Object.entries(start.chance);
  if(!start.regions.length||!chances.length||!(s.perFight>0))refuse("it can never start.");
  for(const [edge,chance] of chances){
    if(!(chance>0&&chance<=1))refuse("its chance for a "+edge+" is not a share.");
    if(grip&&!grip.depth[edge as WoundKind])refuse("a "+edge+" has no depth to hold at.");
  }
}
