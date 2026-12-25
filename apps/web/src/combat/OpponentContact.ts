import {Vector3 as V,type Object3D} from "three";
import type {BodySphere} from "@trilok/combat";
import type {SkinnedWarrior} from "../actors/SkinnedWarrior";
import {isCapsule,propFrame,type PropFrame} from "../studio/PropCollisionShapes";
import {closest,weaponParts,type StrikeHit,type Surface} from "./WeaponSurfaces";

type Body=readonly BodySphere[];
const delta=new V(),center=new V(),point=new V(),start=new V(),end=new V();

/** Additional horizontal travel to clear every overlapping bone pair.
 * The axis is a unit vector on the ground plane. */
export function bodyGap(a:Body,b:Body,axis:V):number{
  // A shift can enter another pair's forbidden interval. Merge the
  // intervals touching zero so the answer is independent of bone order.
  const intervals:[number,number][]=[];
  for(const x of a)for(const y of b){
    const r=x.radius+y.radius+.012;
    if(Math.abs(x.center[1]-y.center[1])>=r)continue;
    delta.set(y.center[0]-x.center[0],y.center[1]-x.center[1],y.center[2]-x.center[2]);
    const along=delta.dot(axis),square=r*r-delta.lengthSq()+along*along;
    if(square<=0)continue;
    const extent=Math.sqrt(square);
    if(extent>along)intervals.push([-extent-along,extent-along]);
  }
  let gap=0;
  for(const [lo,hi] of intervals.sort((a,b)=>a[0]-b[0])){
    if(lo>gap)break;
    gap=Math.max(gap,hi);
  }
  return gap;
}

/** Crossed arms can graze each other but need a large backward step to
 * uncross. Prefer a smaller sideways slide that clears the whole pose. */
const up=new V(0,1,0);
export function poseCorrection(a:Body,b:Body,axis:V){
  let gap=bodyGap(a,b,axis),direction=axis;
  if(gap>.045){
    for(const degrees of [35,-35,70,-70,90,-90]){
      const candidate=axis.clone().applyAxisAngle(up,degrees*Math.PI/180);
      const distance=bodyGap(a,b,candidate);
      if(distance<gap){gap=distance;direction=candidate;}
    }
  }
  return {gap,direction};
}

/** Bodies part no faster than a person gives ground (m/s). A deep overlap
 * clears over several ticks. Moved out at once, the fighter slid up to
 * 286 mm in a tick. */
export const YIELD_MPS=1.8;
const arm=(region:string)=>region.endsWith("_arm");
/** The room two bodies need. Crossed arms brush past each other: they
 * never move the fighters. */
export function bodyCorrection(a:Body,b:Body,axis:V){
  const full=poseCorrection(a,b,axis);
  if(full.gap<=.0001)return full;
  const core=(body:Body)=>body.filter(s=>!arm(s.regionId));
  const parts=[poseCorrection(core(a),b,axis),poseCorrection(a,core(b),axis)];
  return parts[0]!.gap>=parts[1]!.gap?parts[0]!:parts[1]!;
}

export interface Permit {region:string;surface:"edge"|"tip";shapes:PropFrame["shapes"];at:number}
export function permitHit(hit:StrikeHit|undefined,prop:PropFrame|undefined,result:string,damage:number,
  region:string|null|undefined,now:number):Permit|undefined{
  if(!prop||!hit?.contact||!region||region!==hit.regionId||result!=="hit"||damage<=0||
    hit.tick===null||now<hit.tick||now-hit.tick>200||(hit.surface!=="edge"&&hit.surface!=="tip"))return;
  return {region,surface:hit.surface,shapes:prop.shapes,at:now};
}

export function allowance(permit:Permit|undefined,prop:PropFrame,surface:Surface,region:string,now:number):number{
  if(!permit||permit.shapes!==prop.shapes||permit.region!==region||surface!==permit.surface||now<permit.at)return 0;
  return (surface==="tip" ? .06 : .035)*Math.max(0,1-(now-permit.at)/120);
}

/** Deepest excess over the permitted depth. For motion crossing a sphere,
 * keep the material point on the entry side until it slides clear. */
export function obstruction(prop:PropFrame,body:Body,permit:Permit|undefined,now:number,prior?:StrikePose){
  let excess=0,depth=0,allowed=0,region="",part:Surface="solid",kind="";
  const at=new V(),target=new V(),normal=new V();
  const previous=prior&&prior.prop.shapes===prop.shapes&&now-prior.now<=50?prior:undefined;
  const inverse=prop.matrix.clone().invert();
  const back=previous?.prop.matrix.clone().multiply(inverse);
  const local=new V();
  const taper=permit?.surface==="tip"?(weaponParts(prop).find(p=>p.surface==="tip")?.shape.b.y??Infinity)-.06:Infinity;
  const test=(sphere:BodySphere,i:number,r:number,surface:Surface,shapeKind:string)=>{
    const radius=sphere.radius+r;
    const distance=delta.subVectors(point,center).length();
    // The two tapered edges coincide with the point. Only the last
    // 60 mm can follow it into a confirmed thrust.
    const tip=taper!==Infinity&&surface==="edge"&&local.copy(point).applyMatrix4(inverse).y>=taper;
    const limit=allowance(permit,prop,tip?"tip":surface,sphere.regionId,now);
    depth=Math.max(depth,radius-distance);
    allowed=Math.max(allowed,Math.min(limit,radius-distance));
    let push=radius-limit-distance;
    normal.copy(delta).normalize();
    const last=previous?.body[i];
    if(back&&last?.regionId===sphere.regionId){
      const before=startPrev.copy(point).applyMatrix4(back).sub(centerPrev.fromArray(last.center));
      const path=travel.subVectors(delta,before);
      const t=-before.dot(path)/(path.lengthSq()||1);
      if(t>0&&t<1){
        const d2=before.lengthSq()-t*t*path.lengthSq();
        const reach=radius-limit;
        if(d2<reach*reach){
          const entry=Math.max(0,t-Math.sqrt((reach*reach-d2)/path.lengthSq()));
          normal.copy(before).addScaledVector(path,entry).normalize();
          push=reach-normal.dot(delta);
        }
      }
    }
    if(push<=excess)return;
    excess=push;region=sphere.regionId;part=surface;kind=shapeKind;
    if(!normal.lengthSq())normal.set(1,0,0);
    at.copy(point);target.copy(at).addScaledVector(normal,push+.003);
  };
  const startPrev=new V(),centerPrev=new V(),travel=new V();
  for(const {surface,shape} of weaponParts(prop)){
    start.copy(shape.a).applyMatrix4(prop.matrix);
    end.copy(shape.b).applyMatrix4(prop.matrix);
    for(let i=0;i<body.length;i++){
      const s=body[i]!;
      center.fromArray(s.center);
      closest(start,end,center,point);
      test(s,i,shape.r,surface,shape.kind);
    }
  }
  for(const shape of prop.shapes){
    if(isCapsule(shape))continue;
    const h=shape.half;
    for(let i=0;i<body.length;i++){
      const s=body[i]!;
      center.fromArray(s.center);
      point.copy(center).applyMatrix4(inverse);
      point.z=Math.max(shape.z-h.z,Math.min(shape.z+h.z,point.z));
      if(shape.kind==="disc"){
        const k=Math.min(1,h.x/(Math.hypot(point.x,point.y)||1));
        point.x*=k;point.y*=k;
      }else{
        point.x=Math.max(-h.x,Math.min(h.x,point.x));
        point.y=Math.max(-h.y,Math.min(h.y,point.y));
      }
      point.applyMatrix4(prop.matrix);
      test(s,i,0,"solid",shape.kind);
    }
  }
  return {at,target,depth,excess,allowed,region,part,kind};
}
interface StrikePose {prop:PropFrame;body:Body;now:number}
const metrics=()=>({ticks:0,bodyTicks:0,bodyPeakMm:0,bodyResidualMm:0,propTicks:0,propPeakMm:0,
  residualTicks:0,residualPeakMm:0,allowedTicks:0,allowedPeakMm:0,worst:""});
const mm=(meters:number)=>Math.round(meters*1000);
export class OpponentContact{
  readonly permits=new Map<string,Permit>();
  private lastAt=-Infinity;
  private history=new WeakMap<Object3D,StrikePose>();
  stats=metrics();
  reset(){
    this.permits.clear();
    this.lastAt=-Infinity;
    this.history=new WeakMap();
    this.stats=metrics();
  }
  resolve(hero:SkinnedWarrior,enemy:SkinnedWarrior,now:number,separate:(axis:V,gap:number,source:string)=>void,
    sample:()=>void,touch?:()=>void){
    let room=YIELD_MPS*Math.min(50,Math.max(0,now-this.lastAt))/1000;
    this.lastAt=now;
    const axis=enemy.root.position.clone().sub(hero.root.position).setY(0);
    if(axis.lengthSq()>3.6**2){sample();return;}
    axis.normalize();
    if(!axis.lengthSq())axis.set(1,0,0);
    const stats=this.stats;
    stats.ticks++;
    for(const [id,permit] of this.permits)if(now-permit.at>=120)this.permits.delete(id);
    let a=hero.contactBody(),b=enemy.contactBody();
    const refresh=()=>{a=hero.contactBody();b=enemy.contactBody();};
    let moved=0;
    const clear=()=>{
      const {gap:need,direction}=bodyCorrection(a,b,axis);
      if(need>.005)touch?.();
      const gap=Math.min(need,room);
      if(gap>.0001){
        room-=gap;
        separate(direction,gap,"body");
        moved+=gap;
        refresh();
        axis.subVectors(enemy.root.position,hero.root.position).setY(0).normalize();
      }
    };
    clear();
    // Measure the strike before constraining the weapon to the skin.
    sample();
    let corrected=false,residual=0,allowed=0;
    const actors=[["hero",hero,hero.contactProps()],["enemy",enemy,enemy.contactProps()]] as const;
    // Guards can change a wrist during the strike sample.
    refresh();
    for(const [id,actor,objects] of actors){
      const body=actor===hero?b:a;
      if(!body.length)continue;
      for(const object of objects){
        const permit=this.permits.get(id);
        for(let i=0;i<3;i++){
          const hit=obstruction(propFrame(object),body,permit,now,this.history.get(object));
          stats.propPeakMm=Math.max(stats.propPeakMm,mm(hit.depth));
          if(hit.excess<.001||!actor.steerContact(object,hit.at,hit.target))break;
          corrected=true;
        }
      }
    }
    if(corrected){
      stats.propTicks++;
      refresh();
    }
    clear();
    // At full extension a wrist turn cannot withdraw a hilt or a haft.
    // Yield along the approach line, then check the new pose again.
    if(corrected){
      for(let pass=0;pass<3;pass++){
        let gap=0,source="";
        for(const [id,actor,objects] of actors){
          for(const object of objects){
            const prop=propFrame(object);
            const hit=obstruction(prop,actor===hero?b:a,this.permits.get(id),now);
            if(hit.excess>.003&&hit.excess+.008>gap){
              gap=hit.excess+.008;
              source=`${id} ${prop.id} ${hit.part} ${hit.kind} on ${hit.region}`;
            }
          }
        }
        gap=Math.min(gap,room);
        if(gap<=.0001)break;
        room-=gap;moved+=gap;
        separate(axis,gap,source);refresh();clear();
      }
    }
    if(moved>.0001)stats.bodyTicks++;
    stats.bodyPeakMm=Math.max(stats.bodyPeakMm,mm(moved));
    if(moved)stats.bodyResidualMm=Math.max(stats.bodyResidualMm,mm(bodyCorrection(a,b,axis).gap));
    for(const [id,actor,objects] of actors){
      const body=actor===hero?b:a;
      for(const object of objects){
        const prop=propFrame(object);
        this.history.set(object,{prop,body,now});
        const hit=obstruction(prop,body,this.permits.get(id),now);
        residual=Math.max(residual,hit.excess);
        allowed=Math.max(allowed,hit.allowed);
        if(mm(hit.excess)>stats.residualPeakMm){
          stats.residualPeakMm=mm(hit.excess);
          stats.worst=`${id} ${prop.id} ${hit.part} ${hit.kind} on ${hit.region} at ${Math.round(now)} ms`;
        }
      }
    }
    if(residual>.003)stats.residualTicks++;
    if(allowed>0)stats.allowedTicks++;
    stats.allowedPeakMm=Math.max(stats.allowedPeakMm,mm(allowed));
  }
}
