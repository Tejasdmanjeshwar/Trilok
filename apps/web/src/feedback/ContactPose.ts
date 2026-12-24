import type {Object3D} from "three";
import {DrawPose} from "../core/DrawPose";

export function holdMs(weapon:string,guard:boolean,heavy:boolean){
  if(weapon==="bow")return guard?32:0;
  if(weapon==="kick")return 0;
  if(weapon==="sword")return guard?46:heavy?62:38;
  if(weapon==="hand-axe")return guard?48:heavy?76:52;
  return guard?65:heavy?100:76;
}

/** Capture only arm chains and held props. Blend back during the last third.
 * DrawPose swaps local matrices for submission, never the simulation channels. */
export class ContactPose {
  private readonly roots:Object3D[]=[];
  private readonly pose=new DrawPose(this.roots);
  private begin=-Infinity;
  private duration=0;
  private drawn=false;
  request(now:number,ms:number,roots:()=>Object3D[]){
    if(ms<=0||now<this.begin+this.duration)return;
    this.begin=now;this.duration=Math.min(100,ms);
    this.roots.length=0;
    const targets=roots();
    for(const o of new Set(targets)){
      let p=o.parent;
      while(p&&!targets.includes(p))p=p.parent;
      if(!p)this.roots.push(o);
    }
    this.pose.capture();
  }
  apply(now:number){
    if(!this.pose.active)return;
    const age=(now-this.begin)/this.duration;
    if(age>=1){this.clear();return;}
    const t=Math.max(0,3*age-2);
    this.drawn=true;
    this.pose.apply(t*t*(3-2*t));
  }
  restore(){if(this.drawn)this.pose.restore();this.drawn=false;}
  clear(){this.restore();this.pose.clear();this.roots.length=0;this.begin=-Infinity;}
}
