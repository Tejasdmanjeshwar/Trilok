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
/** Snaps a held weapon: its object keeps what is left in the hand, `piece`
 * is what comes off, in the same frame. `mend` puts it back whole. */
export function snapProp(object:THREE.Object3D):{piece:THREE.Group;y:number;mend():void}{
  const {id,shapes}=propFrame(object),y=breakHeight(shapes),inverse=object.matrixWorld.clone().invert();
  const piece=new THREE.Group(),whole:{mesh:THREE.Mesh;geometry:THREE.BufferGeometry}[]=[];
  piece.matrixAutoUpdate=false;
  object.updateWorldMatrix(true,true);
  object.traverse(o=>{
    const mesh=o as THREE.Mesh;
    if(!mesh.isMesh)return;
    const m=new THREE.Matrix4().multiplyMatrices(inverse,mesh.matrixWorld),top=cutGeometry(mesh.geometry,m,y,true);
    if(top.getAttribute("position").count){
      const part=new THREE.Mesh(top,mesh.material);
      part.matrixAutoUpdate=false;part.matrix.copy(m);part.castShadow=mesh.castShadow;part.receiveShadow=mesh.receiveShadow;
      part.userData={...mesh.userData};
      piece.add(part);
    }else {top.dispose();return;}
    whole.push({mesh,geometry:mesh.geometry});
    mesh.geometry=cutGeometry(mesh.geometry,m,y,false);
  });
  registerProp(object,id,stubShapes(shapes,y));
  return {piece,y,mend(){
    for(const {mesh,geometry} of whole){mesh.geometry.dispose();mesh.geometry=geometry;}
    piece.traverse(o=>(o as THREE.Mesh).geometry?.dispose());
    piece.removeFromParent();
    registerProp(object,id,shapes);
  }};
}
