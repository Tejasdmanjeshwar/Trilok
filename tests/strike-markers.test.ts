import {expect,it} from "vitest";
import {Vector3} from "three";
import {LAB_CHARGES,LAB_CLIPS,LAB_MOTIONS,LAB_THRUSTS,labClipLength,labMotionPool,type LabFamily} from "../apps/web/src/actors/SkinnedWarriorMotions";
import {LAB_REACH_WINDOW_OFFSETS} from "../apps/web/src/actors/LabBladeReach";
import {longAxis} from "../apps/web/src/actors/LabBladeReach";
import {propFrame} from "../apps/web/src/studio/PropCollisionShapes";
import type {MeleePropId} from "../apps/web/src/studio/StudioMeleeProps";
import {buildLoadout,disposeLoadout,loadClip,playFrame} from "./studio-held-4c-harness";

/** A blow is judged, and its distance planned, by its strike's time. A
 * strike marked while the weapon is still behind the shoulder walks the
 * fighter into the target and calls the cut that follows a miss. */
const FRAME=1/80;
/** The weapon's outer half about a strike: whether it crosses a body ahead
 * (in its width, knee to head height), and how fast its tip moves (m/s). */
function crossings(id:string,weapon:MeleePropId,strike:number,family:LabFamily){
  const loadout=buildLoadout(weapon,"right",family==="shield"?"round":"none");
  try{
    const clip=loadClip("assets/animations/library/"+LAB_CLIPS[id]!.file+".clip.json");
    const object=loadout.weapon!.object,[base,tip]=longAxis(object),out:{ms:number;ahead:number;mps:number}[]=[];
    let last:Vector3|undefined;
    for(let ms=-250;ms<=250;ms+=FRAME*1000){
      playFrame(clip,loadout,Math.max(0,strike+ms/1000));
      const {matrix}=propFrame(object),a=base.clone().applyMatrix4(matrix),b=tip.clone().applyMatrix4(matrix);
      let ahead=0;
      for(let k=8;k<=20;k++){
        const p=a.clone().lerp(b,k/20);
        if(Math.abs(p.x)<.25&&p.y>.35&&p.y<2.05)ahead=Math.max(ahead,p.z);
      }
      out.push({ms,ahead,mps:last?b.distanceTo(last)/FRAME:0});
      last=b;
    }
    return out;
  }finally{disposeLoadout(loadout);}
}
const cases=(["one-hand","shield","two-hand"] as LabFamily[]).flatMap(family=>{
  const weapons:MeleePropId[]=family==="two-hand"?["greatsword","gada"]:["sword"];
  return weapons.flatMap(weapon=>{
    const clips=new Map<string,readonly number[]>();
    const sources=[...LAB_MOTIONS.filter(m=>/melee|attack|windup|riposte/.test(m)).flatMap(m=>labMotionPool(family,m,weapon)),...LAB_CHARGES[family],...(LAB_THRUSTS[weapon]??[])];
    for(const s of sources)for(const c of s.clips)if(!LAB_CLIPS[c.id]!.mirrorOf)
      clips.set(c.id,(c.strikes??[]).filter(t=>t<=labClipLength(c)));
    return [...clips].flatMap(([id,strikes])=>strikes.map(t=>({family,weapon,id,t})));
  });
});
it.each(cases)("$weapon ($family) $id: the weapon cuts through a body ahead at $t s",({family,weapon,id,t})=>{
  const early=-Math.max(...LAB_REACH_WINDOW_OFFSETS)*1000,late=-Math.min(...LAB_REACH_WINDOW_OFFSETS)*1000;
  const cuts=crossings(id,weapon,t,family).filter(c=>c.ahead>.6&&c.mps>7);
  const near=cuts.filter(c=>c.ms>=early&&c.ms<=late);
  expect(near.length,"cuts at "+cuts.map(c=>Math.round(c.ms)).join()).toBeGreaterThan(0);
  // The planned moment is in the cut itself, not beside it.
  expect(Math.min(...near.map(c=>Math.abs(c.ms)))).toBeLessThanOrEqual(30);
});
