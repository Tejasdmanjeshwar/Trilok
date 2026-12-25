import * as T from "three";

/** A body's trunk against the ground: a fall, a knockdown, a roll. Each part
 * is heard as it comes down, at its own speed, and drags dust as it slides. */
export const BODY_IMPACT_FX={
  /** Down within this of the ground (m), up again past that. */
  near:.045,clear:.13,
  /** It lands at this speed at least (m/s); it drags over this one, so often (ms). */
  hitMps:.75,dragMps:1.3,dragMs:60,
  /** Two parts landing within this are one blow (ms). */
  together:80,
};
interface Part{gap:number;fall:number;down:boolean;x:number;z:number}
export class BodyImpacts{
  private parts:Part[]=[];
  private at=-Infinity;
  private lastHit=-Infinity;private lastDrag=-Infinity;
  private readonly point=new T.Vector3();private readonly way=new T.Vector3();
  reset(){this.at=-Infinity;}
  sample(now:number,spheres:readonly {readonly center:readonly number[];readonly radius:number}[],height:(x:number,z:number)=>number,
    hit:(point:T.Vector3,mps:number,way:T.Vector3)=>void,drag:(point:T.Vector3,way:T.Vector3)=>void,c=BODY_IMPACT_FX){
    const dt=(now-this.at)/1000,fresh=!(dt>0&&dt<.12)||this.parts.length!==spheres.length;
    if(dt===0)return;
    this.at=now;
    let hardest=0,slide=0;
    const found=this.point,way=this.way,dragAt={x:0,y:0,z:0,vx:0,vz:0};
    spheres.forEach(({center:[x=0,y=0,z=0],radius},i)=>{
      const floor=height(x,z),gap=y-radius-floor;
      const p=this.parts[i]??={gap,fall:0,down:true,x,z};
      if(fresh){Object.assign(p,{gap,fall:0,down:gap<c.clear,x,z});return;}
      p.fall=Math.max((p.gap-gap)/dt,p.fall*Math.exp(-dt/.05));
      const vx=(x-p.x)/dt,vz=(z-p.z)/dt,over=Math.hypot(vx,vz);
      if(gap<c.near){
        if(!p.down&&p.fall>hardest){hardest=p.fall;found.set(x,floor,z);way.set(vx,0,vz);}
        p.down=true;
        if(over>slide){slide=over;Object.assign(dragAt,{x,y:floor,z,vx,vz});}
      }else if(gap>c.clear)p.down=false;
      p.gap=gap;p.x=x;p.z=z;
    });
    this.parts.length=spheres.length;
    if(hardest>c.hitMps&&now-this.lastHit>=c.together){this.lastHit=this.lastDrag=now;hit(found,hardest,way);}
    else if(slide>c.dragMps&&now-this.lastDrag>=c.dragMs){
      this.lastDrag=now;drag(found.set(dragAt.x,dragAt.y,dragAt.z),way.set(dragAt.vx,0,dragAt.vz));
    }
  }
}
