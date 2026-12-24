import {sampleTrajectory,type ProjectileTrajectory,type Vector3} from "@trilok/combat";
import type {SlopeGround} from "../movement/Slope";

/** An arrow's flight is looked at this often (m): a stone is never stepped over. */
const STEP_METERS=.1;
/**
 * Where a flight first meets the ground, or what stands on it (`ground` has
 * the stones' tops, so inside a stone is under it), from one tick to
 * another. The hit test and the arrow drawn both ask this, so what stops
 * the one stops the other.
 */
export function firstGroundContact(path:ProjectileTrajectory,from:number,to:number,ground:SlopeGround):{tick:number;point:Vector3}|null{
  const under=(tick:number)=>{const p=sampleTrajectory(path,tick).position;return p.y<=ground.height(p.x,p.z);};
  const v=sampleTrajectory(path,from).velocity;
  // (Faster by the end: gravity over a long flight.)
  const speed=Math.max(1,Math.hypot(v.x,v.y,v.z)+9.81*Math.max(0,to-from)/1000);
  const steps=Math.max(1,Math.ceil((to-from)/1000*speed/STEP_METERS));
  let clear=from;
  for(let i=0;i<=steps;i++){
    let tick=from+(to-from)*i/steps;
    if(!under(tick)){clear=tick;continue;}
    for(let k=0;k<12;k++){const mid=(clear+tick)/2;if(under(mid))tick=mid;else clear=mid;}
    return {tick,point:sampleTrajectory(path,tick).position};
  }
  return null;
}
