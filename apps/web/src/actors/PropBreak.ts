import * as THREE from "three";
import {isCapsule,propFrame,registerProp,type PropShape} from "../studio/PropCollisionShapes";

/** 7c: where a weapon snaps (m along its own length): a blade this share of
 * the way up from its guard, a haft just under its head. */
export const PROP_BREAK={bladeShare:.42,underHead:.02};
export function breakHeight(shapes:readonly PropShape[]):number{
  const caps=shapes.filter(isCapsule),blade=caps.filter(s=>s.kind==="blade");
  if(blade.length){
    const lo=blade[0]!.a.y-blade[0]!.r,hi=blade.at(-1)!.b.y+blade.at(-1)!.r;
    return lo+(hi-lo)*PROP_BREAK.bladeShare;
  }
  return Math.min(...caps.filter(s=>s.kind==="head").map(s=>Math.min(s.a.y,s.b.y)-s.r))-PROP_BREAK.underHead;
}
/** What still touches of it under the break. */
export const stubShapes=(shapes:readonly PropShape[],y:number):PropShape[]=>shapes.flatMap(s=>
  !isCapsule(s)||s.b.y<=y?[s]:s.a.y>=y?[]:[{...s,b:s.a.clone().lerp(s.b,(y-s.a.y)/(s.b.y-s.a.y))}]);

/** The part of a geometry on one side of the plane at height `y` in the
 * frame `m` puts it in; triangles across it are cut. */
export function cutGeometry(geometry:THREE.BufferGeometry,m:THREE.Matrix4,y:number,above:boolean):THREE.BufferGeometry{
  const names=Object.keys(geometry.attributes),index=geometry.index;
  const count=index?index.count:geometry.getAttribute("position").count;
  const sizes=names.map(n=>geometry.getAttribute(n).itemSize),out:number[][]=names.map(()=>[]);
  const position=geometry.getAttribute("position"),p=new THREE.Vector3(),sign=above?1:-1;
  type Corner={side:number;values:number[][]};
  const corner=(i:number):Corner=>({side:sign*(p.fromBufferAttribute(position,i).applyMatrix4(m).y-y),
    values:names.map((n,k)=>Array.from({length:sizes[k]!},(_,c)=>geometry.getAttribute(n).getComponent(i,c)))});
  const emit=(c:Corner)=>c.values.forEach((v,k)=>out[k]!.push(...v));
  for(let t=0;t<count;t+=3){
    const tri=[0,1,2].map(k=>corner(index?index.getX(t+k):t+k)),kept:Corner[]=[];
    tri.forEach((a,k)=>{
      const b=tri[(k+1)%3]!;
      if(a.side>=0)kept.push(a);
      if(a.side>=0!==b.side>=0){
        const f=a.side/(a.side-b.side);
        kept.push({side:0,values:a.values.map((v,i)=>v.map((x,j)=>x+(b.values[i]![j]!-x)*f))});
      }
    });
    for(let k=1;k+1<kept.length;k++){emit(kept[0]!);emit(kept[k]!);emit(kept[k+1]!);}
  }
  const cut=new THREE.BufferGeometry();
  names.forEach((n,k)=>cut.setAttribute(n,new THREE.Float32BufferAttribute(out[k]!,sizes[k]!)));
  return cut;
}
/** What of an object `cut` leaves of each mesh, as a piece in its frame. */
function pieceOf(object:THREE.Object3D,cut:(geometry:THREE.BufferGeometry,m:THREE.Matrix4)=>THREE.BufferGeometry):{piece:THREE.Group;cutMeshes:{mesh:THREE.Mesh;m:THREE.Matrix4}[]}{
  const piece=new THREE.Group(),cutMeshes:{mesh:THREE.Mesh;m:THREE.Matrix4}[]=[];
  piece.matrixAutoUpdate=false;
  object.updateWorldMatrix(true,true);
  const inverse=object.matrixWorld.clone().invert();
  object.traverse(o=>{
    const mesh=o as THREE.Mesh;
    if(!mesh.isMesh)return;
    const m=new THREE.Matrix4().multiplyMatrices(inverse,mesh.matrixWorld),geometry=cut(mesh.geometry,m);
    if(!geometry.getAttribute("position").count){geometry.dispose();return;}
    const part=new THREE.Mesh(geometry,mesh.material);
    part.matrixAutoUpdate=false;part.matrix.copy(m);part.castShadow=mesh.castShadow;part.receiveShadow=mesh.receiveShadow;
    part.userData={...mesh.userData};
    piece.add(part);cutMeshes.push({mesh,m});
  });
  return {piece,cutMeshes};
}
const scrap=(piece:THREE.Group)=>{piece.traverse(o=>(o as THREE.Mesh).geometry?.dispose());piece.removeFromParent();};
/** Where a shield splits: along its boards, this far to each side of its
 * middle (share of its half width), the boards leaning so much (rad). */
export const SHIELD_BREAK={cuts:[-.12,.34],lean:.3};
/** A shield comes apart along its boards: its pieces, in its own frame (the
 * whole one is left as it is, for its owner to hide). */
export function splitShield(object:THREE.Object3D):{pieces:THREE.Group[];mend():void}{
  const turn=new THREE.Matrix4().makeRotationZ(Math.PI/2+SHIELD_BREAK.lean),half=new THREE.Box3().setFromPoints(
    propFrame(object).shapes.flatMap(s=>"half" in s?[s.half,s.half.clone().negate()]:[])).max.x;
  const [low,high]=SHIELD_BREAK.cuts.map(c=>c*half) as [number,number];
  const side=(y:number,above:boolean)=>(g:THREE.BufferGeometry,m:THREE.Matrix4)=>cutGeometry(g,turn.clone().multiply(m),y,above);
  const pieces=[side(low,false),(g:THREE.BufferGeometry,m:THREE.Matrix4)=>{
    const upper=side(low,true)(g,m);
    if(!upper.getAttribute("position").count)return upper;
    const middle=side(high,false)(upper,m);upper.dispose();return middle;
  },side(high,true)].map(cut=>pieceOf(object,cut).piece).filter(p=>p.children.length);
  return {pieces,mend(){pieces.forEach(scrap);}};
}
/** Snaps a held weapon: its object keeps what is left in the hand, `piece`
 * is what comes off, in the same frame. `mend` puts it back whole. */
export function snapProp(object:THREE.Object3D):{piece:THREE.Group;y:number;mend():void}{
  const {id,shapes}=propFrame(object),y=breakHeight(shapes);
  const {piece,cutMeshes}=pieceOf(object,(g,m)=>cutGeometry(g,m,y,true));
  const whole=cutMeshes.map(({mesh})=>({mesh,geometry:mesh.geometry}));
  for(const {mesh,m} of cutMeshes)mesh.geometry=cutGeometry(mesh.geometry,m,y,false);
  registerProp(object,id,stubShapes(shapes,y));
  return {piece,y,mend(){
    for(const {mesh,geometry} of whole){mesh.geometry.dispose();mesh.geometry=geometry;}
    scrap(piece);
    registerProp(object,id,shapes);
  }};
}
