import * as THREE from "three";
import {measureTorso,strapLoop} from "./StudioArcheryGear";
import type {StudioHumanModel} from "./StudioHumanModel";

/**
 * The belt a scabbard or an axe's loop hangs from (owner, 25 Dec: it floated
 * beside the hip). Fitted to this body's own waist as the quiver's strap is
 * to its chest (strapLoop), with a hanger from the belt to each place a
 * holder is held by. Built with the body neutral, in world space; it then
 * rides the pelvis with what hangs from it.
 */
const BELT={
  /** Above the pelvis joint, on a 1.75 m body (m). */
  rise:.055,width:.036,thick:.005,off:.004,hanger:.018,samples:72} as const;

/** A flat band along a path: `normals` face out of it, `wide` lies across it. */
function band(path:readonly THREE.Vector3[],normals:readonly THREE.Vector3[],wide:(i:number)=>THREE.Vector3,
  width:number,thick:number,closed:boolean):THREE.BufferGeometry{
  const at:number[]=[],index:number[]=[],n=path.length;
  path.forEach((p,i)=>{
    const across=wide(i).clone().multiplyScalar(width/2),out=normals[i]!.clone().multiplyScalar(thick);
    for(const [w,o] of [[-1,0],[1,0],[1,1],[-1,1]] as const)
      p.clone().addScaledVector(across,w).addScaledVector(out,o).toArray(at,at.length);
  });
  for(let i=0;i<(closed?n:n-1);i++)for(let k=0;k<4;k++){
    const a=i*4+k,b=i*4+(k+1)%4,c=(i+1)%n*4+k,d=(i+1)%n*4+(k+1)%4;
    index.push(a,c,b,b,c,d);
  }
  if(!closed)for(const e of [0,(n-1)*4])index.push(e,e+1,e+2,e,e+2,e+3);
  const g=new THREE.BufferGeometry();
  g.setAttribute("position",new THREE.Float32BufferAttribute(at,3));
  g.setIndex(index);
  const flat=g.toNonIndexed();
  flat.computeVertexNormals();g.dispose();
  return flat;
}

/** `hangs`: for each thing carried at the hip, the points it is held by. */
export function createWaistBelt(model:StudioHumanModel,hangs:readonly (readonly THREE.Vector3[])[],scale:number):THREE.Group{
  const torso=measureTorso(model),toWorld=torso.chest.matrixWorld.clone().multiply(torso.toChest);
  const y=torso.hipY+BELT.rise*scale,half=torso.shoulderX;
  const loop=strapLoop(torso.points,new THREE.Vector3(half,y,0),new THREE.Vector3(-half,y,0),BELT.off,.014,BELT.samples);
  const path=loop.path.map(p=>p.clone().applyMatrix4(toWorld)),normals=loop.normals.map(p=>p.clone().transformDirection(toWorld));
  const up=new THREE.Vector3(0,1,0).transformDirection(toWorld),forward=new THREE.Vector3(0,0,1).transformDirection(toWorld);
  const leather=new THREE.MeshStandardMaterial({color:0x3b2616,roughness:.9,side:THREE.DoubleSide});
  const brass=new THREE.MeshStandardMaterial({color:0xb8913a,metalness:.8,roughness:.35});
  const g=new THREE.Group(),add=(geometry:THREE.BufferGeometry,material:THREE.Material)=>{
    const m=new THREE.Mesh(geometry,material);m.castShadow=true;g.add(m);return m;
  };
  g.name="waist-belt";
  add(band(path,normals,()=>up,BELT.width*scale,BELT.thick,true),leather);
  // The buckle, in front.
  const middle=new THREE.Vector3().applyMatrix4(toWorld),left=new THREE.Vector3(1,0,0).transformDirection(toWorld);
  const facing=(i:number)=>normals[i]!.dot(forward)-4*Math.abs(path[i]!.clone().sub(middle).dot(left));
  const front=path.reduce((best,_,i)=>facing(i)>facing(best)?i:best,0);
  const buckle=add(new THREE.TorusGeometry(BELT.width*.62*scale,.0045*scale,6,4,Math.PI*2),brass);
  buckle.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(up.clone().cross(normals[front]!).normalize(),up,normals[front]!))
    .multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0,0,1),Math.PI/4));
  buckle.position.copy(path[front]!).addScaledVector(normals[front]!,BELT.thick);
  // Each hanger leaves the belt where it passes nearest, over its outside.
  for(const points of hangs)for(const to of points){
    let near=0;
    path.forEach((p,i)=>{if(p.distanceToSquared(to)<path[near]!.distanceToSquared(to))near=i;});
    const out=normals[near]!,from=path[near]!.clone().addScaledVector(out,BELT.thick);
    const along=to.clone().sub(from),across=along.clone().cross(out).normalize();
    if(along.length()<.012)continue;
    const face=across.clone().cross(along).normalize();
    if(face.dot(out)<0)face.negate();
    // It goes over the belt's top edge and down to what it holds.
    const over=from.clone().addScaledVector(up,BELT.width*.5*scale);
    add(band([over,from.clone().addScaledVector(out,.002),to],[out,out,face],()=>across,BELT.hanger*scale,.004,false),leather);
  }
  return g;
}
