import {it,expect} from "vitest";
import {Box3,Matrix4,Vector3} from "three";
import {DEFAULT_COMBAT_CATALOG as rules} from "../packages/combat/src/encounter-catalog";
import {LAB_BLOCKS,LAB_CLIPS,LAB_MOTIONS,labMotionPool,labClipLength,type LabFamily} from "../apps/web/src/actors/SkinnedWarriorMotions";
import {LAB_REACH_WINDOW_OFFSETS as offsets,longAxis,windowReach,stopAtReach,estimatedStop} from "../apps/web/src/actors/LabBladeReach";
import {classifyStrikePath} from "../apps/web/src/actors/StrikeLine";
import {propFrame,measureProps,type PropFrame} from "../apps/web/src/studio/PropCollisionShapes";
import {MELEE_PROP_IDS,MELEE_PROPS,StudioMeleePropPreview} from "../apps/web/src/studio/StudioMeleeProps";
import {buildLoadout,disposeLoadout,human,model,pose,loadClip,playFrame} from "./studio-held-4c-harness";

/** Posed once per marker, then crossed in memory. No duel, IK correction,
 * movement simulation or rule outcome. Right-hand reference body, +Z forward. */
it("compares every Lab melee strike marker with every parry and block at impact",()=>{
  const bounds=new Box3().setFromObject(human.mesh,true),height=bounds.max.y-bounds.min.y;
  const reach=rules.attacks.slash!.reachMeters,timing=rules.timings.melee_parry!;
  const clip=(id:string)=>loadClip("assets/animations/library/"+LAB_CLIPS[id]!.file+".clip.json");
  const attacks:{key:string;line:string;stop:number;weapon:PropFrame}[]=[];
  const guards:{key:string;frame:PropFrame}[]=[];
  const families:LabFamily[]=["one-hand","dual","shield","two-hand"];
  const ids=new Set<string>();
  for(const family of families){
    const weapons=MELEE_PROP_IDS.filter(id=>MELEE_PROPS[id].twoHanded===(family==="two-hand"));
    for(const weapon of weapons){
      const l=buildLoadout(weapon,"right",family==="shield"?"round":"none");
      const off=family==="dual"?new StudioMeleePropPreview(model,weapon,"left",pose.animationFrames,{twoHands:false}):undefined;
      try{
        const main=l.weapon!.object,[base,tip]=longAxis(main);
        const length=new Box3().setFromObject(main).getSize(new Vector3());
        const fallback=estimatedStop(height,Math.max(length.x,length.y,length.z),reach);
        const strikes=new Map<string,readonly number[]>();
        for(const motion of LAB_MOTIONS)for(const source of labMotionPool(family,motion,weapon)){
          for(const ref of source.clips){
            const times=ref.strikes?.filter(t=>t<=labClipLength(ref));
            if(times?.length)strikes.set(ref.id,times);
          }
        }
        expect(strikes.size).toBeGreaterThan(0);
        for(const [id,times] of strikes){
          const animation=clip(id);
          ids.add(id);
          const frames=times.map(t=>offsets.map(o=>{
            playFrame(animation,l,Math.max(0,t-o));
            const f=propFrame(main);
            off?.update();
            return {base:base.clone().applyMatrix4(f.matrix),tip:tip.clone().applyMatrix4(f.matrix),
              main:f,other:off?propFrame(off.object):undefined};
          }));
          const measured=windowReach(frames.flat(),height);
          const stop=measured===null?fallback:stopAtReach(measured,reach);
          frames.forEach((path,i)=>{
            const marker=path[offsets.indexOf(0)]!;
            const active=marker.other&&marker.other.matrix.elements[14]!>marker.main.matrix.elements[14]!?
              marker.other:marker.main;
            const points=path.slice().reverse().map(x=>tip.clone().applyMatrix4(
              active===marker.main?x.main.matrix:x.other!.matrix));
            const line=classifyStrikePath(points,points[offsets.length-1-offsets.indexOf(0)]!,times[i]!).kind;
            attacks.push({key:[family,weapon,id,i].join("/"),line,stop,weapon:active});
          });
        }
        const parries=labMotionPool(family,"parry",weapon).map(s=>({id:s.clips[0]!.id,
          mode:"parry",t:(s.startSeconds??0)+timing.goodTicks/1000}));
        const blocks=LAB_BLOCKS[family].map(id=>({id,mode:"block",t:(timing.earlyTicks+timing.goodTicks)/2000}));
        for(const {id,mode,t} of [...parries,...blocks]){
          const animation=clip(id);
          playFrame(animation,l,Math.min(t,animation.durationSeconds));
          off?.update();
          const targets=l.shield?[l.shield.object]:off?[main,off.object]:[main];
          for(const [side,target] of targets.entries()){
            guards.push({key:[family,weapon,mode,id,side].join("/"),frame:propFrame(target)});
          }
        }
      }finally{off?.dispose();disposeLoadout(l);}
    }
  }
  const rows=attacks.flatMap(a=>guards.map(g=>{
    const facing=new Matrix4().makeRotationY(Math.PI).setPosition(0,0,a.stop);
    const hit=measureProps(a.weapon,{...g.frame,matrix:facing.multiply(g.frame.matrix)},0)!;
    return {attack:a.key,defence:g.key,line:a.line,stop:a.stop,hit:hit.touching,
      gap:Math.max(0,hit.gapMeters),move:hit.moveB.toArray()};
  }));
  // Lock coverage of the current pools while allowing new clips and kits.
  expect(ids.size).toBeGreaterThanOrEqual(30);
  expect(new Set(guards.map(g=>g.key)).size).toBeGreaterThanOrEqual(52);
  expect(new Set(attacks.map(a=>a.key)).size).toBeGreaterThanOrEqual(246);
  expect(rows.length).toBe(attacks.length*guards.length);
  expect(rows.every(r=>Number.isFinite(r.gap)&&Math.abs(Math.hypot(...r.move)-r.gap)<1e-7)).toBe(true);
  expect(rows.some(r=>r.hit)).toBe(true);
  expect(rows.some(r=>!r.hit)).toBe(true);
  const misses=rows.filter(r=>!r.hit).map(r=>r.gap).sort((a,b)=>a-b);
  const summary={clips:ids.size,markers:attacks.length,guards:guards.length,pairs:rows.length,
    crossing:rows.length-misses.length,medianMiss:misses[Math.ceil(misses.length*.5)-1],p90Miss:misses[Math.ceil(misses.length*.9)-1]};
  console.log("Marker contact",summary);
  if(process.env.TRILOK_CONTACT_REPORT){
    for(const g of guards){
      const hits=rows.filter(r=>r.defence===g.key&&r.hit);
      console.log(g.key,hits.length,[...new Set(hits.map(r=>r.line))].join(","));
    }
    if(process.env.TRILOK_CONTACT_REPORT==="pairs")console.log(JSON.stringify(rows));
  }
},30_000);
