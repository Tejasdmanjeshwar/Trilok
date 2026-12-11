/**
 * C6.6 Phase 1 measurements: how the body's pose moves, frame to frame.
 *
 * - Pose pops: a joint's angular speed spiking for one frame above both of
 *   its neighbours (a snap in the pose, not a fast but continuous swing).
 *   A pop is counted one frame late, once the next frame shows the speed
 *   came back down.
 * - Layers: which pose layers shape the body each frame (locomotion on the
 *   legs, an action, an additive reaction, a procedural adjustment), so the
 *   review can count frames where more than one does.
 *
 * Pure: the actor feeds it the final local rotations it drew.
 */
export type Quat=readonly [number,number,number,number];

export interface PosePopConfig {
  /** A pop's angular speed is at least this (rad/s)... */
  readonly minSpeed:number;
  /** ...and this many times the faster of the frames either side. */
  readonly ratio:number;
}
/** Tunable (Phase 1 review): 12 rad/s (690 deg/s) in one frame, three times
 * the frames either side. */
export const POSE_POP_CONFIG:PosePopConfig={minSpeed:12,ratio:3};

/** Angle between two unit quaternions (rad, 0..pi). */
export function quatAngle(a:Quat,b:Quat):number{
  const d=Math.abs(a[0]*b[0]+a[1]*b[1]+a[2]*b[2]+a[3]*b[3]);
  return 2*Math.acos(Math.min(1,d));
}

export interface PopEvent {
  readonly joint:string;
  readonly speed:number;
  readonly neighbours:number;
  readonly label:string;
  readonly at:number;
}
export interface PopReport {
  frames:number;
  pops:number;
  byLabel:Record<string,number>;
  /** The largest pops seen (rad/s), newest last. */
  worst:PopEvent[];
  /** The fastest joint speed seen on any frame (rad/s). */
  maxSpeed:number;
  /** The last pops (diagnosis). */
  recent:PopEvent[];
}

export class PosePopProbe {
  private last=new Map<string,Quat>();
  /** Per joint: the speeds of the last two frames, and the label of the
   * last. */
  private speeds=new Map<string,{a:number;b:number;label:string}>();
  private report_:PopReport={frames:0,pops:0,byLabel:{},worst:[],maxSpeed:0,recent:[]};
  constructor(private readonly config:PosePopConfig=POSE_POP_CONFIG){}
  /** One drawn frame: the joints' local rotations, the animation time it
   * advanced (s), and what was playing (for the breakdown). */
  sample(joints:ReadonlyMap<string,Quat>,dt:number,label:string,at:number):void{
    if(!(dt>0)){for(const [id,q] of joints)this.last.set(id,q);return;}
    this.report_.frames++;
    for(const [id,q] of joints){
      const prev=this.last.get(id);
      this.last.set(id,q);
      if(!prev)continue;
      const speed=quatAngle(prev,q)/dt;
      if(speed>this.report_.maxSpeed)this.report_.maxSpeed=speed;
      const s=this.speeds.get(id);
      if(s){
        // s.b is the middle frame: a spike against s.a (before) and speed
        // (after).
        const neighbours=Math.max(s.a,speed);
        if(s.b>=this.config.minSpeed&&s.b>=this.config.ratio*neighbours)this.pop({joint:id,speed:s.b,neighbours,label:s.label,at});
        s.a=s.b;s.b=speed;s.label=label;
      }else this.speeds.set(id,{a:speed,b:speed,label});
    }
  }
  private pop(e:PopEvent):void{
    const r=this.report_;
    r.pops++;
    r.byLabel[e.label]=(r.byLabel[e.label]??0)+1;
    const rounded={...e,speed:Math.round(e.speed*10)/10,neighbours:Math.round(e.neighbours*10)/10,at:Math.round(e.at)};
    r.worst.push(rounded);
    r.recent.push(rounded);
    if(r.recent.length>40)r.recent.shift();
    r.worst.sort((x,y)=>y.speed-x.speed);
    if(r.worst.length>8)r.worst.length=8;
  }
  /** A teleport of the whole pose (a new body) is not a pop. */
  forget():void{this.last.clear();this.speeds.clear();}
  report():PopReport{
    const r=this.report_;
    return {...r,byLabel:{...r.byLabel},worst:[...r.worst],recent:[...r.recent],maxSpeed:Math.round(r.maxSpeed*10)/10};
  }
}

/** The layers that shaped one frame, each with its weight (0..1). */
export interface LayerWeights {
  /** The locomotion (walk, run, turn) carrying the legs. */
  locomotion:number;
  /** A combat action or the bow's draw. */
  action:number;
  /** An additive reaction (flinch, recoil). */
  reaction:number;
  /** A procedural adjustment (lean, look-at, recoil kick), by its size:
   * 1 at 10 degrees or more. */
  procedural:number;
}
/** A layer counts as shaping the frame above this weight. */
export const LAYER_ACTIVE_WEIGHT=.05;
export function activeLayers(w:LayerWeights):number{
  return [w.locomotion,w.action,w.reaction,w.procedural].filter(x=>x>LAYER_ACTIVE_WEIGHT).length;
}
