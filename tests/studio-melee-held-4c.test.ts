import {describe,expect,it} from "vitest";
import {readFileSync,readdirSync} from "node:fs";
import * as THREE from "three";
import type {MeleeHolderInfo} from "../apps/web/src/studio/StudioMeleeHolder";
import {equipmentForLoadout,loadoutForEquipment,resolveHeld} from "../apps/web/src/studio/StudioHeldResolution";
import {buildLoadout,disposeLoadout,fitHolderFor,fitShield,fitWeapon,loadClip,objectSamplePoints,
  playFrame,playHolderFrame,shieldDepth,weaponDepth,weaponPoints} from "./studio-held-4c-harness";

/**
 * C6.6 batch 4c: one weapon system per kind of motion, the fist on the handle
 * through draw and sheathe, and the shield and weapon kept off the body in
 * full-body clips. Measured on the skinned body with the Studio's own frame
 * order (tests/studio-held-4c-harness.ts).
 */
type Manifest={entries:{id:string;events:{kind:string;at:number}[];
  holder?:{bone:"chest"|"pelvis";direction:"take"|"put"}}[]};
const PACKS="assets/animations/library/mixamo-packs/";
const manifest=(pack:string)=>JSON.parse(readFileSync(PACKS+pack+"/manifest.json","utf8")) as Manifest;
const HOLDER_CLIPS=["greatsword","sword-shield","axe"].flatMap(pack=>manifest(pack).entries.filter(e=>e.holder)
  .map(e=>({pack,id:e.id,info:{bone:e.holder!.bone,direction:e.holder!.direction,
    swapAt:e.events.find(x=>x.kind==="swap")!.at} as MeleeHolderInfo})));
const NATIVE={greatsword:"greatsword","sword-shield":"sword",axe:"hand-axe"} as const;
const packClip=(pack:string,id:string)=>loadClip(PACKS+pack+"/"+id+".clip.json");
const packIds=(pack:string)=>readdirSync(PACKS+pack).filter(n=>n.endsWith(".clip.json"))
  .map(n=>n.replace(/\.clip\.json$/,"")).filter(id=>!/draw|sheathe|equip|disarm/.test(id));

describe("C6.6 batch 4c: the same weapon, the same system",()=>{
  it("plays the C5 sword, greatsword and sword and shield as melee loadouts in full-body clips",()=>{
    expect(loadoutForEquipment("sword-shield-right","round")).toEqual({weapon:"sword",hand:"right",shield:"round"});
    expect(loadoutForEquipment("sword-shield-left","strapped")).toEqual({weapon:"sword",hand:"left",shield:"heater"});
    expect(loadoutForEquipment("right","round")).toEqual({weapon:"sword",hand:"right",shield:"none"});
    expect(loadoutForEquipment("longsword-left","round")).toEqual({weapon:"greatsword",hand:"left",shield:"none"});
    for(const c5 of ["staff-right","bow-left","throwing-right","none"] as const)
      expect(loadoutForEquipment(c5,"round")).toBeUndefined();
  });
  it("poses those loadouts with the C5 grips outside full-body clips, and round-trips",()=>{
    expect(equipmentForLoadout({weapon:"sword",hand:"right",shield:"heater"}))
      .toEqual({equipment:"sword-shield-right",shieldType:"strapped"});
    expect(equipmentForLoadout({weapon:"greatsword",hand:"right",shield:"none"}))
      .toEqual({equipment:"longsword-right",shieldType:"round"});
    expect(equipmentForLoadout({weapon:"battle-axe",hand:"right",shield:"none"})).toBeUndefined();
    expect(equipmentForLoadout({weapon:"hand-axe",hand:"left",shield:"round"})).toBeUndefined();
    for(const c5 of ["right","left","longsword-right","longsword-left","sword-shield-right","sword-shield-left"] as const)
      for(const shieldType of ["round","strapped"] as const){
        const clip=resolveHeld({equipment:c5,loadout:undefined,shieldType},true);
        expect(clip.equipment).toBe("none");
        const back=resolveHeld({equipment:"none",loadout:clip.loadout,shieldType},false);
        expect(back.equipment).toBe(c5);
        if(c5.startsWith("sword-shield"))expect(back.shieldType).toBe(shieldType);
      }
    // A choice with no counterpart stays itself everywhere.
    expect(resolveHeld({equipment:"staff-right",loadout:undefined,shieldType:"round"},true).equipment).toBe("staff-right");
    const axe={weapon:"battle-axe",hand:"right",shield:"none"} as const;
    expect(resolveHeld({equipment:"none",loadout:axe,shieldType:"round"},false).loadout).toEqual(axe);
  });
});

describe("C6.6 batch 4c: the fist holds the handle through draw and sheathe",()=>{
  it.each(HOLDER_CLIPS.map(c=>[c.id,c]))("%s: the main fist is on the handle whenever it holds it",(_id,c)=>{
    const {pack,id,info}=c as typeof HOLDER_CLIPS[number];
    const l=buildLoadout(NATIVE[pack as keyof typeof NATIVE],"right","none");
    try{
      const clip=packClip(pack,id);
      fitHolderFor(clip,l,info);
      const D=clip.durationSeconds,n=Math.max(2,Math.round(D*60));
      // Every 1/60 s, and the swap itself (the hand-over at the holder).
      const times=[...Array.from({length:n+1},(_,i)=>D*i/n),info.swapAt*D];
      const pts=weaponPoints(l);
      let fist=0,degrees=0,depth=0,held=0;
      for(const t of times){
        playHolderFrame(clip,l,info,t);
        const p=l.weapon!;
        if(!p.phase.body||(p.phase.grab??0)>=.999)held++;
        fist=Math.max(fist,p.residual.main.meters);degrees=Math.max(degrees,p.residual.main.degrees);
        depth=Math.max(depth,weaponDepth(l,pts));
      }
      expect(held,id).toBeGreaterThan(0);
      expect(fist,id+" fist off the handle (m)").toBeLessThan(.001);
      expect(degrees,id+" fist turned off the handle (°)").toBeLessThan(1);
      expect(depth,id+" weapon inside the body (m)").toBeLessThan(.001);
    }finally{disposeLoadout(l);}
  },120_000);
  it("closes the greatsword draw 1 fist on the resting handle at its end (owner's 0.47 s frame)",()=>{
    const c=HOLDER_CLIPS.find(x=>x.id==="greatsword-draw-1")!;
    const l=buildLoadout("greatsword","right","none");
    try{
      const clip=packClip(c.pack,c.id);
      fitHolderFor(clip,l,c.info);
      const D=clip.durationSeconds,p=l.weapon!;
      // Just before the swap the hand has closed on the resting handle; at
      // the swap (the clip's end) it holds it.
      playHolderFrame(clip,l,c.info,D-1/240);
      expect(p.phase.body).toBe(true);
      expect(p.phase.grab).toBeGreaterThan(.99);
      playHolderFrame(clip,l,c.info,D);
      // The swap is the clip's end (on the body with the fist closed, or
      // just taken: either way the fist is on the handle).
      expect(p.phase.body?(p.phase.grab??0)>=.999:true).toBe(true);
      expect(p.residual.main.meters).toBeLessThan(.001);
      expect(p.residual.main.degrees).toBeLessThan(1);
      // And the weapon is where it rested: the swap is no jump.
      const rest=p.rest!.bone.matrixWorld.clone().multiply(p.rest!.local);
      const at=(m:THREE.Matrix4)=>new THREE.Vector3(0,.5,0).applyMatrix4(m);
      expect(at(p.object.matrix).distanceTo(at(rest))).toBeLessThan(.002);
    }finally{disposeLoadout(l);}
  },120_000);
});

describe("C6.6 batch 4c: shields off the body in full-body clips",()=>{
  // Every sword and shield clip with each shield on each arm; the shield arm
  // follows the clip and turns at the shoulder only where it must.
  const combos=[["heater","right"],["round","left"]] as const;
  it.each(combos.map(c=>[c[0]+" shield, sword in the "+c[1]+" hand",c]))("%s",(_n,combo)=>{
    const [shield,hand]=combo as typeof combos[number];
    const l=buildLoadout("sword",hand,shield);
    const pts=objectSamplePoints(l.shield!.object,96);
    const left:string[]=[];
    try{
      for(const id of [...packIds("sword-shield"),"sword-shield-draw-1","sword-shield-sheathe-1"]){
        const clip=packClip("sword-shield",id);
        fitShield(clip,l);
        const D=clip.durationSeconds,n=Math.max(2,Math.round(D*30));
        let worst=0,at=0;
        for(let i=0;i<=n;i++){
          const t=D*i/n;playFrame(clip,l,t);
          const d=shieldDepth(l,pts);if(d>worst){worst=d;at=t/D;}
        }
        if(worst>=.001)left.push(id+" "+(worst*1000).toFixed(1)+" mm at "+at.toFixed(2));
      }
      console.log("C6.6 4c shield",shield,hand,JSON.stringify(left));
      expect(left).toEqual([]);
    }finally{disposeLoadout(l);}
  },900_000);
});

describe("C6.6 batch 4c: weapons off the body in full-body clips",()=>{
  // Each pack's own weapon over its clips (not draw and sheathe): the wrist
  // turns the fist and weapon clear where the clip takes it into the body.
  it.each((["sword-shield","greatsword","axe"] as const).map(p=>[p]))("%s pack with its own weapon",(pack)=>{
    const l=buildLoadout(NATIVE[pack as keyof typeof NATIVE],"right","none");
    const pts=weaponPoints(l);
    const left:string[]=[];
    try{
      for(const id of packIds(pack as string)){
        const clip=packClip(pack as string,id);
        fitWeapon(clip,l);
        const D=clip.durationSeconds,n=Math.max(2,Math.round(D*30));
        let worst=0,at=0,fist=0;
        for(let i=0;i<=n;i++){
          const t=D*i/n;playFrame(clip,l,t);
          const d=weaponDepth(l,pts);if(d>worst){worst=d;at=t/D;}
          fist=Math.max(fist,l.weapon!.residual.main.meters);
        }
        expect(fist,id+" fist off the handle").toBeLessThan(.001);
        if(worst>=.002)left.push(id+" "+(worst*1000).toFixed(1)+" mm at "+at.toFixed(2));
      }
      console.log("C6.6 4c weapon",pack,JSON.stringify(left));
      expect(left).toEqual([]);
    }finally{disposeLoadout(l);}
  },1_200_000);
});
