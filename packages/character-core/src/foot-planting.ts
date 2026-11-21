/**
 * Animation-informed presentation contacts. Pure numbers and explicit inputs:
 * no Three.js, timing globals, terrain queries, or gameplay root writes.
 *
 * Contact markers MUST be independently verified from the authored motion.
 * An ankle/toe height minimum is NOT a touchdown marker. Until verified
 * metadata exists, the safe outcome is Swing (authored FK), not an invented
 * contact based on proximity to a flat floor.
 */
export type FootSide = "left"|"right";
export type FootSupportRegion = "heel"|"toe";
export type FootContactState = "Swing"|"Planting"|"Planted"|"Releasing";
export type Point3 = readonly [number,number,number];

export interface FootContactIntervalV1 {
  /** Normalized [0,1) touchdown and toe-off on the SAME clip timeline. */
  readonly touchdown:number;
  readonly toeOff:number;
  readonly region:FootSupportRegion;
}
export interface AnimationFootContactMetadataV1 {
  readonly schemaVersion:1;
  readonly clipId:string;
  readonly sourceSha256:string;
  readonly rigId:string;
  readonly validation:"source-reviewed";
  readonly left:FootContactIntervalV1;
  readonly right:FootContactIntervalV1;
}
export interface FootPlantObservation {
  readonly side:FootSide;
  /** World-space SKINNED support point from the authored pose. */
  readonly point:Point3;
  readonly region:FootSupportRegion;
  readonly skinned:boolean;
  /** Undefined is UNKNOWN terrain, not a zero-height floor. */
  readonly terrainY:number|undefined;
  /** Morphology-calibrated maximum horizontal support reach. */
  readonly reachMeters:number;
}
export interface FootPlantInput {
  readonly dtSeconds:number;
  readonly phase:number;
  readonly clipId:string|undefined;
  readonly rigId:string;
  readonly grounded:boolean;
  readonly idle:boolean;
  readonly rootPosition:Point3;
  readonly samples:readonly FootPlantObservation[];
  readonly metadata?:AnimationFootContactMetadataV1;
}
export interface FootPlantCommand {
  readonly side:FootSide;
  readonly state:FootContactState;
  readonly weight:number;
  readonly anchor:Point3|undefined;
  readonly region:FootSupportRegion|undefined;
}
export interface FootPlantMetrics {
  readonly acquisitions:number;
  readonly releases:number;
  readonly supportRegionSwitches:number;
}
const sides=["left","right"] as const;
const clamp=(n:number,a:number,b:number)=>Math.max(a,Math.min(b,n));
const validPhase=(n:number)=>Number.isFinite(n)&&n>=0&&n<1;
const distance=(a:Point3,b:Point3)=>
  Math.hypot(a[0]-b[0],a[1]-b[1],a[2]-b[2]);
const inInterval=(phase:number,entry:number,exit:number)=>
  entry<exit?(phase>=entry&&phase<exit):(phase>=entry||phase<exit);
const crossed=(before:number,after:number,marker:number)=>
  before<=after?before<marker&&marker<=after:marker>before||marker<=after;

export function validateFootContactMetadata(m:AnimationFootContactMetadataV1):void {
  if(m?.schemaVersion!==1 || m.validation!=="source-reviewed" ||
    typeof m.clipId!=="string"||!m.clipId ||
    typeof m.rigId!=="string"||!m.rigId ||
    !/^[0-9a-f]{64}$/.test(m.sourceSha256))
    throw new Error("Foot contact metadata needs verified source identity");
  for(const side of sides){
    const c=m[side];
    if(!c||!validPhase(c.touchdown)||!validPhase(c.toeOff)||
      c.touchdown===c.toeOff||!["heel","toe"].includes(c.region))
      throw new Error("Invalid "+side+" foot stance interval");
  }
}
interface MutableFoot {
  state:FootContactState;
  weight:number;
  anchor:Point3|undefined;
  region:FootSupportRegion|undefined;
}
const fresh=():MutableFoot=>({state:"Swing",weight:0,anchor:undefined,region:undefined});

export class AnimationFootPlantController {
  private readonly feet:Record<FootSide,MutableFoot>={left:fresh(),right:fresh()};
  private lastPhase:number|undefined;
  private lastClip:string|undefined;
  private lastRoot:Point3|undefined;
  private acquired=0;
  private released=0;
  private switches=0;
  private disposed=false;

  get metrics():FootPlantMetrics {
    return {acquisitions:this.acquired,releases:this.released,
      supportRegionSwitches:this.switches};
  }
  get commands():readonly FootPlantCommand[] {
    return sides.map(side=>{
      const foot=this.feet[side];
      return {side,state:foot.state,weight:foot.weight,
        anchor:foot.anchor,region:foot.region};
    });
  }
  private release(f:MutableFoot):void {
    if(f.state==="Swing"||f.state==="Releasing")return;
    f.state="Releasing";this.released++;
  }
  reset():void {
    if(this.disposed)throw new Error("Foot plant controller disposed");
    for(const side of sides)this.feet[side]=fresh();
    this.lastPhase=undefined;this.lastClip=undefined;this.lastRoot=undefined;
  }
  update(input:FootPlantInput):readonly FootPlantCommand[] {
    if(this.disposed)throw new Error("Foot plant controller disposed");
    const {dtSeconds:dt,phase,clipId,rigId,metadata}=input;
    if(!Number.isFinite(dt)||dt<0||dt>1||!validPhase(phase)||
      input.rootPosition.length!==3||
      !input.rootPosition.every(Number.isFinite))
      throw new Error("Invalid foot plant frame");
    if(metadata)validateFootContactMetadata(metadata);
    const verified=metadata!==undefined&&clipId===metadata.clipId&&
      rigId===metadata.rigId&&!input.idle&&input.grounded;
    const clipChanged=this.lastClip!==clipId;
    const canAcquire=verified&&!clipChanged&&this.lastPhase!==undefined&&dt>0;
    const observations=new Map(input.samples.map(s=>[s.side,s]));
    if(observations.size!==input.samples.length)
      throw new Error("Duplicate foot observation");
    for(const side of sides){
      const foot=this.feet[side], sample=observations.get(side);
      const marker=verified?metadata![side]:undefined;
      const regionValid=sample!==undefined&&sample.skinned&&
        sample.terrainY!==undefined&&Number.isFinite(sample.terrainY)&&
        sample.point.every(Number.isFinite)&&
        Number.isFinite(sample.reachMeters)&&sample.reachMeters>0;
      const proximity=regionValid?Math.abs(sample!.point[1]-sample!.terrainY!):Infinity;
      const reachable=foot.anchor===undefined||(
        regionValid&&distance(sample!.point,foot.anchor)<=sample!.reachMeters);
      if(clipChanged||!verified||!regionValid||!reachable||
        (foot.anchor!==undefined&&proximity>Math.min(.12,sample!.reachMeters*.3))||
        (marker!==undefined&&this.lastPhase!==undefined&&
          crossed(this.lastPhase,phase,marker.toeOff))||
        (marker!==undefined&&!inInterval(phase,marker.touchdown,marker.toeOff)))
        this.release(foot);
      if(foot.state==="Swing" && canAcquire&&marker&&regionValid&&
        proximity<=Math.min(.06,sample!.reachMeters*.15)&&
        crossed(this.lastPhase!,phase,marker.touchdown)&&
        inInterval(phase,marker.touchdown,marker.toeOff)){
        foot.state="Planting";
        foot.region=marker.region;
        foot.anchor=[sample!.point[0],sample!.terrainY!,sample!.point[2]];
        this.acquired++;
      }
      if(foot.state==="Planting"&&foot.weight>=.95)
        foot.state="Planted";
      const target=foot.state==="Planting"||foot.state==="Planted"?1:0;
      // Deterministic with respect to the input simulation delta; no render clock.
      foot.weight=clamp(target+(foot.weight-target)*Math.exp(-dt/(target?.085:.10)),0,1);
      if(foot.state==="Releasing"&&foot.weight<.001){
        foot.state="Swing";foot.weight=0;foot.anchor=undefined;foot.region=undefined;
      }
    }
    this.lastPhase=phase;this.lastClip=clipId;
    this.lastRoot=[...input.rootPosition];
    return this.commands;
  }
  dispose():void{if(this.disposed)return;this.reset();this.disposed=true;}
}

/** Geometric 2-bone knee target for a current canonical humanoid leg.
 * The returned bend point is analytic, not a feedback iteration or new rig. */
export function solveTwoBoneKnee(
  hip:Point3,ankleTarget:Point3,upper:number,lower:number,bendHint:Point3,
):{readonly knee:Point3;readonly reachable:boolean}|undefined{
  if(![...hip,...ankleTarget,...bendHint,upper,lower].every(Number.isFinite)||
    upper<=0||lower<=0)return undefined;
  const v=[ankleTarget[0]-hip[0],ankleTarget[1]-hip[1],
    ankleTarget[2]-hip[2]];
  const d=Math.hypot(...v);
  const reach=d>Math.abs(upper-lower)+1e-4&&d<upper+lower-1e-4;
  if(!reach||d<1e-6)return {knee:[...hip],reachable:false};
  const axis=v.map(n=>n/d);
  const along=(upper*upper+d*d-lower*lower)/(2*d);
  const h=Math.sqrt(Math.max(0,upper*upper-along*along));
  const projected=bendHint.map((n,i)=>n-axis[i]!*
    bendHint.reduce((sum,c,j)=>sum+c*axis[j]!,0));
  const m=Math.hypot(...projected);
  if(m<1e-6)return undefined; // no reliable knee pole, never flip
  return {knee:[hip[0]+axis[0]!*along+projected[0]!/m*h,
    hip[1]+axis[1]!*along+projected[1]!/m*h,
    hip[2]+axis[2]!*along+projected[2]!/m*h],reachable:true};
}
