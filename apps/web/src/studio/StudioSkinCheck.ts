import * as THREE from "three";

/**
 * C6.6 7b.0: the rig check's skin views (owner, 18 Dec: check the rig by
 * hand as in Blender): one bone's weights, skin health, and how much the
 * posed skin stretches or compresses. Pure functions over a skinned mesh's
 * geometry; the posing itself is StudioRigCheck's.
 */
export const SKIN_CHECK_CONFIG={
  /** Deformation colours: full orange at this stretch, full blue at this
   * compression (edge length against the rest pose). */
  deformScale:.25,
  /** Skin health: weights summing this far from 1 are reported. */
  weightSumTolerance:.002,
};

type RGB=readonly [number,number,number];
/** Colour stops (sRGB 0..1) for the weight view: viridis. */
export const VIRIDIS:readonly RGB[]=[[.267,.005,.329],[.230,.322,.546],[.128,.567,.551],[.369,.789,.383],[.993,.906,.144]];
/** Colour stops for the deformation view: blue, light grey, orange. */
export const DIVERGING:readonly RGB[]=[[.13,.40,.80],[.55,.70,.90],[.86,.86,.86],[.98,.70,.40],[.90,.42,.05]];
const NONE:RGB=[.22,.23,.26];
/** A colour along stops, t in 0..1. */
export function ramp(stops:readonly RGB[],t:number):RGB{
  const x=Math.max(0,Math.min(1,t))*(stops.length-1),i=Math.min(stops.length-2,Math.floor(x)),f=x-i;
  const a=stops[i]!,b=stops[i+1]!;
  return [a[0]+(b[0]-a[0])*f,a[1]+(b[1]-a[1])*f,a[2]+(b[2]-a[2])*f];
}

/** The skeleton bone a joint drives, by index in the mesh's skeleton. */
export function skeletonIndex(mesh:THREE.SkinnedMesh,bone:THREE.Bone):number{
  return mesh.skeleton.bones.indexOf(bone);
}

/** One bone's skin weights as colours (VIRIDIS; dark slate: none), with
 * how many vertices it moves. */
export function weightColors(geometry:THREE.BufferGeometry,boneIndex:number):{colors:Float32Array;influenced:number;maxWeight:number}{
  const index=geometry.getAttribute("skinIndex"),weight=geometry.getAttribute("skinWeight");
  const n=index.count,colors=new Float32Array(n*3);
  let influenced=0,maxWeight=0;
  for(let i=0;i<n;i++){
    let w=0;
    for(let k=0;k<index.itemSize;k++)if(index.getComponent(i,k)===boneIndex)w+=weight.getComponent(i,k);
    if(w>1e-4)influenced++;
    maxWeight=Math.max(maxWeight,w);
    // Viridis-style ramp (colour-blind safe, ordered in lightness): no
    // weight is a dark slate, then purple (low) through teal to yellow (full).
    const c=w<1e-4?NONE:ramp(VIRIDIS,w);
    colors[i*3]=c[0];colors[i*3+1]=c[1];colors[i*3+2]=c[2];
  }
  return {colors,influenced,maxWeight};
}

/** Skin health: vertices no bone moves, and vertices whose weights do not
 * sum to 1 (they shrink toward or swell away from the origin when posed). */
export function skinHealth(geometry:THREE.BufferGeometry):{vertices:number;unweighted:number;badSum:number;worstSum:number}{
  const weight=geometry.getAttribute("skinWeight");
  let unweighted=0,badSum=0,worst=1;
  for(let i=0;i<weight.count;i++){
    let s=0;
    for(let k=0;k<weight.itemSize;k++)s+=weight.getComponent(i,k);
    if(s<1e-4)unweighted++;
    else if(Math.abs(s-1)>SKIN_CHECK_CONFIG.weightSumTolerance){badSum++;if(Math.abs(s-1)>Math.abs(worst-1))worst=s;}
  }
  return {vertices:weight.count,unweighted,badSum,worstSum:worst};
}

/** Every vertex's posed (morphed and skinned) position, in the mesh's frame. */
export function posedPositions(mesh:THREE.SkinnedMesh):Float32Array{
  const n=mesh.geometry.getAttribute("position").count,out=new Float32Array(n*3),v=new THREE.Vector3();
  for(let i=0;i<n;i++){mesh.getVertexPosition(i,v);out[i*3]=v.x;out[i*3+1]=v.y;out[i*3+2]=v.z;}
  return out;
}

/** How much the skin stretches (orange) or compresses (blue) at each vertex
 * against the rest pose: its edges' mean length ratio. */
export function deformationColors(geometry:THREE.BufferGeometry,rest:Float32Array,posed:Float32Array,include?:(index:number)=>boolean):
  {colors:Float32Array;maxStretch:number;maxCompress:number;over10:number}{
  const n=rest.length/3,sum=new Float64Array(n),count=new Uint32Array(n);
  const idx=geometry.getIndex();
  const tri=idx?idx.count/3:n/3;
  const len=(p:Float32Array,a:number,b:number)=>Math.hypot(p[a*3]!-p[b*3]!,p[a*3+1]!-p[b*3+1]!,p[a*3+2]!-p[b*3+2]!);
  for(let t=0;t<tri;t++){
    const v=[0,1,2].map(k=>idx?idx.getX(t*3+k):t*3+k) as [number,number,number];
    for(const [a,b] of [[v[0],v[1]],[v[1],v[2]],[v[2],v[0]]] as const){
      const r0=len(rest,a,b);
      if(r0<1e-7)continue;
      const ratio=len(posed,a,b)/r0;
      sum[a]=sum[a]!+ratio;sum[b]=sum[b]!+ratio;count[a]=count[a]!+1;count[b]=count[b]!+1;
    }
  }
  const colors=new Float32Array(n*3),s=SKIN_CHECK_CONFIG.deformScale;
  let maxStretch=1,maxCompress=1,over10=0;
  for(let i=0;i<n;i++){
    const r=count[i]?sum[i]!/count[i]!:1;
    if(include&&!include(i))continue;
    maxStretch=Math.max(maxStretch,r);maxCompress=Math.min(maxCompress,r);
    if(Math.abs(r-1)>.1)over10++;
    const k=Math.max(-1,Math.min(1,(r-1)/s));
    // Diverging blue (compressed) - light grey (as at rest) - orange
    // (stretched): colour-blind safe, unlike red against green.
    const c=ramp(DIVERGING,(k+1)/2);
    colors[i*3]=c[0];colors[i*3+1]=c[1];colors[i*3+2]=c[2];
  }
  return {colors,maxStretch,maxCompress,over10};
}
