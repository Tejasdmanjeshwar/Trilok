import * as THREE from "three";
import type {Solid} from "../movement/CollideAndSlide";

/** What can come between the camera and the fight. */
export interface ViewScene{
  /** The ground a camera cannot be under (the stones' tops with it). */
  ground(x:number,z:number):number;
  /** Upright things that hide the view: the ruins' columns. */
  readonly columns:readonly Solid[];
}
export const VIEW_CLEARANCE={overGround:.28,aroundColumn:.35,fromBody:.55,stepMeters:.12};
/** Owner (25 Dec, "black screen for a few frames"): the camera stays on the
 * fighter's side of whatever stands between them. `camera` is drawn in along
 * its line to `from` (the fighter it follows), at once; it eases back out by
 * the caller's own motion. */
export function clearView(from:THREE.Vector3,camera:THREE.Vector3,scene:ViewScene,c=VIEW_CLEARANCE):THREE.Vector3{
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
