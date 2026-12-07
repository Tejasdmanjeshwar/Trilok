import * as THREE from "three";
import {MELEE_PROPS,type MeleePropId} from "./StudioMeleeProps";
import type {StudioHumanModel} from "./StudioHumanModel";

/**
 * Melee holders (C6.6 batch 4): where a weapon rests on the body in a draw or
 * sheathe clip, and the scabbard or strap loop that holds it there.
 *
 * - The holder comes from the clip itself: at the clip's swap marker the
 *   hand is at the holder, so the weapon's pose in the hand at that moment,
 *   in the holder bone's frame (chest for the back, pelvis for the hip), is
 *   where it rests. The weapon is never moved between hand and body (no
 *   teleport): near the swap it turns in the hand, about the grip, into the
 *   fitted holder pose, which it reaches exactly at the swap.
 * - A one-time fit, made when the clip and weapon are chosen, turns the
 *   rested weapon about its grip and moves it a few centimetres so it and
 *   its scabbard rest against the body without entering it: flat on the
 *   back, or hanging from the belt. Nothing is pushed per frame.
 */
export type HolderBone="chest"|"pelvis";
export interface MeleeHolderInfo {
  readonly bone:HolderBone;
  /** take: on the body until the swap; put: on the body from the swap. */
  readonly direction:"take"|"put";
  /** Swap marker, 0..1 of the clip. */
  readonly swapAt:number;
}

/** Whether the weapon's holder is a scabbard (it hangs) or a strap loop. */
export const holderIsSheath=(id:MeleePropId):boolean=>HOLDER_SHAPES[id].kind==="sheath";
/** Holder parts per weapon, in the prop's handle frame (+Y to the head). */
type HolderShape=
  {readonly kind:"sheath";readonly from:number;readonly to:number;readonly width:number}|
  {readonly kind:"loop";readonly at:number};
const HOLDER_SHAPES:Readonly<Record<MeleePropId,HolderShape>>={
  sword:{kind:"sheath",from:.072,to:.87,width:.048},
  greatsword:{kind:"sheath",from:.076,to:1.19,width:.058},
  "hand-axe":{kind:"loop",at:.16},
  "battle-axe":{kind:"loop",at:.30},
  mace:{kind:"loop",at:.20},
  "war-hammer":{kind:"loop",at:.28},
  gada:{kind:"loop",at:.30},
};

/** The scabbard (blades) or strap loop (hafts) in the prop's frame. */
export function createMeleeHolderMesh(id:MeleePropId):THREE.Group{
  const g=new THREE.Group();
  g.name="melee-holder-"+id;
  const shape=HOLDER_SHAPES[id];
  const leather=new THREE.MeshStandardMaterial({color:0x3b2416,metalness:0,roughness:.85});
  const brass=new THREE.MeshStandardMaterial({color:0xb8913a,metalness:.8,roughness:.35});
  const add=(geometry:THREE.BufferGeometry,material:THREE.Material,y:number)=>{
    const m=new THREE.Mesh(geometry,material);m.position.y=y;m.castShadow=true;g.add(m);return m;
  };
  if(shape.kind==="sheath"){
    const w=shape.width+.018,t=.026,len=shape.to-shape.from;
    add(new THREE.BoxGeometry(w,len,t),leather,(shape.from+shape.to)/2);
    add(new THREE.BoxGeometry(w+.006,.05,t+.006),brass,shape.from+.025);
    const chape=new THREE.ConeGeometry(w*.62,.07,4);chape.rotateY(Math.PI/4);chape.scale(1,1,t/w);
    chape.rotateX(Math.PI);
    add(chape,brass,shape.to+.02);
  }else{
    const r=MELEE_PROPS[id].handleRadius;
    const loop=new THREE.TorusGeometry(r+.008,.006,8,20);loop.rotateX(Math.PI/2);
    add(loop,leather,shape.at);
    add(new THREE.BoxGeometry(.03,.05,.012),leather,shape.at-.02).position.z=-(r+.012);
  }
  return g;
}

/** Surface sample points (prop frame) of the weapon and its holder. */
export function holderSamplePoints(prop:THREE.Object3D,holder:THREE.Object3D,count=120):THREE.Vector3[]{
  const out:THREE.Vector3[]=[];
  for(const root of [prop,holder]){
    root.updateMatrixWorld(true);
    const toRoot=root.matrixWorld.clone().invert();
    const all:THREE.Vector3[]=[];
    root.traverse(o=>{
      if(!(o instanceof THREE.Mesh))return;
      const p=o.geometry.getAttribute("position") as THREE.BufferAttribute;
      const m=toRoot.clone().multiply(o.matrixWorld);
      for(let i=0;i<p.count;i++)all.push(new THREE.Vector3().fromBufferAttribute(p,i).applyMatrix4(m));
    });
    const step=Math.max(1,Math.floor(all.length/(count/2)));
    for(let i=0;i<all.length;i+=step)out.push(all[i]!);
  }
  return out;
}

/** The body's skin at one pose, for clearance: positions and normals in
 * world space, hands and forearms left out (they reach for the weapon). */
export interface BodySkin {
  readonly positions:Float32Array;readonly normals:Float32Array;
  readonly cells:Map<string,number[]>;
}
const CELL=.04;
const cellKey=(x:number,y:number,z:number)=>Math.floor(x/CELL)+","+Math.floor(y/CELL)+","+Math.floor(z/CELL);
export function bodySkin(model:StudioHumanModel):BodySkin{
  const {mesh,spike}=model.human;
  const g=mesh.geometry;
  const count=g.getAttribute("position").count;
  const positions=new Float32Array(count*3),normals=new Float32Array(count*3);
  const v=new THREE.Vector3();
  for(let i=0;i<count;i++){
    mesh.getVertexPosition(i,v).applyMatrix4(mesh.matrixWorld);
    positions[i*3]=v.x;positions[i*3+1]=v.y;positions[i*3+2]=v.z;
  }
  const index=g.index;
  if(!index)throw new Error("Body mesh needs an index for holder clearance");
  const a=new THREE.Vector3(),b=new THREE.Vector3(),c=new THREE.Vector3();
  for(let i=0;i<index.count;i+=3){
    const ia=index.getX(i),ib=index.getX(i+1),ic=index.getX(i+2);
    a.fromArray(positions,ia*3);b.fromArray(positions,ib*3);c.fromArray(positions,ic*3);
    const f=b.sub(a).cross(c.sub(a));
    for(const k of [ia,ib,ic]){normals[k*3]!+=f.x;normals[k*3+1]!+=f.y;normals[k*3+2]!+=f.z;}
  }
  // Hands and forearms reach for the weapon: they are not where it rests.
  const reach=new Set(spike.graph.joints.filter(j=>/^(elbow|wrist|palm)_|^finger_/.test(j.role))
    .map(j=>spike.skeleton.bones.indexOf(spike.bones.get(j.id)!)));
  const skinIndex=g.getAttribute("skinIndex"),skinWeight=g.getAttribute("skinWeight");
  const cells=new Map<string,number[]>();
  for(let i=0;i<count;i++){
    const l=Math.hypot(normals[i*3]!,normals[i*3+1]!,normals[i*3+2]!)||1;
    normals[i*3]!/=l;normals[i*3+1]!/=l;normals[i*3+2]!/=l;
    let arm=0;
    for(let k=0;k<4;k++)if(reach.has(skinIndex.getComponent(i,k)))arm+=skinWeight.getComponent(i,k);
    if(arm>.5)continue;
    const key=cellKey(positions[i*3]!,positions[i*3+1]!,positions[i*3+2]!);
    const list=cells.get(key);
    if(list)list.push(i);else cells.set(key,[i]);
  }
  return {positions,normals,cells};
}
/** Depth of a point inside the skin (m, > 0 inside); 0 outside. */
export function depthInside(skin:BodySkin,p:THREE.Vector3):number{
  return Math.max(0,-signedDistance(skin,p));
}
/** Signed distance of a point from the skin (m, < 0 inside), from the
 * nearest skin vertex and its normal; Infinity when no skin is within 12 cm. */
export function signedDistance(skin:BodySkin,p:THREE.Vector3):number{
  const cx=Math.floor(p.x/CELL),cy=Math.floor(p.y/CELL),cz=Math.floor(p.z/CELL);
  for(const reach of [1,2]){
    let best=Infinity,bi=-1;
    for(let x=-reach;x<=reach;x++)for(let y=-reach;y<=reach;y++)for(let z=-reach;z<=reach;z++){
      if(reach===2&&Math.max(Math.abs(x),Math.abs(y),Math.abs(z))<2)continue;
      const list=skin.cells.get((cx+x)+","+(cy+y)+","+(cz+z));
      if(!list)continue;
      for(const i of list){
        const dx=p.x-skin.positions[i*3]!,dy=p.y-skin.positions[i*3+1]!,dz=p.z-skin.positions[i*3+2]!;
        const d=dx*dx+dy*dy+dz*dz;
        if(d<best){best=d;bi=i;}
      }
    }
    if(bi>=0){
      const s=(p.x-skin.positions[bi*3]!)*skin.normals[bi*3]!+(p.y-skin.positions[bi*3+1]!)*skin.normals[bi*3+1]!+
        (p.z-skin.positions[bi*3+2]!)*skin.normals[bi*3+2]!;
      // Signed along the normal, but never nearer than the vertex itself.
      return s<0?s:Math.max(s,Math.sqrt(best)*.5);
    }
  }
  return Infinity;
}

/** One frame where the weapon rests on the holder, or (with `hand`) is in
 * the hand carrying `correction` of the holder fit (the turn near the swap). */
export interface HolderFrame {
  readonly bone:THREE.Matrix4;
  readonly hand?:{readonly pose:THREE.Matrix4;readonly correction:number};
  /** World direction out of the character's back (resting frames). */
  readonly back?:THREE.Vector3;
  readonly skin:BodySkin;
  /** Hand positions: weapon points this close to a hand are in its grip. */
  readonly hands:readonly THREE.Vector3[];
}
export interface HolderFit {
  /** Weapon (and holder) frame in the holder bone's frame. */
  readonly local:THREE.Matrix4;
  /** Deepest weapon or holder point inside the body over the frames (m),
   * before and after the fit. */
  readonly depthBefore:number;
  readonly depthAfter:number;
}
const HAND_REACH=.12;
const MAX_TURN=THREE.MathUtils.degToRad(80),MAX_SHIFT=.08;
/** A belt scabbard hangs within this of `hang`; a back weapon lies within
 * this (as a sine) of the back's plane. */
const HANG_TOLERANCE=THREE.MathUtils.degToRad(25);
const FLAT_TOLERANCE=Math.sin(THREE.MathUtils.degToRad(15));
/** A rested weapon touches the body: its nearest point within this (m). */
const AGAINST_BODY=.025;
/** Clear of the skin by this much is enough (m). */
const STANDOFF=.004;

/**
 * Fit the rested weapon: a bounded coordinate search over a turn about the
 * grip and a small shift (bone frame), from where the hand leaves it and
 * from that turned flat or hanging. Scored on: the deepest point inside the
 * skin (resting frames and the hand's turn into the holder); resting against
 * the body (nearest point within 2.5 cm); lying flat on the back or hanging
 * from the belt; and a small cost per degree and centimetre moved.
 */
export interface HolderFitOptions {
  /** back: lies flat against the back (axis in the back's plane, a blade's
   * flat against it); hip: hangs from the belt toward `hang`. */
  readonly mode:"back"|"hip";
  /** Bone-frame direction a belt scabbard hangs toward (blade tip). */
  readonly hang?:THREE.Vector3;
  readonly sheath:boolean;
}
export function fitMeleeHolder(start:THREE.Matrix4,points:readonly THREE.Vector3[],
  frames:readonly HolderFrame[],options:HolderFitOptions):HolderFit{
  const grip=new THREE.Vector3().setFromMatrixPosition(start);
  const compose=(x:readonly number[])=>{
    const q=new THREE.Quaternion().setFromEuler(new THREE.Euler(x[0],x[1],x[2]));
    const turn=new THREE.Matrix4().makeTranslation(grip.x+x[3]!,grip.y+x[4]!,grip.z+x[5]!)
      .multiply(new THREE.Matrix4().makeRotationFromQuaternion(q))
      .multiply(new THREE.Matrix4().makeTranslation(-grip.x,-grip.y,-grip.z));
    return turn.multiply(start);
  };
  const p=new THREE.Vector3();
  const startInverse=start.clone().invert();
  const resting=frames.filter(f=>!f.hand);
  // In the hand, the clip's own motion may already enter the body: the turn
  // into the holder is only scored on going deeper than that.
  const depthAt=(f:HolderFrame,m:THREE.Matrix4)=>{
    let deepest=0,nearest=Infinity;
    for(const q of points){
      p.copy(q).applyMatrix4(m);
      if(f.hands.some(h=>h.distanceTo(p)<HAND_REACH))continue;
      const s=signedDistance(f.skin,p);
      if(s<0)deepest=Math.max(deepest,-s);
      nearest=Math.min(nearest,s);
    }
    return {deepest,nearest};
  };
  const handBase=new Map(frames.filter(f=>f.hand).map(f=>[f,depthAt(f,f.hand!.pose).deepest]));
  const measure=(local:THREE.Matrix4)=>{
    let deepest=0,farthest=0;
    const correction=startInverse.clone().multiply(local);
    for(const f of frames){
      if(f.hand){
        const d=depthAt(f,f.hand.pose.clone().multiply(partialCorrection(correction,f.hand.correction))).deepest;
        deepest=Math.max(deepest,d-handBase.get(f)!);
      }else{
        const r=depthAt(f,f.bone.clone().multiply(local));
        deepest=Math.max(deepest,r.deepest);
        farthest=Math.max(farthest,Math.min(r.nearest,.2));
      }
    }
    return {deepest,farthest};
  };
  const lie=(local:THREE.Matrix4)=>{
    let cost=0;
    for(const f of resting){
      const r=new THREE.Matrix4().extractRotation(f.bone.clone().multiply(local));
      const axis=new THREE.Vector3(0,1,0).applyMatrix4(r),edge=new THREE.Vector3(1,0,0).applyMatrix4(r);
      if(options.mode==="back"&&f.back){
        // The handle in the back's plane, and a blade's or bit's flat
        // against the back (its edge along the back, not out of it).
        cost+=(axis.dot(f.back)/FLAT_TOLERANCE)**2+(edge.dot(f.back)/FLAT_TOLERANCE)**2;
      }
    }
    cost/=Math.max(1,resting.length);
    if(options.hang){
      const head=new THREE.Vector3(0,1,0).applyMatrix4(new THREE.Matrix4().extractRotation(local));
      cost+=(head.angleTo(options.hang)/HANG_TOLERANCE)**2;
    }
    return cost;
  };
  const cost=(x:readonly number[])=>{
    const local=compose(x);
    const {deepest,farthest}=measure(local);
    const moved=Math.hypot(x[0]!,x[1]!,x[2]!)/MAX_TURN+Math.hypot(x[3]!,x[4]!,x[5]!)/MAX_SHIFT;
    return Math.max(0,deepest-STANDOFF+.0005)*1000+
      (Math.max(0,farthest-AGAINST_BODY)/.01)**2*.5+lie(local)*.5+moved*.05;
  };
  const before=measure(start).deepest;
  // Seeds: where the hand left it, and turned flat (back) or hanging (hip),
  // each also moved out of the body (back: along the back's normal) by the
  // depth it starts at.
  const seeds:number[][]=[[0,0,0,0,0,0]];
  const axis0=new THREE.Vector3(0,1,0).applyMatrix4(new THREE.Matrix4().extractRotation(start));
  let target:THREE.Vector3|undefined=options.hang;
  let out:THREE.Vector3|undefined;
  if(options.mode==="back"&&resting[0]?.back){
    out=resting[0].back.clone().applyMatrix4(new THREE.Matrix4().extractRotation(resting[0].bone).invert()).normalize();
    target=axis0.clone().addScaledVector(out,-axis0.dot(out)).normalize();
  }
  if(target&&target.lengthSq()>.5){
    const e=new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(axis0,target));
    seeds.push([e.x,e.y,e.z,0,0,0]);
  }
  if(out&&before>STANDOFF){
    const d=out.clone().multiplyScalar(Math.min(MAX_SHIFT,before+.01));
    for(const seed of [...seeds])seeds.push([seed[0]!,seed[1]!,seed[2]!,d.x,d.y,d.z]);
  }
  let best=Infinity,x=[0,0,0,0,0,0];
  for(const seed of seeds){
    const y=seed.map((v,k)=>THREE.MathUtils.clamp(v,-(k<3?MAX_TURN:MAX_SHIFT),k<3?MAX_TURN:MAX_SHIFT));
    let c=cost(y);
    const steps=[MAX_TURN/3,MAX_TURN/3,MAX_TURN/3,MAX_SHIFT/2,MAX_SHIFT/2,MAX_SHIFT/2];
    for(let round=0;round<5;round++){
      for(let k=0;k<6;k++)for(const sign of [1,-1]){
        const limit=k<3?MAX_TURN:MAX_SHIFT;
        const z=[...y];z[k]=THREE.MathUtils.clamp(z[k]!+sign*steps[k]!,-limit,limit);
        const cz=cost(z);
        if(cz<c){c=cz;y.splice(0,6,...z);}
      }
      for(let k=0;k<6;k++)steps[k]!/=2;
    }
    if(c<best){best=c;x=y;}
  }
  const local=compose(x);
  return {local,depthBefore:before,depthAfter:measure(local).deepest};
}

/** `k` (0..1) of a holder correction (prop frame): translation scaled,
 * rotation slerped from none. */
export function partialCorrection(correction:THREE.Matrix4,k:number):THREE.Matrix4{
  const t=new THREE.Vector3(),q=new THREE.Quaternion(),s=new THREE.Vector3();
  correction.decompose(t,q,s);
  return new THREE.Matrix4().compose(t.multiplyScalar(k),new THREE.Quaternion().slerp(q,k),new THREE.Vector3(1,1,1));
}
/**
 * Where the weapon is at time t (s) of a draw or sheathe clip:
 * - `body`: resting in its holder (before a take's swap, after a put's).
 * - otherwise with the hand, carrying `correction` (0..1) of the holder fit:
 *   it reaches 1 at the swap, so the weapon in the hand meets its holder
 *   pose exactly there (no jump), and eases to 0 over HOLDER_EASE_SECONDS
 *   away from it (the weapon turns about the grip into, or out of, the pose
 *   that clears the body).
 */
export const HOLDER_EASE_SECONDS=.3;
export function holderPhase(info:MeleeHolderInfo,t:number,duration:number):
  {readonly body:boolean;readonly correction:number}{
  const swap=info.swapAt*duration;
  const s=(x:number)=>{const c=THREE.MathUtils.clamp(x,0,1);return c*c*(3-2*c);};
  if(info.direction==="take")
    return t<swap?{body:true,correction:1}:{body:false,correction:1-s((t-swap)/HOLDER_EASE_SECONDS)};
  return t>swap?{body:true,correction:1}:{body:false,correction:1-s((swap-t)/HOLDER_EASE_SECONDS)};
}
/** Times (s) the holder fit is scored on: resting frames across the body
 * side of the swap, and hand frames inside the turn window (with the share
 * of the correction they carry). */
export function holderFitTimes(info:MeleeHolderInfo,duration:number,resting=3,turning=4):
  {readonly t:number;readonly phase:{readonly body:boolean;readonly correction:number}}[]{
  const swap=info.swapAt*duration;
  const out:{t:number;phase:{body:boolean;correction:number}}[]=[];
  const [lo,hi]=info.direction==="take"?[0,swap]:[swap,duration];
  if(hi-lo>1e-6)for(let i=0;i<=resting;i++){
    const t=lo+(hi-lo)*i/resting;
    out.push({t,phase:{body:true,correction:1}});
  }else out.push({t:swap,phase:{body:true,correction:1}});
  for(let i=1;i<=turning;i++){
    const away=HOLDER_EASE_SECONDS*i/(turning+1);
    const t=info.direction==="take"?swap+away:swap-away;
    if(t<0||t>duration)continue;
    out.push({t,phase:holderPhase(info,t,duration)});
  }
  return out;
}
