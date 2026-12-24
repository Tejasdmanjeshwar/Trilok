import {Matrix4,Quaternion,Vector3 as V,type Object3D} from "three";

/** Metres in the prop's own construction frame. No mesh traversal or skin fitting. */
export type Capsule={kind:"blade"|"haft"|"head";a:V;b:V;r:number};
export type Board={kind:"disc"|"box";half:V;z:number;bossRadius?:number;rim?:number};
export type PropShape=Capsule|Board;
export interface PropFrame {id:string;shapes:readonly PropShape[];matrix:Matrix4}
const shapes=new WeakMap<Object3D,Omit<PropFrame,"matrix">>();
export function registerProp(object:Object3D,id:string,parts:readonly PropShape[]):void{
  shapes.set(object,{id,shapes:parts});
}
export function propFrame(object:Object3D):PropFrame{
  const spec=shapes.get(object);
  if(!spec)throw new Error("Unregistered contact prop");
  object.updateWorldMatrix(true,false);
  return {...spec,matrix:object.matrixWorld.clone()};
}
export function capsule(kind:Capsule["kind"],r:number,x:number,y:number,X:number,Y:number):Capsule{
  return {kind,r,a:new V(x,y,0),b:new V(X,Y,0)};
}
export function bladeChain(start:number,end:number,width:number,tip:number):Capsule[]{
  // The first three segments span the full-width blade. Taper to the point.
  const r=width/2,lo=start+r,hi=end-tip;
  const at=(i:number)=>lo+(hi-lo)*i/3;
  return [0,1,2].map(i=>capsule("blade",r,0,at(i),0,at(i+1))).concat(
    capsule("blade",r*.65,0,hi,0,hi+tip*.55),
    capsule("blade",r*.25,0,hi+tip*.55,0,end-r*.25));
}
export function isCapsule(s:PropShape):s is Capsule{return "a" in s;}

const clamp=(x:number)=>Math.max(0,Math.min(1,x));
/** Closest centre-line points on two finite capsules, including zero-length heads. */
function segments(p:V,q:V,r:V,s:V):[V,V]{
  const u=q.clone().sub(p),v=s.clone().sub(r),w=p.clone().sub(r);
  const a=u.lengthSq(),b=u.dot(v),c=v.lengthSq(),d=u.dot(w),e=v.dot(w);
  const det=a*c-b*b;
  let x=det>1e-14?clamp((b*e-c*d)/det):0;
  const y=c?clamp((e+b*x)/c):0;
  x=a?clamp((b*y-d)/a):0;
  return [p.addScaledVector(u,x),r.addScaledVector(v,y)];
}
/** Squared distance to either closed convex board is convex along the segment.
 * Bisect its derivative in board space, including a segment through the face. */
function boardPoints(p:V,q:V,board:Board,matrix:Matrix4):[V,V]{
  const inv=matrix.clone().invert(),h=board.half;
  p.applyMatrix4(inv);q.applyMatrix4(inv);
  const dir=q.sub(p),a=new V(),b=new V(),delta=new V();
  let lo=0,hi=1;
  for(let i=0;i<28;i++){
    const t=(lo+hi)/2;
    a.copy(p).addScaledVector(dir,t);
    b.copy(a);b.z=Math.max(board.z-h.z,Math.min(board.z+h.z,b.z));
    if(board.kind==="disc"){
      const r=Math.hypot(b.x,b.y);
      if(r>h.x){b.x*=h.x/r;b.y*=h.x/r;}
    }else{
      b.x=Math.max(-h.x,Math.min(h.x,b.x));b.y=Math.max(-h.y,Math.min(h.y,b.y));
    }
    const slope=delta.subVectors(a,b).dot(dir);
    if(slope===0)break;
    if(slope>0)hi=t;else lo=t;
  }
  return [a.applyMatrix4(matrix),b.applyMatrix4(matrix)];
}

export interface PropContact {
  metalFitting?:boolean;
  a:string;b:string;partA:PropShape["kind"];partB:PropShape["kind"];
  /** Fraction from blade guard to point, null for non-blades. */
  alongA:number|null;alongB:number|null;
  timeMs:number;point:V;gapMeters:number;touching:boolean;
  /** Shortest rigid translation of B to touch A. Zero on overlap. */
  moveB:V;
  /** Surface normal from A to B, including at swept entry. */
  normal?:V;
  /** World velocity of the material point on A relative to B. */
  relativeMps:V|null;
  /** Material points at swept entry, before the rest of this tick's travel. */
  localA?:V;localB?:V;
}
function fraction(frame:PropFrame,part:PropShape,p:V):number|null{
  if(part.kind!=="blade")return null;
  const first=frame.shapes[0] as Capsule,last=frame.shapes.at(-1) as Capsule;
  const start=first.a.y-first.r,end=last.b.y+last.r;
  return clamp((p.clone().applyMatrix4(frame.matrix.clone().invert()).y-start)/(end-start));
}
/** Both orders supported. Board against board is outside the weapon probe. */
export function measureProps(a:PropFrame,b:PropFrame,timeMs:number):PropContact|null{
  let best:PropContact|null=null;
  for(const left of a.shapes)for(const right of b.shapes){
    const world=(v:V,f:PropFrame)=>v.clone().applyMatrix4(f.matrix);
    let p:V,q:V;
    if(isCapsule(left)){
      const x=world(left.a,a),y=world(left.b,a);
      [p,q]=isCapsule(right)?segments(x,y,world(right.a,b),world(right.b,b)):boardPoints(x,y,right,b.matrix);
    }else if(isCapsule(right)){
      [q,p]=boardPoints(world(right.a,b),world(right.b,b),left,a.matrix);
    }else continue;
    const ra=isCapsule(left)?left.r:0,rb=isCapsule(right)?right.r:0;
    const distance=p.distanceTo(q),gap=distance-ra-rb;
    if(best&&gap>=best.gapMeters)continue;
    const normal=q.clone().sub(p).normalize();
    const point=p.clone().addScaledVector(normal,Math.max(0,Math.min(distance,(distance+ra-rb)/2)));
    best={a:a.id,b:b.id,partA:left.kind,partB:right.kind,alongA:fraction(a,left,p),alongB:fraction(b,right,q),
      timeMs,point,gapMeters:gap,touching:gap<=1e-8,normal:gap<=1e-8?normal.clone():undefined,moveB:normal.multiplyScalar(-Math.max(0,gap)),relativeMps:null};
    if(best.touching&&right.kind==="disc"&&right.bossRadius){
      const local=q.clone().applyMatrix4(b.matrix.clone().invert());
      const r=Math.hypot(local.x,local.y),boss=right.bossRadius,stud=boss*2.1*Math.SQRT1_2;
      best.metalFitting=r>=right.half.x-(right.rim??0)||
        (local.z>=right.z&&(r<=boss||Math.hypot(Math.abs(local.x)-stud,Math.abs(local.y)-stud)<=boss*.32));
    }
  }
  return best;
}

/** Average world velocity of one fixed point on the prop, in m/s. */
export function pointVelocity(local:V,start:Matrix4,end:Matrix4,spanMs:number):V{
  return local.clone().applyMatrix4(end).sub(local.clone().applyMatrix4(start)).multiplyScalar(1000/spanMs);
}

/** Sampled sweep. Rigid interpolation keeps blade length constant.
 * Review returns closest approach. Live guards request the first surface crossing. */
export function sweepProps(a0:PropFrame,b0:PropFrame,a:PropFrame,b:PropFrame,fromMs:number,toMs:number,firstTouch=false):PropContact|null{
  if(toMs<=fromMs||a0.shapes!==a.shapes||b0.shapes!==b.shapes){
    const current=measureProps(a,b,toMs);
    return firstTouch&&!current?.touching?null:current;
  }
  const span=toMs-fromMs;
  const path=(start:PropFrame,end:PropFrame)=>{
    const p=new V().setFromMatrixPosition(start.matrix),q=new V().setFromMatrixPosition(end.matrix);
    const u=new Quaternion().setFromRotationMatrix(start.matrix),v=new Quaternion().setFromRotationMatrix(end.matrix);
    const extent=Math.max(...start.shapes.map(s=>isCapsule(s)?Math.max(s.a.length(),s.b.length())+s.r:s.half.length()+Math.abs(s.z)));
    return {travel:p.distanceTo(q)+extent*u.angleTo(v),
      at:(t:number)=>({...end,matrix:matrixAt(t)}),
      velocity:(point:V,t:number)=>{
        const local=point.clone().applyMatrix4(matrixAt(t).invert());
        return pointVelocity(local,start.matrix,end.matrix,span);
      }};
    function matrixAt(t:number){return new Matrix4().makeRotationFromQuaternion(u.clone().slerp(v,t)).setPosition(p.clone().lerp(q,t));}
  };
  const x=path(a0,a),y=path(b0,b);
  const steps=Math.max(1,Math.min(64,Math.ceil((x.travel+y.travel)/.01)));
  const sample=(t:number)=>measureProps(x.at(t),y.at(t),fromMs+span*t);
  if(firstTouch){
    // A rigid point travels at most translation + radius * angle. Skip
    // clear intervals without stepping through the thinnest blade tip.
    const travel=x.travel+y.travel;
    let t=0;
    for(let i=0;i<48;i++){
      const hit=sample(t);
      if(!hit)return null;
      if(hit.touching){
        hit.relativeMps=x.velocity(hit.point,t).sub(y.velocity(hit.point,t));
        hit.localA=hit.point.clone().applyMatrix4(x.at(t).matrix.invert());
        hit.localB=hit.point.clone().applyMatrix4(y.at(t).matrix.invert());
        return hit;
      }
      if(t>=1||hit.gapMeters>travel*(1-t))return null;
      t=Math.min(1,t+Math.max(hit.gapMeters,.0001)/travel);
    }
    // Grazing, nearly parallel blades can exhaust conservative advancement.
    const closest=sweepProps(a0,b0,a,b,fromMs,toMs);
    if(!closest?.touching)return null;
    const time=(closest.timeMs-fromMs)/span;
    closest.localA=closest.point.clone().applyMatrix4(x.at(time).matrix.invert());
    closest.localB=closest.point.clone().applyMatrix4(y.at(time).matrix.invert());
    return closest;
  }
  let best:PropContact|null=null;
  for(let i=0;i<=steps;i++){
    const hit=sample(i/steps);
    if(hit&&(!best||hit.gapMeters<best.gapMeters))best=hit;
  }
  if(best){
    // Refine near contact. A fast tip can cross halfway between samples.
    if(best.gapMeters<=(x.travel+y.travel)/steps){
      for(let i=1;i<=6;i++){
        const centre=(best.timeMs-fromMs)/span,delta=1/(steps*2**i);
        for(const u of [centre-delta,centre+delta]){
          if(u<0||u>1)continue;
          const candidate=sample(u);
          if(candidate&&candidate.gapMeters<best.gapMeters)best=candidate;
        }
      }
    }
    const t=(best.timeMs-fromMs)/span;
    best.relativeMps=x.velocity(best.point,t).sub(y.velocity(best.point,t));
  }
  return best;
}
