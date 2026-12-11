/**
 * C6.6 rework R0: measurements of how the Lab feels, so every later change
 * (R1-R4) is judged by numbers before and after.
 *
 * - Foot slide: while a foot is planted (near its recent lowest height and
 *   barely moving vertically) it should not travel over the ground. The
 *   horizontal speed of planted feet is the slide; reported per state
 *   (idle, locomotion, or the combat motion playing).
 * - Defence response: from the key press to the defence motion starting, to
 *   its first frame on screen, to the body visibly evading (the pelvis 15 cm
 *   from where it was), and to the combat result being shown.
 * - Contact: at each melee impact, the gap between the weapon and the
 *   defender's nearest hit volume (0 when touching; positive is a miss in
 *   the air, the swing ended short).
 */
export interface Vec3 {readonly x:number;readonly y:number;readonly z:number}

/** A planted foot moves less than this vertically (m/s). */
const PLANT_VERTICAL_SPEED=.12;
/** ...and is within this of its lowest height in the last window (m). */
const PLANT_HEIGHT=.035;
const GROUND_WINDOW_SECONDS=1.2;
/** Slide speeds above this count as visible sliding (m/s). */
export const VISIBLE_SLIDE_SPEED=.15;

interface FootState {
  last?:Vec3;
  history:{t:number;y:number}[];
}
export interface SlideStats {
  /** Seconds with a planted foot. */
  plantedSeconds:number;
  /** Planted-foot travel over the ground (m). */
  slideMeters:number;
  /** Mean and 95th percentile slide speed while planted (m/s). */
  meanSpeed:number;
  p95Speed:number;
  /** Share of planted time sliding visibly (above VISIBLE_SLIDE_SPEED). */
  visibleShare:number;
}
export class FootSlideProbe {
  private readonly feet=new Map<string,FootState>();
  private readonly samples=new Map<string,{dt:number;speed:number}[]>();
  private time=0;
  /** One frame: each foot's points (world), the state shown and the frame
   * time. The first frame of a point only seeds it. A foot can give several
   * points ("left:ankle", "left:toe"): a planted foot rolls (heel strike,
   * flat, onto the ball), its ankle travels while the heel or the ball it
   * pivots on stays put, so a foot's slide is its slowest planted point
   * (the ankle alone, the previous measure, reported a perfectly played
   * walk as sliding on 70-100% of its planted frames). */
  sample(feet:Readonly<Record<string,Vec3>>,state:string,dt:number):void{
    if(!(dt>0)||dt>.1){for(const [id,p] of Object.entries(feet))this.foot(id).last=p;return;}
    this.time+=dt;
    const perFoot=new Map<string,number>();
    for(const [id,p] of Object.entries(feet)){
      const f=this.foot(id);
      f.history.push({t:this.time,y:p.y});
      while(f.history.length&&f.history[0]!.t<this.time-GROUND_WINDOW_SECONDS)f.history.shift();
      if(f.last){
        const vy=Math.abs(p.y-f.last.y)/dt;
        const ground=Math.min(...f.history.map(h=>h.y));
        if(vy<PLANT_VERTICAL_SPEED&&p.y-ground<PLANT_HEIGHT){
          const speed=Math.hypot(p.x-f.last.x,p.z-f.last.z)/dt;
          const foot=id.split(":")[0]!;
          perFoot.set(foot,Math.min(perFoot.get(foot)??Infinity,speed));
        }
      }
      f.last=p;
    }
    if(!perFoot.size)return;
    let list=this.samples.get(state);
    if(!list)this.samples.set(state,list=[]);
    for(const speed of perFoot.values())list.push({dt,speed});
    if(list.length>20000)list.splice(0,list.length-20000);
  }
  private foot(id:string):FootState{
    let f=this.feet.get(id);
    if(!f)this.feet.set(id,f={history:[]});
    return f;
  }
  report():Record<string,SlideStats>{
    const out:Record<string,SlideStats>={};
    for(const [state,list] of this.samples){
      const planted=list.reduce((s,x)=>s+x.dt,0);
      const meters=list.reduce((s,x)=>s+x.dt*x.speed,0);
      const sorted=list.map(x=>x.speed).sort((a,b)=>a-b);
      const visible=list.filter(x=>x.speed>VISIBLE_SLIDE_SPEED).reduce((s,x)=>s+x.dt,0);
      out[state]={plantedSeconds:round(planted),slideMeters:round(meters),
        meanSpeed:round(planted>0?meters/planted:0),
        p95Speed:round(sorted[Math.min(sorted.length-1,Math.floor(sorted.length*.95))]??0),
        visibleShare:round(planted>0?visible/planted:0)};
    }
    return out;
  }
  reset():void{this.feet.clear();this.samples.clear();this.time=0;}
}

/** Defence response timeline (ms, page clock). */
export interface DefenceTimeline {
  kind:"dodge"|"parry";
  inputAt:number;
  motionAt?:number;
  firstFrameAt?:number;
  evadedAt?:number;
  resultAt?:number;
  /** When the strike would have landed (its impact tick). */
  strikeAt?:number;
}
export function defenceLatencies(t:DefenceTimeline){
  const since=(at:number|undefined)=>at===undefined?null:Math.round(at-t.inputAt);
  return {kind:t.kind,motionMs:since(t.motionAt),firstFrameMs:since(t.firstFrameAt),
    evadedMs:since(t.evadedAt),resultMs:since(t.resultAt),
    /** Negative: the result was shown before the strike would have landed. */
    resultVsStrikeMs:t.resultAt!==undefined&&t.strikeAt!==undefined?Math.round(t.resultAt-t.strikeAt):null,
    evadedVsStrikeMs:t.evadedAt!==undefined&&t.strikeAt!==undefined?Math.round(t.evadedAt-t.strikeAt):null};
}

/** Gap from a segment (weapon base to tip) to the nearest sphere surface. */
export function segmentSphereGap(a:Vec3,b:Vec3,spheres:readonly {center:readonly [number,number,number];radius:number}[]):number{
  let best=Infinity;
  const abx=b.x-a.x,aby=b.y-a.y,abz=b.z-a.z;
  const len2=abx*abx+aby*aby+abz*abz;
  for(const s of spheres){
    const [cx,cy,cz]=s.center;
    const t=len2>0?Math.max(0,Math.min(1,((cx-a.x)*abx+(cy-a.y)*aby+(cz-a.z)*abz)/len2)):0;
    const px=a.x+abx*t,py=a.y+aby*t,pz=a.z+abz*t;
    best=Math.min(best,Math.hypot(cx-px,cy-py,cz-pz)-s.radius);
  }
  return Math.max(0,best);
}
const round=(v:number)=>Math.round(v*1000)/1000;
