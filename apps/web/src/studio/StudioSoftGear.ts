import * as THREE from "three";
import type {StudioHumanModel} from "./StudioHumanModel";

/**
 * Straps and belts bend with the body (owner, 26 Dec): each point of one moves
 * as the skin it lies on does. What is hard (a scabbard, a quiver, a buckle's
 * own shape) stays rigid on what it hangs from.
 *
 * Bent here, not on the graphics card: evened out along a strap, the skin's
 * weights take more bones than the four a vertex can have there (at a
 * shoulder the strap broke or sank where one was dropped), and a strap has
 * only some hundred points.
 */
/** Skin vertices one point takes its weights from, and how far along the
 * strap they are evened out each way (m), or it bends in steps. */
const NEAREST=4,EVEN=.02;
/** What a point moves with: bones of the body's skeleton, by share (sum 1). */
export type Hold=ReadonlyMap<number,number>;

/** Holds onto the skin as the body stands now. `points`: skin in some frame,
 * `vertex`: which vertex of the body each one is. */
export function skinHolds(model:StudioHumanModel,points:readonly THREE.Vector3[],vertex:readonly number[]){
  const {mesh,spike:{skeleton}}=model.human,index=mesh.geometry.getAttribute("skinIndex"),weight=mesh.geometry.getAttribute("skinWeight");
  const even=(shares:Map<number,number>):Hold=>{
    let sum=0;for(const w of shares.values())sum+=w;
    for(const [b,w] of shares)shares.set(b,w/sum);
    return shares;
  };
  const nearestSkin=(at:THREE.Vector3):Hold=>{
    const near:{d:number;v:number}[]=[];
    points.forEach((p,k)=>{
      const d=p.distanceToSquared(at);
      if(near.length===NEAREST&&d>=near[NEAREST-1]!.d)return;
      let i=near.length;while(i&&near[i-1]!.d>d)i--;
      near.splice(i,0,{d,v:vertex[k]!});if(near.length>NEAREST)near.pop();
    });
    const shares=new Map<number,number>();
    for(const {d,v} of near)for(let k=0;k<4;k++){
      const w=weight.getComponent(v,k),b=index.getComponent(v,k);
      if(w>0)shares.set(b,(shares.get(b)??0)+w/(d+1e-4));
    }
    return even(shares);
  };
  return {
    /** For each point of a closed loop. */
    loop(path:readonly THREE.Vector3[]):Hold[]{
      const n=path.length,own=path.map(nearestSkin),length=path.reduce((s,p,i)=>s+p.distanceTo(path[(i+1)%n]!),0);
      const reach=Math.min(n>>2,Math.round(EVEN*n/length));
      return path.map((_,i)=>{
        const shares=new Map<number,number>();
        for(let k=-reach;k<=reach;k++)for(const [b,w] of own[(i+k+n)%n]!)shares.set(b,(shares.get(b)??0)+w*(reach+1-Math.abs(k)));
        return even(shares);
      });
    },
    /** With one bone: where it holds something hard. */
    bone:(b:THREE.Bone):Hold=>new Map([[skeleton.bones.indexOf(b),1]]),
  };
}

/** Bends a mesh's own geometry with the body. Built with the body as it
 * stands and the mesh's frame at `frame` (world). */
export class SoftMesh{
  private readonly bones:readonly {readonly bone:THREE.Bone;readonly inverse:THREE.Matrix4;readonly now:THREE.Matrix4}[];
  /** Each hold's bones (index into `bones`) and shares. */
  private readonly shares:readonly (readonly (readonly [number,number])[])[];
  private readonly holdOf:Uint16Array;
  /** Positions and normals before any bone moved them. */
  private readonly rest:Float32Array;
  private readonly restNormal:Float32Array;
  private readonly inverse=new THREE.Matrix4();
  private readonly blend=new Float64Array(12);
  constructor(model:StudioHumanModel,readonly mesh:THREE.Mesh,holds:readonly Hold[],holdOf:(vertex:number)=>number,frame:THREE.Matrix4){
    const {skeleton}=model.human.spike,used=[...new Set(holds.flatMap(h=>[...h.keys()]))];
    this.bones=used.map(i=>({bone:skeleton.bones[i]!,inverse:skeleton.boneInverses[i]!.clone(),now:new THREE.Matrix4()}));
    this.shares=holds.map(h=>[...h].map(([b,w])=>[used.indexOf(b),w] as const));
    const at=mesh.geometry.getAttribute("position"),normal=mesh.geometry.getAttribute("normal"),p=new THREE.Vector3();
    this.holdOf=Uint16Array.from({length:at.count},(_,i)=>holdOf(i));
    this.rest=new Float32Array(at.count*3);this.restNormal=new Float32Array(at.count*3);
    this.stand(frame);
    const back=holds.map((_,i)=>{
      const m=this.blended(i);
      return new THREE.Matrix4().set(m[0]!,m[3]!,m[6]!,m[9]!,m[1]!,m[4]!,m[7]!,m[10]!,m[2]!,m[5]!,m[8]!,m[11]!,0,0,0,1).invert();
    });
    for(let i=0;i<at.count;i++){
      const m=back[this.holdOf[i]!]!;
      p.fromBufferAttribute(at,i).applyMatrix4(m).toArray(this.rest,i*3);
      p.fromBufferAttribute(normal,i).transformDirection(m).toArray(this.restNormal,i*3);
    }
    (at as THREE.BufferAttribute).setUsage(THREE.DynamicDrawUsage);(normal as THREE.BufferAttribute).setUsage(THREE.DynamicDrawUsage);
    // (Bent over, it is a little bigger than it was fitted.)
    mesh.geometry.computeBoundingSphere();mesh.geometry.boundingSphere!.radius*=1.6;
  }
  /** Where the bones have taken the bind pose, in the mesh's frame. */
  private stand(frame:THREE.Matrix4):void{
    this.inverse.copy(frame).invert();
    for(const b of this.bones){
      b.bone.updateWorldMatrix(true,false);
      b.now.multiplyMatrices(b.bone.matrixWorld,b.inverse).premultiply(this.inverse);
    }
  }
  /** One hold's bones together (columns of x, y, z). */
  private blended(hold:number){
    const m=this.blend.fill(0);
    for(const [b,w] of this.shares[hold]!){
      const e=this.bones[b]!.now.elements;
      for(let c=0;c<4;c++)for(let r=0;r<3;r++)m[c*3+r]!+=w*e[c*4+r]!;
    }
    return m;
  }
  /** To the body as it stands now, the mesh's frame being at `frame`. */
  bend(frame:THREE.Matrix4):void{
    this.stand(frame);
    const {rest,restNormal,holdOf}=this,g=this.mesh.geometry;
    const at=g.getAttribute("position") as THREE.BufferAttribute,normal=g.getAttribute("normal") as THREE.BufferAttribute;
    const to=at.array as Float32Array,out=normal.array as Float32Array;
    let last=-1,m=this.blend;
    for(let i=0;i<holdOf.length;i++){
      if(holdOf[i]!==last)m=this.blended(last=holdOf[i]!);
      const k=i*3,x=rest[k]!,y=rest[k+1]!,z=rest[k+2]!,nx=restNormal[k]!,ny=restNormal[k+1]!,nz=restNormal[k+2]!;
      for(let r=0;r<3;r++){
        to[k+r]=m[r]!*x+m[3+r]!*y+m[6+r]!*z+m[9+r]!;
        out[k+r]=m[r]!*nx+m[3+r]!*ny+m[6+r]!*nz;
      }
    }
    at.needsUpdate=true;normal.needsUpdate=true;
  }
}
