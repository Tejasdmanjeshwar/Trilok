import type {RigFoot,RigResult} from "./StudioRigCheck";

/**
 * C6.6 7b.0: the log of what was done by hand in Pose by hand (owner, 18 Dec:
 * "add logs which I can share with you if there are unintended results...
 * reset the log when we reset the whole pose").
 *
 * One entry per action: what was moved, how (pointer, gizmo, keys, panel), what
 * was asked, what the solver did (reach, iterations, limits hit, goals
 * released), and every joint angle that changed with it, so an unexpected
 * bend can be traced to the action that caused it. A continuous action (one
 * drag, one gizmo turn, a slider held down, repeated nudges) is one entry
 * with its step count, not hundreds of lines. Plain text, for pasting into a
 * chat or an issue. Pure data: no DOM, no three.js.
 */
export const POSE_LOG_CONFIG={
  /** Entries kept; the oldest are dropped past this (and the drop is noted). */
  maxEntries:400,
  /** Repeated panel or keyboard steps on the same thing within this many ms
   * are one action (a held slider, repeated nudges). Drags and gizmo turns
   * are one action per press whatever their length. */
  coalesceMs:1500,
  /** Joint changes listed per entry (largest first); the rest are counted. */
  maxChangesPerEntry:14,
  /** A joint angle change smaller than this is not listed (degrees). */
  minChangeDegrees:.05,
};
/** pointer: a click or drag on the body; gizmo: its arrows and rings; keys:
 * the viewport keys (G, R, Escape); panel: this panel (buttons, sliders, the
 * nudge pad and its arrow keys). */
export type PoseLogVia="pointer"|"gizmo"|"keys"|"panel";
export interface PoseJointChange{
  readonly joint:string;readonly motion:string;
  readonly from:number;readonly to:number;
  /** At a limit after the action: "min" or "max". */
  readonly limit:"min"|"max"|null;
}
export interface PoseLogInput{
  /** What was done ("move", "rotate", "set", "tilt", "select"...). */
  readonly action:string;
  /** On what ("Left hand", "Elbow (left) flexion"...). */
  readonly target:string;
  /** Actions with the same key, close together, are one entry. */
  readonly key:string;
  readonly via:PoseLogVia;
  /** One press (drag or gizmo turn): its steps are one entry. */
  readonly gesture?:number;
  /** What was asked, in words ("to (0.312, 1.204, 0.155) m"). */
  readonly detail?:string;
  readonly result?:RigResult|null;
  readonly released?:readonly string[];
  readonly changes?:readonly PoseJointChange[];
  /** The hips after the action, in words. */
  readonly body?:string;
}
export interface PoseLogEntry extends PoseLogInput{
  readonly n:number;
  readonly atMs:number;
  endMs:number;
  steps:number;
  changes:PoseJointChange[];
  released:string[];
}

const DEG=180/Math.PI;
/** Degrees to one decimal, never "-0.0". */
export const poseDegrees=(r:number)=>{const t=(r*DEG).toFixed(1);return t==="-0.0"?"0.0":t;};
const deg=poseDegrees;
/** A heel lift smaller than this is not reported (degrees). */
export const HEEL_LIFT_SHOWN_DEGREES=.5;
/** A planted foot's controls in one line, for the log. */
export function poseFootText(f:RigFoot):string{
  return `roll ${deg(f.roll)}° (${f.pivot==="flat"||!f.pivot?"flat":"on the "+f.pivot}), bank ${deg(f.bank)}°, swivel ${deg(f.swivel)}° on the ${f.swivelPivot}, toes ${deg(f.toes)}°`+
    (f.heelLift*DEG>=HEEL_LIFT_SHOWN_DEGREES?`, heel lifted ${deg(f.heelLift)}° on its own (ankle out of bend)`:"");
}
const mm=(m:number)=>(m*1000).toFixed(1)+" mm";
const secs=(ms:number)=>(ms/1000).toFixed(1)+" s";

/** The solver's own numbers for a result (the panel's sentence says it in
 * words; this says it exactly). */
export function poseResultNumbers(r:RigResult):string{
  const pins=(p:readonly string[])=>p.length?`; at a limit: ${p.join(", ")}`:"";
  switch(r.kind){
  case "limb":case "pole":
    return `${r.solve.limb} ${r.solve.reached?"reached":"short"}, ${mm(r.solve.reachMeters)} off, ${r.solve.iterations} iterations${pins(r.solve.pinned)}`;
  case "aim":
    return `${r.solve.aim} ${r.solve.offDegrees.toFixed(1)}° off, ${r.solve.iterations} iterations${pins(r.solve.pinned)}`;
  case "body":
    return (r.feet.length?r.feet.map(f=>`${f.limb} ${f.reached?"planted":"slipped"} ${mm(f.reachMeters)}`).join(", "):"no planted feet")+
      (r.heldBackMeters>=.0005?`; hips held back ${mm(r.heldBackMeters)} by the planted legs`:"")+
      (r.heelLifts?.length?`; heel lifted on its own: ${r.heelLifts.map(l=>`${l.limb} ${poseDegrees(l.radians)}°`).join(", ")}`:"");
  case "rotate":
    return `${r.label} ${r.offDegrees.toFixed(1)}° from the gizmo`;
  }
}

export class PoseActionLog{
  private list:PoseLogEntry[]=[];
  private count=0;
  private dropped=0;
  private startMs:number;
  private startedAt:Date;
  private reason:string;
  /** Changes whenever the log does (the panel redraws only then). */
  version=0;
  constructor(private readonly now:()=>number=()=>performance.now(),
    private readonly cfg:typeof POSE_LOG_CONFIG=POSE_LOG_CONFIG,
    private readonly clock:()=>Date=()=>new Date()){
    this.startMs=now();this.startedAt=clock();this.reason="posing by hand turned on";
  }
  get entries():readonly PoseLogEntry[]{return this.list;}
  /** Empties the log; `reason` says why a new one starts. */
  clear(reason:string):void{
    this.list=[];this.count=0;this.dropped=0;
    this.startMs=this.now();this.startedAt=this.clock();this.reason=reason;
    this.version++;
  }
  record(input:PoseLogInput):PoseLogEntry{
    const t=this.now()-this.startMs,last=this.list[this.list.length-1];
    const continuous=!!last&&last.key===input.key&&last.via===input.via&&
      (input.gesture!==undefined?last.gesture===input.gesture:t-last.endMs<=this.cfg.coalesceMs);
    this.version++;
    if(continuous){
      last.endMs=t;last.steps++;
      Object.assign(last,{detail:input.detail,result:input.result??last.result,body:input.body??last.body});
      last.changes=merge(last.changes,input.changes??[],this.cfg.minChangeDegrees);
      for(const r of input.released??[])if(!last.released.includes(r))last.released.push(r);
      return last;
    }
    const entry:PoseLogEntry={...input,n:++this.count,atMs:t,endMs:t,steps:1,
      changes:(input.changes??[]).filter(c=>Math.abs(c.to-c.from)*DEG>=this.cfg.minChangeDegrees),
      released:[...(input.released??[])]};
    this.list.push(entry);
    if(this.list.length>this.cfg.maxEntries){this.list.shift();this.dropped++;}
    return entry;
  }
  /** The log as plain text. `describe` gives the panel's sentence for a
   * result; `header` and `footer` are lines the caller adds (the page, the
   * character, the pose as it is now). */
  text(o:{describe?:(r:RigResult)=>string;header?:readonly string[];footer?:readonly string[]}={}):string{
    const lines=["Trilok Studio · Pose by hand · action log",
      `Started ${this.startedAt.toISOString()} (${this.reason}); ${this.count} action${this.count===1?"":"s"}.`,
      ...(o.header??[])];
    if(this.dropped)lines.push(`(${this.dropped} earliest action${this.dropped===1?"":"s"} dropped; the log keeps ${this.cfg.maxEntries}.)`);
    lines.push("");
    if(!this.list.length)lines.push("Nothing done by hand yet.");
    for(const e of this.list){
      const span=e.steps>1?` (${e.steps} steps over ${secs(e.endMs-e.atMs)})`:"";
      lines.push(`#${e.n} +${secs(e.atMs)} ${e.action} ${e.target} by ${e.via}${span}${e.detail?": "+e.detail:""}`);
      if(e.result){
        lines.push(`   result: ${poseResultNumbers(e.result)}`);
        if(o.describe)lines.push(`   says: ${o.describe(e.result)}`);
      }
      if(e.released.length)lines.push(`   released: ${e.released.join(", ")}`);
      if(e.body)lines.push(`   hips: ${e.body}`);
      if(e.changes.length){
        const sorted=[...e.changes].sort((a,b)=>Math.abs(b.to-b.from)-Math.abs(a.to-a.from));
        const shown=sorted.slice(0,this.cfg.maxChangesPerEntry);
        lines.push(`   joints: ${shown.map(c=>`${c.joint} ${c.motion} ${deg(c.from)}→${deg(c.to)}°${c.limit?` (at ${c.limit})`:""}`).join("; ")}`+
          (sorted.length>shown.length?`; +${sorted.length-shown.length} smaller`:""));
      }
    }
    if(o.footer?.length)lines.push("",...o.footer);
    return lines.join("\n");
  }
}
/** One continuous action's changes: from where it started to where it ended. */
function merge(a:readonly PoseJointChange[],b:readonly PoseJointChange[],minDeg:number):PoseJointChange[]{
  const out=new Map(a.map(c=>[c.joint+"/"+c.motion,c]));
  for(const c of b){
    const k=c.joint+"/"+c.motion,prev=out.get(k);
    out.set(k,prev?{...c,from:prev.from}:c);
  }
  return [...out.values()].filter(c=>Math.abs(c.to-c.from)*DEG>=minDeg);
}
