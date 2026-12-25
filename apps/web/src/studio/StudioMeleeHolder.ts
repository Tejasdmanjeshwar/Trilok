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

/** Where along the handle (+Y) a belt holds it: a scabbard by its throat and
 * a second ring further down, a loop where it is. */
export function holderHangsAt(id:MeleePropId):readonly number[]{
  const s=HOLDER_SHAPES[id];
  return s.kind==="sheath"?[s.from+.03,s.from+(s.to-s.from)*.3]:[s.at];
}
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

/** Surface sample points (prop frame): the weapon (it moves with the hand)
 * and its holder (it stays on the body, also once the weapon is drawn). */
export interface HolderPoints {readonly weapon:readonly THREE.Vector3[];readonly holder:readonly THREE.Vector3[]}
export function holderSamplePoints(prop:THREE.Object3D,holder:THREE.Object3D,count=120):HolderPoints{
  return {weapon:objectSamplePoints(prop,count*.6),holder:objectSamplePoints(holder,count*.4)};
}
/** About `n` vertices of an object's meshes, in the object's own frame. */
export function objectSamplePoints(root:THREE.Object3D,n:number):THREE.Vector3[]{
  root.updateMatrixWorld(true);
  const toRoot=root.matrixWorld.clone().invert();
  const all:THREE.Vector3[]=[];
  root.traverse(o=>{
    if(!(o instanceof THREE.Mesh))return;
    const p=o.geometry.getAttribute("position") as THREE.BufferAttribute;
    const m=toRoot.clone().multiply(o.matrixWorld);
    for(let i=0;i<p.count;i++)all.push(new THREE.Vector3().fromBufferAttribute(p,i).applyMatrix4(m));
  });
  const step=Math.max(1,Math.floor(all.length/n));
  return all.filter((_,i)=>i%step===0);
}

/** The body's skin at one pose, for clearance: positions and normals in
 * world space, hands and forearms left out (they reach for the weapon). */
export interface BodySkin {
  readonly positions:Float32Array;readonly normals:Float32Array;
  /** Cell grid (CELL metres) over the skin, one cell of margin around it. */
  readonly lo:readonly [number,number,number];
  readonly dims:readonly [number,number,number];
  /** Skin vertices per cell (compressed rows: start, items). */
  readonly start:Int32Array;readonly items:Int32Array;
  /** Per cell: 0 outside, 1 has skin, 2 empty but enclosed by skin (inside). */
  readonly state:Uint8Array;
}
const CELL=.04;
/** With `excludeArm`, skin weighted to that arm more than this is left out. */
const OWN_ARM_WEIGHT=.1;
export interface BodySkinOptions {
  /** Leave this whole arm out (shoulder down): a strapped shield rides it. */
  readonly excludeArm?:"right"|"left";
}
/** Per mesh (and excluded arm): which vertices are measured and which make
 * the cross-section shell. Fixed for a body; computed once. */
interface SkinClasses {readonly kept:Int32Array;readonly shell:Int32Array;readonly tris:Uint32Array}
const skinClasses=new WeakMap<THREE.SkinnedMesh,Map<string,SkinClasses>>();
function classesFor(model:StudioHumanModel,side:"right"|"left"|undefined):SkinClasses{
  const {mesh,spike}=model.human;
  let byArm=skinClasses.get(mesh);
  if(!byArm){byArm=new Map();skinClasses.set(mesh,byArm);}
  const known=byArm.get(side??"");
  if(known)return known;
  const g=mesh.geometry;
  const count=g.getAttribute("position").count;
  const index=g.index;
  if(!index)throw new Error("Body mesh needs an index for holder clearance");
  // Hands and forearms reach for the weapon: they are not where it rests.
  // The source rig's proximal forearm helper bones carry forearm skin too.
  const forearmHelpers=spike.skeleton.bones.flatMap((b,i)=>/PROXIMAL_FOREARM/.test(b.name)?[i]:[]);
  const reach=new Set([...spike.graph.joints.filter(j=>/^(elbow|wrist|palm)_|^finger_/.test(j.role))
    .map(j=>spike.skeleton.bones.indexOf(spike.bones.get(j.id)!)),...forearmHelpers]);
  // Every bone the arm carries (helper and twist bones of the source rig
  // included): the shoulder bone and all below it.
  const ownArm=new Set<number>();
  if(side!==undefined){
    const id=spike.graph.joints.find(j=>j.role==="shoulder_"+side)?.id;
    spike.bones.get(id??"")?.traverse(o=>{const i=spike.skeleton.bones.indexOf(o as THREE.Bone);if(i>=0)ownArm.add(i);});
  }
  // The arms are left out of the cross-sections too: an arm against the
  // torso would close a pocket of air that reads as inside.
  const limb=new Set([...spike.graph.joints.filter(j=>/^(shoulder|elbow|wrist|palm)_|^finger_/.test(j.role))
    .map(j=>spike.skeleton.bones.indexOf(spike.bones.get(j.id)!)),...forearmHelpers]);
  const skinIndex=g.getAttribute("skinIndex"),skinWeight=g.getAttribute("skinWeight");
  const kept:number[]=[],shell:number[]=[];
  for(let i=0;i<count;i++){
    let arm=0,anyArm=0,own=0;
    for(let k=0;k<4;k++){
      const b=skinIndex.getComponent(i,k),w=skinWeight.getComponent(i,k);
      if(reach.has(b))arm+=w;
      if(limb.has(b))anyArm+=w;
      if(ownArm.has(b))own+=w;
    }
    // The excluded arm's skin moves with any turn of that arm (the shoulder
    // blend included), so anything it carries is not measured against it.
    if(arm<=.5&&own<=OWN_ARM_WEIGHT)kept.push(i);
    if(anyArm<=.5)shell.push(i);
  }
  const tris=new Uint32Array(index.count);
  for(let i=0;i<index.count;i++)tris[i]=index.getX(i);
  const out={kept:Int32Array.from(kept),shell:Int32Array.from(shell),tris};
  byArm.set(side??"",out);
  return out;
}
export function bodySkin(model:StudioHumanModel,options:BodySkinOptions={}):BodySkin{
  const {mesh}=model.human;
  const count=mesh.geometry.getAttribute("position").count;
  const positions=skinnedPositions(mesh);
  const {kept,shell,tris}=classesFor(model,options.excludeArm);
  // Vertex normals (area-weighted face normals), on the typed arrays.
  const normals=new Float32Array(count*3);
  for(let i=0;i<tris.length;i+=3){
    const ia=tris[i]!*3,ib=tris[i+1]!*3,ic=tris[i+2]!*3;
    const ux=positions[ib]!-positions[ia]!,uy=positions[ib+1]!-positions[ia+1]!,uz=positions[ib+2]!-positions[ia+2]!;
    const vx=positions[ic]!-positions[ia]!,vy=positions[ic+1]!-positions[ia+1]!,vz=positions[ic+2]!-positions[ia+2]!;
    const fx=uy*vz-uz*vy,fy=uz*vx-ux*vz,fz=ux*vy-uy*vx;
    normals[ia]!+=fx;normals[ia+1]!+=fy;normals[ia+2]!+=fz;
    normals[ib]!+=fx;normals[ib+1]!+=fy;normals[ib+2]!+=fz;
    normals[ic]!+=fx;normals[ic+1]!+=fy;normals[ic+2]!+=fz;
  }
  const lo=[Infinity,Infinity,Infinity],hi=[-Infinity,-Infinity,-Infinity];
  for(let i=0;i<count;i++){
    const l=Math.hypot(normals[i*3]!,normals[i*3+1]!,normals[i*3+2]!)||1;
    normals[i*3]!/=l;normals[i*3+1]!/=l;normals[i*3+2]!/=l;
    for(let k=0;k<3;k++){
      const c=Math.floor(positions[i*3+k]!/CELL);
      if(c-1<lo[k]!)lo[k]=c-1;if(c+1>hi[k]!)hi[k]=c+1;
    }
  }
  const dims:[number,number,number]=[hi[0]!-lo[0]!+1,hi[1]!-lo[1]!+1,hi[2]!-lo[2]!+1];
  const cellOf=(i:number)=>{
    const x=Math.floor(positions[i*3]!/CELL)-lo[0]!,y=Math.floor(positions[i*3+1]!/CELL)-lo[1]!,
      z=Math.floor(positions[i*3+2]!/CELL)-lo[2]!;
    return (x*dims[1]+y)*dims[2]+z;
  };
  const cellCount=dims[0]*dims[1]*dims[2];
  const start=new Int32Array(cellCount+1);
  for(const i of kept)start[cellOf(i)+1]!++;
  for(let c=0;c<cellCount;c++)start[c+1]!+=start[c]!;
  const fill=start.slice(0,cellCount),items=new Int32Array(kept.length);
  for(const i of kept)items[fill[cellOf(i)]!++]=i;
  // The cross-section shell: the skin without the arms.
  const state=new Uint8Array(cellCount).fill(2);
  for(const i of shell)state[cellOf(i)]=1;
  // Each horizontal layer is flood filled from its edge through empty cells
  // (4-neighbours): reached = outside; empty cells never reached stay 2,
  // enclosed by the body's cross-section there (torso, hips, legs). Layers,
  // not the whole volume: the source skin is open at the eyes and mouth.
  const [nx,ny,nz]=dims;
  const queue=new Int32Array(nx*nz);
  for(let y=0;y<ny;y++){
    let head=0,tail=0;
    const at=(x:number,z:number)=>(x*ny+y)*nz+z;
    const visit=(x:number,z:number)=>{const c=at(x,z);if(state[c]===2){state[c]=0;queue[tail++]=x*nz+z;}};
    for(let x=0;x<nx;x++){visit(x,0);visit(x,nz-1);}
    for(let z=0;z<nz;z++){visit(0,z);visit(nx-1,z);}
    while(head<tail){
      const q=queue[head++]!,x=Math.floor(q/nz),z=q%nz;
      if(x>0)visit(x-1,z);if(x<nx-1)visit(x+1,z);
      if(z>0)visit(x,z-1);if(z<nz-1)visit(x,z+1);
    }
  }
  return {positions,normals,lo:[lo[0]!,lo[1]!,lo[2]!],dims,start,items,state};
}
/**
 * World positions of every skinned vertex (morph targets, then linear blend
 * skinning), as three's Mesh.getVertexPosition computes them, in one tight
 * pass over typed arrays (about 20x faster than per-vertex calls).
 */
/** Morphed bind-pose positions per mesh, kept while the morph influences
 * and position data are unchanged (they are fixed during a fit). */
const morphedLocal=new WeakMap<THREE.SkinnedMesh,{key:string;local:Float32Array}>();
function skinnedPositions(mesh:THREE.SkinnedMesh):Float32Array{
  const g=mesh.geometry;
  const base=g.getAttribute("position") as THREE.BufferAttribute;
  const count=base.count;
  const influences=mesh.morphTargetInfluences;
  const key=base.version+"|"+(influences?influences.join(","):"");
  let cached=morphedLocal.get(mesh);
  if(!cached||cached.key!==key){
    const local=new Float32Array(count*3);
    for(let i=0;i<count;i++){local[i*3]=base.getX(i);local[i*3+1]=base.getY(i);local[i*3+2]=base.getZ(i);}
    const morphs=g.morphAttributes.position;
    if(morphs&&influences){
      const relative=g.morphTargetsRelative;
      const sum=relative?undefined:new Float32Array(count*3);
      let total=0;
      for(let m=0;m<morphs.length;m++){
        const w=influences[m]??0;
        if(w===0)continue;
        total+=w;
        const a=morphs[m]!;
        for(let i=0;i<count;i++){
          if(relative){
            local[i*3]!+=a.getX(i)*w;local[i*3+1]!+=a.getY(i)*w;local[i*3+2]!+=a.getZ(i)*w;
          }else{
            sum![i*3]!+=(a.getX(i)-base.getX(i))*w;sum![i*3+1]!+=(a.getY(i)-base.getY(i))*w;
            sum![i*3+2]!+=(a.getZ(i)-base.getZ(i))*w;
          }
        }
      }
      if(sum&&total)for(let i=0;i<count*3;i++)local[i]!+=sum[i]!;
    }
    cached={key,local};
    morphedLocal.set(mesh,cached);
  }
  const local=cached.local;
  const skeleton=mesh.skeleton;
  skeleton.update();
  const bones=skeleton.boneMatrices!;
  const bind=mesh.bindMatrix.elements,unbind=mesh.bindMatrixInverse.elements,world=mesh.matrixWorld.elements;
  const si=g.getAttribute("skinIndex"),sw=g.getAttribute("skinWeight");
  // Plain (not interleaved, not normalized) four-wide skin attributes are
  // read straight from their arrays.
  const plain=(a:THREE.BufferAttribute|THREE.InterleavedBufferAttribute)=>
    a instanceof THREE.BufferAttribute&&a.itemSize===4&&!a.normalized;
  const SI=plain(si)?(si as THREE.BufferAttribute).array:undefined;
  const SW=plain(sw)?(sw as THREE.BufferAttribute).array:undefined;
  const out=new Float32Array(count*3);
  for(let i=0;i<count;i++){
    const lx=local[i*3]!,ly=local[i*3+1]!,lz=local[i*3+2]!;
    // bind space
    const bx=bind[0]!*lx+bind[4]!*ly+bind[8]!*lz+bind[12]!;
    const by=bind[1]!*lx+bind[5]!*ly+bind[9]!*lz+bind[13]!;
    const bz=bind[2]!*lx+bind[6]!*ly+bind[10]!*lz+bind[14]!;
    let x=0,y=0,z=0;
    for(let k=0;k<4;k++){
      const w=SW?SW[i*4+k]!:sw.getComponent(i,k);
      if(w===0)continue;
      const o=(SI?SI[i*4+k]!:si.getComponent(i,k))*16;
      x+=w*(bones[o]!*bx+bones[o+4]!*by+bones[o+8]!*bz+bones[o+12]!);
      y+=w*(bones[o+1]!*bx+bones[o+5]!*by+bones[o+9]!*bz+bones[o+13]!);
      z+=w*(bones[o+2]!*bx+bones[o+6]!*by+bones[o+10]!*bz+bones[o+14]!);
    }
    // back to mesh space, then world
    const mx=unbind[0]!*x+unbind[4]!*y+unbind[8]!*z+unbind[12]!;
    const my=unbind[1]!*x+unbind[5]!*y+unbind[9]!*z+unbind[13]!;
    const mz=unbind[2]!*x+unbind[6]!*y+unbind[10]!*z+unbind[14]!;
    out[i*3]=world[0]!*mx+world[4]!*my+world[8]!*mz+world[12]!;
    out[i*3+1]=world[1]!*mx+world[5]!*my+world[9]!*mz+world[13]!;
    out[i*3+2]=world[2]!*mx+world[6]!*my+world[10]!*mz+world[14]!;
  }
  return out;
}
/** Depth of a point inside the skin (m, > 0 inside); 0 outside. */
export function depthInside(skin:BodySkin,p:THREE.Vector3):number{
  return Math.max(0,-signedDistance(skin,p));
}
/** Signed distance of a point from the skin (m, < 0 inside), from the
 * nearest skin vertex within about 12 cm and its normal; beyond that, deep
 * inside when its cell is enclosed by skin, else Infinity (outside). */
export function signedDistance(skin:BodySkin,p:THREE.Vector3):number{
  // Search outward ring by ring until the nearest skin vertex is certain.
  const [nx,ny,nz]=skin.dims;
  const cx=Math.floor(p.x/CELL)-skin.lo[0],cy=Math.floor(p.y/CELL)-skin.lo[1],cz=Math.floor(p.z/CELL)-skin.lo[2];
  const inBox=cx>=0&&cy>=0&&cz>=0&&cx<nx&&cy<ny&&cz<nz;
  const home=inBox?(cx*ny+cy)*nz+cz:-1;
  let best=Infinity,bi=-1;
  for(let ring=0;ring<=MAX_RINGS;ring++){
    for(let x=cx-ring;x<=cx+ring;x++){
      if(x<0||x>=nx)continue;
      for(let y=cy-ring;y<=cy+ring;y++){
        if(y<0||y>=ny)continue;
        for(let z=cz-ring;z<=cz+ring;z++){
          if(z<0||z>=nz)continue;
          if(Math.max(Math.abs(x-cx),Math.abs(y-cy),Math.abs(z-cz))!==ring)continue;
          const c=(x*ny+y)*nz+z;
          for(let j=skin.start[c]!;j<skin.start[c+1]!;j++){
            const i=skin.items[j]!;
            const dx=p.x-skin.positions[i*3]!,dy=p.y-skin.positions[i*3+1]!,dz=p.z-skin.positions[i*3+2]!;
            const d=dx*dx+dy*dy+dz*dz;
            if(d<best){best=d;bi=i;}
          }
        }
      }
    }
    // Every vertex in a farther ring is at least `ring` cells away.
    if(bi>=0&&Math.sqrt(best)<=ring*CELL)break;
  }
  const enclosed=home>=0&&skin.state[home]===2;
  // No skin within reach: deep inside an enclosed cell, or well outside.
  if(bi<0)return enclosed?-(MAX_RINGS+1)*CELL:Infinity;
  const distance=Math.sqrt(best);
  // Far from the nearest skin its normal no longer tells the side (next to
  // the left-out forearms, for one): the enclosed cells do.
  if(distance>NORMAL_REACH&&!(home>=0&&skin.state[home]===1))return enclosed?-distance:distance;
  const s=(p.x-skin.positions[bi*3]!)*skin.normals[bi*3]!+(p.y-skin.positions[bi*3+1]!)*skin.normals[bi*3+1]!+
    (p.z-skin.positions[bi*3+2]!)*skin.normals[bi*3+2]!;
  // Signed along the nearest vertex's normal, never nearer than the vertex.
  return s<0?-Math.max(-s,distance*.5):Math.max(s,distance*.5);
}
/** Within this of the nearest skin vertex its normal tells inside from out. */
const NORMAL_REACH=.03;
/** Rings of 4 cm cells searched for the nearest skin (about 12 cm); beyond
 * that a point is deep inside (an enclosed cell) or well outside. */
const MAX_RINGS=3;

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
const HANG_TOLERANCE=THREE.MathUtils.degToRad(40);
/** Cost of moving the rested weapon from where the hand leaves it (per
 * full bound): kept high so the hand turns it little at the swap. */
const MOVE_WEIGHT=.6;
const FLAT_TOLERANCE=Math.sin(THREE.MathUtils.degToRad(15));
/** A rested weapon touches the body: its nearest point within this (m). */
const AGAINST_BODY=.025;
/** Weapon and holder keep this far outside the skin (m): closer counts as
 * touching, and the fits score how far a point is inside this margin. */
export const SKIN_MARGIN=.005;
/** Inside the margin by less than this is clear (numerical tolerance). */
const CLEAR=.0005;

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
   * flat against it); hip: rests where the hand leaves it, clear of the
   * body (an optional `hang` direction is weighed in). */
  readonly mode:"back"|"hip";
  /** Bone-frame direction a belt scabbard hangs toward (blade tip). */
  readonly hang?:THREE.Vector3;
  readonly sheath:boolean;
}
export function fitMeleeHolder(start:THREE.Matrix4,points:HolderPoints,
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
  const depthAt=(f:HolderFrame,m:THREE.Matrix4,set:readonly THREE.Vector3[])=>{
    let deepest=0,nearest=Infinity;
    for(const q of set){
      p.copy(q).applyMatrix4(m);
      if(f.hands.some(h=>h.distanceTo(p)<HAND_REACH))continue;
      const s=signedDistance(f.skin,p);
      if(s<SKIN_MARGIN)deepest=Math.max(deepest,SKIN_MARGIN-s);
      nearest=Math.min(nearest,s);
    }
    return {deepest,nearest};
  };
  const handBase=new Map(frames.filter(f=>f.hand).map(f=>[f,depthAt(f,f.hand!.pose,points.weapon).deepest]));
  const both=[...points.weapon,...points.holder];
  const measure=(local:THREE.Matrix4)=>{
    let deepest=0,farthest=0;
    const correction=startInverse.clone().multiply(local);
    for(const f of frames){
      if(f.hand){
        // The weapon turning in the hand, and the (empty) holder on the body.
        const d=depthAt(f,f.hand.pose.clone().multiply(partialCorrection(correction,f.hand.correction)),points.weapon).deepest;
        deepest=Math.max(deepest,d-handBase.get(f)!,depthAt(f,f.bone.clone().multiply(local),points.holder).deepest);
      }else{
        const r=depthAt(f,f.bone.clone().multiply(local),both);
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
    return Math.max(0,deepest-CLEAR)*1000+
      (Math.max(0,farthest-AGAINST_BODY)/.01)**2*.5+lie(local)*.5+moved*MOVE_WEIGHT;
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
  if(out&&before>CLEAR){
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

/** The rotation part of a holder correction (prop frame). */
export function correctionTurn(correction:THREE.Matrix4):THREE.Quaternion{
  const t=new THREE.Vector3(),q=new THREE.Quaternion(),s=new THREE.Vector3();
  correction.decompose(t,q,s);
  return q;
}
/** `k` (0..1) of a holder correction's shift only (prop frame). */
export function correctionShift(correction:THREE.Matrix4,k:number):THREE.Matrix4{
  return new THREE.Matrix4().makeTranslation(new THREE.Vector3().setFromMatrixPosition(correction).multiplyScalar(k));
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
/**
 * How far the hand is on the resting weapon (0..1) at time t: over the
 * HOLDER_EASE_SECONDS on the body side of the swap it closes onto the
 * handle (a take) or lets go of it (a put), so at the swap the fist holds
 * the handle exactly where the weapon rests (batch 4c).
 */
export function holderGrab(info:MeleeHolderInfo,t:number,duration:number):number{
  const swap=info.swapAt*duration;
  const s=(x:number)=>{const c=THREE.MathUtils.clamp(x,0,1);return c*c*(3-2*c);};
  const away=info.direction==="take"?swap-t:t-swap;
  if(away<0)return 0;
  return 1-s(away/HOLDER_EASE_SECONDS);
}
/** Times (s) the holder fit is scored on: resting frames across the body
 * side of the swap, and hand frames inside the turn window (with the share
 * of the correction they carry). */
export function holderFitTimes(info:MeleeHolderInfo,duration:number,resting=3,turning=4,carried=4):
  {readonly t:number;readonly phase:{readonly body:boolean;readonly correction:number}}[]{
  const swap=info.swapAt*duration;
  const out:{t:number;phase:{body:boolean;correction:number}}[]=[];
  const [lo,hi]=info.direction==="take"?[0,swap]:[swap,duration];
  // Resting frames at least every 0.08 s: the body moves under the holder.
  const count=Math.max(resting,Math.ceil((hi-lo)/.08));
  if(hi-lo>1e-6)for(let i=0;i<=count;i++){
    const t=lo+(hi-lo)*i/count;
    out.push({t,phase:{body:true,correction:1}});
  }else out.push({t:swap,phase:{body:true,correction:1}});
  for(let i=1;i<=turning;i++){
    const away=HOLDER_EASE_SECONDS*i/(turning+1);
    const t=info.direction==="take"?swap+away:swap-away;
    if(t<0||t>duration)continue;
    out.push({t,phase:holderPhase(info,t,duration)});
  }
  // The empty holder stays on the body while the weapon is out (to the
  // clip's end or from its start).
  const [a,b]=info.direction==="take"?[swap,duration]:[0,swap];
  const held=Math.max(carried,Math.ceil((b-a)/.08));
  if(b-a>HOLDER_EASE_SECONDS)for(let i=1;i<=held;i++){
    const t=info.direction==="take"?a+(b-a)*i/held:b-(b-a)*i/held;
    out.push({t,phase:holderPhase(info,t,duration)});
  }
  return out;
}

/**
 * Clearance in the hand (batch 4b): the clip's hand moves a weapon made for
 * another rig, so in draw and sheathe clips the weapon can pass into the
 * body while held. A turn about the grip (the hand keeps the handle) is
 * fitted at keys every CLEARANCE_KEY_SECONDS across the hand side of the
 * clip, starting from none at the swap and continuing from each key to the
 * next, so the weapon clears the body with the least, smoothest turn.
 */
export const CLEARANCE_KEY_SECONDS=1/30;
const MAX_CLEARANCE_TURN=THREE.MathUtils.degToRad(70);
export interface ClearanceKey {readonly t:number;readonly turn:THREE.Quaternion}
export interface ClearanceFrame {
  readonly t:number;
  /** Weapon frame as the hand (and any holder turn) holds it, world. */
  readonly pose:THREE.Matrix4;
  readonly skin:BodySkin;
  readonly hands:readonly THREE.Vector3[];
  /** This frame's points in the pose frame, when they move in it (a shield
   * on a bending arm, in the shoulder's frame); else the track's points. */
  readonly points?:readonly THREE.Vector3[];
  /** Hands that turn with the points (pose frame): a shield's own hand. */
  readonly turningHands?:readonly THREE.Vector3[];
  /** Clearance kept off the skin (m; default SKIN_MARGIN). A wider margin
   * at the keys leaves room for the motion between them. */
  readonly margin?:number;
}
/** Depth of a weapon pose inside the skin margin (m), hands' grip left out. */
function weaponDepth(points:readonly THREE.Vector3[],f:ClearanceFrame,q:THREE.Quaternion):number{
  const m=f.pose.clone().multiply(new THREE.Matrix4().makeRotationFromQuaternion(q));
  const p=new THREE.Vector3();
  const hands=f.turningHands?[...f.hands,...f.turningHands.map(h=>h.clone().applyMatrix4(m))]:f.hands;
  let worst=0;
  for(const point of f.points??points){
    p.copy(point).applyMatrix4(m);
    if(hands.some(h=>h.distanceTo(p)<HAND_REACH))continue;
    const s=signedDistance(f.skin,p),margin=f.margin??SKIN_MARGIN;
    if(s<margin)worst=Math.max(worst,margin-s);
  }
  return worst;
}
const AXES=[new THREE.Vector3(1,0,0),new THREE.Vector3(0,1,0),new THREE.Vector3(0,0,1)];
/** The smallest turn near `from` that clears one frame (coordinate search). */
function clearFrame(points:readonly THREE.Vector3[],f:ClearanceFrame,from:THREE.Quaternion,
  maxTurn=MAX_CLEARANCE_TURN):THREE.Quaternion{
  const none=new THREE.Quaternion();
  const cost=(q:THREE.Quaternion)=>Math.max(0,weaponDepth(points,f,q)-CLEAR)*1000+
    q.angleTo(from)/maxTurn*.4+q.angleTo(none)/maxTurn*.1;
  const descend=(start:THREE.Quaternion)=>{
    let q=start.clone(),best=cost(q);
    for(const step of [16,8,4,2,1].map(d=>THREE.MathUtils.degToRad(d))){
      let improved=true;
      while(improved){
        improved=false;
        for(const axis of AXES)
          for(const sign of [1,-1]){
            const next=new THREE.Quaternion().setFromAxisAngle(axis,sign*step).premultiply(q).normalize();
            if(next.angleTo(none)>maxTurn)continue;
            const c=cost(next);
            if(c<best-1e-9){best=c;q=next;improved=true;}
          }
      }
    }
    return {q,best};
  };
  let q=from.clone();
  if(weaponDepth(points,f,q)>CLEAR){
    let found=descend(q);
    // Stuck inside: start again from no turn and from a turn half the limit
    // about each axis, and keep the best (only for frames that need it).
    if(weaponDepth(points,f,found.q)>CLEAR){
      const seeds=[none,...AXES.flatMap(a=>[1,-1].map(s=>new THREE.Quaternion().setFromAxisAngle(a,s*maxTurn/2)))];
      for(const seed of seeds){
        const next=descend(seed);
        if(next.best<found.best)found=next;
      }
    }
    q=found.q;
  }else{
    // Clear already: ease back toward no turn (a quarter per key at most,
    // so the weapon settles back smoothly) where it stays clear.
    for(const k of [.25,.125]){
      const back=q.clone().slerp(none,k);
      if(weaponDepth(points,f,back)<=CLEAR){q=back;break;}
    }
  }
  return q;
}
/**
 * Keys from the swap outward, each continuing from the one before: the
 * first is the holder's turn (`atSwap`, so the weapon meets its holder pose
 * at the swap), and later ones ease back toward no turn wherever the weapon
 * stays clear of the body, a quarter per key at most. Between keys the turn is interpolated: where that
 * would enter the body, a key is added halfway (up to five times).
 */
export interface ClearanceTrackOptions {
  /** Points checked between neighbouring keys (default 5). */
  readonly checks?:number;
  /** Points checked between keys where either key turns (near the body,
   * where neighbouring turns can disagree; default `checks`). */
  readonly contactChecks?:number;
  /** Times a gap between keys is halved where it enters the body (default 5). */
  readonly levels?:number;
  /** Fit the first key too (a clip with no swap: none is not given there). */
  readonly fitFirst?:boolean;
  /** Largest turn (rad; default 70°). */
  readonly maxTurn?:number;
  /** Filled in: deepest point inside the skin itself over the key frames
   * before (no turn) and after the fit (m). */
  readonly report?:{before:number;after:number};
}
/** The fit run to the end at once (see fitClearanceSteps). */
export function fitClearanceTrack(points:readonly THREE.Vector3[],times:readonly number[],
  frameAt:(t:number)=>ClearanceFrame,atSwap=new THREE.Quaternion(),
  options:ClearanceTrackOptions={}):ClearanceKey[]{
  const steps=fitClearanceSteps(points,times,frameAt,atSwap,options);
  let r=steps.next();
  while(!r.done)r=steps.next();
  return r.value;
}
/**
 * The clearance fit as steps: it yields after each frame it poses, so a
 * caller can spread it over animation frames (the Studio does, a few
 * milliseconds a frame, so choosing a clip never stalls the page).
 */
export function* fitClearanceSteps(points:readonly THREE.Vector3[],times:readonly number[],
  frameAt:(t:number)=>ClearanceFrame,atSwap=new THREE.Quaternion(),
  options:ClearanceTrackOptions={}):Generator<void,ClearanceKey[],void>{
  // Key frames are posed and skinned once (smoothing revisits them); the
  // in-between checks are not kept.
  const seen=new Map<number,ClearanceFrame>();
  function* keyFrame(t:number):Generator<void,ClearanceFrame,void>{
    let f=seen.get(t);
    if(!f){f=frameAt(t);seen.set(t,f);yield;}
    return f;
  }
  function* frame(t:number):Generator<void,ClearanceFrame,void>{
    const f=frameAt(t);yield;return f;
  }
  const checks=options.checks??5,levels=options.levels??5,maxTurn=options.maxTurn??MAX_CLEARANCE_TURN;
  const contactChecks=options.contactChecks??checks;
  const keys:ClearanceKey[]=[];
  let previous=atSwap.clone();
  for(const [i,t] of times.entries()){
    const q=i===0&&!options.fitFirst?atSwap.clone():clearFrame(points,yield* keyFrame(t),previous,maxTurn);
    keys.push({t,turn:q});
    previous=q;
  }
  function* refine(a:ClearanceKey,b:ClearanceKey,level:number):Generator<void,ClearanceKey[],void>{
    if(level>=levels)return [];
    // Checked at `checks` points between the keys (`contactChecks` where
    // either key turns).
    const turning=Math.abs(a.turn.w)<.99999||Math.abs(b.turn.w)<.99999;
    const m=turning?contactChecks:checks;
    let enters=false;
    for(let i=1;i<=m&&!enters;i++){
      const k=i/(m+1);
      enters=weaponDepth(points,yield* frame(a.t+(b.t-a.t)*k),a.turn.clone().slerp(b.turn,k))>CLEAR;
    }
    if(!enters)return [];
    const t=(a.t+b.t)/2;
    const f=yield* keyFrame(t);
    const mid={t,turn:clearFrame(points,f,a.turn.clone().slerp(b.turn,.5),maxTurn)};
    // A frame no turn clears (the clip holds the weapon inside the body):
    // keep its best turn and stop halving here.
    if(weaponDepth(points,f,mid.turn)>CLEAR)return [mid];
    const before=yield* refine(a,mid,level+1),after=yield* refine(mid,b,level+1);
    return [...before,mid,...after];
  }
  const out:ClearanceKey[]=[keys[0]!];
  for(let i=1;i<keys.length;i++)out.push(...(yield* refine(keys[i-1]!,keys[i]!,0)),keys[i]!);
  // Smooth: where the turn changes faster than MAX_TURN_RATE between
  // neighbouring keys, the key with the smaller change is pulled toward its
  // neighbour as far as it stays clear (both directions, twice).
  const sorted=out.sort((a,b)=>a.t-b.t).map(k=>({t:k.t,turn:k.turn.clone()}));
  for(let pass=0;pass<4;pass++){
    const forward=pass%2===0;
    for(let n=1;n<sorted.length;n++){
      const i=forward?n:sorted.length-1-n,j=forward?i-1:i+1;
      const a=sorted[j]!,b=sorted[i]!;
      const allowed=MAX_TURN_RATE*Math.abs(b.t-a.t);
      const gap=a.turn.angleTo(b.turn);
      if(gap<=allowed+1e-6||j===0&&!forward)continue;
      const f=yield* keyFrame(b.t);
      const target=a.turn.clone().rotateTowards(b.turn,allowed);
      if(weaponDepth(points,f,target)<=CLEAR){b.turn.copy(target);continue;}
      for(const k of [.75,.5,.25]){
        const partway=b.turn.clone().slerp(target,k);
        if(weaponDepth(points,f,partway)<=CLEAR){b.turn.copy(partway);break;}
      }
    }
  }
  // Smoothing moved keys: check the spans between them again (the same
  // halving, from the smoothed keys) so no span enters the body.
  const again:ClearanceKey[]=[sorted[0]!];
  for(let i=1;i<sorted.length;i++)again.push(...(yield* refine(sorted[i-1]!,sorted[i]!,0)),sorted[i]!);
  const track=again.map(k=>({t:k.t,turn:k.turn.clone()}));
  if(options.report){
    let before=0,after=0;
    // Depth inside the skin itself (no margin), before and after.
    for(const k of track){
      const f=yield* keyFrame(k.t);
      before=Math.max(before,weaponDepth(points,{...f,margin:0},new THREE.Quaternion()));
      after=Math.max(after,weaponDepth(points,{...f,margin:0},k.turn));
    }
    options.report.before=before;options.report.after=after;
  }
  return track;
}
/** Fastest the clearance turn changes where the body allows (rad/s). */
const MAX_TURN_RATE=THREE.MathUtils.degToRad(240);
/** The clearance turn at time t (keys in any order; none outside them). */
export function sampleClearance(keys:readonly ClearanceKey[],t:number):THREE.Quaternion{
  if(keys.length===0)return new THREE.Quaternion();
  const sorted=[...keys].sort((a,b)=>a.t-b.t);
  if(t<=sorted[0]!.t)return sorted[0]!.turn.clone();
  if(t>=sorted.at(-1)!.t)return sorted.at(-1)!.turn.clone();
  let i=0;
  while(sorted[i+1]!.t<t)i++;
  const a=sorted[i]!,b=sorted[i+1]!;
  return a.turn.clone().slerp(b.turn,(t-a.t)/(b.t-a.t));
}
/** Key times (s) from the swap across the hand side of the clip. */
export function clearanceKeyTimes(info:MeleeHolderInfo,duration:number):number[]{
  const swap=info.swapAt*duration;
  const span=info.direction==="take"?duration-swap:swap;
  const n=Math.max(1,Math.ceil(span/CLEARANCE_KEY_SECONDS));
  return Array.from({length:n+1},(_,i)=>info.direction==="take"?swap+span*i/n:swap-span*i/n);
}
