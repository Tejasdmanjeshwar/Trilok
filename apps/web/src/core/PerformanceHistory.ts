import { COMBAT_LOG_SLOW_FRAME_MS } from "../combat/CombatEventLog";
import { DISPLAY_BUDGET, type RenderMeter } from "./RenderPerformance";

type Sample = NonNullable<ReturnType<RenderMeter["draw"]>>;
const stages = ["combat", "movement", "AI", "tactics", "impacts", "pose", "layers", "skeleton", "ground", "weaponIK",
  "feetIK", "selfCollision", "props", "contacts", "diagnostics", "cameraAim", "visuals", "interpolate", "sceneMatrices", "renderList", "shadowPass", "mainSetup", "submit", "equipmentDraw", "renderEnd", "skinDraw", "transparentDraw", "opaqueDraw", "restore"] as const;
export type CostStage = typeof stages[number];
const costs = () => Object.fromEntries(stages.map(k=>[k,0])) as Record<CostStage,number>;
const fmt = (n:number) => n.toFixed(2);
function ranking(values: ReturnType<typeof costs>, count:number, limit:number=stages.length) {
  return stages.filter(k=>values[k]>0).sort((a,b)=>values[b]-values[a]).slice(0,limit)
    .map(k=>k+"="+fmt(values[k]/count)).join(" ");
}
class Aggregate {
  readonly cpu = costs();
  frames=0;
  intervals=0;
  totalMs=0;
  worstMs=0;
  long=0;
  hitches=0;
  steps=0;
  equipmentCalls=0;
  equipmentShadows=0;
  materialChanges=0;
  shadowCalls=0;
  shadowTriangles=0;
  calls=0;
  triangles=0;
  gpuTotal=0;
  gpuCount=0;
  add(cpu: ReturnType<typeof costs>, ms:number, ticks:number, calls:number, triangles:number) {
    for(const k of stages) this.cpu[k]+=cpu[k];
    this.frames++;
    this.calls+=calls;
    this.triangles+=triangles;
    this.steps+=ticks;
    if(ms<=0) return;
    this.intervals++;
    this.totalMs+=ms;
    this.worstMs=Math.max(this.worstMs,ms);
    if(ms>DISPLAY_BUDGET.longFrameMs) this.long++;
    if(ms>=COMBAT_LOG_SLOW_FRAME_MS) this.hitches++;
  }
  gpu(ms:number) { this.gpuTotal+=ms; this.gpuCount++; }
  summary(supported:boolean) {
    if(!this.frames) return "draws=0";
    const totalCpu=stages.reduce((sum,key)=>sum+this.cpu[key],0);
    const gpu=this.gpuCount ? fmt(this.gpuTotal/this.gpuCount) : supported ? "pending" : "unsupported";
    return "draws="+this.frames+" elapsedMs="+fmt(this.totalMs)+
      " fps="+(this.totalMs ? fmt(1000*this.intervals/this.totalMs) : "pending")+
      " worstMs="+fmt(this.worstMs)+" long="+this.long+" hitches="+this.hitches+
      " steps="+this.steps+" GPUms="+gpu+" gpuSamples="+this.gpuCount+
      " avgShadowCalls="+fmt(this.shadowCalls/this.frames)+" avgShadowTriangles="+fmt(this.shadowTriangles/this.frames)+
      " avgEquipmentCalls="+fmt(this.equipmentCalls/this.frames)+" avgEquipmentShadows="+fmt(this.equipmentShadows/this.frames)+
      " avgMaterialChanges="+fmt(this.materialChanges/this.frames)+
      " avgCalls="+fmt(this.calls/this.frames)+" avgTriangles="+fmt(this.triangles/this.frames)+
      " totalCPUms/draw="+fmt(totalCpu/this.frames)+" CPUms/draw "+ranking(this.cpu,this.frames);
  }
}

/** Opt-in trace. Aggregate over the whole capture even when old lines roll off.
 * Stage boundaries are exclusive, including across multiple ticks per draw. */
export class PerformanceHistory {
  private current=costs();
  private previous=costs();
  private previousPhase="start";
  private stage:CostStage|null=null;
  private lastMaterial="";
  get submitting():boolean { return this.stage==="submit"||this.stage==="mainSetup"; }
  direct(material:string,equipment:boolean):void {
    if(this.stage==="shadowPass"){
      if(equipment){this.total.equipmentShadows++;this.window.equipmentShadows++;}
      return;
    }
    if(!this.submitting)return;
    if(material!==this.lastMaterial){
      this.lastMaterial=material;
      this.total.materialChanges++;this.window.materialChanges++;
    }
    if(equipment){this.total.equipmentCalls++;this.window.equipmentCalls++;}
  }
  get recording():boolean { return this.stage!==null; }
  private at=0;
  private total=new Aggregate();
  private window=new Aggregate();
  private lines:string[]=[];
  private dropped=0;
  private settings="";
  private supported=false;
  private from=0;
  private last=0;
  constructor(private readonly clock=()=>performance.now(),private readonly capacity=360) {}
  private append(line:string) {
    if(this.lines.length>=this.capacity) { this.lines.shift(); this.dropped++; }
    this.lines.push(line);
  }
  reset() {
    this.lines.length=this.dropped=this.last=0;
    this.total=new Aggregate();
    this.supported=false;
    this.window=new Aggregate();
    this.lastGpu="";
    this.boundary();
  }
  boundary() {
    if(this.window.frames) this.append("partial f"+this.from+"-f"+this.last+" "+this.window.summary(this.supported));
    this.window=new Aggregate();
    this.previous=costs();
    this.previousPhase="start";
    this.settings="";
    this.stage=null;
  }
  begin(now:number) {
    this.lastMaterial="";
    for(const k of stages) this.current[k]=0;
    this.at=now;
    this.stage="combat";
  }
  mark(next:CostStage|null) {
    if(this.stage===null) return;
    const now=this.clock();
    this.current[this.stage]+=now-this.at;
    this.at=now;
    this.stage=next;
  }
  shadows(calls:number,triangles:number) {
    this.total.shadowCalls+=calls;
    this.total.shadowTriangles+=triangles;
    this.window.shadowCalls+=calls;
    this.window.shadowTriangles+=triangles;
  }
  gpu(frame:number,ms:number) {
    if(!Number.isFinite(ms)||ms<0) return;
    this.total.gpu(ms);
    this.window.gpu(ms);
    this.supported=true;
    this.lastGpu="f"+frame+"="+fmt(ms);
  }
  private lastGpu="";
  finish(frame:number,ms:number,ticks:number,phase:string,settings:string,
    calls:number,triangles:number,supported:boolean,sample:Sample|null) {
    this.supported=supported;
    if(settings!==this.settings) {
      this.settings=settings;
      this.append("graphics f"+frame+" "+settings);
    }
    if(!this.window.frames) this.from=frame;
    this.last=frame;
    this.total.add(this.current,ms,ticks,calls,triangles);
    this.window.add(this.current,ms,ticks,calls,triangles);
    if(ms>=COMBAT_LOG_SLOW_FRAME_MS) {
      // The gap ends before this callback. Current catch-up work may be its consequence.
      this.append("hitch f"+frame+" dtMs="+fmt(ms)+" "+phase+" ticks="+ticks+
        " previous="+this.previousPhase+" previousCPUms "+ranking(this.previous,1,4)+" currentCPUms "+ranking(this.current,1,4));
    }
    if(sample) {
      this.append("sample f"+this.from+"-f"+frame+" "+phase+" "+this.window.summary(supported)+
        " meanMs="+fmt(sample.meanMs)+" p95="+fmt(sample.p95)+" p99="+fmt(sample.p99)+
        " simHz="+fmt(sample.hz)+" peakSteps="+sample.peak+" estMissed="+sample.missed+
        " calls="+calls+" triangles="+triangles+" "+settings+
        (this.window.gpuCount ? " latestGPUms "+this.lastGpu : ""));
      this.window=new Aggregate();
    }
    this.previousPhase=phase;
    const old=this.previous;
    this.previous=this.current;
    this.current=old;
  }
  fault(frame:number) {
    if(!this.stage) return;
    const interrupted=this.stage;
    this.mark(null);
    this.append("fault f"+frame+" during="+interrupted+" partialCPUms "+ranking(this.current,1));
  }
  text(limit=this.capacity) {
    if(!this.lines.length&&!this.total.frames) return "";
    const start=Math.max(0,this.lines.length-limit);
    const lines=[
      "summary "+this.total.summary(this.supported),
      "f matches combat log. CPU elapsed ms sorted high to low. GPU sampled asynchronously; do not sum with CPU.",
      "dt ends at draw start. Hitches >= "+COMBAT_LOG_SLOW_FRAME_MS+" ms. Long > "+DISPLAY_BUDGET.longFrameMs+
        " ms. Older records omitted="+(this.dropped+start),
      ...this.lines.slice(start),
    ];
    if(this.window.frames) lines.push("partial f"+this.from+"-f"+this.last+" "+this.window.summary(this.supported));
    return lines.map(line=>"# PERF "+line+"\n").join("");
  }
}

/** Always-on aggregate for gaps that happen before DEV capture is enabled.
 * Retain only the worst gap and its preceding callback per phase group. */
export class FrameSummary {
  private elapsed=0;
  private intervals=0;
  private long=0;
  private worst=0;
  private detail="";
  private previous="";
  private priorLag=0;
  private sim=0;
  private draw=0;
  private end=0;
  reset():void {
    this.elapsed=this.intervals=this.long=this.worst=0;
    this.detail=this.previous="";
  }
  add(frame:number,phase:string,ms:number,start:number,simulated:number,end:number,raf=start):void {
    const lag=start-raf;
    if(ms>0 && this.previous){
      this.elapsed+=ms;
      this.intervals++;
      if(ms>DISPLAY_BUDGET.longFrameMs) this.long++;
      if(ms>this.worst){
        this.worst=ms;
        this.detail=" f"+frame+" previous="+this.previous+" priorSimMs="+fmt(this.sim)+
          " priorDrawMs="+fmt(this.draw)+" betweenCallbacksMs="+fmt(start-this.end)+
          " priorCallbackDelayMs="+fmt(this.priorLag)+" callbackDelayMs="+fmt(lag);
      }
    }
    this.priorLag=lag;
    this.previous=phase;
    this.sim=simulated-start;
    this.draw=end-simulated;
    this.end=end;
  }
  text():string {
    return this.intervals ? "# pacing intervals="+this.intervals+" fps="+fmt(1000*this.intervals/this.elapsed)+
      " long="+this.long+" worstMs="+fmt(this.worst)+this.detail+"\n" : "";
  }
}
