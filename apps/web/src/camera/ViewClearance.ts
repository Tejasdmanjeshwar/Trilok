import * as THREE from "three";
import type {Solid} from "../movement/CollideAndSlide";

/** What can come between the camera and the fight. */
export interface ViewScene{
  /** The ground a camera cannot be under (the stones' tops with it). */
  ground(x:number,z:number):number;
  /** Upright things that hide the view: the ruins' columns. */
  readonly columns:readonly Solid[];
}
export const VIEW_CLEARANCE={overGround:.28,aroundColumn:.35,fromBody:.55,stepMeters:.12,
  /** How steeply it looks down over an edge, and how finely that is found (deg). */
  overDeg:72,searchDeg:4,searchTo:.25};
const RAD=Math.PI/180;
/** Owner (25 Dec, "falling from the cliff felt like a teleport"): ground
 * between the two (the edge a fighter has just gone over) is looked over: the
 * boom keeps its length and rises only as far as it must, so the view follows
 * the fall. Pulled in along its line instead, it jumped 5 m in one frame. */
function overGround(from:THREE.Vector3,camera:THREE.Vector3,scene:ViewScene,c:typeof VIEW_CLEARANCE):void{
  const dx=camera.x-from.x,dy=camera.y-from.y,dz=camera.z-from.z,flat=Math.hypot(dx,dz),length=Math.hypot(flat,dy);
  if(flat<1e-3)return;
  const n=Math.max(1,Math.ceil(length/c.stepMeters)),ux=dx/flat,uz=dz/flat;
  const clear=(up:number)=>{
    const out=Math.cos(up)*length,rise=Math.sin(up)*length;
    for(let i=1;i<=n;i++){const k=i/n*out;if(from.y+rise*i/n<scene.ground(from.x+ux*k,from.z+uz*k)+c.overGround)return false;}
    return true;
  };
  let low=Math.atan2(dy,flat);
  if(clear(low))return;
  const most=c.overDeg*RAD;
  let up=low;
  while(up<most&&!clear(up)){low=up;up+=c.searchDeg*RAD;}
  if(up>=most)up=most;
  else while(up-low>c.searchTo*RAD){const mid=(up+low)/2;if(clear(mid))up=mid;else low=mid;}
  if(up<=Math.atan2(dy,flat))return;
  camera.set(from.x+ux*Math.cos(up)*length,from.y+Math.sin(up)*length,from.z+uz*Math.cos(up)*length);
}
/** Owner (25 Dec, "black screen for a few frames"): the camera stays on the
 * fighter's side of whatever stands between them: over the ground, and what
 * it cannot look over it is drawn in from along its line to `from` (the
 * fighter it follows), at once; it eases back out by the caller's motion. */
export function clearView(from:THREE.Vector3,camera:THREE.Vector3,scene:ViewScene,c=VIEW_CLEARANCE):THREE.Vector3{
  overGround(from,camera,scene,c);
  const line=camera.clone().sub(from),n=Math.max(1,Math.ceil(line.length()/c.stepMeters)),p=new THREE.Vector3();
  const blocked=()=>p.y<scene.ground(p.x,p.z)+c.overGround||
    scene.columns.some(s=>p.y<s.top+c.aroundColumn&&Math.hypot(p.x-s.x,p.z-s.z)<s.radius+c.aroundColumn);
  for(let i=1;i<=n;i++){
    p.copy(from).addScaledVector(line,i/n);
    if(blocked())return camera.copy(from).addScaledVector(line,(i-1)/n);
  }
  return camera;
}
/** Never inside a fighter: out to the side it is on. */
export function clearBody(body:THREE.Vector3,height:number,camera:THREE.Vector3,c=VIEW_CLEARANCE):void{
  const x=camera.x-body.x,z=camera.z-body.z,d=Math.hypot(x,z);
  if(d>=c.fromBody||camera.y>body.y+height+.2)return;
  const k=d>1e-4?c.fromBody/d:0;
  camera.x=k?body.x+x*k:body.x+c.fromBody;camera.z=k?body.z+z*k:body.z;
}
