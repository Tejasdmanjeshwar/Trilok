import * as THREE from "three";
import type {Capsule} from "../studio/PropCollisionShapes";

/** Use the same striking segment as the live sweep. The pose solver
 * supplies a world matrix before the actor root is taken back out. */
export function posedHead(head:Capsule,world:THREE.Matrix4,root:THREE.Object3D){
  const point=root.worldToLocal(head.a.clone().applyMatrix4(world));
  const tip=head.a.equals(head.b)?point:root.worldToLocal(head.b.clone().applyMatrix4(world));
  return {base:point,tip,radius:head.r};
}

/** Among clips with the correct hit count, prefer a reachable swing
 * before comparing timing. Keep the original pool for rejection reporting. */
export function reachableSwings<T extends {reachMeters:number|null;strikeMs?:number;line?:string|null}>(
  matching:readonly T[],minReach:number,range:readonly [number,number]|null,bluntSlash=false
):readonly T[]{
  const reachable=matching.filter(c=>c.reachMeters!==null&&c.reachMeters>=minReach);
  // A thrust can put the hands and haft ahead of the striking face.
  // Prefer a head-led arc for blunt slashes when one reaches the target.
  const arcs=bluntSlash?reachable.filter(c=>c.line==="sweep"||c.line==="overhead"):undefined;
  const candidates=arcs?.length?arcs:reachable.length?reachable:matching;
  if(!range)return candidates;
  const [lo,hi]=range;
  const off=(c:T)=>c.strikeMs===undefined?0:Math.max(0,lo-c.strikeMs,c.strikeMs-hi);
  const best=Math.min(...candidates.map(off));
  return candidates.filter(c=>off(c)===best);
}

/** A melee fighter stops this far inside its weapon's measured reach (m),
 * so the blade meets the front of the body, and never closer than this. */
export const LAB_CONTACT_DEPTH_METERS=.1;
/** Phase 3: a strike's reach is measured against a body this wide (m,
 * about a torso's radius): the farthest separation at which the blade
 * still meets it. A blade beside the body never does (a reach taken from a
 * blade 0.4 m to the side left the blow 0.21 m clear of the body). */
const LAB_BODY_RADIUS_METERS=.22;
/** The nearest a strike plans to stop (m): bodies keep apart by their own
 * size (BODY_COLLISION in the movement controller), so this is only a
 * floor (the 0.75 m clip floor kept a short fighter out of its reach). */
const LAB_MIN_STOP_METERS=.55;
/** Moments around each strike its reach is measured at (s): the blow's
 * contact window before it (DEFAULT_MELEE_EXECUTION.contactWindowTicks,
 * 75 ms) and most of its grace after it (contactLateTicks). */
export const LAB_REACH_WINDOW_OFFSETS=[-.05,-.025,0,.025,.05,.075];

/** Shared by the Lab and offline contact measurements on the neutral body. */
export function stopAtReach(measuredReach:number,reachMeters:number):number{
  return Math.max(LAB_MIN_STOP_METERS,Math.min(reachMeters,measuredReach+LAB_CONTACT_DEPTH_METERS));
}
export function windowReach(blades:readonly {base:THREE.Vector3;tip:THREE.Vector3}[],heightMeters:number):number|null{
  const W=LAB_REACH_WINDOW_OFFSETS;
  const local=new THREE.Vector3();
  let nearest=Infinity;
  const R=LAB_BODY_RADIUS_METERS;
  for(let g=0;g<blades.length;g+=W.length){
    let reach=-Infinity,any=-Infinity;
    for(const {base,tip} of blades.slice(g,g+W.length)){
      for(let i=0;i<=12;i++){
        local.lerpVectors(base,tip,i/12);
        if(local.y<heightMeters*.15||local.y>heightMeters*1.05)continue;
        // Old measure, a last resort: the farthest point within the band.
        if(Math.abs(local.x)<=.45)any=Math.max(any,local.z);
        // A body (radius R) centred on the line ahead: a point off the line
        // reaches it that much less far (0 on the line, R at its edge).
        if(Math.abs(local.x)<R)reach=Math.max(reach,local.z+Math.sqrt(R*R-local.x*local.x)-R);
      }
    }
    nearest=Math.min(nearest,reach>-Infinity?reach:any>-Infinity?any:-Infinity);
  }
  return blades.length&&Number.isFinite(nearest)?nearest:null;
}

/** A prop's long axis in its own frame: its local bounding box (all mesh
 * vertices), the two ends of the longest side through the box centre. */
export function longAxis(object:THREE.Object3D):[THREE.Vector3,THREE.Vector3]{
  object.updateWorldMatrix(true,true);
  const toLocal=object.matrixWorld.clone().invert();
  const box=new THREE.Box3(),v=new THREE.Vector3();
  object.traverse(o=>{
    if(!(o instanceof THREE.Mesh))return;
    const position=o.geometry.getAttribute("position");
    const m=toLocal.clone().multiply(o.matrixWorld);
    for(let i=0;i<position.count;i++)box.expandByPoint(v.fromBufferAttribute(position,i).applyMatrix4(m));
  });
  const size=box.getSize(new THREE.Vector3()),center=box.getCenter(new THREE.Vector3());
  const axis=size.x>=size.y&&size.x>=size.z?new THREE.Vector3(size.x/2,0,0):
    size.y>=size.z?new THREE.Vector3(0,size.y/2,0):new THREE.Vector3(0,0,size.z/2);
  return [center.clone().sub(axis),center.clone().add(axis)];
}

/** Standard skinned stop when no marker enters the body band. */
export function estimatedStop(height:number,length:number,reach:number,legacy=false):number{
  return Math.max(1,Math.min(reach,height*.38+length*.85+(legacy?.15:0)));
}
