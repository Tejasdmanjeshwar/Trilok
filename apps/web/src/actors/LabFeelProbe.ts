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
/** F batch: with the floor known, a sole contact is down within this of it
 * (m). The relative rule above (near the point's own recent lowest) took a
 * guarded walk's low swing for a plant, so a perfectly played walk read as
 * sliding on 100% of its "planted" time; the floor rule does not. */
export const FLOOR_CONTACT_METERS=.015;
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
/** Slide speeds are binned this finely for the 95th percentile (m/s). */
const SLIDE_BIN=.01;
const SLIDE_BINS=500;
/** One state's slide totals: constant memory and cost however long the
 * fight runs (the per-sample list it replaced grew to 20000 entries per
 * state and was sorted on every report, slowing long sessions). */
interface SlideTotals {planted:number;meters:number;visible:number;count:number;bins:Uint32Array}
export class FootSlideProbe {
  private readonly feet=new Map<string,FootState>();
  private readonly totals=new Map<string,SlideTotals>();
  private time=0;
  /** One frame: each foot's points (world), the state shown and the frame
   * time. The first frame of a point only seeds it. A foot can give several
   * points ("left:ankle", "left:toe"): a planted foot rolls (heel strike,
   * flat, onto the ball), its ankle travels while the heel or the ball it
   * pivots on stays put, so a foot's slide is its slowest planted point
   * (the ankle alone, the previous measure, reported a perfectly played
   * walk as sliding on 70-100% of its planted frames). */
  sample(feet:Readonly<Record<string,Vec3>>,state:string,dt:number,
    /** F batch: the floor's height. Given, a point is planted when it is on
     * the floor (and barely moving vertically); the points should then be
     * sole contacts (heel, ball, toe tips), not joints. */
    floorY?:number):void{
    if(!(dt>0)||dt>.1){for(const id in feet)this.foot(id).last=feet[id];return;}
    this.time+=dt;
    let left=Infinity,right=Infinity,other:Map<string,number>|null=null;
    for(const id in feet){
      const p=feet[id]!,f=this.foot(id);
      f.history.push({t:this.time,y:p.y});
      let drop=0;
      while(drop<f.history.length&&f.history[drop]!.t<this.time-GROUND_WINDOW_SECONDS)drop++;
      if(drop)f.history.splice(0,drop);
      if(f.last){
        const vy=Math.abs(p.y-f.last.y)/dt;
        let ground=Infinity;
        for(const h of f.history)if(h.y<ground)ground=h.y;
        const down=floorY===undefined?p.y-ground<PLANT_HEIGHT:p.y-floorY<FLOOR_CONTACT_METERS&&f.last.y-floorY<FLOOR_CONTACT_METERS;
        if(vy<PLANT_VERTICAL_SPEED&&down){
          const speed=Math.hypot(p.x-f.last.x,p.z-f.last.z)/dt;
          const colon=id.indexOf(":"),foot=colon<0?id:id.slice(0,colon);
          if(foot==="left")left=Math.min(left,speed);
          else if(foot==="right")right=Math.min(right,speed);
          else (other??=new Map()).set(foot,Math.min(other.get(foot)??Infinity,speed));
        }
      }
      f.last=p;
    }
    if(left<Infinity)this.add(state,left,dt);
    if(right<Infinity)this.add(state,right,dt);
    if(other)for(const speed of other.values())this.add(state,speed,dt);
  }
  private add(state:string,speed:number,dt:number):void{
    let t=this.totals.get(state);
    if(!t)this.totals.set(state,t={planted:0,meters:0,visible:0,count:0,bins:new Uint32Array(SLIDE_BINS+1)});
    t.planted+=dt;t.meters+=dt*speed;t.count++;
    if(speed>VISIBLE_SLIDE_SPEED)t.visible+=dt;
    t.bins[Math.min(SLIDE_BINS,Math.floor(speed/SLIDE_BIN))]!++;
  }
  private foot(id:string):FootState{
    let f=this.feet.get(id);
    if(!f)this.feet.set(id,f={history:[]});
    return f;
  }
  report():Record<string,SlideStats>{
    const out:Record<string,SlideStats>={};
    for(const [state,t] of this.totals){
      // The 95th percentile sample's bin (its lower edge: within .01 m/s).
      const rank=Math.min(t.count-1,Math.floor(t.count*.95));
      let seen=0,bin=0;
      for(;bin<SLIDE_BINS;bin++){seen+=t.bins[bin]!;if(seen>rank)break;}
      out[state]={plantedSeconds:round(t.planted),slideMeters:round(t.meters),
        meanSpeed:round(t.planted>0?t.meters/t.planted:0),
        p95Speed:round(bin*SLIDE_BIN),
        visibleShare:round(t.planted>0?t.visible/t.planted:0)};
    }
    return out;
  }
  reset():void{this.feet.clear();this.totals.clear();this.time=0;}
}

/** Ground-gap thresholds (review): a body floats when its lower sole is
 * more than `floatMeters` above the floor, sinks below `-sinkMeters`; a foot
 * hovers when it stands still in the air, `hoverMin`..`hoverMax` above the
 * floor and slower than `hoverSpeed` (the "standing on nothing" look). */
export const GROUND_GAP={floatMeters:.02,sinkMeters:.02,hoverMin:.02,hoverMax:.12,hoverSpeed:.25};
export interface GroundGapStats {
  seconds:number;
  /** The lower sole above the floor (m): mean and the 95th percentile of
   * its size. */
  meanGap:number;
  p95AbsGap:number;
  floatShare:number;
  sinkShare:number;
  /** Share of foot-time a foot hovers (GROUND_GAP). */
  hoverShare:number;
}
interface GapTotals {t:number;sum:number;float:number;sink:number;hover:number;footT:number;bins:Uint32Array}
const GAP_BIN=.005,GAP_BINS=200;
/** Ground IK batch: how far the drawn soles are from the real floor, per
 * state. Constant memory (binned), like the slide probe. */
export class GroundGapProbe {
  private readonly totals=new Map<string,GapTotals>();
  private readonly lastFeet=new Map<string,Vec3>();
  /** `feet`: each foot's lowest sole point, measured from the floor (y is
   * the gap, m). */
  sample(feet:Readonly<Record<string,Vec3>>,state:string,dt:number):void{
    if(!(dt>0)||dt>.1){for(const k in feet)this.lastFeet.set(k,feet[k]!);return;}
    let low=Infinity;
    for(const k in feet)low=Math.min(low,feet[k]!.y);
    if(!Number.isFinite(low))return;
    let t=this.totals.get(state);
    if(!t)this.totals.set(state,t={t:0,sum:0,float:0,sink:0,hover:0,footT:0,bins:new Uint32Array(GAP_BINS+1)});
    const c=GROUND_GAP;
    t.t+=dt;t.sum+=low*dt;
    if(low>c.floatMeters)t.float+=dt;
    if(low<-c.sinkMeters)t.sink+=dt;
    t.bins[Math.min(GAP_BINS,Math.floor(Math.abs(low)/GAP_BIN))]!++;
    for(const k in feet){
      const p=feet[k]!,q=this.lastFeet.get(k);
      if(q){
        t.footT+=dt;
        const v=Math.hypot(p.x-q.x,p.y-q.y,p.z-q.z)/dt;
        if(p.y>c.hoverMin&&p.y<c.hoverMax&&v<c.hoverSpeed)t.hover+=dt;
      }
      this.lastFeet.set(k,p);
    }
  }
  report():Record<string,GroundGapStats>{
    const out:Record<string,GroundGapStats>={};
    for(const [state,t] of this.totals){
      const count=t.bins.reduce((a,b)=>a+b,0),rank=Math.min(count-1,Math.floor(count*.95));
      let seen=0,bin=0;
      for(;bin<GAP_BINS;bin++){seen+=t.bins[bin]!;if(seen>rank)break;}
      out[state]={seconds:round(t.t),meanGap:round(t.t>0?t.sum/t.t:0),p95AbsGap:round(bin*GAP_BIN),
        floatShare:round(t.t>0?t.float/t.t:0),sinkShare:round(t.t>0?t.sink/t.t:0),
        hoverShare:round(t.footT>0?t.hover/t.footT:0)};
    }
    return out;
  }
  reset():void{this.totals.clear();this.lastFeet.clear();}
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
