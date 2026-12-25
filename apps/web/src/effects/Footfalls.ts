import {Vector3} from "three";
import {groundNormal,type GroundQuery,type Side} from "../actors/GroundIK";

export interface SoleSample {
  contacts:Record<string,Vector3>;
  offset:number;
  held:Record<Side,boolean>;
}
export interface Footfall {
  point:Vector3;
  normal:Vector3;
  drift:Vector3;
  strength:number;
  side:Side;
  surface:"sandstone"|"soil";
  /** How fast the foot came down (m/s). */
  drop?:number;
}
const fresh=()=>({armed:false,gap:0,last:-Infinity,drop:0});
/** One detector per actor. A heel-to-ball handover is still one stance. */
export class Footfalls {
  private feet={left:fresh(),right:fresh()};
  private at=-Infinity;
  private root=new Vector3();
  private velocity=new Vector3();
  private delta=new Vector3();
  reset(){
    this.at=-Infinity;
    this.feet={left:fresh(),right:fresh()};
    this.velocity.setScalar(0);
  }
  sample(now:number,root:Vector3,sole:SoleSample,ground:GroundQuery,stoneRadius:number,
    emit:(step:Footfall)=>void){
    if(now<=this.at)return;
    const dt=(now-this.at)/1000;
    const delta=this.delta.subVectors(root,this.root).setY(0);
    const discontinuous=dt>.12||delta.length()>dt*14;
    this.root.copy(root);
    this.at=now;
    const lastSpeed=this.velocity.length();
    if(discontinuous)this.velocity.setScalar(0);
    else this.velocity.lerp(delta.divideScalar(dt),1-Math.exp(-dt/.045));
    const speed=this.velocity.length();
    const braking=lastSpeed-speed>dt*4;
    for(const side of ["left","right"] as const){
      const foot=this.feet[side];
      let gap=Infinity,at:Vector3|undefined;
      for(const key of ["heel","ball","tip"]){
        const p=sole.contacts[side+":"+key]!;
        const d=p.y-sole.offset-ground.height(p.x,p.z);
        if(d<gap){at=p;gap=d;}
      }
      const descent=(foot.gap-gap)/dt;
      foot.gap=gap;
      if(discontinuous||!at){foot.armed=false;foot.drop=0;continue;}
      if(gap>.035)foot.armed=true;
      if(!foot.armed)continue;
      foot.drop=Math.max(descent,foot.drop*Math.exp(-dt/.06));
      if(gap>.014)continue;
      if(!sole.held[side]&&foot.drop<.22)continue;
      foot.armed=false;
      const drop=foot.drop;foot.drop=0;
      if(gap<-.045||now-foot.last<180||speed<.38||drop<.06)continue;
      foot.last=now;
      const surface=Math.hypot(at.x,at.z)<=stoneRadius?"sandstone":"soil";
      const normal=groundNormal(ground,at.x,at.z);
      const point=at.clone().setY(ground.height(at.x,at.z)).addScaledVector(normal,.004);
      const drift=this.velocity.clone().projectOnPlane(normal).normalize().multiplyScalar(braking?1:-1);
      const strength=Math.min(1,Math.max(0,speed-1.9)*.32+(braking ? .28 : 0)+Math.min(.14,drop*.05));
      emit({side,point,normal,drift,strength,surface,drop});
    }
  }
}
