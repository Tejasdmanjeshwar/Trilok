import {Matrix4,Quaternion,Vector3 as V} from "three";
import type {BodySphere,SweepContact} from "@trilok/combat";
import {capsule,isCapsule,pointVelocity,type Capsule,type PropFrame,type PropShape} from "../studio/PropCollisionShapes";

export type Surface="edge"|"tip"|"blunt"|"solid";
export interface Part {surface:Surface; shape:Capsule}
const profiles=new WeakMap<readonly PropShape[],{parts:Part[];swing:Part[];thrust:Part[];swingRest:Part[];thrustRest:Part[]}>();

/** Metres in the construction frame. Reuse the prop's own outline, even
 * after rigid batching. The inner part of an axe bit is not its edge. */
function profile(frame:PropFrame){
  const known=profiles.get(frame.shapes);
  if(known)return known;
  const parts:Part[]=[];
  const add=(surface:Surface,shape:Capsule)=>parts.push({surface,shape});
  const blades=frame.shapes.filter((p):p is Capsule=>p.kind==="blade");
  if(blades.length){
    const first=blades[0]!,last=blades.at(-1)!;
    const start=first.a.y-first.r,tip=last.b.y+last.r,neck=blades[2]?.b.y??start;
    const great=frame.id==="greatsword",lo=great?-.26:-.066,guard=great ? .14 : .09;
    add("solid",capsule("haft",great ? .03 : .024,0,lo,0,lo));
    add("solid",capsule("haft",.018,0,lo,0,.05));
    add("solid",capsule("haft",.015,-guard,.061,guard,.061));
    for(const x of [-first.r,first.r]){
      add("edge",capsule("blade",.004,x,start,x,neck));
      add("edge",capsule("blade",.004,x,neck,0,tip));
    }
    add("tip",capsule("blade",.005,0,tip-.012,0,tip));
  }else for(const shape of frame.shapes){
    if(!isCapsule(shape))continue;
    if(shape.kind==="haft")add("solid",shape);
    else if(frame.id.endsWith("-axe")){
      const edge=shape.a.x===shape.b.x&&Math.abs(shape.a.x)>.02;
      add(edge?"edge":"solid",shape);
    }else if(frame.id==="war-hammer"&&shape.a.x<0){
      add("solid",shape);
      add("blunt",capsule("head",.043,-.105,shape.a.y,-.105,shape.a.y));
    }else if(frame.id==="war-hammer")add("solid",shape);
    else if(shape.a.y!==shape.b.y)add("solid",shape);
    else add("blunt",frame.id==="mace"?{...shape,r:.07}:shape);
  }
  if(frame.id==="gada"){
    add("solid",capsule("haft",.032,0,-.424,0,-.4));
    add("solid",capsule("haft",.035,0,.44,0,.51));
  }
  const swing=parts.filter(p=>p.surface==="edge"||p.surface==="blunt");
  const tips=parts.filter(p=>p.surface==="tip");
  // Shared move sets can request a thrust even with a head-only weapon.
  // Keep point-only thrusts where a point exists. Never promote the haft.
  const thrust=tips.length?tips:swing,rest=(of:Part[])=>parts.filter(p=>!of.includes(p));
  const result={parts,swing,thrust,swingRest:rest(swing),thrustRest:rest(thrust)};
  profiles.set(frame.shapes,result);
  return result;
}

export function weaponParts(frame:PropFrame):readonly Part[]{
  return profile(frame).parts;
}
export function strikingParts(frame:PropFrame,thrust:boolean):readonly Part[]{
  const p=profile(frame);
  return thrust?p.thrust:p.swing;
}

/** The rest of the weapon: a hilt, a haft or the flat driven into a body
 * hurts too, less than its edge. */
export const KNOCK={minMps:2.5,share:.4};
function restParts(frame:PropFrame,thrust:boolean):readonly Part[]{
  const p=profile(frame);
  return thrust?p.thrustRest:p.swingRest;
}

export interface StrikeFrame {prop:PropFrame;body:readonly BodySphere[];tick:number}
export interface StrikeWindow {start:number;end:number}
export interface StrikeHit extends SweepContact {
  surface:Surface;
  /** `local`: the point that struck, on the prop. `closing`: its velocity
   * relative to the struck part. `normal`: into that part. */
  motion?:{local:V;velocity:V;closing:V;normal:V;gripRelativeMps:number;angularSpeed:number;acceleration:V|null};
}
const start=new V(),end=new V(),center=new V(),on=new V(),axis=new V();
export function closest(a:V,b:V,p:V,out:V):V{
  axis.subVectors(b,a);
  const t=Math.max(0,Math.min(1,out.subVectors(p,a).dot(axis)/(axis.lengthSq()||1)));
  return out.copy(a).addScaledVector(axis,t);
}

/** Rigid interpolation sweeps both cutting edges through the moving target.
 * Bound the distance travelled between probes by the smallest limb radius.
 * Never connect different hands, newly equipped props or separate blows. */
export function strikeContact(prev:StrikeFrame|undefined,cur:StrikeFrame,thrust:boolean,window?:StrikeWindow,earlier?:StrikeFrame,
  parts=strikingParts(cur.prop,thrust)):StrikeHit|undefined{
  const {prop,body,tick}=cur;
  const prior=prev&&prev.prop.shapes===prop.shapes&&tick>prev.tick&&tick-prev.tick<=50?prev:cur;
  // The pose update may straddle either boundary. Probe both endpoints
  // of the permitted interval without crediting startup or recovery.
  const span=tick-prior.tick;
  if(window&&(tick<window.start||prior.tick>window.end))return;
  const lo=window&&span?Math.max(0,(window.start-prior.tick)/span):0;
  const hi=window&&span?Math.min(1,(window.end-prior.tick)/span):1;
  const from=new V().setFromMatrixPosition(prior.prop.matrix),to=new V().setFromMatrixPosition(prop.matrix);
  const q0=new Quaternion().setFromRotationMatrix(prior.prop.matrix),q1=new Quaternion().setFromRotationMatrix(prop.matrix);
  const mat=new Matrix4(),q=new Quaternion(),p=new V();
  let travel=0;
  for(let i=0;i<body.length;i++){
    const a=prior.body[i],b=body[i]!;
    if(a?.regionId===b.regionId)travel=Math.max(travel,p.fromArray(a.center).distanceTo(center.fromArray(b.center)));
  }
  const angle=q0.angleTo(q1);
  const steps=Math.min(96,Math.ceil((travel+from.distanceTo(to)+1.2*angle)/.025));
  for(let n=0;n<=steps;n++){
    const t=steps?lo+(hi-lo)*n/steps:hi;
    mat.makeRotationFromQuaternion(q.slerpQuaternions(q0,q1,t)).setPosition(p.lerpVectors(from,to,t));
    let best:StrikeHit|undefined,deepest=0,struck=0;
    for(const {surface,shape} of parts){
      start.copy(shape.a).applyMatrix4(mat);end.copy(shape.b).applyMatrix4(mat);
      for(let i=0;i<body.length;i++){
        const b=body[i]!,a=prior.body[i];
        center.fromArray(b.center);
        if(a?.regionId===b.regionId)center.lerp(p.fromArray(a.center),1-t);
        closest(start,end,center,on);
        const radius=b.radius+shape.r;
        if(on.distanceToSquared(center)>radius*radius)continue;
        const gap=on.distanceTo(center)-b.radius;
        if(!best||shape.r-gap>deepest){
          deepest=shape.r-gap;struck=i;
          best={surface,contact:true,regionId:b.regionId,gapMeters:Math.max(0,gap),
            tick:prior.tick+t*(tick-prior.tick),point:[on.x,on.y,on.z]};
        }
      }
    }
    if(best){
      if(span&&best.point){
        // Follow the same material point through all three poses, even
        // when the nearest part of the cutting edge changes mid-swing.
        const local=p.fromArray(best.point).applyMatrix4(mat.invert());
        const velocity=pointVelocity(local,prior.prop.matrix,prop.matrix,span);
        const dt=earlier?prior.tick-earlier.tick:0;
        const previous=earlier&&earlier.prop.shapes===prop.shapes&&dt>0&&dt<=50?
          pointVelocity(local,earlier.prop.matrix,prior.prop.matrix,dt):null;
        const gripRelativeMps=velocity.distanceTo(to.sub(from).multiplyScalar(1000/span));
        const b=body[struck]!,a=prior.body[struck],closing=velocity.clone();
        if(a?.regionId===b.regionId)closing.sub(center.fromArray(b.center).sub(on.fromArray(a.center)).multiplyScalar(1000/span));
        const normal=new V().fromArray(b.center);
        if(a?.regionId===b.regionId)normal.lerp(on.fromArray(a.center),1-t);
        normal.sub(on.fromArray(best.point)).normalize();
        best.motion={local:local.clone(),velocity,closing,normal,gripRelativeMps,angularSpeed:angle*1000/span,
          acceleration:previous?previous.sub(velocity).multiplyScalar(-2000/(span+dt)):null};
      }
      return best;
    }
  }
  return undefined;
}

/** The blow's contact with any other part of the weapon, moving into the
 * body: what is seen to strike it counts (owner, 25 Dec). */
export function knockContact(prev:StrikeFrame|undefined,cur:StrikeFrame,thrust:boolean,window?:StrikeWindow,earlier?:StrikeFrame):StrikeHit|undefined{
  const hit=strikeContact(prev,cur,thrust,window,earlier,restParts(cur.prop,thrust));
  return hit?.motion&&hit.motion.closing.dot(hit.motion.normal)>=KNOCK.minMps?hit:undefined;
}

/** Speed of a fighter's striking surface against its own body, sampled once
 * per tick for the trail and the swing sound. Running with a steady weapon
 * is not a swing. Never spans another prop, a teleport or a stall. */
export class SwingMeter {
  private last?:{prop:PropFrame;root:V;at:number};
  private heard="";
  private readonly body=new V();
  sample(prop:PropFrame|null,root:V,thrust:boolean,now:number):number{
    const p=this.last,dt=p?now-p.at:0;
    if(p&&prop&&dt<=0)return 0;
    this.last=prop?{prop,root:root.clone(),at:now}:undefined;
    if(!p||!prop||p.prop.shapes!==prop.shapes||dt>50||p.root.distanceTo(root)>1)return 0;
    this.body.subVectors(root,p.root).multiplyScalar(1000/dt);
    let mps=0;
    for(const {shape} of strikingParts(prop,thrust))for(const end of [shape.a,shape.b])
      mps=Math.max(mps,pointVelocity(end,p.prop.matrix,prop.matrix,dt).distanceTo(this.body));
    return mps;
  }
  /** True once per swing, as it gets up to speed. */
  heardAt(key:string,mps:number,floor:number):boolean{
    if(key===this.heard||mps<floor)return false;
    this.heard=key;
    return true;
  }
}
