import {Vector3 as V} from "three";
import type {BodySphere} from "@trilok/combat";
import {propFrame} from "../studio/PropCollisionShapes";
import {weaponParts} from "./WeaponSurfaces";
import type {SkinnedWarrior} from "../actors/SkinnedWarrior";

/**
 * Owner (25 Dec: bodies clip through the cliff's walls): the movement
 * controller keeps the body's middle off a wall; this keeps the rest of it
 * out. The trunk and head move the whole body away, an arm or a leg bends,
 * a held weapon is turned aside. Walls are the ground's own height, so a
 * cliff and a stone are the same to it.
 */
export const WALL_CONTACT={
  /** Ground this far (m) over the feet is a wall if it stands this steep:
   * it drops by `sheer` (m) within `face` (m). */
  over:.35,sheer:.3,face:.12,
  /** Looked for a way out this far (m), in these steps. */
  reach:.9,step:.06,
  /** The body is moved out no faster than this (m/s). */
  mps:3,
  /** Walls are looked for this far round the body (m): a blade's reach. */
  near:1.6,
};
export interface WallGround{height(x:number,z:number):number}
const LOOKS=Array.from({length:12},(_,i)=>({x:Math.cos(i*Math.PI/6),z:Math.sin(i*Math.PI/6)}));
/** Is there a wall round here at all? */
export function wallNear(x:number,z:number,feet:number,ground:WallGround,c=WALL_CONTACT):boolean{
  for(const r of [c.near/3,c.near*2/3,c.near])for(const l of LOOKS)
    if(ground.height(x+l.x*r,z+l.z*r)>feet+c.over)return true;
  return false;
}
/** The shortest level way that brings a ball out of a wall (null: it is
 * clear, or stands over the wall's top). */
export function outOfWall(at:V,radius:number,feet:number,ground:WallGround,c=WALL_CONTACT):V|null{
  const inWall=(x:number,z:number)=>{const h=ground.height(x,z);return h>feet+c.over&&h>at.y;};
  const inside=inWall(at.x,at.z);
  let nx=0,nz=0,met=inside;
  for(const l of LOOKS)if(inWall(at.x+l.x*radius,at.z+l.z*radius)){nx-=l.x;nz-=l.z;met=true;}
  if(!met)return null;
  // The way out: away from what is solid round it; from deep inside, the
  // nearest open ground.
  let away=Math.hypot(nx,nz);
  if(inside&&away<.5){
    let best=Infinity;
    for(const l of LOOKS)for(let d=radius;d<Math.min(best,c.reach);d+=c.step)if(!inWall(at.x+l.x*d,at.z+l.z*d)){best=d;nx=l.x;nz=l.z;break;}
    if(best===Infinity)return null;
    away=1;
  }
  if(away<1e-6)return null;
  nx/=away;nz/=away;
  // Its far side is clear once the ball is out.
  const clear=(t:number)=>!inWall(at.x+nx*(t-radius),at.z+nz*(t-radius))&&!inWall(at.x+nx*t,at.z+nz*t);
  let hi=c.step;
  while(hi<c.reach&&!clear(hi))hi+=c.step;
  if(hi>=c.reach)return null;
  let lo=hi-c.step;
  for(let i=0;i<5;i++){const m=(lo+hi)/2;if(clear(m))hi=m;else lo=m;}
  // A steep hillside is not a wall.
  const fx=at.x+nx*(hi-radius),fz=at.z+nz*(hi-radius);
  if(ground.height(fx-nx*c.face,fz-nz*c.face)-ground.height(fx+nx*c.face,fz+nz*c.face)<c.sheer)return null;
  return new V(nx*hi,0,nz*hi);
}
const limb=(region:string)=>region.endsWith("_arm")||region.endsWith("_leg");
/** The trunk's way out (m, level): its deepest part decides. */
export function trunkOut(body:readonly BodySphere[],feet:number,ground:WallGround):V|null{
  const total=new V(),at=new V();
  for(let pass=0;pass<2;pass++){
    let worst:V|null=null;
    for(const s of body){
      if(limb(s.regionId))continue;
      const out=outOfWall(at.fromArray(s.center).add(total),s.radius,feet,ground);
      if(out&&(!worst||out.lengthSq()>worst.lengthSq()))worst=out;
    }
    if(!worst)break;
    total.add(worst);
  }
  return total.lengthSq()>1e-8?total:null;
}
/** What it did, for the review and the log. */
export interface WallStats{bodyMm:number;limbs:number;props:number}
/** One fighter clear of the walls, after its pose: `push` moves its root. */
export function clearWalls(who:SkinnedWarrior,ground:WallGround,seconds:number,push:(by:V)=>void):WallStats|null{
  const feet=who.root.position.y;
  if(!wallNear(who.root.position.x,who.root.position.z,feet,ground))return null;
  const stats:WallStats={bodyMm:0,limbs:0,props:0};
  let body=who.contactBody(),room=WALL_CONTACT.mps*seconds;
  if(!body.length)return null;
  const move=(out:V)=>{
    out.clampLength(0,room);
    room-=out.length();
    stats.bodyMm+=Math.round(out.length()*1000);
    push(out);
    body=who.contactBody();
  };
  const out=trunkOut(body,feet,ground);
  if(out)move(out);
  const at=new V(),left=new V();
  for(const region of ["left_arm","right_arm","left_leg","right_leg"] as const)for(let pass=0;pass<4;pass++){
    let worst:V|null=null,from=new V();
    for(const s of body){
      if(s.regionId!==region)continue;
      const by=outOfWall(at.fromArray(s.center),s.radius,feet,ground);
      if(by&&(!worst||by.lengthSq()>worst.lengthSq())){worst=by;from=at.clone();}
    }
    if(!worst||worst.lengthSq()<1e-6)break;
    // Bent as far as it goes: the body gives way for the rest.
    if(pass===3){if(worst.lengthSq()>left.lengthSq())left.copy(worst);break;}
    if(!who.steerLimb(region,from,from.clone().add(worst)))break;
    stats.limbs++;
    body=who.contactBody();
  }
  if(left.length()>.02&&room>1e-4)move(left);
  for(const object of who.contactProps())for(let pass=0;pass<2;pass++){
    let worst:V|null=null,from=new V();
    const prop=propFrame(object);
    for(const {shape} of weaponParts(prop))for(const end of [shape.a,shape.b]){
      const p=end.clone().applyMatrix4(prop.matrix),by=outOfWall(p,shape.r,feet,ground);
      if(by&&(!worst||by.lengthSq()>worst.lengthSq())){worst=by;from=p;}
    }
    if(!worst||!who.steerContact(object,from,from.clone().add(worst)))break;
    stats.props++;
  }
  return stats;
}
