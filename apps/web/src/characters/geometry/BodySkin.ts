import * as THREE from "three";

/**
 * Where the drawn body touches the ground (owner, 24 Dec: feet and bodies
 * still float). The feet's contacts were placed at the height of the lowest
 * foot joint, about 3 cm inside the foot, with the difference taken off as
 * one fixed height: right for a flat foot only. The body's lowest surface in
 * a roll or a fall was its hit spheres, wider than the body. Both are taken
 * from the skin here: the few points of it that can be the lowest.
 */
export interface SkinPoint{
  /** The bone it moves with, and where it is in that bone's frame. */
  readonly bone:THREE.Bone;
  readonly local:THREE.Vector3;
}
/** Tilts a foot is posed in (degrees): pitch past a toe stand, and roll. */
const PITCH=[-75,-60,-45,-30,-20,-10,0,10,20,30,45,60,75],ROLL=[-30,-15,0,15,30];
/** Any way down, for a body that may lie on any side: the cube's faces,
 * edges and corners. */
const ALL_ROUND=[-1,0,1].flatMap(x=>[-1,0,1].flatMap(y=>[-1,0,1].map(z=>new THREE.Vector3(x,y,z))))
  .filter(v=>v.lengthSq()>0).map(v=>v.normalize());

interface Vertex{readonly bone:THREE.Bone;readonly at:THREE.Vector3}
/** The skin by the bone each vertex is weighted to most, as posed now. */
function skinByBone(mesh:THREE.SkinnedMesh):Map<THREE.Bone,Vertex[]>{
  const index=mesh.geometry.getAttribute("skinIndex"),weight=mesh.geometry.getAttribute("skinWeight");
  const out=new Map<THREE.Bone,Vertex[]>();
  for(let i=0;i<index.count;i++){
    let of=0,most=-1;
    for(let k=0;k<4;k++){const w=weight.getComponent(i,k);if(w>most){most=w;of=index.getComponent(i,k);}}
    const bone=mesh.skeleton.bones[of];
    if(!bone)continue;
    const v={bone,at:mesh.getVertexPosition(i,new THREE.Vector3()).applyMatrix4(mesh.matrixWorld)};
    const list=out.get(bone);
    if(list)list.push(v);else out.set(bone,[v]);
  }
  return out;
}
/** The furthest vertex along each direction, on its bone. */
function support(points:readonly Vertex[],directions:readonly THREE.Vector3[]):SkinPoint[]{
  const kept=new Set<Vertex>();
  for(const d of directions){
    let best:Vertex|null=null,far=-Infinity;
    for(const p of points){const s=p.at.dot(d);if(s>far){far=s;best=p;}}
    if(best)kept.add(best);
  }
  return [...kept].map(({bone,at})=>({bone,local:bone.worldToLocal(at.clone())}));
}

/** The ground points of a body, taken once with it at rest. */
export class BodySkin{
  private readonly byBone:Map<THREE.Bone,Vertex[]>;
  /** The whole body's, whichever side it lies on. */
  readonly all:readonly SkinPoint[];
  constructor(mesh:THREE.SkinnedMesh){
    this.byBone=skinByBone(mesh);
    this.all=[...this.byBone.values()].flatMap(v=>support(v,ALL_ROUND));
  }
  /** A part that may meet the ground any way up (a hand). */
  part(bones:readonly THREE.Bone[]):SkinPoint[]{return bones.flatMap(b=>support(this.byBone.get(b)??[],ALL_ROUND));}
  /** One foot's sole: the skin on its bones, in the tilts a foot takes. */
  sole(bones:readonly THREE.Bone[],forward:THREE.Vector3):SkinPoint[]{
    const f=forward.clone().setY(0).normalize(),side=new THREE.Vector3(0,1,0).cross(f);
    const tan=(deg:number)=>Math.tan(THREE.MathUtils.degToRad(deg));
    const down=PITCH.flatMap(p=>ROLL.map(r=>
      new THREE.Vector3(0,-1,0).addScaledVector(f,tan(p)).addScaledVector(side,tan(r))));
    return support(bones.flatMap(b=>this.byBone.get(b)??[]),down);
  }
}
/** How far the nearest of the points is over the ground under it, as posed
 * now (m; negative: in it). */
export function skinClearance(points:readonly SkinPoint[],ground:(x:number,z:number)=>number):number{
  const at=new THREE.Vector3();
  let least=Infinity;
  for(const p of points){at.copy(p.local).applyMatrix4(p.bone.matrixWorld);least=Math.min(least,at.y-ground(at.x,at.z));}
  return least;
}
/** The lowest of the points as posed now (world). */
export function lowestSkin(points:readonly SkinPoint[]):THREE.Vector3{
  const at=new THREE.Vector3(),low=new THREE.Vector3(0,Infinity,0);
  for(const p of points)if(at.copy(p.local).applyMatrix4(p.bone.matrixWorld).y<low.y)low.copy(at);
  return low;
}
